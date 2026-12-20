// test/match/duel-draw.test.js — 决斗模拟 M1b: 抽牌与手牌 / 墓地区.
//
// Sources: handoff/ygo-mode/M1-PLAN.md §3 (the M1b row: what changes, the A7–A9 + E29 acceptance, the A25/A26 double
// gate) and §6 (状态放哪), handoff/ygo-mode/gdd/deck-summon.md §2 (抽牌与手牌: 2.1 时机, 2.2 额外抽, 2.4 爆牌, 2.6 抽空)
// and §4 (墓地语义: 4.1 什么进墓, 4.3 存储契约).
//
// What this suite pins:
//   * A7  累计抽牌 = 4 + (R − 1): R1 draws the opening 4, every later round 1, and the hand really holds them (the
//         reference deck below has no duplicate operator / 装备, so nothing merges and no card overflows);
//   * A8  a second `g.extraDraw` in the same round is RATE and pays NOTHING — through the real intent router, so a
//         missing `case` in intents.js (the silent-drop pit) fails this test;
//   * A9  a full hand sends the drawn card to the 临时整备区, and the prep deadline sends it to the GRAVE — not back to
//         the pool for free — with `pool.left` returning (K1: the grave holds no copies);
//   * 抽空 → 重洗墓地 (GDD §2.6): an empty deck with a non-empty grave refills and draws;
//   * E29: a paid extra draw that finds neither a deck nor a grave refunds the 5 资金;
//   * A25/A26 BOTH directions: the same `resolveTemp` path sends a chess to the grave in a duel room and returns it to
//     the pool in an official one, and an official room has no `ps.grave` and no `priv.duel` at all;
//   * 确定性: the M1b files contain no Math.random / clock;
//   * A27: nothing outside data/duelx/ moved in the working tree.
//
// Run: node --test test/match/duel-draw.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nonDuelData } from '../helpers/nonDuelData.js';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DUEL_DIFFICULTY } from '../../shared/duel-constants.js';
import { DUEL_RULES, duelDrawCount, handLimitOf } from '../../shared/duel-rules.js';
import { validateC2S } from '../../shared/protocol.js';
import { loadDuelx, resetDuelx } from '../../server/duelx/index.js';
import { validateDeck, DECK_SIZE_MIN } from '../../server/duelx/deck.js';
import { collectViolations } from '../../server/match/invariants.js';
import { give, giveItem, makeMatch, chessOfTier } from './harness.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const beforeDuel = nonDuelData(ROOT);
resetDuelx();
const data = loadDuelx();

/** The deck fields of the reference deck (a pair wide enough for 18 distinct operators). */
const FIELDS = Object.freeze(['yanShip', 'skillfulShip']);

/** Every 干员 of `fields`, sorted, normal records only. */
function chessPool(fields = FIELDS) {
  return Object.keys(data.chess)
    .filter((id) => !data.chess[id].isGolden && (data.chess[id].bonds || []).some((b) => fields.includes(b)))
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

/**
 * The reference deck: exactly 40 legal cards in which NO two cards share a base id — 18 distinct 干员, 16 魔陷 (both
 * fields, dealt round-robin, spells never merge: M1a's generation contract keeps them `mergeable:false`) and 6 distinct
 * 装备. Nothing can merge, so a hand count is exactly a draw count: that is what makes A7's "手牌 4 → 5" observable.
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

/** A solo duel room whose seat 0 hands over `deck` (accepted by L1–L9, so the draw order is the test's own). */
function duelMatch({ deck = null, seed = 5 } = {}) {
  const seatDeck = deck || distinctDeck();
  return makeMatch({
    seats: [{ seat: 0, playerId: 'p_0', name: 'P0', isBot: false, connected: true, deck: seatDeck, deckFields: [...FIELDS] }],
    mode: 'solo', difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel', data, fake: true, seed,
  });
}

test('DUEL skips the decision draft in solo and co-op, including inherited R3/R9/R11', () => {
  for (const [mode, modeId] of [['solo', 'mode_single_duel'], ['coop', 'mode_multi_duel']]) {
    const { m } = makeMatch({ mode, modeId, difficulty: DUEL_DIFFICULTY, data, fake: true });
    assert.deepEqual(m.gd.spRounds(), []);
    const prep = [];
    m.enterSpDraft = () => assert.fail('unexpected DUEL decision draft');
    m.beforePrepOffers = () => { prep.push(m.round); };
    for (let r = 1; r <= 15; r++) {
      m.round = r;
      assert.equal(m.gd.isSpRound(r), false);
      m.afterRoundStart();
    }
    assert.deepEqual(prep, Array.from({ length: 15 }, (_, i) => i + 1));
  }
  const { m } = makeMatch({ mode: 'coop', difficulty: 'HARD', fake: true });
  assert.deepEqual(m.gd.spRounds(), [3, 9, 11]);
  assert.equal(m.gd.isSpRound(3), true);
});

/** A card or a summon: every piece a player holds in the hand and in the 临时整备区. */
function heldCount(ps) {
  return ps.hand.filter(Boolean).length + ps.temp.filter(Boolean).length;
}

/** Give the hand and the temp window back to the pool (the harness has no "clear" helper; a leak would fake A9). */
function emptyHand(ps) {
  const drop = (row, i) => {
    const p = row[i];
    if (!p) return;
    if (p.kind === 'chess') ps.returnCopies(p);
    else if (p.kind === 'item') ps.releaseItemStock(p);
    row[i] = null;
  };
  for (let i = 0; i < ps.hand.length; i++) drop(ps.hand, i);
  for (let i = 0; i < ps.temp.length; i++) drop(ps.temp, i);
  ps._tempDue.clear();
  ps.recompute();
}

/** A 干员 id this deck holds, and its base id (the pool key). */
function deckChess(ps) {
  const id = (Array.isArray(ps.deck) ? ps.deck : []).find((x) => data.chess[x]) || chessPool()[0];
  return { id, base: data.chess[id].baseId || id };
}

/** Drop block and line comments so a static guard reads code only (`https://` and `a\b` are not line starts). */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:\\])\/\/.*$/, '$1'))
    .join('\n');
}

// ---- the shared K table (server + client read the same numbers) -----------------------------------------------------

test('shared/duel-rules.js: the K-table defaults and F1 (累计抽牌) are the GDD\'s', () => {
  assert.equal(DUEL_RULES.openingDraw, 4);
  assert.equal(DUEL_RULES.drawPerRound, 1);
  assert.equal(DUEL_RULES.extraDrawCost, 5);
  assert.equal(DUEL_RULES.extraDrawPerRound, 1);
  assert.equal(DUEL_RULES.shuffleCost, 1);
  assert.equal(DUEL_RULES.shufflePerRound, 1);
  assert.equal(DUEL_RULES.handLimit, 10);
  assert.equal(DUEL_RULES.overflowToGrave, true);
  assert.equal(DUEL_RULES.emptyDeckReshufflesGrave, true);
  assert.ok(Object.isFrozen(DUEL_RULES), 'the table is frozen: nobody tunes it at runtime');
  // F1: 累计 = 4 + (R − 1) without extra draws
  assert.equal(duelDrawCount(0), 0);
  assert.equal(duelDrawCount(1), 4);
  for (let r = 2; r <= 15; r++) assert.equal(duelDrawCount(r), 1, `R${r}`);
  let total = 0;
  for (let r = 1; r <= 15; r++) total += duelDrawCount(r);
  assert.equal(total, 18, 'F1 at R15: 4 + 14 = 18');
  // the hand limit reports the room's bench, never a second capacity
  assert.equal(handLimitOf(undefined), 10);
  assert.equal(handLimitOf(20), 20);
});

// ---- A7: the free draw, and the hand it lands in ---------------------------------------------------------------------

test('A7: R1 抽 4、R2 抽 1、R3 抽 1 — 手牌 4 → 5 → 6，牌库同步减少（累计 = 4 + (R−1)）', () => {
  const deck = distinctDeck();
  const deckStart = deck.length;
  const h = duelMatch({ deck });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  assert.equal(ps.deckSize(), deckStart - 4, '牌库顶 4 张被移出（shift）');
  assert.equal(ps.round.draws, 4, 'R1 进入整备抽 4 (GDD §2.1)');
  assert.equal(heldCount(ps), 4, 'R1 后手牌 4（无同名重复 ⇒ 无融合、无爆牌）');
  let total = ps.round.draws;
  assert.equal(total, 4 + (1 - 1), 'R1: 4 + (R−1)');
  // the private view's grave starts empty and is derived from the rows
  const priv = ps.privateView();
  assert.equal(priv.duel.grave.count, 0);
  assert.deepEqual(priv.duel.grave.entries, []);
  assert.deepEqual(priv.duel.grave.counts, {});
  assert.equal(priv.duel.size, ps.deckSize());
  h.invariants();

  for (const r of [2, 3]) {
    h.toPrep(r);
    assert.equal(ps.round.draws, 1, `R${r} 每回合抽 1 张 (J1: 不随等级增长)`);
    total += ps.round.draws;
    assert.equal(total, 4 + (r - 1), `R${r}: 累计 4 + (R−1)`);
    assert.equal(heldCount(ps), 4 + (r - 1), `R${r} 后手牌 ${4 + (r - 1)}`);
    assert.equal(ps.deckSize(), deckStart - total, '牌库与累计抽牌同步');
    assert.equal(ps.privateView().duel.grave.count, 0, '没有爆牌就没有墓地');
    h.invariants();
  }
  h.m.dispose();
});

// ---- A8: the paid extra draw, at most once per round ----------------------------------------------------------------

test('A8: 额外抽 5 资金 +1 张；同回合第 2 次 RATE 且不扣钱（走 g.extraDraw 意图路由）', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(2); // R2 收入 5 = 恰好一次额外抽（GDD §7.4），R1 收入 4 不够
  const ps = h.ps('p_0');
  const funds = ps.funds;
  assert.equal(funds, DUEL_RULES.extraDrawCost, `R2 收入 ${funds}`);
  const deckSize = ps.deckSize();
  const hand = heldCount(ps);
  assert.equal(ps.round.extraDraws, 0);

  const first = h.m.handle('p_0', { t: 'g.extraDraw' });
  assert.deepEqual(first, { ok: true }, 'the intent router has the case (a missing one is a silent drop)');
  assert.equal(ps.funds, funds - DUEL_RULES.extraDrawCost, '扣 5 资金');
  assert.equal(ps.deckSize(), deckSize - 1, '多抽 1 张');
  assert.equal(heldCount(ps), hand + 1);
  assert.equal(ps.round.extraDraws, 1);

  const second = h.m.handle('p_0', { t: 'g.extraDraw' });
  assert.equal(second.error, 'RATE', '每回合 1 次 (J1)');
  assert.equal(ps.funds, funds - DUEL_RULES.extraDrawCost, '被拒的那次不扣钱');
  assert.equal(ps.deckSize(), deckSize - 1, '也没有多抽');
  assert.equal(heldCount(ps), hand + 1);
  assert.equal(ps.round.extraDraws, 1);

  // the new message is part of the wire catalogue (ADD-only); it carries no field of its own
  assert.equal(validateC2S({ t: 'g.extraDraw' }), null, 'the wire catalogue knows g.extraDraw');
  assert.equal(validateC2S({ t: 'g.extraDraw', bogus: 1 }), null, 'unknown fields are ignored (never read by a handler)');
  assert.equal(typeof validateC2S({ t: 'g.notAnIntent' }), 'string', 'an unknown intent is still refused');
  h.m.dispose();
});

test('g.extraDraw in an official room answers BAD_MSG (the ADD-only contract)', () => {
  const h = makeMatch({ fake: true, seed: 5 });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  const funds = ps.funds;
  const res = h.m.handle('p_0', { t: 'g.extraDraw' });
  assert.equal(res.error, 'BAD_MSG', 'a duel-only intent never reaches an official room');
  assert.equal(ps.funds, funds, 'and it costs nothing');
  h.invariants();
  h.m.dispose();
});

// ---- A9: 爆牌 → 墓地 -----------------------------------------------------------------------------------------------

test('A9: 手牌 10 → 抽到的卡进临时整备区，整备结束送墓（不回池），pool.left 回补', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  // fill the regular hand with 10 different 魔陷 (never mergeable)
  for (const id of spellIds().slice(0, DUEL_RULES.handLimit)) giveItem(h.m, ps, id);
  assert.equal(ps.hand.filter(Boolean).length, handLimitOf(ps.hand.length), '手牌满');
  assert.equal(heldCount(ps), DUEL_RULES.handLimit);

  const { id: chessId, base } = deckChess(ps);
  const leftBefore = ps.poolOf(base).left(base);
  ps.deck.unshift(chessId); // put a 干员 on the 牌库顶 (the draw is what we are testing)
  assert.equal(ps.drawOne(), true, '抽 1 张');
  assert.equal(ps.poolOf(base).left(base), leftBefore - 1, '抽牌取走 1 份（K1：牌库是虚拟 id 列表）');
  assert.equal(ps.temp.filter(Boolean).length, 1, '手牌满 ⇒ 进临时整备区 (GDD §2.4)');
  assert.equal(ps.grave.entries.length, 0, '整备结束前还不算爆牌');

  ps.resolveTemp();
  assert.equal(ps.grave.entries.length, 1, '爆牌 ⇒ 送墓（不回池、不给资金）');
  const entry = ps.grave.entries[0];
  assert.deepEqual(
    { id: entry.id, kind: entry.kind, tier: entry.tier, round: entry.round, reason: entry.reason, revived: entry.revived },
    { id: chessId, kind: 'chess', tier: data.chess[chessId].tier, round: 1, reason: 'overflow', revived: 0 },
  );
  assert.equal(ps.temp.filter(Boolean).length, 0, '临时整备区清空');
  assert.equal(ps.poolOf(base).left(base), leftBefore, 'pool.left 回补（墓地不持有份数）');
  assert.equal(heldCount(ps), DUEL_RULES.handLimit, '手牌还是满的 10 张');
  h.invariants(); // left + Σheld == cap（含份数回补）

  // `counts` is DERIVED from the rows (GDD §4.3: 不当第二份真相)
  const priv = ps.privateView();
  assert.equal(priv.duel.grave.count, 1);
  assert.deepEqual(priv.duel.grave.counts, { [chessId]: 1 });
  assert.deepEqual(priv.duel.grave.entries, [
    { id: chessId, kind: 'chess', tier: data.chess[chessId].tier, round: 1, reason: 'overflow', revived: 0 },
  ]);
  h.m.dispose();
});

// ---- 洗切 = `g.refresh` 的决斗分支（PLAN §7），商店三动作拒（并发给 S4 客户端的短路口径） ---------------------------------

test('g.refresh 在决斗房改为洗切：1 资金 / 每回合 1 次、张数不变；buy / freeze / levelUp 拒', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(2); // R2: 收入 5，付得起洗切
  const ps = h.ps('p_0');
  const before = [...ps.deck];
  const size = ps.deckSize();
  const funds = ps.funds;
  assert.equal(h.m.handle('p_0', { t: 'g.refresh' }).error, undefined, 'g.refresh 在决斗房是洗切');
  assert.equal(ps.funds, funds - DUEL_RULES.shuffleCost, '洗切 1 资金');
  assert.equal(ps.deckSize(), size, '洗切不改变张数');
  assert.notDeepEqual(ps.deck, before, '牌库顺序被重新洗过');
  assert.equal(ps.round.shuffles, 1);
  const second = h.m.handle('p_0', { t: 'g.refresh' });
  assert.equal(second.error, 'RATE', '洗切每回合 1 次');
  assert.equal(ps.funds, funds - DUEL_RULES.shuffleCost, '被拒的那次不扣钱');
  assert.equal(ps.round.shuffles, 1);
  // 商店三动作：决斗房没有商店、没有冻结、没有卡组深度等级（GDD §2.2 / §2.5）
  assert.equal(h.m.handle('p_0', { t: 'g.buy', slot: 0 }).error, 'BAD_TARGET');
  assert.equal(h.m.handle('p_0', { t: 'g.freeze' }).error, 'BAD_TARGET');
  assert.equal(h.m.handle('p_0', { t: 'g.levelUp' }).error, 'BAD_TARGET');
  assert.equal(ps.shop.level, 1, '等级没动');
  assert.equal(ps.shop.frozen, false, '冻结没动');
  h.invariants();
  h.m.dispose();
});

// ---- 抽空 → 重洗墓地 (GDD §2.6) ---------------------------------------------------------------------------------------

test('抽空 → 重洗墓地：牌库空、墓地非空时，抽牌把墓地洗回牌库再抽', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const spell = spellIds()[0];
  ps.toGrave(ps.newPiece('item', spell), 'cost');
  assert.equal(ps.grave.entries.length, 1, '墓地有 1 条');
  ps.deck.length = 0;
  assert.equal(ps.deckSize(), 0, '牌库空');

  assert.equal(ps.drawOne(), true, '重洗之后仍然抽到牌');
  assert.equal(ps.grave.entries.length, 0, '墓地已洗回牌库（counts 也随之清空）');
  assert.equal(ps.deckSize(), 0, '洗回来的那一张被抽走了');
  assert.ok(ps.deckReshuffles >= 1);
  const held = [...ps.hand.filter(Boolean), ...ps.temp.filter(Boolean)].map((p) => p.id);
  assert.ok(held.includes(spell), '抽到的正是墓地里的那张');
  assert.deepEqual(ps.privateView().duel.grave, { count: 0, entries: [], counts: {} });
  h.invariants();
  h.m.dispose();
});

test('抽空且墓地也空：本回合不抽、不判负、不扣钱（E29 的前置）', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.deck.length = 0;
  assert.equal(ps.grave.entries.length, 0);
  const lp = ps.lp;
  assert.equal(ps.drawOne(), false, '没有牌可抽');
  assert.equal(heldCount(ps), 0);
  assert.equal(ps.lp, lp, '不判负（原版判负条件只有 LP 归零）');
  h.m.dispose();
});

// ---- E29: 牌库空且已付费 → 退 5 资金 --------------------------------------------------------------------------------

test('E29: 额外抽付费了却没有牌 ⇒ 退还 5 资金（资金、账本都不变）', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(2); // R2: 收入 5，买得起
  const ps = h.ps('p_0');
  const funds = ps.funds;
  const spent = ps.round.spent;
  const gold = ps.stats.gold;
  ps.deck.length = 0;
  ps.grave.entries.length = 0;
  const res = h.m.handle('p_0', { t: 'g.extraDraw' });
  assert.equal(res.error, 'BAD_TARGET', '付费了但没有牌');
  assert.equal(ps.funds, funds, '退还 5 资金：资金不变');
  assert.equal(ps.round.spent, spent, '本回合支出账本不变');
  assert.equal(ps.stats.gold, gold, '统计里的支出不变');
  assert.equal(ps.round.extraDraws, 0, '没有成交就不算一次额度');
  h.m.dispose();
});

// ---- A25/A26: the SAME resolveTemp path, both directions ------------------------------------------------------------

test('A25/A26 双向：决斗房 resolveTemp → 进墓；官方房 → 回池（官方房连 ps.grave / priv.duel 都没有）', () => {
  // ---- 决斗房：爆牌 / 溢出 → 墓地 ----
  {
    const h = duelMatch();
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    emptyHand(ps);
    // a full hand keeps the piece in the temp window (a free hand slot would pull it back at the next recompute)
    for (const id of spellIds().slice(0, DUEL_RULES.handLimit)) giveItem(h.m, ps, id);
    const { id: chessId, base } = deckChess(ps);
    const leftBefore = ps.poolOf(base).left(base);
    give(h.m, ps, chessId, 'temp');
    assert.equal(ps.temp.filter(Boolean).length, 1, '一张溢出到临时整备区的干员');
    assert.equal(ps.poolOf(base).left(base), leftBefore - 1);
    ps.resolveTemp();
    assert.equal(ps.temp.filter(Boolean).length, 0);
    assert.equal(ps.grave.entries.length, 1, '决斗房：送墓');
    assert.equal(ps.grave.entries[0].id, chessId);
    assert.equal(ps.grave.entries[0].reason, 'overflow');
    assert.equal(ps.poolOf(base).left(base), leftBefore, '份数照常回池（K1）');
    h.invariants();
    h.m.dispose();
  }
  // ---- 官方房：同一处分支仍回池，并且完全没有墓地区 ----
  {
    const h = makeMatch({ fake: true, seed: 5 });
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    assert.equal(ps.grave, null, '官方房没有墓地区');
    assert.equal(ps.deck, null, '官方房没有牌库');
    const priv = ps.privateView();
    assert.equal(Object.hasOwn(priv, 'duel'), false, '官方房 priv 不出现 duel');
    assert.equal(Object.hasOwn(priv, 'grave'), false);
    // an official 干员 the official pool holds (the duel pool's ids are not this match's data). The hand is filled
    // first so the piece stays in the temp window — a free hand slot pulls it back at once (_fillHandFromTemp).
    const gd = h.m.gd;
    const taken = new Set();
    const fill = [];
    for (const id of chessOfTier(1)) {
      const base = gd.baseIdOf(id);
      if (taken.has(base)) continue;
      taken.add(base);
      fill.push(id);
      if (fill.length === 10) break;
    }
    for (const id of fill) give(h.m, ps, id);
    assert.equal(ps.hand.filter(Boolean).length, 10, '手牌满');
    const officialChess = chessOfTier(1).find((id) => !taken.has(gd.baseIdOf(id)));
    assert.ok(officialChess, 'a 1 阶 official 干员 outside the hand');
    const base = gd.baseIdOf(officialChess);
    const leftBefore = h.m.pool.left(base);
    give(h.m, ps, officialChess, 'temp');
    assert.equal(h.m.pool.left(base), leftBefore - 1);
    assert.equal(ps.temp.filter(Boolean).length, 1, '手牌满 ⇒ 留在临时整备区');
    ps.resolveTemp();
    assert.equal(ps.temp.filter(Boolean).length, 0);
    assert.equal(h.m.pool.left(base), leftBefore, '官方房：resolveTemp 仍 returnCopies 回池');
    assert.equal(ps.hand.filter(Boolean).length, 10, '没有进手牌、没有进墓地');
    h.invariants();
    h.m.dispose();
  }
});

// ---- 确定性 + A27 ---------------------------------------------------------------------------------------------------

test('确定性：M1b 的文件里没有 Math.random / 时钟', () => {
  for (const rel of ['shared/duel-rules.js', 'server/match/player/duel.js']) {
    const src = readFileSync(join(ROOT, rel), 'utf8');
    assert.equal(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(/.test(src), false, `${rel} must stay deterministic`);
  }
});

test('A27: duel leaves every file outside data/duelx unchanged', () => {
  assert.deepEqual(nonDuelData(ROOT), beforeDuel);
});

// ---- M1b-fix（M1-PLAN §3「M1b 复审补洞」）: g.reward / promote 双向门控、洗切确定性、确定性静态守卫 --------

test('M1b-fix A：g.reward 双向门控 —— 决斗房只认 `duelx:` 来源的效果奖励，官方房原样成功', () => {
  // ---- 决斗房：官方来源（晋升奖励 merge）被拒 ----
  {
    const h = duelMatch();
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    const { id } = deckChess(ps);
    const hand = heldCount(ps);
    ps.offers.push({ tier: 1, source: 'merge', label: null, slots: [{ kind: 'chess', id, price: 0, sold: false }] });
    const res = h.m.handle('p_0', { t: 'g.reward', idx: 0 });
    assert.equal(res.error, 'BAD_TARGET', '决斗房拒非效果奖励');
    assert.equal(res.detail, '决斗模拟禁用非效果奖励');
    assert.equal(ps.offers.length, 1, 'offer 没有出队');
    assert.equal(ps.offers[0].slots[0].sold, false, '槽位没有被消耗');
    assert.equal(heldCount(ps), hand, '手牌不变（没有拿到卡）');
    assert.deepEqual(collectViolations(h.m), [], '拒绝之后引擎不变量仍成立');

    // ---- 决斗房：效果来源（M1d 卡效果自建检索，source 以 duelx: 开头）允许领取 ----
    ps.offers.length = 0;
    ps.offers.push({ tier: 1, source: 'duelx:search', label: null, slots: [{ kind: 'chess', id, price: 0, sold: false }] });
    assert.deepEqual(h.m.handle('p_0', { t: 'g.reward', idx: 0 }), { ok: true }, 'duelx: 来源的 offer 照常领取');
    assert.equal(ps.offers.length, 0, '一次性 offer 领完即出队');
    assert.equal(heldCount(ps), hand + 1, '拿到 1 张');
    h.invariants();
    h.m.dispose();
  }
  // ---- 官方房：同一条 source 原样成功（门控不泄漏）----
  {
    const h = makeMatch({ fake: true, seed: 5 });
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    const hand = heldCount(ps);
    const id = chessOfTier(1)[0];
    ps.offers.push({ tier: 1, source: 'merge', label: null, slots: [{ kind: 'chess', id, price: 0, sold: false }] });
    assert.deepEqual(h.m.handle('p_0', { t: 'g.reward', idx: 0 }), { ok: true }, '官方房同一条 source 原样成功');
    assert.equal(ps.offers.length, 0, '官方房照常出队');
    assert.equal(heldCount(ps), hand + 1);
    h.invariants();
    h.m.dispose();
  }
});

test('M1b-fix B：promote() 双向门控 —— 决斗房 false 且不动份数，官方房照常升为精英', () => {
  // ---- 决斗房：禁用非效果升星，goldenIdOf 的自回退幻影不可达 ----
  {
    const h = duelMatch();
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    const { id, base } = deckChess(ps);
    const piece = give(h.m, ps, id);
    const copies = piece.poolCopies;
    const left = ps.poolOf(base).left(base);
    assert.equal(ps.promote(piece), false, '决斗房禁用非效果升星');
    assert.equal(piece.id, id, 'id 不变（没有换上所谓精英）');
    assert.equal(piece.poolCopies, copies, 'poolCopies 没有被多扣成 3');
    assert.equal(ps.poolOf(base).left(base), left, '池份数不变');
    assert.deepEqual(collectViolations(h.m), [], '拒绝之后引擎不变量仍成立');
    h.invariants();
    h.m.dispose();
  }
  // ---- 官方房：可升星普通干员照常升为精英 ----
  {
    const h = makeMatch({ fake: true, seed: 5 });
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    const gd = h.m.gd;
    const id = chessOfTier(1).find((x) => {
      const gid = gd.goldenIdOf(x);
      return gid && gd.chess(gid) && gd.isGolden(gid);
    });
    assert.ok(id, '官方数据里有一名可升星的 1 阶干员');
    const golden = gd.goldenIdOf(id);
    const piece = give(h.m, ps, id);
    assert.equal(ps.promote(piece), true, '官方房照常升星');
    assert.equal(piece.id, golden, '换成了精英 id');
    assert.equal(gd.isGolden(piece.id), true);
    h.invariants();
    h.m.dispose();
  }
});

test('M1b-fix C：同 seed 洗切确定性 —— 逐字节一致，异 seed 不同', () => {
  const runSeat = (seed) => {
    const h = duelMatch({ seed });
    h.start();
    h.toPrep(2); // R2 起才有资金（R1 收入 4 也可以，但沿用既有用例的口径）
    const ps = h.ps('p_0');
    const snaps = [];
    for (const r of [2, 3]) {
      if (r > 2) h.toPrep(r); // 每回合 1 次洗切额度（J1）
      const before = [...ps.deck];
      assert.deepEqual(h.m.handle('p_0', { t: 'g.refresh' }), { ok: true }, `R${r} 洗切`);
      assert.deepEqual([...ps.deck].sort(), before.sort(), `R${r} 洗切只换顺序，不换张数`);
      snaps.push([...ps.deck]);
    }
    h.m.dispose();
    return snaps;
  };
  const a = runSeat(5);
  const b = runSeat(5);
  const c = runSeat(7);
  assert.deepEqual(a[0], b[0], '同 seed 的第一次洗切逐字节一致');
  assert.deepEqual(a[1], b[1], '同 seed 的第二次洗切逐字节一致（序号进 seed 派生）');
  assert.notDeepEqual(a[0], c[0], '异 seed 的洗切顺序不同');
});

test('M1b-fix D：确定性静态守卫 —— server/duelx/** 与 player/duel.js 的代码里零随机与时钟', () => {
  const files = [];
  const walk = (rel) => {
    for (const ent of readdirSync(join(ROOT, rel), { withFileTypes: true })) {
      const p = `${rel}/${ent.name}`;
      if (ent.isDirectory()) walk(p);
      else if (ent.name.endsWith('.js')) files.push(p);
    }
  };
  walk('server/duelx');
  walk('server/match/player/duel');
  files.push('server/match/player/duel.js');
  assert.ok(files.length >= 3, `should scan the play set's modules, got ${files.length}`);
  const banned = /(^|[^.\w])Math\s*\.\s*random\s*\(|\bDate\s*\.\s*now\s*\(|new\s+Date\s*\(|\bperformance\s*\.\s*now\s*\(|\bprocess\s*\.\s*hrtime\b/;
  for (const rel of files) {
    const code = stripComments(readFileSync(join(ROOT, rel), 'utf8'));
    assert.equal(banned.test(code), false, `${rel} must stay deterministic (random/clock API in code)`);
  }
});
