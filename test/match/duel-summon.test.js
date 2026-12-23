// test/match/duel-summon.test.js — 决斗模拟 M1c: 通常召唤额度、禁主动撤退与离场三途.
//
// Sources: handoff/ygo-mode/M1-PLAN.md §3 (the M1c row) and §8 L118, handoff/ygo-mode/gdd/deck-summon.md §3.1 (禁主动撤退),
// §3.2 (通常召唤 R≥1 每回合一次，J2 取消曲线上限), §3.3 (召唤物投影上限), §4.4 (苏生离场即除外、reviveCap) and §6.4 / K28
// (装备随属主离场也送墓).
//
// What this suite pins:
//   * A10 通常召唤额度: one per round, the next one answers RATE and writes NOTHING (E5: 失败不记账), and a
//         board→board move / swap / re-orient never spends one — every path through the real `g.move` intent;
//   * A11 无曲线上限、只有 deployCap 8 硬顶: R3 can hold 7 pieces (1+R would have stopped at 4) and the 8th answers
//         BOARD_FULL;
//   * A14 禁主动撤退, both roads closed: `board → hand` is BAD_TARGET, and dragging a hand card onto a tile held by an
//         operator (the swap that would bench it) is BAD_TILE — while a 召唤物 still returns to its stack;
//   * A25/A26 both directions: a duel room rejects voluntary sales and destruction; an official room pays,
//         stows the equipment back into the hand, still allows `board → hand`, has `ps.exile === null` and no `priv.duel`;
//   * 离场二途: `bounceHand` (装备回手 / 手牌满 → 连装备入墓，不进 temp) and `bounceDeck` (id 洗回牌库、份数回池、装备入墓);
//   * 苏生离场即除外: a `fromRevive` carrier goes to `ps.exile` by every exit (toGrave / bounceHand / bounceDeck),
//     never to the grave, the hand or the deck, with its 装备 in the grave and its copies back in the pool;
//   * 投影上限: `canSummonToken` / `canReviveChess` count the board every call (0/1/2 and 0/2/3);
//   * every step keeps `collectViolations(m)` at `[]`.
//
// Run: node --test test/match/duel-summon.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DUEL_DIFFICULTY } from '../../shared/duel-constants.js';
import { DUEL_RULES, normalSummonLimit } from '../../shared/duel-rules.js';
import { loadDuelx, resetDuelx } from '../../server/duelx/index.js';
import { buildDeckForSeat } from '../../server/duelx/deck.js';
import { collectViolations } from '../../server/match/invariants.js';
import { inField, parseKey, placeClass, tileKey } from '../../server/match/board.js';
import { DATA, give, giveItem, legalTileFor, makeMatch } from './harness.js';

resetDuelx();
const data = loadDuelx();

const FIELDS = Object.freeze(['yanShip', 'skillfulShip']);

/** The auto build of the reference fields — L1–L9 legal, so the match accepts it and nothing rerolls. */
function refDeck() {
  const built = buildDeckForSeat(99, [...FIELDS], data);
  assert.equal(built.ok, true, `the reference deck must be legal: ${built.code}`);
  return built.deck;
}

/** A solo duel room whose seat 0 hands over the reference deck. */
function duelMatch({ seed = 5, deck = null } = {}) {
  return makeMatch({
    seats: [{ seat: 0, playerId: 'p_0', name: 'P0', isBot: false, connected: true, deck: deck || refDeck(), deckFields: [...FIELDS] }],
    mode: 'solo', difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel', data, fake: true, seed,
  });
}

/** Give the hand and the temp window back to the pool (the harness has no "clear" helper). */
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

/** `n` distinct normal 干员 ids (one per base id, so none of them can merge). */
function chessIds(n) {
  const out = [];
  const seen = new Set();
  for (const id of Object.keys(data.chess).sort()) {
    if (out.length >= n) break;
    const rec = data.chess[id];
    if (!rec || rec.isGolden) continue;
    const base = rec.baseId || id;
    if (seen.has(base)) continue;
    seen.add(base);
    out.push(id);
  }
  assert.equal(out.length, n, `the duel pool holds ${n} distinct 干员`);
  return out;
}

/** Two 干员 of the same tile class (so a board→board swap is legal for both). */
function chessPairSameClass(ps) {
  const ids = chessIds(24);
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (placeClass(ps, data.chess[ids[i]]) === placeClass(ps, data.chess[ids[j]])) return [ids[i], ids[j]];
    }
  }
  assert.fail('the pool should hold two 干员 of one tile class');
}

/** Every 魔陷 id (never mergeable in a duel room). */
function spellIds(n) {
  return Object.keys(data.items).filter((id) => data.items[id].itemType === 'SPELL' || data.items[id].itemType === 'TRAP').sort().slice(0, n);
}

/** A normal 装备 id of the duel pool. */
function equipId() {
  const id = Object.keys(data.items).filter((x) => data.items[x].itemType === 'EQUIP' && data.items[x].isGolden !== true).sort()[0];
  assert.ok(id, 'the duel pool holds an 装备');
  return id;
}

/** Deploy a hand piece through the real `g.move` intent; returns the tile it took. */
function deploy(h, ps, piece) {
  const tile = legalTileFor(h.m, ps, piece.id);
  assert.ok(tile, `a legal tile for ${piece.id}`);
  const res = h.m.handle('p_0', { t: 'g.move', uid: piece.uid, to: { area: 'board', row: tile[0], col: tile[1] } });
  return { res, tile };
}

/** The first tile that is inside the field and empty. */
function freeTile(ps) {
  for (let r = 0; r < 20; r++) for (let c = 0; c < 20; c++) {
    if (!inField(r, c)) continue;
    if (!ps.board.has(tileKey(r, c))) return [r, c];
  }
  assert.fail('no free tile');
}

/** The official 1 阶 干员 ids, sorted (the official pool, not the duel one). */
function officialTier1() {
  return Object.values(DATA.chess).filter((c) => c.visible && !c.isGolden && c.tier === 1 && c.chessId).map((c) => c.chessId).sort();
}

// ---- the shared table stays one copy ---------------------------------------------------------------------------------

test('shared/duel-rules.js: normalSummonLimit 与 token/revive 上限出自同一张 K 表', () => {
  assert.equal(DUEL_RULES.tokenCap, 3);
  assert.equal(DUEL_RULES.reviveCap, 2);
  assert.equal(DUEL_RULES.reviveHpRatio, 0.5);
  assert.equal(normalSummonLimit(0), 0);
  assert.equal(normalSummonLimit(1), 1, 'R1 一次');
  for (let r = 2; r <= 15; r++) assert.equal(normalSummonLimit(r), 1, `R${r} 一次 (J2 取消曲线上限)`);
  // the player method delegates to the shared function (one copy, server + client)
  const h = duelMatch();
  h.start();
  const ps = h.ps('p_0');
  for (const r of [0, 1, 2, 9, 15]) assert.equal(ps.normalSummonLimit(r), normalSummonLimit(r), `delegates at R${r}`);
  h.m.dispose();
});

// ---- A10: 通常召唤额度 ---------------------------------------------------------------------------------------------

test('A10: R1 起每回合一次，超限 RATE 且不记账（真实 g.move）；board→board 移动 / 互换 / 转向不消耗', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const [idA, idB] = chessPairSameClass(ps);
  const idC = chessIds(6).find((x) => x !== idA && x !== idB);
  const a = give(h.m, ps, idA);
  const b = give(h.m, ps, idB);
  const c = give(h.m, ps, idC);
  assert.equal(ps.round.summons, 0, 'R1 进入整备时额度为 0');

  // E5: 非法格失败不记账
  const bad = h.m.handle('p_0', { t: 'g.move', uid: a.uid, to: { area: 'board', row: -1, col: -1 } });
  assert.equal(bad.error, 'BAD_TILE', '非法格');
  assert.equal(ps.round.summons, 0, '失败不记账');
  assert.equal(ps.find(a.uid).area, 'hand', '干员还在手牌');

  const first = deploy(h, ps, a);
  assert.deepEqual(first.res, { ok: true }, 'R1 第 1 次');
  assert.equal(ps.round.summons, 1);
  const hand = ps.hand.filter(Boolean).length;
  const tiles = ps.board.size;
  const third = deploy(h, ps, c);
  assert.equal(third.res.error, 'RATE', 'R1 只有一次');
  assert.equal(third.res.detail, '本回合通常召唤次数已用完');
  assert.equal(ps.round.summons, 1, '被拒的一次不记账');
  assert.equal(ps.hand.filter(Boolean).length, hand, '手牌不变');
  assert.equal(ps.board.size, tiles, '棋盘不变');
  assert.equal(ps.find(c.uid).area, 'hand', '干员留手');
  assert.deepEqual(collectViolations(h.m), []);

  // R2: 额度清零，只允许再一次
  h.toPrep(2);
  assert.equal(ps.round.summons, 0, '新回合清零');
  const r2first = deploy(h, ps, b);
  assert.deepEqual(r2first.res, { ok: true });
  assert.equal(ps.round.summons, 1);
  const idD = chessIds(6).find((x) => ![idA, idB, idC].includes(x));
  const d = give(h.m, ps, idD);
  assert.equal(deploy(h, ps, d).res.error, 'RATE', 'R2 只有一次');

  // board → board: 移动 / 互换 / 转向都不消耗召唤额度
  const spend = ps.round.summons;
  const emptyTile = legalTileFor(h.m, ps, a.id);
  assert.ok(emptyTile, 'an empty legal tile for the move');
  const move = h.m.handle('p_0', { t: 'g.move', uid: a.uid, to: { area: 'board', row: emptyTile[0], col: emptyTile[1] } });
  assert.deepEqual(move, { ok: true }, '场上移动到空格');
  assert.equal(ps.round.summons, spend, '移动不消耗');
  const [ar, ac] = parseKey(ps.find(a.uid).key);
  const turn = h.m.handle('p_0', { t: 'g.move', uid: a.uid, to: { area: 'board', row: ar, col: ac }, dir: 'DOWN' });
  assert.deepEqual(turn, { ok: true }, '同格转向');
  assert.equal(ps.round.summons, spend, '转向不消耗');
  const [br, bc] = parseKey(ps.find(b.uid).key);
  const swap = h.m.handle('p_0', { t: 'g.move', uid: a.uid, to: { area: 'board', row: br, col: bc } });
  assert.deepEqual(swap, { ok: true }, '与场上另一名干员互换（同类格）');
  assert.equal(ps.round.summons, spend, '互换不消耗');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- A11: 无曲线上限，只有 deployCap 8 -----------------------------------------------------------------------------

test('A11: R3 没有 1+R 曲线上限，铺到 8 名才 BOARD_FULL；通常召唤额度仍是 1', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(3);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const ids = chessIds(9);
  const used = new Set();
  // 效果铺场用 countSummon: false —— 与 M1d 的卡效果同一条路径
  for (let i = 0; i < 8; i++) {
    const piece = give(h.m, ps, ids[i]);
    const tile = legalTileFor(h.m, ps, ids[i]);
    assert.ok(tile, `a legal tile for #${i + 1}`);
    used.add(tileKey(tile[0], tile[1]));
    const res = ps._moveChessToBoard(ps.find(piece.uid), tile[0], tile[1], 'RIGHT', { countSummon: false });
    assert.deepEqual(res, { ok: true }, `第 ${i + 1} 名铺场`);
  }
  assert.equal(ps.deployCount, 8, 'R3 站住 8 名（1+R 曲线只到 4，说明没有曲线上限）');
  assert.equal(ps.round.summons, 0, '效果铺场不消耗通常召唤额度');

  const ninth = give(h.m, ps, ids[8]);
  const tile = legalTileFor(h.m, ps, ids[8]);
  assert.ok(tile, 'a legal (empty) tile is still there');
  const res = ps._moveChessToBoard(ps.find(ninth.uid), tile[0], tile[1], 'RIGHT', { countSummon: false });
  assert.equal(res.error, 'BOARD_FULL', 'deployCap 8 是唯一的硬顶');
  assert.equal(ps.deployCount, 8, '第 9 名没上场');
  assert.equal(ps.normalSummonLimit(3), 1, '曲线上限取消 ≠ 额度取消');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- A14: 禁主动撤退（两条路都封死） ---------------------------------------------------------------------------------

test('DUEL 主动退场只限场上干员，每回合一次，不返资金或通常召唤', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const [idA, idB] = chessPairSameClass(ps);
  const a = give(h.m, ps, idA);
  const b = give(h.m, ps, idB);
  const retire = (uid) => h.m.handle('p_0', { t: 'g.activate', uid, effectId: 'duelx.retire' });
  assert.equal(retire(a.uid).error, 'BAD_TARGET');
  assert.equal(deploy(h, ps, a).res.ok, true);
  h.toPrep(2);
  assert.equal(deploy(h, ps, b).res.ok, true);
  const funds = ps.funds;
  assert.equal(ps.privateView().duel.canRetire, true);
  assert.equal(retire(a.uid).ok, true);
  assert.equal(ps.funds, funds);
  assert.equal(ps.round.summons, 1);
  assert.equal(ps.privateView().duel.canRetire, false);
  assert.equal(ps.graveEntries().find((e) => e.uid === a.uid).reason, 'retire');
  assert.ok(!ps.find(a.uid));
  assert.equal(retire(b.uid).error, 'RATE');
  assert.equal(ps.find(b.uid).area, 'board');
  assert.deepEqual(collectViolations(h.m), []);
  h.toPrep(3);
  assert.equal(ps.privateView().duel.canRetire, true);
  assert.equal(retire(b.uid).ok, true);
  assert.deepEqual(collectViolations(h.m), []);
});

test('A14: board→hand 拒、手牌换下场上干员拒；召唤物退回堆叠仍允许', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const [idA, idB] = chessPairSameClass(ps);
  const a = give(h.m, ps, idA);
  const placed = deploy(h, ps, a);
  assert.deepEqual(placed.res, { ok: true });
  assert.equal(ps.find(a.uid).area, 'board');

  const back = h.m.handle('p_0', { t: 'g.move', uid: a.uid, to: { area: 'hand', idx: 0 } });
  assert.equal(back.error, 'BAD_TARGET', '禁止主动撤退');
  assert.equal(back.detail, '决斗模拟禁止主动撤下干员');
  assert.equal(ps.find(a.uid).area, 'board', '干员留在场上');
  assert.equal(ps.round.summons, 1, '被拒的撤退不动额度');

  // hand → 已有干员格 = 把场上干员换回整备区（绕过禁撤退），拒
  const b = give(h.m, ps, idB);
  const swap = h.m.handle('p_0', { t: 'g.move', uid: b.uid, to: { area: 'board', row: placed.tile[0], col: placed.tile[1] } });
  assert.equal(swap.error, 'BAD_TILE', '不许换下场上干员');
  assert.equal(swap.detail, '决斗模拟禁止换下场上干员');
  assert.equal(ps.find(a.uid).area, 'board');
  assert.equal(ps.find(b.uid).area, 'hand');
  assert.equal(ps.round.summons, 1, '被拒的换人不消耗召唤额度');

  // 召唤物：board → hand 退回堆叠仍允许（它在 L354 单独处理，不走干员那支）
  const tokenId = data.tokens[Object.keys(data.tokens).sort()[0]].tokenId;
  const tok = ps.newPiece('token', tokenId, { count: 1, ownerUid: a.uid });
  const [tr, tc] = freeTile(ps);
  ps.board.set(tileKey(tr, tc), tok);
  ps.recompute();
  const free = ps.hand.findIndex((x) => x == null);
  assert.ok(free >= 0, 'a free hand slot');
  const ret = h.m.handle('p_0', { t: 'g.move', uid: tok.uid, to: { area: 'hand', idx: free } });
  assert.deepEqual(ret, { ok: true }, '召唤物可以退回堆叠');
  assert.equal(ps.find(tok.uid).area, 'hand', '召唤物回到手牌');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- A25/A26: 卖出与撤退，双向门控 -----------------------------------------------------------------------------------

test('A25/A26 双向：决斗房拒绝卖出和销毁，效果送墓仍处理装备；官方房 +1 资金、装备回整备区、仍可撤退', () => {
  // ---- 决斗房 ----
  {
    const h = duelMatch();
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    emptyHand(ps);
    const [id] = chessIds(1);
    const piece = give(h.m, ps, id);
    const item = giveItem(h.m, ps, equipId());
    const spell = giveItem(h.m, ps, spellIds(1)[0]);
    for (const p of [item, spell]) {
      assert.equal(h.m.handle('p_0', { t: 'g.destroy', uid: p.uid }).error, 'BAD_TARGET');
      assert.equal(ps.find(p.uid).piece, p);
    }
    assert.deepEqual(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: piece.uid }), { ok: true }, '装备挂到手牌干员');
    assert.deepEqual(deploy(h, ps, piece).res, { ok: true });
    const funds = ps.funds;
    const sells = ps.round.sells;
    assert.equal(h.m.handle('p_0', { t: 'g.sell', uid: piece.uid }).error, 'BAD_TARGET');
    assert.equal(ps.round.sells, sells);
    assert.equal(ps.funds, funds);
    assert.equal(ps.find(piece.uid).area, 'board');
    assert.equal(piece.items[0], item);
    assert.equal(ps.graveEntries().length, 0);
    ps._detach(ps.find(piece.uid));
    ps.toGrave(piece, 'effect');
    ps.recompute();
    const rows = ps.graveEntries();
    assert.equal(rows.length, 2, '干员 + 装备各一条墓地记录');
    // 装备先送墓、干员本体随后（toGrave 的顺序：removeTokensOf → equipToGrave → returnCopies → 本体记录）
    assert.deepEqual(rows.map((r) => [r.id, r.kind, r.reason]), [[item.id, 'item', 'effect'], [id, 'chess', 'effect']]);
    assert.equal(rows.filter((r) => r.kind === 'chess').length, 1);
    assert.equal(ps.find(piece.uid), null, '干员离场');
    assert.deepEqual(ps.hand.filter(Boolean), [spell], '只有原先手中的魔法陷阱');
    assert.deepEqual(collectViolations(h.m), []);
    h.invariants();
    h.m.dispose();
  }
  // ---- 官方房 ----
  {
    const h = makeMatch({ fake: true, seed: 5 });
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    assert.equal(ps.exile, null, '官方房没有除外区');
    assert.equal(Object.hasOwn(ps.privateView(), 'duel'), false, '官方房 priv 不出现 duel');
    const tier1 = officialTier1();
    const id = tier1[0];
    assert.ok(id, 'a 1 阶 official 干员');
    const piece = give(h.m, ps, id);
    const equipRec = Object.keys(DATA.items).find((x) => DATA.items[x].itemType === 'EQUIP' && DATA.items[x].isGolden !== true);
    const item = giveItem(h.m, ps, equipRec);
    assert.deepEqual(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: piece.uid }), { ok: true });
    assert.deepEqual(deploy(h, ps, piece).res, { ok: true });
    const funds = ps.funds;
    assert.deepEqual(h.m.handle('p_0', { t: 'g.sell', uid: piece.uid }), { ok: true });
    assert.equal(ps.funds, funds + 1, '官方房卖出 +1 资金');
    assert.equal(ps.find(item.uid).area, 'hand', '装备 stow 回整备区');
    assert.equal(ps.exile, null, '官方房仍没有除外区');
    // 官方房的 board → hand 撤退照旧
    const other = give(h.m, ps, tier1[1]);
    assert.deepEqual(deploy(h, ps, other).res, { ok: true });
    const idx = ps.hand.findIndex((x) => x == null);
    assert.deepEqual(h.m.handle('p_0', { t: 'g.move', uid: other.uid, to: { area: 'hand', idx } }), { ok: true }, '官方房可主动撤退');
    assert.equal(ps.find(other.uid).area, 'hand');
    h.invariants();
    h.m.dispose();
  }
});

// ---- 离场二途 ------------------------------------------------------------------------------------------------------

test('离场二途 ①: bounceHand 连装备回手；手牌满则连装备入墓（不进 temp，J5）', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const [id] = chessIds(1);
  const piece = give(h.m, ps, id);
  const item = giveItem(h.m, ps, equipId());
  assert.deepEqual(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: piece.uid }), { ok: true });
  assert.deepEqual(deploy(h, ps, piece).res, { ok: true });

  assert.deepEqual(ps.bounceHand(piece.uid), { ok: true });
  assert.equal(ps.find(piece.uid).area, 'hand', '回到手牌');
  const itemLoc = ps.find(item.uid);
  assert.equal(itemLoc.area, 'equipped', '装备随干员一起回手');
  assert.equal(itemLoc.holder.uid, piece.uid);
  assert.equal(ps.graveEntries().length, 0, '没有送墓');
  assert.equal(ps.temp.filter(Boolean).length, 0);
  h.invariants();

  // 新回合恢复一次通召。
  h.toPrep(2);
  assert.deepEqual(deploy(h, ps, piece).res, { ok: true });
  // 手牌填满到 10（干员的装备已随之离场，整备区此时为空）
  const held = ps.hand.filter(Boolean).length;
  for (const spell of spellIds(DUEL_RULES.handLimit - held)) giveItem(h.m, ps, spell);
  assert.equal(ps.hand.filter(Boolean).length, DUEL_RULES.handLimit, '手牌满');
  const leftBefore = ps.poolOf(data.chess[id].baseId || id).left(data.chess[id].baseId || id);

  assert.deepEqual(ps.bounceHand(piece.uid), { ok: true });
  const rows = ps.graveEntries();
  assert.equal(rows.length, 2, '干员 + 装备一起入墓');
  assert.deepEqual(rows.filter((r) => r.kind === 'chess').map((r) => [r.id, r.reason]), [[id, 'bounceOverflow']]);
  assert.equal(ps.temp.filter(Boolean).length, 0, '不溢出到临时整备区 (J5)');
  assert.equal(ps.hand.filter(Boolean).length, DUEL_RULES.handLimit, '手牌还是满的 10 张');
  assert.equal(ps.poolOf(data.chess[id].baseId || id).left(data.chess[id].baseId || id), leftBefore + 1, '份数回池 (K1)');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

test('离场二途 ②: bounceDeck 把 id 洗回牌库、份数回池、随身装备入墓', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const [id] = chessIds(1);
  const piece = give(h.m, ps, id);
  const item = giveItem(h.m, ps, equipId());
  assert.deepEqual(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: piece.uid }), { ok: true });
  assert.deepEqual(deploy(h, ps, piece).res, { ok: true });

  const base = data.chess[id].baseId || id;
  const sizeBefore = ps.deckSize();
  const leftBefore = ps.poolOf(base).left(base);
  const seqBefore = Number.isFinite(ps.deckSeq) ? ps.deckSeq : 0;

  assert.deepEqual(ps.bounceDeck(piece.uid), { ok: true });
  assert.equal(ps.find(piece.uid), null, '干员离场');
  assert.equal(ps.deckSize(), sizeBefore + 1, 'id 回到牌库');
  assert.ok(ps.deck.includes(id), '正是这张牌');
  assert.equal(ps.poolOf(base).left(base), leftBefore + 1, '份数回池 (K1)');
  assert.equal(ps.deckSeq, seqBefore + 1, '洗匀走自己的 stream 序号');
  const rows = ps.graveEntries();
  assert.equal(rows.length, 1, '只有装备入墓');
  assert.deepEqual([rows[0].id, rows[0].kind, rows[0].reason], [item.id, 'item', 'bounceDeck']);
  assert.equal(ps.temp.filter(Boolean).length, 0);
  assert.deepEqual(collectViolations(h.m), []);
  h.invariants();

  // 手牌里的干员同样可以弹回牌库
  const [id2] = chessIds(2).slice(1);
  const hand = give(h.m, ps, id2);
  const size2 = ps.deckSize();
  assert.deepEqual(ps.bounceDeck(hand.uid), { ok: true });
  assert.equal(ps.deckSize(), size2 + 1);
  assert.ok(ps.deck.includes(id2));
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- 苏生离场即除外 + 投影上限 --------------------------------------------------------------------------------------

test('苏生离场即除外：toGrave / bounceHand / bounceDeck 三条路本体进 exile，装备进墓、份数回池', () => {
  const paths = [
    { name: 'toGrave', run: (ps, p) => { ps._detach(ps.find(p.uid)); ps.toGrave(p, 'effect'); ps.recompute(); return { ok: true }; } },
    { name: 'bounceHand', run: (ps, p) => ps.bounceHand(p.uid) },
    { name: 'bounceDeck', run: (ps, p) => ps.bounceDeck(p.uid) },
  ];
  for (const path of paths) {
    const h = duelMatch();
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    emptyHand(ps);
    const [id] = chessIds(1);
    const piece = give(h.m, ps, id);
    const item = giveItem(h.m, ps, equipId());
    assert.deepEqual(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: piece.uid }), { ok: true });
    assert.deepEqual(deploy(h, ps, piece).res, { ok: true });
    piece.fromRevive = true; // 苏生体（M1d 的 revive op 会这么标记）
    const base = data.chess[id].baseId || id;
    const leftBefore = ps.poolOf(base).left(base);
    const deckBefore = ps.deckSize();

    assert.deepEqual(path.run(ps, piece), { ok: true }, `${path.name} 走通`);
    const exile = ps.exileEntries();
    assert.equal(exile.length, 1, `${path.name}: 本体进除外区`);
    assert.equal(exile[0].id, id, `${path.name}: 除外的是本体`);
    assert.equal(exile[0].kind, 'chess');
    assert.equal(exile[0].tier, data.chess[id].tier);
    assert.equal(ps.graveEntries().filter((r) => r.kind === 'chess').length, 0, `${path.name}: 本体不进墓地`);
    assert.equal(ps.graveEntries().filter((r) => r.kind === 'item').length, 1, `${path.name}: 装备照常进墓`);
    assert.equal(ps.hand.filter((p) => p && p.id === id).length, 0, `${path.name}: 没有回手`);
    assert.equal(ps.find(piece.uid), null, `${path.name}: 干员不在任何容器里`);
    assert.equal(ps.deckSize(), deckBefore, `${path.name}: 除外体不回牌库（bounceDeck 也一样）`);
    assert.equal(ps.poolOf(base).left(base), leftBefore + 1, `${path.name}: 份数回池 (K1)`);
    assert.deepEqual(collectViolations(h.m), [], `${path.name}: 不变量`);
    h.m.dispose();
  }
});

test('投影上限：canSummonToken 0/2/3 → true/true/false；canReviveChess 0/1/2 → true/true/false（每次现扫棋盘）', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const tokenId = data.tokens[Object.keys(data.tokens).sort()[0]].tokenId;
  const [id] = chessIds(1);
  const owner = give(h.m, ps, id);
  assert.deepEqual(deploy(h, ps, owner).res, { ok: true });

  assert.equal(ps.boardTokenCount(), 0);
  assert.equal(ps.canSummonToken(), true, '0 个投影');
  const put = () => {
    const [r, c] = freeTile(ps);
    const tok = ps.newPiece('token', tokenId, { count: 1, ownerUid: owner.uid });
    ps.board.set(tileKey(r, c), tok);
    return tok;
  };
  const t1 = put();
  const t2 = put();
  assert.equal(ps.boardTokenCount(), 2);
  assert.equal(ps.canSummonToken(), true, '2 个投影仍可召唤');
  const t3 = put();
  assert.equal(ps.boardTokenCount(), 3);
  assert.equal(ps.canSummonToken(), false, '3 个投影到顶');
  const tokens = new Set([t1.uid, t2.uid, t3.uid]);
  for (const [k, p] of [...ps.board]) if (tokens.has(p.uid)) ps.board.delete(k);
  assert.equal(ps.boardTokenCount(), 0, '投影检查跟着棋盘走');

  // 苏生投影：0 → 1 → 2
  assert.equal(ps.boardReviveCount(), 0);
  assert.equal(ps.canReviveChess(), true, '0 个苏生体');
  const rev1 = give(h.m, ps, chessIds(2)[1]);
  const [r1, c1] = freeTile(ps);
  ps.board.set(tileKey(r1, c1), rev1);
  rev1.fromRevive = true;
  assert.equal(ps.boardReviveCount(), 1);
  assert.equal(ps.canReviveChess(), true, '1 个苏生体');
  const rev2 = give(h.m, ps, chessIds(3)[2]);
  const [r2, c2] = freeTile(ps);
  ps.board.set(tileKey(r2, c2), rev2);
  rev2.fromRevive = true;
  assert.equal(ps.boardReviveCount(), 2);
  assert.equal(ps.canReviveChess(), false, '2 个苏生体到顶');
  // 官方房没有苏生
  const off = makeMatch({ fake: true, seed: 5 });
  off.start();
  const ops = off.ps('p_0');
  assert.equal(ops.canReviveChess(), false);
  assert.equal(ops.canSummonToken(), true, '官方房不设召唤物投影上限');
  h.m.dispose();
  off.m.dispose();
});

// ---- M2-Archetypes：额外召唤与冻结免召 ---------------------------------------------------------------------------

test('M2-Archetypes：extraSummon 抬高额度（判定与视图同源），duelFreeDeploy 免召一次后标记销毁', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const ids = chessIds(5);
  assert.equal(ps.effectiveSummonLimit(1), 1, 'R1 基线一次');
  assert.equal(ps._duelApplyOp({ op: { kind: 'extraSummon', n: 1 } }, { id: 'duelx:staple_3' }, null), true);
  assert.equal(ps.effectiveSummonLimit(1), 2, 'extraSummon 生效');
  assert.equal(ps.privateView().duel.summon.limit, 2, '视图与判定同源');

  for (let i = 0; i < 2; i++) assert.deepEqual(deploy(h, ps, give(h.m, ps, ids[i])).res, { ok: true }, `第 ${i + 1} 次`);
  assert.equal(ps.round.summons, 2);
  const third = give(h.m, ps, ids[2]);
  assert.equal(deploy(h, ps, third).res.error, 'RATE', '额度用尽');

  // 冻结免召：不受额度约束，且标记用后销毁
  const free = give(h.m, ps, ids[4]);
  free.duelFreeDeploy = true;
  assert.deepEqual(deploy(h, ps, free).res, { ok: true }, '免召落场');
  assert.equal(ps.round.summons, 2, '免召不记账');
  assert.equal(free.duelFreeDeploy, undefined, 'the mark is consumed');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});
