// test/match/duel-fusion.test.js — 决斗模拟 M1b 补丁：决斗房禁用自动融合（业主 2026-12-12 裁决）。
//
// 裁决：**决斗房禁用自动融合，精锐只能通过卡效果产生。** 卡组按阶携带 3/2/1 张同名卡，自动融合会把 3 张同名吃成
// 1 张精锐；而决斗 data 没有官方精英记录，`gd.goldenIdOf()` 回退成卡自己 ⇒ 幻影融合、`poolCopies=3` 的不变量违规，
// 随后 `pushRewardOffer('merge')` 还会白送一张不在卡组里的卡（复审 gameplay-M1b 的 B1）。官方房的「三合一」一个
// 字节都不变（门控是 `isDuelRoom`，规则本身没动）。
//
// What this suite pins:
//   * 决斗房 抽到 3 张同名干员：手牌 3 张、0 精锐、merges=0、无晋升奖励、collectViolations 空（B1）；
//   * 决斗房 2 件同名装备（卡组 L8 的合法上限）+ 再获得第 3 件：3 件独立、itemMerges=0；
//   * 双向：官方房同一场景仍是 1 张精锐 / 1 件金装备；
//   * B2 双向：决斗房拒绝 `g.sell`；官方房 +1 资金、份数回池；
//   * B3：决斗房不跑 rollShop（`priv.shop.slots` 恒空），牌库顶改读 `priv.duel.top` / `size` / `total`，客户端同源。
//
// Run: node --test test/match/duel-fusion.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DUEL_DIFFICULTY } from '../../shared/duel-constants.js';
import { loadDuelx, resetDuelx } from '../../server/duelx/index.js';
import { validateDeck, DECK_SIZE_MIN, DECK_TOP_PREVIEW } from '../../server/duelx/deck.js';
import { collectViolations } from '../../server/match/invariants.js';
import { give, makeMatch, chessOfTier } from './harness.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
resetDuelx();
const data = loadDuelx();

/** The deck fields of the reference deck (a pair wide enough for 18 distinct operators). */
const FIELDS = Object.freeze(['yanShip', 'skillfulShip']);

/** Every 干员 of `fields`, sorted, normal records only (same pool as test/match/duel-draw.test.js). */
function chessPool() {
  return Object.keys(data.chess)
    .filter((id) => !data.chess[id].isGolden && (data.chess[id].bonds || []).some((b) => FIELDS.includes(b)))
    .sort();
}

/** Every 魔陷 id, sorted. */
function spellIds() {
  return Object.keys(data.items).filter((id) => data.items[id].itemType === 'SPELL' || data.items[id].itemType === 'TRAP').sort();
}

/** Every normal 装备 id, sorted. */
function equipIds() {
  return Object.keys(data.items).filter((id) => data.items[id].spellType === 'EQUIP' && !data.items[id].field && !data.items[id].isGolden).sort();
}

/** The base (pool key) of a pool card. */
const baseOf = (id) => data.chess[id].baseId || id;

/**
 * The reference deck of test/match/duel-draw.test.js: exactly 40 legal cards in which no base repeats — 18 distinct
 * 干员, 16 魔陷 and 6 distinct 装备. It is the neutral filler every scenario below starts from.
 */
function distinctDeck() {
  const chess = chessPool().slice(0, 18);
  const yan = spellIds().filter((id) => data.items[id].field === FIELDS[0]);
  const skil = spellIds().filter((id) => data.items[id].field === FIELDS[1]);
  const spells = [];
  for (let i = 0; i < 16; i++) spells.push((i % 2 === 0 ? yan : skil)[(i >> 1) % (i % 2 === 0 ? yan.length : skil.length)]);
  const equips = equipIds().slice(0, 6);
  const deck = [...chess, ...spells, ...equips];
  assert.equal(deck.length, DECK_SIZE_MIN, 'a 40-card reference deck');
  const verdict = validateDeck(deck, FIELDS, data);
  assert.deepEqual(verdict, { ok: true, code: null, detail: '' }, `the reference deck must be legal: ${verdict.detail}`);
  return deck;
}

/**
 * A legal 40-card deck whose TOP three cards are the same 1–2 阶 炎 operator (L4 allows 3 copies at those tiers), so R1's
 * draw of four lands 3 同名 cards in the hand — the exact situation the ruling is about.
 * @returns {{ deck: string[], card: string, base: string }}
 */
function tripleChessDeck() {
  const deck = distinctDeck();
  const chess = deck.filter((id) => data.chess[id]);
  const spells = deck.filter((id) => data.items[id]);
  const card = chessPool().find((id) => data.chess[id].tier <= 2 && data.chess[id].bonds.includes('yanShip'));
  assert.ok(card, 'the reference fields hold a 1–2 阶 operator');
  const others = chess.filter((id) => baseOf(id) !== baseOf(card)).slice(0, 15);
  const next = [card, card, card, ...others, ...spells];
  assert.equal(next.length, DECK_SIZE_MIN, 'still a 40-card deck');
  const verdict = validateDeck(next, FIELDS, data);
  assert.deepEqual(verdict, { ok: true, code: null, detail: '' }, `the triple deck must be legal: ${verdict.detail}`);
  return { deck: next, card, base: baseOf(card) };
}

/**
 * A legal 40-card deck whose TOP two cards are the same 装备 (L8 caps a name at 2, which is exactly why the old merge
 * ate the second copy instantly). The remaining four 装备 keep the deck's 6-card quota.
 * @returns {{ deck: string[], item: string }}
 */
function doubleEquipDeck() {
  const deck = distinctDeck();
  const equips = deck.filter((id) => data.items[id] && data.items[id].itemType === 'EQUIP');
  const rest = deck.filter((id) => !equips.includes(id));
  const item = equips[0];
  const keep = equips.filter((id) => id !== item).slice(0, 4);
  const next = [item, item, ...rest, ...keep];
  assert.equal(next.length, DECK_SIZE_MIN, 'still a 40-card deck');
  const verdict = validateDeck(next, FIELDS, data);
  assert.deepEqual(verdict, { ok: true, code: null, detail: '' }, `the double-equip deck must be legal: ${verdict.detail}`);
  return { deck: next, item };
}

/** A solo duel room whose seat 0 hands over `deck` (accepted by L1–L9, so the draw order is the test's own). */
function duelMatch({ deck = null, seed = 5 } = {}) {
  return makeMatch({
    seats: [{ seat: 0, playerId: 'p_0', name: 'P0', isBot: false, connected: true, deck: deck || distinctDeck(), deckFields: [...FIELDS] }],
    mode: 'solo', difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel', data, fake: true, seed,
  });
}

/** Cards a player holds in the hand and in the 临时整备区. */
const heldCount = (ps) => ps.hand.filter(Boolean).length + ps.temp.filter(Boolean).length;

// ---- B1: 决斗房不融合（干员） ----------------------------------------------------------------------------------------

test('决斗房：连续抽到 3 张同名干员 → 手牌 3 张、无精锐、merges=0、无晋升奖励、collectViolations 空', () => {
  const { deck, card, base } = tripleChessDeck();
  const h = duelMatch({ deck });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');

  assert.equal(ps.hand.filter((p) => p && p.id === card).length, 3, '3 张同名干员都在手牌里');
  assert.equal(heldCount(ps), 4, 'R1 抽 4 张，一张都没被「融合」吃掉');
  assert.equal(ps.stats.merges, 0, '没有发生融合');
  assert.equal(ps.hand.filter((p) => p && ps.gd.isGolden(p.id)).length, 0, '没有精锐');
  assert.equal(ps.offers.length, 0, '没有排晋升奖励（B1 的白卡通路已关）');
  assert.equal(ps.privateView().shop.rewardOffer, null, '私有帧也没有 rewardOffer');
  assert.deepEqual(collectViolations(h.m), [], '「融合即时」在决斗房被门控，零违规');
  // 每张同名各占 1 份（不是旧幻影融合的 3 份）
  assert.equal(ps.poolOf(base).left(base), ps.poolOf(base).cap(base) - 3, '3 张各取 1 份');
  h.invariants();
  h.m.dispose();
});

test('决斗房：2 件同名装备 → 2 件独立；再获得第 3 件仍是 3 件独立（itemMerges 0）', () => {
  const { deck, item } = doubleEquipDeck();
  const h = duelMatch({ deck });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');

  assert.equal(ps.hand.filter((p) => p && p.id === item).length, 2, '抽到的 2 件同名装备都在手里');
  assert.equal(ps.stats.itemMerges, 0, '没有合成金装备');
  assert.equal(ps.hand.filter((p) => p && ps.gd.isGolden(p.id)).length, 0, '没有金装备');
  // 第 3 件（卡效果 / 后续抽牌同一条获得路径）：仍是独立卡，不是金装备
  assert.ok(ps.acquireItem(item, { source: 'test' }), '第三件照常获得');
  assert.equal(ps.hand.filter((p) => p && p.id === item).length, 3, '3 件同名装备 = 3 件独立');
  assert.equal(ps.stats.itemMerges, 0, '仍未合成');
  assert.deepEqual(collectViolations(h.m), [], '同名装备的即时合成断言同样被门控');
  h.invariants();
  h.m.dispose();
});

// ---- 双向：官方房照旧 ------------------------------------------------------------------------------------------------

test('双向：官方房同一场景仍自动融合 —— 3 张同名干员 → 1 张精锐；2 件同名装备 → 1 件金装备', () => {
  const h = makeMatch({ fake: true, seed: 5 });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');

  const id = chessOfTier(1).find((cid) => {
    const g = h.m.gd.goldenIdOf(cid);
    return g && g !== cid;
  });
  assert.ok(id, 'an official 1 阶 operator with an elite record');
  const golden = h.m.gd.goldenIdOf(id);
  assert.ok(ps.acquireChess(id, { source: 'test' }), '第 1 张');
  assert.ok(ps.acquireChess(id, { source: 'test' }), '第 2 张');
  const elite = ps.acquireChess(id, { source: 'test' });
  assert.ok(elite, '第 3 张完成融合');
  assert.equal(elite.id, golden, '产出的正是精锐');
  assert.equal(ps.hand.filter((p) => p && p.id === golden).length, 1, '官方房手牌里 1 张精锐');
  assert.equal(ps.stats.merges, 1, '官方房照旧融合');
  assert.equal(ps.offers.length, 1, '官方房照旧排晋升奖励');

  const PACK = 'chess_item_2_03_e_a';
  const gid = h.m.gd.item(PACK).upgradeChessId || h.m.gd.item(PACK).goldenId;
  assert.ok(gid && h.m.gd.item(gid), 'the item has a golden record');
  assert.ok(ps.acquireItem(PACK), '第 1 件');
  const merged = ps.acquireItem(PACK);
  assert.ok(merged, '第 2 件完成合成');
  assert.equal(merged.id, gid, '官方房照旧 2 同名 → 金装备');
  assert.equal(ps.stats.itemMerges, 1);
  h.invariants();
  h.m.dispose();
});

// ---- B2: g.sell 双向 -------------------------------------------------------------------------------------------------

test('B2 双向：决斗房拒绝 g.sell；官方房 +1 资金、份数回池', () => {
  // ---- 决斗房：抽 1 卖 1 不是无本套现 ----
  {
    const h = duelMatch();
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    const piece = ps.hand.find((p) => p && p.kind === 'chess');
    assert.ok(piece, 'R1 抽到的干员');
    const { id } = piece;
    const base = ps.gd.baseIdOf(id);
    const funds = ps.funds;
    const leftBefore = ps.poolOf(base).left(base);
    const handBefore = ps.hand.filter(Boolean).length;

    const res = h.m.handle('p_0', { t: 'g.sell', uid: piece.uid });
    assert.equal(res.error, 'BAD_TARGET');
    assert.equal(ps.funds, funds);
    assert.equal(ps.grave.entries.length, 0);
    assert.equal(ps.poolOf(base).left(base), leftBefore);
    assert.equal(ps.hand.filter(Boolean).length, handBefore);
    assert.equal(ps.find(piece.uid).piece, piece);
    assert.deepEqual(collectViolations(h.m), []);
    h.invariants();
    h.m.dispose();
  }
  // ---- 官方房：原路径 ----
  {
    const h = makeMatch({ fake: true, seed: 5 });
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    const id = chessOfTier(1)[0];
    const base = h.m.gd.baseIdOf(id);
    const piece = give(h.m, ps, id);
    const funds = ps.funds;
    const leftNow = h.m.pool.left(base);
    const res = h.m.handle('p_0', { t: 'g.sell', uid: piece.uid });
    assert.deepEqual(res, { ok: true });
    assert.equal(ps.funds, funds + 1, '官方房卖出 +1 资金');
    assert.equal(ps.grave, null, '官方房没有墓地区');
    assert.equal(h.m.pool.left(base), leftNow + 1, '份数照旧回池');
    h.invariants();
    h.m.dispose();
  }
});

// ---- B3: rollShop 在决斗房跳过；牌库顶换数据源 ----------------------------------------------------------------

test('B3：决斗房不跑 rollShop —— priv.shop.slots 恒空；priv.duel.size 是剩余、total 是构筑张数', () => {
  const deck = distinctDeck();
  const built = deck.length;
  const h = duelMatch({ deck });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');

  assert.equal(ps.shop.slots.length, 0, '决斗房没有商店格');
  let priv = ps.privateView();
  assert.deepEqual(priv.shop.slots, [], '私有帧 shop.slots 是空数组');
  assert.deepEqual(priv.shop.layout, { chess: 0, item: 0 }, 'layout 也是 0 + 0（不变量按它校验格数）');
  assert.equal(priv.duel.size, ps.deckSize(), 'size = 剩余张数');
  assert.equal(priv.duel.size, built - 4, 'R1 抽 4 张后剩余');
  assert.equal(priv.duel.total, built, 'total = 构筑张数');
  assert.equal(priv.duel.top.length, Math.min(DECK_TOP_PREVIEW, ps.deckSize()), '牌库顶仍是 5 张预览');
  assert.deepEqual(priv.duel.top, [...ps.deck].slice(0, DECK_TOP_PREVIEW), 'top 就是牌库顶那几张');

  h.toPrep(2);
  priv = ps.privateView();
  assert.equal(priv.duel.size, built - 5, 'R2 再抽 1，size 继续减');
  assert.equal(priv.duel.total, built, 'total 不动');
  assert.deepEqual(priv.shop.slots, [], '仍无商店格');
  h.invariants();
  h.m.dispose();
});

test('B3 客户端：牌库顶读 priv.duel.top（旧帧回退 shop.slots），标题读 priv.duel.size', () => {
  const src = readFileSync(join(ROOT, 'public/js/ui/duelx/duelxBar.js'), 'utf8');
  assert.match(src, /priv\?\.duel\?\.top/, '优先读 priv.duel.top');
  assert.match(src, /Array\.isArray\(top\)/, 'top 是纯 id 列表（M1a 已下发）');
  assert.match(src, /priv\?\.duel\?\.size/, '标题的张数读 priv.duel.size（剩余）');
  assert.match(src, /priv\?\.shop\?\.slots/, '旧帧回退 shop.slots');
  assert.match(src, /setDeckTitle\(host, deckSizeOf\(priv, shown\)\)/, '张数不再用「露出的格数」');
  // 视觉不变：同一套卡面、空牌库仍是虚线空槽
  assert.match(src, /deckCard\(slot, i, \{ priv \}\) : emptyCard\(\)/, '卡面与空槽的渲染没换');
});
