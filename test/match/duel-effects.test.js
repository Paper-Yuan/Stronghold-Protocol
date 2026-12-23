// test/match/duel-effects.test.js — 决斗模拟 M1d-B: the five-tuple interpreter, `g.activate`, and every 运营 op.
//
// Sources: handoff/ygo-mode/PLAN-OVERLAY.md §16.4 (activation order: cost only after every refusal), §16.1 (the five-tuple),
// handoff/ygo-mode/M1-PLAN.md §6 (「额度按 (cardUid, turn|game)」) and server/duelx/effects.js (the authored tuples).
//
// What this suite pins:
//   * 单卡实例 limit: two copies of ONE card keep separate budgets (the M1d-A `useKey` defect), and a spent-out tuple
//     answers RATE without charging;
//   * a DUEL sale is refused before onSold, but an official sale still pays normally;
//   * `offers` non-empty blocks `search` BEFORE anything is paid (PLAN §16.4);
//   * 检索 closed loop: yan + funds → a `duelx:search` all-matches offer; taking it moves the card out of the deck and the
//     pool, and the deck is reshuffled with the seat's own stream;
//   * A12: `deploySelf` + `summon` (+ the 投影 cap of 3, refused without charging);
//   * A13: `revive` marks the grave row, flags `fromRevive`, and a revived body leaves to `exile` on its next exit;
//   * a 魔陷 leaves the hand for the grave only when it really resolves;
//   * K5 both ways: an official room refuses `g.activate`, and the process-wide registry holds no play-set key.
//
// Run: node --test test/match/duel-effects.test.js

import { test } from 'node:test';
import { spellFixture } from '../helpers/duelSpells.js';
import { operatorFixture } from '../helpers/duelOperators.js';
import assert from 'node:assert/strict';

import { DUEL_DIFFICULTY } from '../../shared/duel-constants.js';
import { validateC2S } from '../../shared/protocol.js';
import { loadDuelx, resetDuelx, duelRegistryFor } from '../../server/duelx/index.js';
import { buildDeckForSeat } from '../../server/duelx/deck.js';
import { validateDuelEffect } from '../../server/duelx/effects.js';
import { registerDuelMeta } from '../../server/duelx/meta.js';
import { DUEL_GRAVE_REASONS } from '../../shared/duel-rules.js';
import { collectViolations } from '../../server/match/invariants.js';
import { getDefaultRegistry } from '../../server/match/effectsMeta.js';
import { chessOfTier, give, giveItem, legalTileFor, makeMatch } from './harness.js';

resetDuelx();
const liveData = loadDuelx();
const data = { ...liveData, items: spellFixture(liveData.items) };
const fixtureChess = operatorFixture(data.chess);

const FIELDS = Object.freeze(['yanShip', 'skillfulShip']);
const ROOM = Object.freeze({ difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel' });

/** The auto build of the reference fields — L1–L9 legal. */
function refDeck() {
  const built = buildDeckForSeat(99, [...FIELDS], data);
  assert.equal(built.ok, true, `reference deck: ${built.code}`);
  return built.deck;
}

/** A solo duel room playing the play set's OWN registry (the K5 gate needs it). */
function duelMatch({ seed = 5, fake = true, registry = true, chess = data.chess, items = data.items } = {}) {
  const reg = registry ? duelRegistryFor(ROOM) : null;
  if (reg && items !== liveData.items) registerDuelMeta(reg, { chess: {}, items });
  if (reg && chess === fixtureChess) registerDuelMeta(reg, { chess, items: {} });
  return makeMatch({
    seats: [{ seat: 0, playerId: 'p_0', name: 'P0', isBot: false, connected: true, deck: refDeck(), deckFields: [...FIELDS] }],
    mode: 'solo', difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel', data: { ...liveData, chess, items }, fake, seed,
    ...(reg ? { registry: reg } : {}),
  });
}

// Only tests of the old operator rules request an isolated copy with those rules.
const operatorMatch = (options) => duelMatch({ ...options, chess: fixtureChess });

/** Return the hand and the temp window to the pool. */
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

/** The 魔陷 id of one deck field and class (`search` / `revive` / `bounce` / `buff` / `trap`). */
function spellOf(field, cardClass) {
  const id = Object.keys(data.items).sort().find((x) => data.items[x].field === field && data.items[x].cardClass === cardClass);
  assert.ok(id, `the roster holds a ${cardClass} card for ${field}`);
  return id;
}

/** Deploy a hand piece through the real `g.move` intent. */
function deploy(h, ps, piece) {
  const tile = legalTileFor(h.m, ps, piece.id);
  assert.ok(tile, `a legal tile for ${piece.id}`);
  const res = h.m.handle('p_0', { t: 'g.move', uid: piece.uid, to: { area: 'board', row: tile[0], col: tile[1] } });
  assert.deepEqual(res, { ok: true }, `deploy ${piece.id}`);
  return tile;
}

function grantExtra(ps) {
  assert.ok(ps._duelApplyOp({ op: { kind: 'grantExtraNormal', n: 1 } }, { id: 'duelx:staple_3' }, null));
}

/** The first empty tile a probe piece may legally stand on. */
function legalTile(ps, probe) {
  for (let r = 0; r < 20; r++) for (let c = 0; c < 20; c++) {
    if (ps.board.has(`${r},${c}`)) continue;
    if (ps._legal(probe, r, c)) return [r, c];
  }
  assert.fail('no legal tile for the probe');
}

/** `g.activate` through the real intent router. */
function activate(h, piece, effectId, extra = {}) {
  return h.m.handle('p_0', { t: 'g.activate', uid: piece.uid, effectId, ...extra });
}

/** The tuple a piece carries, by op kind (so the tests never hard-code an id twice). */
function tupleOf(chessId, opKind) {
  const ef = (fixtureChess[chessId].effects || []).find((x) => x.op.kind === opKind);
  assert.ok(ef, `${chessId} carries a ${opKind} tuple`);
  return ef;
}

const GOLD = 'p3:char_1027_greyy2';
const SUNBR = 'p2:char_196_sunbr';
const TEXAS = 'p2:char_102_texas';
const SIEGE = 'p3:char_1019_siege2';
const GVIAL = 'p2:char_1026_gvial2';
const ANGEL = 'p2:char_103_angel';
const SWIRE = 'p2:char_1033_swire2';

// ---- the wire ---------------------------------------------------------------------------------------------------

test('protocol: g.activate is in the catalogue (ADD-only) and its fields validate', () => {
  assert.equal(validateC2S({ t: 'g.activate', uid: 3, effectId: 'duelx.op_char_103_angel_lucky' }), null);
  assert.equal(validateC2S({ t: 'g.activate', uid: 3, effectId: 'duelx.x', discardUids: [4, 5], row: 4, col: 6, dir: 'UP' }), null);
  assert.equal(typeof validateC2S({ t: 'g.activate', uid: 0, effectId: 'duelx.x' }), 'string', 'uid 0 is not a uid');
  assert.equal(typeof validateC2S({ t: 'g.activate', uid: 3 }), 'string', 'effectId is required');
  assert.equal(typeof validateC2S({ t: 'g.activate', uid: 3, effectId: 'bad effect id' }), 'string', 'effectId is an id');
  assert.equal(typeof validateC2S({ t: 'g.activate', uid: 3, effectId: 'duelx.x', discardUids: [1, 2, 3, 4, 5] }), 'string', 'at most 4 discards');
  assert.equal(typeof validateC2S({ t: 'g.activate', uid: 3, effectId: 'duelx.x', row: 20 }), 'string', 'row is inside the grid');
});

// ---- 单卡实例 limit ----------------------------------------------------------------------------------------------

test('单卡实例 limit：两张同名干员各自记账（+1 各一次），同卡第二次 onActivate RATE 且不扣费', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const a = give(h.m, ps, GOLD);
  const b = give(h.m, ps, GOLD);
  assert.notEqual(a.uid, b.uid, 'two copies, two uids');
  deploy(h, ps, a);
  grantExtra(ps);
  deploy(h, ps, b);
  const ef = tupleOf(GOLD, 'funds');
  assert.equal(ps.round.duelUsed[`${a.uid}:${ef.id}`] ?? 0, 0);

  const before = ps.funds;
  h.toPrep(2); // income +1, then each greyy2's onRoundStart +1
  assert.equal(ps.funds, before + 1 + 2, 'two copies pay twice, independently');
  assert.equal(ps._duelUsed(a, ef), 1, 'copy A booked its own use');
  assert.equal(ps._duelUsed(b, ef), 1, 'copy B booked its own use');
  assert.deepEqual(collectViolations(h.m), []);

  // a spent-out onActivate answers RATE without charging
  const ang = give(h.m, ps, ANGEL);
  deploy(h, ps, ang);
  const draw = tupleOf(ANGEL, 'draw');
  const funds = ps.funds;
  assert.deepEqual(activate(h, ang, draw.id), { ok: true });
  assert.equal(ps.funds, funds - 1, 'cost.funds 1');
  const again = activate(h, ang, draw.id);
  assert.equal(again.error, 'RATE');
  assert.equal(again.detail, '本回合已发动');
  assert.equal(ps.funds, funds - 1, 'a refused activation pays nothing');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- onSold -----------------------------------------------------------------------------------------------------

test('禁止主动卖出触发 onSold 加钱或抽卡，官方房仍能正常卖出', () => {
  {
    const h = operatorMatch();
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    emptyHand(ps);
    const sun = give(h.m, ps, SUNBR);
    deploy(h, ps, sun);
    const funds = ps.funds;
    assert.equal(h.m.handle('p_0', { t: 'g.sell', uid: sun.uid }).error, 'BAD_TARGET');
    assert.equal(ps.funds, funds);
    assert.equal(ps.graveEntries().length, 0);
    assert.equal(ps.find(sun.uid).piece, sun);

    const tex = give(h.m, ps, TEXAS);
    grantExtra(ps);
    deploy(h, ps, tex);
    const hand = ps.hand.filter(Boolean).length;
    assert.equal(h.m.handle('p_0', { t: 'g.sell', uid: tex.uid }).error, 'BAD_TARGET');
    assert.equal(ps.hand.filter(Boolean).length, hand, '未触发抽牌');
    assert.deepEqual(collectViolations(h.m), []);
    h.invariants();
    h.m.dispose();
  }
  {
    // official room: the sale pays +1 and no play-set tuple runs (no duel registry, no `effects`)
    const h = makeMatch({ fake: true, seed: 5 });
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    const id = Object.values(h.m.data.chess).filter((c) => c.visible && !c.isGolden && c.tier === 1).map((c) => c.chessId).sort()[0];
    const piece = give(h.m, ps, id);
    deploy(h, ps, piece);
    const funds = ps.funds;
    assert.deepEqual(h.m.handle('p_0', { t: 'g.sell', uid: piece.uid }), { ok: true });
    assert.equal(ps.funds, funds + 1, 'the official sale still pays 1');
    h.m.dispose();
  }
});

// ---- offers 前置 + search 闭环 ------------------------------------------------------------------------------------

test('offers 前置：有待选奖励时 search 直接拒、不扣费不耗炎；领完可发动，领走那张牌离开牌库与池', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  const sw = give(h.m, ps, SWIRE);
  deploy(h, ps, sw);
  ps.addDuelCounter('yan', 2);
  const search = tupleOf(SWIRE, 'search');
  // the deck surely holds a yanShip card for the search to find
  ps.deck.unshift('p1:char_017_huang');
  // an unrelated pending offer blocks the activation
  ps.offers.push({ tier: 1, source: 'duelx:search', slots: [{ kind: 'chess', id: 'p1:char_017_huang', price: 0, sold: false }], due: ps.prepsEnded });
  const funds = ps.funds;
  const hand = ps.hand.filter(Boolean).length;
  const deckSize = ps.deckSize();
  const blocked = activate(h, sw, search.id);
  assert.equal(blocked.error, 'BAD_TARGET');
  assert.equal(blocked.detail, '已有待选奖励');
  assert.equal(ps.funds, funds, 'no funds taken');
  assert.equal(ps.hand.filter(Boolean).length, hand, 'no discard');
  assert.equal(ps.duelCounter('yan'), 2);
  assert.equal(ps.deckSize(), deckSize, 'nothing left the deck');

  // once the queue is empty the same activation resolves
  ps.offers.length = 0;
  assert.deepEqual(activate(h, sw, search.id), { ok: true });
  assert.equal(ps.funds, funds - 1, 'cost.funds 1');
  assert.equal(ps.duelCounter('yan'), 0);
  assert.equal(ps.deckSize(), deckSize, 'the search itself does not shrink the deck (K1)');
  const offer = ps.offers[0];
  assert.equal(offer.source, 'duelx:search');
  assert.equal(offer.duelxField, 'yanShip');
  const matches = ps.deck.filter((id) => (data.chess[id] ?? data.items[id]).bonds?.includes('yanShip'));
  assert.equal(offer.slots.length, Math.min(6, new Set(matches).size));
  assert.equal(new Set(offer.slots.map((s) => s.id)).size, offer.slots.length);
  assert.ok(offer.slots.every((s) => matches.includes(s.id)));
  for (const slot of offer.slots) assert.ok(slot.kind === 'chess' || slot.kind === 'item');
  assert.deepEqual(collectViolations(h.m), []);

  // take one: it leaves the deck AND the pool, and the rest is reshuffled
  const pick = offer.slots[0].id;
  const base = data.chess[pick] ? (data.chess[pick].baseId || pick) : null;
  const leftBefore = base ? ps.poolOf(base).left(base) : null;
  const deckBefore = ps.deckSize();
  const handBefore = ps.hand.filter(Boolean).length;
  const seqBefore = Number.isFinite(ps.deckSeq) ? ps.deckSeq : 0;
  assert.deepEqual(h.m.handle('p_0', { t: 'g.reward', idx: 0 }), { ok: true });
  assert.equal(ps.hand.filter(Boolean).length, handBefore + 1, 'the picked card is in hand');
  assert.equal(ps.deckSize(), deckBefore - 1, 'taking it removes that copy from the deck');
  if (base) assert.equal(ps.poolOf(base).left(base), leftBefore - 1, 'the pool hands over one copy');
  assert.equal(ps.deckSeq, seqBefore + 1, 'the remainder was reshuffled on its own stream');
  assert.deepEqual(collectViolations(h.m), []);
  h.invariants();
  h.m.dispose();
});

// ---- A12 deploySelf / summon ------------------------------------------------------------------------------------

test('A12：deploySelf 不吃通常召唤额度；summon 生成属主正确的召唤物，投影满 3 时拒绝且不扣费', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });

  // Spend the single base summon.
  const a = give(h.m, ps, GOLD);
  deploy(h, ps, a);
  assert.equal(ps.round.summons, 1, 'base summon used');

  // deploySelf still lands (countSummon: false)
  const sun = give(h.m, ps, SUNBR);
  const hold = tupleOf(SUNBR, 'deploySelf');
  const tile = legalTileFor(h.m, ps, SUNBR);
  assert.ok(tile);
  assert.deepEqual(activate(h, sun, hold.id, { row: tile[0], col: tile[1] }), { ok: true });
  assert.equal(ps.round.summons, 1, 'deploySelf does not spend a normal summon');
  assert.equal(ps.find(sun.uid).area, 'board');
  assert.deepEqual(collectViolations(h.m), []);

  // summon: a token owned by the activating operator
  const s1 = give(h.m, ps, SIEGE);
  const s1tile = legalTileFor(h.m, ps, SIEGE);
  assert.deepEqual(ps._moveChessToBoard(ps.find(s1.uid), s1tile[0], s1tile[1], 'RIGHT', { countSummon: false }), { ok: true });
  const lion = tupleOf(SIEGE, 'summon');
  const tokenTile = legalTile(ps, { kind: 'token', id: lion.op.tokenId, ownerUid: s1.uid, count: 1 });
  assert.deepEqual(activate(h, s1, lion.id, { row: tokenTile[0], col: tokenTile[1] }), { ok: true });
  const own = [...ps.board.values()].filter((p) => p.kind === 'token');
  assert.equal(own.length, 1, 'one summon');
  assert.equal(own[0].ownerUid, s1.uid, 'owned by the activating operator');
  assert.equal(own[0].id, lion.op.tokenId);
  assert.deepEqual(collectViolations(h.m), []);

  // fill the projection to the cap, then a SECOND copy of the card is refused without charging
  for (let i = 0; i < 2; i++) {
    const probe = { kind: 'token', id: lion.op.tokenId, ownerUid: s1.uid, count: 1 };
    const [r, c] = legalTile(ps, probe);
    ps.board.set(`${r},${c}`, ps.newPiece('token', lion.op.tokenId, { count: 1, ownerUid: s1.uid }));
  }
  ps.recompute();
  assert.equal(ps.boardTokenCount(), 3, 'three summons on the field');
  assert.equal(ps.canSummonToken(), false);
  const s2 = give(h.m, ps, SIEGE);
  const s2tile = legalTileFor(h.m, ps, SIEGE);
  assert.ok(s2tile, 'a legal tile still exists');
  assert.deepEqual(ps._moveChessToBoard(ps.find(s2.uid), s2tile[0], s2tile[1], 'RIGHT', { countSummon: false }), { ok: true });
  const funds = ps.funds;
  const capped = activate(h, s2, lion.id);
  assert.equal(capped.error, 'BAD_TARGET');
  assert.equal(capped.detail, '场上召唤物已达上限');
  assert.equal(ps.funds, funds, 'a refused summon charges nothing');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- A13 revive + 离场除外 --------------------------------------------------------------------------------------

test('A13：revive 标记墓地行、fromRevive 与 50% HP；第 2 次 RATE；2 名苏生体时第 3 次拒；苏生体离场进除外', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });

  // a sargonShip operator in the grave
  const mantic = give(h.m, ps, 'p1:char_215_mantic');
  assert.ok(data.chess['p1:char_215_mantic'].bonds.includes('sargonShip'));
  ps.toGrave(mantic, 'test');

  const gv = give(h.m, ps, GVIAL);
  deploy(h, ps, gv);
  const revive = tupleOf(GVIAL, 'revive');
  const tile = legalTile(ps, { kind: 'chess', id: 'p1:char_215_mantic' });
  const funds = ps.funds;
  assert.deepEqual(activate(h, gv, revive.id, { row: tile[0], col: tile[1] }), { ok: true });
  assert.equal(ps.funds, funds - 3, 'cost.funds 3');
  const row = ps.graveEntries().find((e) => e.kind === 'chess');
  assert.equal(row.revived, 1, 'the grave row is marked');
  const back = [...ps.board.values()].find((p) => p.fromRevive === true);
  assert.ok(back, 'the body stands on the board');
  assert.equal(back.id, 'p1:char_215_mantic');
  assert.equal(back.reviveHpRatio, 0.5);
  assert.deepEqual(collectViolations(h.m), []);

  // a fresh sargonShip row keeps the CONDITION satisfied, so the refusal that lands is the per-card game limit
  ps.toGrave(give(h.m, ps, 'p3:char_127_estell'), 'test');
  assert.ok(data.chess['p3:char_127_estell'].bonds.includes('sargonShip'));
  const again = activate(h, gv, revive.id, { row: tile[0], col: tile[1] });
  assert.equal(again.error, 'RATE', 'one revive per card per game');
  assert.equal(again.detail, '本局已发动');

  // two revived bodies already stand ⇒ a 魔陷 revive is refused on the projection cap
  const [r2, c2] = legalTile(ps, { kind: 'chess', id: 'p3:char_127_estell' });
  ps.board.set(`${r2},${c2}`, Object.assign(ps.newPiece('chess', 'p3:char_127_estell'), { fromRevive: true }));
  ps.recompute();
  assert.equal(ps.boardReviveCount(), 2);
  const spell = giveItem(h.m, ps, 'duelx:staple_2');
  const spellEf = data.items[spell.id].effect;
  const funds2 = ps.funds;
  const capped = activate(h, spell, spellEf.id, { row: r2, col: c2 });
  assert.equal(capped.error, 'BAD_TARGET');
  assert.equal(capped.detail, '苏生已达上限');
  assert.equal(ps.funds, funds2, 'nothing charged');
  assert.equal(ps.find(spell.uid).area, 'hand', 'the card stays in hand');

  // a revived body that leaves goes to the EXILE, not the grave
  assert.deepEqual(ps.bounceHand(back.uid), { ok: true });
  const exiled = ps.exileEntries();
  assert.equal(exiled.length, 1);
  assert.equal(exiled[0].id, 'p1:char_215_mantic');
  assert.equal(ps.graveEntries().filter((e) => e.id === 'p1:char_215_mantic' && e.reason === 'bounce').length, 0);
  assert.deepEqual(collectViolations(h.m), []);
  h.invariants();
  h.m.dispose();
});

// ---- 魔陷：只有真正结算才进墓 ------------------------------------------------------------------------------------

test('魔陷：bounce 魔法把目标弹回手牌并进墓；目标不合法时拒绝，魔法留手、资金不扣', () => {
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  const target = give(h.m, ps, SIEGE); // victoriaShip
  deploy(h, ps, target);
  const card = giveItem(h.m, ps, 'duelx:staple_4');
  const ef = data.items[card.id].effect;
  assert.equal(ef.op.kind, 'bounceHand');

  // no target ⇒ refused, nothing moved
  const funds = ps.funds;
  const bad = activate(h, card, ef.id);
  assert.equal(bad.error, 'BAD_TARGET');
  assert.equal(bad.detail, '请选择目标');
  assert.equal(ps.funds, funds);
  assert.equal(ps.find(card.uid).area, 'hand', 'the spell stays in hand');

  // with a target it resolves: the spell goes to the grave, the target back to the hand
  assert.deepEqual(activate(h, card, ef.id, { targetUid: target.uid }), { ok: true });
  assert.equal(ps.funds, funds - 1, 'cost.funds 1');
  assert.equal(ps.find(card.uid), null, 'the spell left the hand');
  assert.ok(ps.graveEntries().some((e) => e.id === card.id && e.reason === 'effect' && e.detail === 'activate'), 'the spell is in the grave');
  assert.equal(ps.find(target.uid).area, 'hand', 'the target came back to the hand');
  assert.deepEqual(collectViolations(h.m), []);
  h.invariants();
  h.m.dispose();
});

// ---- duelEffectsView 的 msg === null 判据（M2a 修复） ----------------------------------------------------------

test('duelEffectsView 判据：手牌够弃时检索可用；场上有同字段干员时弹回/强袭可用（不再是「请选择目标」）', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(20, { reason: 'test' });

  const plosis = give(h.m, ps, 'p3:char_219_meteo');
  deploy(h, ps, plosis);
  const bounce = giveItem(h.m, ps, 'duelx:spell_swiftShip_3');
  const search = giveItem(h.m, ps, 'duelx:spell_skillfulShip_1');
  const spare = giveItem(h.m, ps, 'duelx:spell_skillfulShip_2');
  ps.deck.unshift('p3:char_193_frostl');
  const swift = Object.keys(data.chess).sort().find((k) => (data.chess[k].bonds || []).includes('swiftShip'));
  assert.ok(swift, 'the pool holds a swiftShip operator');
  ps.deck.unshift(swift);

  const view = ps.privateView().duel.effects;
  const row = (uid, id) => {
    const v = view.find((x) => x.uid === uid && x.id === id);
    assert.ok(v, `the view offers ${id} for uid ${uid}`);
    return v;
  };
  const bounceEf = data.items[bounce.id].effect;
  assert.deepEqual(
    { usable: row(bounce.uid, bounceEf.id).usable, why: row(bounce.uid, bounceEf.id).why },
    { usable: true, why: null },
    'a board candidate makes the bounce usable without a target yet',
  );
  const searchEf = data.items[search.id].effect;
  assert.deepEqual(
    { usable: row(search.uid, searchEf.id).usable, why: row(search.uid, searchEf.id).why },
    { usable: true, why: null },
    'spare hand cards + a field card in the deck make the search usable',
  );
  // 煌不能选择自身，场上另一个迅捷干员也不属于炎或维多利亚。
  const huang = give(h.m, ps, 'p1:char_017_huang');
  grantExtra(ps);
  deploy(h, ps, huang);
  const huangEf = tupleOf('p1:char_017_huang', 'bounceHand');
  const view2 = ps.privateView().duel.effects;
  const huangRow = view2.find((x) => x.uid === huang.uid && x.id === huangEf.id);
  assert.ok(huangRow, 'huang offers its bounce');
  assert.equal(huangRow.usable, false);
  assert.equal(huangRow.why, '场上没有可弹回的干员');
  // with no spare card in hand the same kind of spell is unusable, for the reason the client needs to print
  emptyHand(ps);
  const view3 = ps.privateView().duel.effects;
  assert.equal(view3.some((v) => v.uid === bounce.uid || v.uid === search.uid), false, 'the hand cards are gone');
  const lone = giveItem(h.m, ps, 'duelx:spell_skillfulShip_1');
  const loneRow = ps.privateView().duel.effects.find((v) => v.uid === lone.uid);
  assert.equal(loneRow.usable, false);
  assert.equal(loneRow.why, '手牌不足以弃置', 'the view says what is missing instead of a target prompt');
  void spare;
  h.m.dispose();
});

// ---- K5 双向门控 -----------------------------------------------------------------------------------------------

test('K5 双向门控：官方房 g.activate 是 BAD_MSG、priv 无 duel；决斗房注册表与进程单例零串扰', () => {
  const off = makeMatch({ fake: true, seed: 5 });
  off.start();
  off.toPrep(1);
  const ops = off.ps('p_0');
  const id = Object.values(off.m.data.chess).filter((c) => c.visible && !c.isGolden && c.tier === 1).map((c) => c.chessId).sort()[0];
  const piece = give(off.m, ops, id);
  const res = off.m.handle('p_0', { t: 'g.activate', uid: piece.uid, effectId: 'duelx.op_char_103_angel_lucky' });
  assert.equal(res.error, 'BAD_MSG', 'a duel-only intent never reaches an official room');
  assert.equal(Object.hasOwn(ops.privateView(), 'duel'), false);
  assert.equal(off.m.registry, getDefaultRegistry(), 'an official match plays the singleton');
  assert.equal(getDefaultRegistry().keys().filter((k) => k.startsWith('effect:duelx.')).length, 0);
  off.m.dispose();

  // a duel room without the play set's registry cannot fire anything either (the K5 gate, not just the room gate)
  const h = operatorMatch({ registry: false });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const ang = give(h.m, ps, ANGEL);
  deploy(h, ps, ang);
  const draw = tupleOf(ANGEL, 'draw');
  ps.addFunds(10, { reason: 'test' });
  const funds = ps.funds;
  const blocked = activate(h, ang, draw.id);
  assert.equal(blocked.error, 'BAD_TARGET');
  assert.equal(blocked.detail, '效果未注册');
  assert.equal(ps.funds, funds);
  assert.deepEqual(ps.privateView().duel.effects, [], 'and the client is offered nothing');
  h.m.dispose();
});

// ---- M2-Core：整备新原语 ----------------------------------------------------------------------------------------

test('M2-Core：指示物 / 堆墓+onToGrave / 跨回合冻结 / 炼金 / 召龙与额外召唤登记', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(40, { reason: 'test' });

  // ---- 指示物：非负整数、不足整笔失败 ----
  assert.equal(ps.addDuelCounter('yan', 2), 2);
  assert.equal(ps.duelCounter('yan'), 2);
  assert.equal(ps.spendDuelCounter('yan', 3), false, 'not enough ⇒ nothing spent');
  assert.equal(ps.duelCounter('yan'), 2);
  assert.equal(ps.spendDuelCounter('yan', 2), true);
  assert.deepEqual(ps.duelCountersView(), { yan: 0, ammo: 0, alchemy: [] });

  // ---- 堆墓：牌库顶进墓，零池操作，离开递归栈 ----
  const deckBefore = ps.deckSize();
  assert.equal(ps.millDeck(2), 2);
  assert.equal(ps.deckSize(), deckBefore - 2);
  assert.equal(ps.graveEntries().filter((e) => e.reason === 'effect' && e.detail === 'mill').length, 2);
  assert.equal(ps._duelGraveDepth, 0, 'the onToGrave depth guard unwound');

  // ---- onToGrave（真实数据：崖心 +1 资金，每回合 1 次）----
  give(h.m, ps, 'p2:char_173_slchan');
  const funds0 = ps.funds;
  ps.millDeck(1);
  assert.equal(ps.funds, funds0 + 1, 'a grave row fires the onToGrave tuple');
  ps.millDeck(1);
  assert.equal(ps.funds, funds0 + 1, 'per-turn limit holds');

  // ---- 跨回合冻结：手牌兑现 +2 资金，然后解冻 ----
  const card = give(h.m, ps, 'p2:char_128_plosis');
  assert.equal(ps.freezeHandCard(card.uid, 'funds'), true);
  assert.equal(ps.freezeHandCard(card.uid, 'funds'), false, 'no double freeze');
  assert.deepEqual(ps.duelFrozenView().hand, [{ uid: card.uid, bonus: 'funds' }]);
  const fundsFrozen = ps.funds;
  assert.equal(ps.thawDuelFrozenHand(), 0, '不能提前解冻');
  assert.equal(ps.funds, fundsFrozen);
  assert.equal(ps.find(card.uid), null);
  const again = give(h.m, ps, 'p2:char_128_plosis');
  ps.freezeHandCard(again.uid, 'draw');
  h.toPrep(2);
  assert.deepEqual(ps.duelFrozenView().hand, [], 'startDuelRound thaws what is left');
  assert.equal(ps.find(card.uid).piece.duelFrozen, false);
  assert.equal(ps.thawDuelFrozenHand(), 0);

  // 冻结牌库顶后，洗切仅作用于剩余卡。
  const head = ps.deckTop(1)[0];
  assert.ok(head);
  const rest = ps.deck.slice(1);
  assert.equal(ps.freezeDeckTop(1), 1);
  assert.deepEqual(h.m.handle('p_0', { t: 'g.refresh' }), { ok: true }, 'R2 的洗切额度');
  assert.deepEqual([...ps.deck].sort(), rest.sort(), '洗切不能把冻结卡放回牌库');
  assert.deepEqual(ps.duelFrozenView().deckTop, [head]);

  // 伊比利亚魔法不再制造抽象炼金单元。
  const alc = giveItem(h.m, ps, 'duelx:spell_iberiaShip_3');
  assert.equal(data.items[alc.id].effect.op.kind, 'choose');
  assert.ok(activate(h, alc, data.items[alc.id].effectId, { branchIndex: 0 }).error);
  assert.deepEqual(ps.alchemyUnits(), []);

  // ---- 召龙 / 额外召唤 / 加指示物：op 登记路径 ----
  const piece = give(h.m, ps, 'p2:char_128_plosis');
  assert.equal(ps._duelApplyOp({ id: 'duelx.op_t_dragon', op: { kind: 'summonDragon', dragonId: 'enemy_9012_acloon' } }, piece, null), true);
  assert.equal(ps.round.duelCombat.dragons.length, 1);
  assert.equal(ps._duelApplyOp({ id: 'duelx.op_t_extra', op: { kind: 'extraSummon', n: 1 } }, piece, null), true);
  assert.equal(ps.round.extraNormalPermit.remaining, 1);
  assert.equal(ps._duelApplyOp({ id: 'duelx.op_t_counter', op: { kind: 'addCounter', key: 'ammo', n: 2 } }, piece, null), true);
  assert.equal(ps.duelCounter('ammo'), 2);

  // ---- cost.counter：可支付性 → 扣减 ----
  const efCost = { id: 'duelx.op_t_cost', phase: 'prep', trigger: 'onActivate', cost: { counter: { key: 'ammo', n: 2 } }, op: { kind: 'funds', n: 1 }, limit: null };
  assert.equal(ps._duelCostWhy(efCost, piece, {}), null);
  ps._duelPayCost(efCost, piece, {});
  assert.equal(ps.duelCounter('ammo'), 0);
  assert.equal(ps._duelCostWhy(efCost, piece, {}), '指示物不足');

  // ---- 冻结手牌不能被当弃牌成本 ----
  ps.deck.unshift('p1:char_017_huang');
  const frozen = give(h.m, ps, 'p2:char_128_plosis');
  ps.freezeHandCard(frozen.uid, null);
  const spell = giveItem(h.m, ps, 'duelx:spell_skillfulShip_1');
  const blocked = activate(h, spell, data.items[spell.id].effect.id, { discardUids: [frozen.uid] });
  assert.equal(blocked.error, 'BAD_TARGET');
  assert.equal(blocked.detail, '该手牌已冻结');
  assert.equal(ps.find(spell.uid).area, 'hand', 'the spell stays in hand');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- M2-Archetypes：指示物成本与炼金结算入战斗蓄势 ---------------------------------------------------------------

test('M2-Archetypes：onActivate 用 cost.counter 消耗子弹；transmuteAlchemy 把结算推进战斗蓄势', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });

  // 拉特兰：耗子弹 2 → 抽 2 张
  const mostma = give(h.m, ps, 'p2:char_213_mostma');
  deploy(h, ps, mostma);
  const ef = fixtureChess['p2:char_213_mostma'].effects.find((e) => e.op.kind === 'draw');
  ps.addDuelCounter('ammo', 2);
  const hand = ps.hand.filter(Boolean).length;
  assert.deepEqual(activate(h, mostma, ef.id), { ok: true });
  assert.equal(ps.duelCounter('ammo'), 0, 'two bullets spent');
  assert.equal(ps.hand.filter(Boolean).length, hand + 2);
  // 子弹不够时整笔拒绝，不扣任何东西（换一张同卡的另一份，避开本卡的每回合额度）
  ps.addDuelCounter('ammo', 1);
  const mostma2 = give(h.m, ps, 'p2:char_213_mostma');
  mostma2.duelFreeDeploy = true;
  deploy(h, ps, mostma2);
  const again = activate(h, mostma2, ef.id);
  assert.equal(again.detail, '指示物不足');
  assert.equal(ps.duelCounter('ammo'), 1);

  // 伊比利亚：炼金槽满 2 枚后转化，结果进入本回合战斗蓄势
  ps.addAlchemyUnit('corrode');
  ps.addAlchemyUnit('amplify');
  const thorns = give(h.m, ps, 'p3:char_293_thorns');
  ps._duelApplyOp({ op: { kind: 'extraSummon', n: 1 } }, mostma, null);
  deploy(h, ps, thorns);
  const tr = fixtureChess['p3:char_293_thorns'].effects.find((e) => e.op.kind === 'transmuteAlchemy');
  assert.deepEqual(activate(h, thorns, tr.id), { ok: true });
  assert.deepEqual(ps.alchemyUnits(), [], 'the slot was cashed in');
  assert.equal(ps.round.duelCombat.alchemies.length, 1);
  assert.deepEqual(ps.round.duelCombat.alchemies[0].units, ['corrode', 'amplify']);
  const input = ps.battleInput();
  assert.ok(input.duelCombat && Array.isArray(input.duelCombat.alchemies), 'the transmute rides into the battle input');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// ---- M2 收官：cost.sacrifice（供奉联动） --------------------------------------------------------------------------

test('M2 收官：献祭的视图判定与拒绝路径（缺选/重复/自指/手牌伪造均零扣费），森蚺献祭换抽 2 张', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  const JESCA = 'p3:char_1034_jesca2';
  const ZUMAMA = 'p3:char_416_zumama';
  const jes = give(h.m, ps, JESCA);
  const efJ = tupleOf(JESCA, 'deploySelf');
  const eager = () => ps.privateView().duel.effects.find((v) => v.uid === jes.uid && v.id === efJ.id);

  // 视图：场上没有可献祭的干员时不可用，原因是「不足」
  assert.equal(eager().usable, false);
  assert.equal(eager().why, '场上可献祭的干员不足');

  const victim = give(h.m, ps, 'p1:char_017_huang');
  const vtile = deploy(h, ps, victim);
  assert.equal(eager().usable, true);
  assert.equal(eager().why, null);

  // 拒绝路径：缺选 / 空 / 重复 / 自指（手牌中的自己）——都不扣费、都不落场
  const funds0 = ps.funds;
  for (const bad of [{}, { sacrificeUids: [] }, { sacrificeUids: [victim.uid, victim.uid] }, { sacrificeUids: [jes.uid] }]) {
    const r = activate(h, jes, efJ.id, { row: vtile[0], col: vtile[1], ...bad });
    assert.equal(r.error, 'BAD_TARGET');
    assert.equal(r.detail, '请选择要献祭的场上干员');
    assert.equal(ps.find(jes.uid).area, 'hand');
  }
  assert.equal(ps.funds, funds0);

  // 森蚺：献祭 1 名友方 ⇒ 抽 2 张
  const zum = give(h.m, ps, ZUMAMA);
  grantExtra(ps);
  deploy(h, ps, zum);
  const efZ = tupleOf(ZUMAMA, 'draw');
  const hand = ps.hand.filter(Boolean).length;
  assert.deepEqual(activate(h, zum, efZ.id, { sacrificeUids: [victim.uid] }), { ok: true });
  assert.equal(ps.find(victim.uid), null, 'the sacrifice left the board');
  assert.equal(ps.hand.filter(Boolean).length, hand + 2);
  assert.ok(ps.graveEntries().some((e) => e.id === 'p1:char_017_huang' && e.reason === 'sacrifice'));
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

test('M2 收官：满场 8/8 时涤火杰西卡献祭替换落场（不占通常召唤额度；装备送墓、份数回池、onToGrave 联动、苏生体进除外）', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  // 场上铺满 8 名（效果铺场，不吃通常召唤额度）
  const ids = ['p3:char_416_zumama', 'p2:char_128_plosis', 'p3:char_127_estell', 'p2:char_107_liskam', 'p3:char_199_yak', 'p2:char_145_prove', 'p3:char_174_slbell', 'p2:char_431_ashlok'];
  for (const id of ids) {
    const p = give(h.m, ps, id);
    const t = legalTileFor(h.m, ps, id);
    assert.ok(t, `a tile for ${id}`);
    assert.deepEqual(ps._moveChessToBoard(ps.find(p.uid), t[0], t[1], 'RIGHT', { countSummon: false }), { ok: true });
  }
  assert.equal(ps.deployCount, 8, 'full board');

  const jes = give(h.m, ps, 'p3:char_1034_jesca2');
  const efJ = tupleOf('p3:char_1034_jesca2', 'deploySelf');
  const victim = [...ps.board.values()].find((p) => p.id === 'p3:char_127_estell');
  assert.ok(victim);
  const vtile = ps.find(victim.uid).key.split(',').map(Number);
  const base = data.chess[victim.id].baseId || victim.id;
  const leftBefore = ps.poolOf(base).left(base);
  const summonsBefore = ps.round.summons;

  // 装备一件给被献祭者（随属主进墓）
  const equip = Object.keys(data.items).filter((x) => data.items[x].itemType === 'EQUIP' && data.items[x].isGolden !== true).sort()[0];
  const item = giveItem(h.m, ps, equip);
  assert.deepEqual(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: victim.uid }), { ok: true });
  // 阿戈尔进墓体系：己方带 onToGrave 时献祭会联动
  give(h.m, ps, 'p3:char_474_glady');
  const funds0 = ps.funds;

  assert.deepEqual(activate(h, jes, efJ.id, { row: vtile[0], col: vtile[1], sacrificeUids: [victim.uid] }), { ok: true });
  const fields = data.chess[jes.id].bonds;
  assert.deepEqual(ps.round.sacrificedForSummonFields, new Set(fields));
  assert.deepEqual(ps.graveEntries().find((r) => r.uid === victim.uid).sacrificedForSummonFields, fields);
  assert.equal(ps.find(jes.uid).area, 'board', '上级登场');
  assert.equal(ps.board.get(`${vtile[0]},${vtile[1]}`).uid, jes.uid, 'took the sacrificed tile');
  assert.equal(ps.find(victim.uid), null);
  assert.equal(ps.deployCount, 8, 'still 8 — a swap, not a growth');
  assert.equal(ps.round.summons, summonsBefore, 'deploySelf does not spend a normal summon');
  assert.equal(ps.poolOf(base).left(base), leftBefore + 1, 'copies returned to the pool (K1)');
  assert.ok(ps.graveEntries().some((e) => e.id === item.id && e.reason === 'sacrifice'), 'the equipment followed it to the grave');
  assert.ok(ps.graveEntries().some((e) => e.id === victim.id && e.reason === 'sacrifice'));
  assert.equal(ps.funds, funds0, 'no money was charged for the sacrifice');

  // 苏生体被献祭 ⇒ 本体进除外区
  const revived = [...ps.board.values()].find((p) => p.id === 'p2:char_145_prove');
  revived.fromRevive = true;
  const zum = [...ps.board.values()].find((p) => p.id === 'p3:char_416_zumama');
  const efZ = tupleOf('p3:char_416_zumama', 'draw');
  assert.deepEqual(activate(h, zum, efZ.id, { sacrificeUids: [revived.uid] }), { ok: true });
  assert.ok(ps.exileEntries().some((e) => e.id === 'p2:char_145_prove'), 'a revived body is exiled, not buried');
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

// Synthetic tuples live only in a fresh match registry and a copy of its test data.
function probe(id, extra = {}) {
  return validateDuelEffect({
    id: 'duelx.probe_' + id, phase: 'prep', trigger: 'onSelfToGrave',
    condition: null, cost: null, limit: null, op: { kind: 'funds', n: 1 }, ...extra,
  });
}

function probeMatch(t, effects, observers = []) {
  const registry = duelRegistryFor(ROOM);
  registerDuelMeta(registry, { chess: {}, items: data.items });
  for (const ef of [...effects, ...observers]) registry.effect(ef.id, { duelxEffect: ef });
  const chess = { ...data.chess, [ANGEL]: { ...data.chess[ANGEL], effects }, [GOLD]: { ...data.chess[GOLD], effects: observers } };
  const h = makeMatch({ ...ROOM, mode: 'solo', data: { ...data, chess }, registry, fake: true, seed: 5 });
  t.after(() => h.m.dispose());
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  return { h, ps };
}

function activeProbe(id, op, extra = {}) {
  return probe(id, { trigger: 'onActivate', regions: ['hand'], op, cost: { funds: 1 }, ...extra });
}

const GEAR = 'p3:chess_item_1_01_e_a';

function spellGame(t, create = duelMatch) {
  const h = create();
  t.after(() => h.m.dispose());
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  const spell = (key) => giveItem(h.m, ps, 'duelx:spell_' + key);
  const cast = (p, args = {}) => activate(h, p, data.items[p.id].effectId, args);
  const grave = (p) => {
    ps._detach(ps.find(p.uid));
    ps.toGrave(p, 'effect');
    return p;
  };
  const back = (p, args = {}) => h.m.handle('p_0', {
    t: 'g.activate', zone: 'grave', zoneIdx: ps.graveEntries().findIndex((e) => e.uid === p.uid),
    effectId: data.items[p.id].effects[1].id, ...args,
  });
  return { h, ps, spell, cast, grave, back };
}

test('正式决斗池：通召诱发由玩家选择，旧主动不可发动，无原版盟约', (t) => {
  const { h, ps } = spellGame(t, () => duelMatch({ items: liveData.items }));
  const leizi = give(h.m, ps, 'p2:char_306_leizi');
  const owl = give(h.m, ps, 'p2:char_128_plosis');
  deploy(h, ps, leizi);
  assert.equal(ps.duelCounter('yan'), 0);
  assert.ok(ps.privateView().duel.effects.some((e) => e.uid === leizi.uid && e.usable));
  assert.deepEqual(ps.round.duelLog, []);
  const balance = ps.funds;
  for (const id of ['duelx:staple_3', 'duelx:trap_yanShip_4']) {
    const card = giveItem(h.m, ps, id);
    assert.equal(activate(h, card, data.items[id].effectId).error, 'BAD_TARGET');
    assert.ok(ps.find(card.uid));
  }
  assert.equal(ps.funds, balance);
  assert.equal(ps.round.extraNormalGranted, false);
  const fx = ps.privateView().duel.effects.find((e) => e.op.kind === 'setTrap');
  assert.ok(fx.usable);
  const trap = ps.find(fx.uid).piece;
  assert.ok(activate(h, trap, fx.id).ok);
  assert.equal(ps.funds, balance - 2);
  assert.ok(!ps.find(fx.uid));
  assert.equal(ps.privateView().duel.traps[0].id, trap.id);
  assert.equal(ps.graveEntries().length, 0);
  assert.deepEqual(ps.round.duelLog, []);
  owl.duelFreeDeploy = true;
  deploy(h, ps, owl);
  assert.ok(ps.privateView().duel.effects.some((e) => e.op.key === 'staple_3'));
  const before = ps.funds;
  assert.equal(activate(h, owl, 'duelx.op_char_128_plosis_signal').error, 'BAD_TARGET');
  assert.equal(ps.funds, before);
  ps.addLayers('yanShip', 5);
  assert.deepEqual(ps.privateView().bonds, []);
  assert.deepEqual(ps.battleInput().bonds, {});
  const unit = ps.battleInput().units.find((u) => u.uid === owl.uid);
  assert.ok(unit && !Object.hasOwn(unit, 'duelEffects') && unit.duelSnapshot.buffs.aspd === 15);
});

test('16D-2b 琳琅诗怀雅可直接检索超过奖励槽位的炎卡，错误字段不扣资源', (t) => {
  const { h, ps, take, use } = yanGame(t);
  const p = take(SWIRE);
  deploy(h, ps, p);
  ps.addDuelCounter('yan', 2);
  const funds = ps.funds;
  const target = 'duelx:trap_yanShip_4';
  ps.deck = [GOLD, ...Object.keys(data.chess).filter((id) => data.chess[id].bonds.includes('yanShip')), target];
  assert.equal(use(p, 0, { deckIdx: 0 }).error, 'BAD_TARGET');
  assert.equal(ps.duelCounter('yan'), 2);
  assert.equal(ps.funds, funds);
  assert.ok(use(p, 0, { deckIdx: ps.deck.length - 1 }).ok);
  assert.equal(ps.funds, funds - 1);
  assert.equal(ps.duelCounter('yan'), 0);
  assert.ok(ps.hand.some((x) => x?.id === target));
  assert.equal(ps.offers.length, 0);
});

test('同名盟约之币在决斗房占装备格且不产钱，官方房仍销毁并加 1 资金', (t) => {
  const { h, ps } = spellGame(t);
  const host = give(h.m, ps, GOLD);
  deploy(h, ps, host);
  const funds = ps.funds;
  const equip = (game, item, target) => {
    assert.deepEqual(game.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: target.uid }), { ok: true });
  };
  const coin = giveItem(h.m, ps, 'p3:chess_item_1_03_e_a');
  equip(h, coin, host);
  const hammer = giveItem(h.m, ps, GEAR);
  equip(h, hammer, host);
  assert.equal(ps.funds, funds);
  assert.deepEqual(host.items.map((p) => p.uid), [coin.uid, hammer.uid]);
  assert.equal(ps.find(coin.uid).area, 'equipped');
  assert.equal(ps.duelEffectsView().some((ef) => ef.uid === coin.uid || ef.uid === hammer.uid), false);

  const normal = makeMatch({ mode: 'solo', difficulty: 'NORMAL', fake: true });
  t.after(() => normal.m.dispose());
  normal.start();
  normal.toPrep(1);
  const official = normal.ps('p_0');
  const carrier = give(normal.m, official, chessOfTier(1)[0]);
  const original = giveItem(normal.m, official, 'chess_item_1_03_e_a');
  const before = official.funds;
  equip(normal, original, carrier);
  assert.equal(official.funds, before + 1);
  assert.ok(!official.find(original.uid));
  assert.equal(ps.funds, funds);
  assert.equal(ps.find(coin.uid).area, 'equipped');
});

function yanGame(t) {
  const game = spellGame(t, operatorMatch);
  const { h, ps } = game;
  const take = (id) => give(h.m, ps, id);
  const use = (p, index, args = {}) => activate(h, p, fixtureChess[p.id].effects[index].id, args);
  const land = (p, index = 0, args = {}) => {
    const [row, col] = legalTileFor(h.m, ps, p.id);
    return use(p, index, { row, col, ...args });
  };
  const fromGrave = (p, index, args = {}) => h.m.handle('p_0', {
    t: 'g.activate', zone: 'grave', zoneIdx: ps.graveEntries().findIndex((r) => r.uid === p.uid),
    effectId: fixtureChess[p.id].effects[index].id, ...args,
  });
  return { ...game, take, use, land, fromGrave };
}

test('16D-2b 惊蛰通召、诗怀雅弃炎卡和抽牌独立限次，代价送墓不触发小满', (t) => {
  const { h, ps, take, use } = yanGame(t);
  deploy(h, ps, take('p2:char_306_leizi'));
  assert.equal(ps.duelCounter('yan'), 2);
  const swire = take('p3:char_308_swire');
  grantExtra(ps);
  deploy(h, ps, swire);
  const other = take(GOLD);
  assert.equal(use(swire, 0, { discardUids: [other.uid] }).error, 'BAD_TARGET');
  const xiao = take('p2:char_4122_grabds');
  assert.ok(use(swire, 0, { discardUids: [xiao.uid] }).ok);
  assert.equal(ps.duelCounter('yan'), 4);
  assert.equal(ps._duelUsed(xiao, fixtureChess[xiao.id].effects[0]), 0);
  const size = ps.deckSize();
  assert.ok(use(swire, 1).ok);
  assert.equal(ps.deckSize(), size - 1);
  assert.equal(ps.duelCounter('yan'), 1);
  assert.equal(use(swire, 1).error, 'RATE');
});

test('16D-2b 万顷通召只检索炎魔法，除外后接小满效果送墓与墓地自召', (t) => {
  const { h, ps, take, grave, fromGrave } = yanGame(t);
  const wan = take('p1:char_4119_wanqin');
  const magic = 'duelx:spell_yanShip_1';
  ps.deck = ['duelx:trap_yanShip_4', 'p3:char_325_bison', magic];
  deploy(h, ps, wan);
  assert.ok(ps.hand.some((p) => p?.id === magic));
  grave(wan);
  assert.ok(fromGrave(wan, 1).ok);
  assert.equal(ps.exileEntries().at(-1).id, wan.id);
  assert.equal(ps.duelCounter('yan'), 1);
  const xiao = grave(take('p2:char_4122_grabds'));
  assert.equal(ps.duelCounter('yan'), 2);
  const [row, col] = legalTileFor(h.m, ps, xiao.id);
  assert.ok(fromGrave(xiao, 1, { row, col }).ok);
  assert.equal(ps.duelCounter('yan'), 0);
  assert.ok(ps._hosts().some((p) => p.id === xiao.id && p.fromRevive));
});

test('16D-2b 风絮回底炎魔法，截云检索排除高阶与其他字段', (t) => {
  const { h, ps, take, spell, grave, use } = yanGame(t);
  const magic = grave(spell('yanShip_1'));
  ps.deck = [GOLD, 'p3:char_2015_dusk', 'p3:char_325_bison'];
  deploy(h, ps, take('p3:char_4222_taraxa'));
  assert.equal(ps.deck.at(-1), magic.id);
  assert.equal(ps.duelCounter('yan'), 2);
  const jie = take('p3:char_4078_bdhkgt');
  grantExtra(ps);
  deploy(h, ps, jie);
  assert.ok(use(jie, 0).ok);
  assert.deepEqual(ps.offers[0].slots.map((s) => s.id), ['p3:char_325_bison']);
});

test('16D-2b 仇白仅限制发动后的高阶特召，左乐特召成功返 1 炎', (t) => {
  const { ps, take, land } = yanGame(t);
  const off = 'p3:char_1019_siege2';
  ps.recordDuelSpecial(off, 'hand');
  ps.duelCounters.yan = 7;
  assert.ok(land(take('p3:char_4082_qiubai')).ok);
  assert.equal(ps.duelSpecialAllowed(off, 'hand'), false);
  assert.equal(ps.duelSpecialAllowed('p1:char_133_mm', 'grave'), true);
  assert.equal(ps.duelSpecialAllowed('p3:char_2015_dusk', 'deck'), true);
  assert.ok(land(take('p1:char_4121_zuole')).ok);
  assert.equal(ps.duelCounter('yan'), 1);
});

test('16D-2b 煌②两种支付互斥，①禁止自身，允许其他维多利亚且连装备回手', (t) => {
  for (const branchIndex of [0, 1]) {
    const { h, ps, take, use, land } = yanGame(t);
    const blaze = take('p1:char_017_huang');
    const equip = giveItem(h.m, ps, GEAR);
    const funds = ps.funds;
    ps.duelCounters.yan = 3;
    assert.ok(land(blaze, 1, { branchIndex }).ok);
    assert.equal(ps.funds, funds - 2);
    assert.equal(ps.duelCounter('yan'), branchIndex ? 3 : 0);
    assert.equal(ps.graveEntries().some((r) => r.uid === equip.uid && r.reason === 'cost'), !!branchIndex);
    assert.equal(use(blaze, 0, { targetUid: blaze.uid }).error, 'BAD_TARGET');
    assert.equal(ps.funds, funds - 2);
    const target = take('p1:char_133_mm');
    deploy(h, ps, target);
    const gear = giveItem(h.m, ps, GEAR);
    ps._detach(ps.find(gear.uid));
    target.items.push(gear);
    assert.ok(use(blaze, 0, { targetUid: target.uid }).ok);
    assert.equal(ps.find(target.uid).area, 'hand');
    assert.equal(ps.find(gear.uid).area, 'equipped');
    assert.equal(ps.find(gear.uid).holder, target);
  }
});

test('16D-2b 烛煌②与增援许可共用追加通召额度，先取得者决定字段与阶位', (t) => {
  for (const first of [true, false]) {
    const { h, ps, take, land, cast } = yanGame(t);
    const spell = giveItem(h.m, ps, 'duelx:staple_3');
    if (first) assert.ok(cast(spell).ok);
    const blaze = take('p3:char_1040_blaze2');
    ps.duelCounters.yan = 5;
    assert.ok(land(blaze).ok);
    const permit = ps.round.extraNormalPermit;
    assert.equal(permit.sourceCardId, first ? spell.id : blaze.id);
    assert.deepEqual(permit.allowedFields, first ? null : ['yanShip', 'victoriaShip']);
    assert.equal(permit.maxTier, first ? null : 3);
    assert.equal(ps._duelUsed(blaze, fixtureChess[blaze.id].effects[1]), first ? 0 : 1);
    if (!first) assert.equal(cast(spell).error, 'BAD_TARGET');
    assert.equal(permit.remaining, 1);
  }
});

test('16D-2b 余①消耗 4 炎和 2 资金召唤原版大龙，跨回合及同名共享决斗限次', (t) => {
  const { h, ps, take, use } = yanGame(t);
  const yu = take('p3:char_2026_yu');
  deploy(h, ps, yu);
  const other = take(yu.id);
  grantExtra(ps);
  deploy(h, ps, other);
  const funds = ps.funds;
  ps.duelCounters.yan = 3;
  assert.equal(use(yu, 0).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  ps.duelCounters.yan = 4;
  assert.ok(use(yu, 0).ok);
  assert.equal(ps.duelCounter('yan'), 0);
  assert.equal(ps.funds, funds - 2);
  const [dragon] = ps.battleInput().duelCombat.dragons;
  assert.equal(dragon.dragonId, 'enemy_9012_acloon');
  assert.equal(dragon.atkScale, 1);
  h.toPrep(2);
  ps.duelCounters.yan = 4;
  assert.equal(use(other, 0).error, 'RATE');
  assert.equal(ps.duelCounter('yan'), 4);
});

test('16D-2b 拜松、槐琥、夕手卡特召按各自费用支付，均不占通召', (t) => {
  for (const [id, yan, funds] of [
    ['p3:char_325_bison', 1, 0], ['p1:char_243_waaifu', 2, 0], ['p3:char_2015_dusk', 6, 3],
  ]) {
    const { ps, take, land } = yanGame(t);
    const p = take(id);
    const before = ps.funds;
    ps.duelCounters.yan = yan - 1;
    assert.equal(land(p).error, 'BAD_TARGET');
    assert.equal(ps.funds, before);
    ps.duelCounters.yan = yan;
    assert.ok(land(p).ok);
    assert.equal(ps.duelCounter('yan'), 0);
    assert.equal(ps.funds, before - funds);
    assert.equal(ps.round.summons, 0);
    assert.equal(ps.round.duelSpecialSummons[0].id, id);
  }
});

test('16D-2b 桑葚墓地除外与老鲤资金转换，录武官限低阶炎干员', (t) => {
  const { h, ps, take, use, grave, fromGrave } = yanGame(t);
  const mulberry = grave(take('p1:char_473_mberry'));
  assert.ok(fromGrave(mulberry, 0).ok);
  assert.equal(ps.duelCounter('yan'), 2);
  assert.equal(ps.exileEntries().at(-1).id, mulberry.id);
  const lee = take('p3:char_322_lmlee');
  deploy(h, ps, lee);
  const funds = ps.funds;
  ps.addDuelCounter('yan', 1);
  assert.ok(use(lee, 0).ok);
  assert.equal(ps.funds, funds + 2);
  assert.equal(ps.duelCounter('yan'), 0);
  const officer = take('p2:char_4196_reckpr');
  grantExtra(ps);
  deploy(h, ps, officer);
  ps.duelCounters.yan = 3;
  const summon = (p) => {
    const [row, col] = legalTileFor(h.m, ps, p.id);
    return use(officer, 0, { sourceUid: p.uid, row, col });
  };
  assert.equal(summon(take('p3:char_4082_qiubai')).error, 'BAD_TARGET');
  assert.equal(summon(take(GOLD)).error, 'BAD_TARGET');
  assert.ok(summon(take('p2:char_306_leizi')).ok);
  assert.equal(ps.duelCounter('yan'), 0, '惊蛰特召不产炎');
});

test('16D-2b 黍需要另一名场上炎干员，整备产炎后可回收墓地炎卡', (t) => {
  const { h, ps, take, use, grave, spell } = yanGame(t);
  const shu = take('p3:char_2025_shu');
  deploy(h, ps, shu);
  h.toPrep(2);
  assert.equal(ps.duelCounter('yan'), 0);
  deploy(h, ps, take('p3:char_325_bison'));
  h.toPrep(3);
  assert.equal(ps.duelCounter('yan'), 1);
  emptyHand(ps);
  const magic = grave(spell('yanShip_3'));
  ps.addDuelCounter('yan', 3);
  assert.ok(use(shu, 1, { graveIdx: ps.graveEntries().findIndex((r) => r.uid === magic.uid) }).ok);
  assert.ok(ps.hand.some((p) => p?.id === magic.id));
  assert.equal(ps.duelCounter('yan'), 0);
});

test('D1c 复调按不同名干员解锁三支，仅特召扣费与全回合自肃，①②互斥', (t) => {
  for (const branchIndex of [0, 1, 2]) {
    const { h, ps, spell, cast, grave, back } = spellGame(t);
    const p = spell('lethaniaShip_3');
    const ids = ['p3:char_1016_agoat2', 'p3:char_180_amgoat', 'p3:char_183_skgoat', 'p3:char_4031_liesel'];
    const target = give(h.m, ps, 'p3:char_4046_ebnhlz');
    const [row, col] = legalTileFor(h.m, ps, target.id);
    grave(spell('lethaniaShip_1'));
    ps.deck.unshift(ids[2]);
    const args = { branchIndex, row, col, sourceUid: target.uid, graveIdx: 0, deckIdx: 0 };
    const funds = ps.funds;
    const record = (id) => ps._recordDuelActivation({ id, kind: 'chess' }, {});
    ids.slice(0, branchIndex + 1).forEach(record);
    record(ids[0]);
    assert.ok(cast(p, args).error);
    record(ids[branchIndex + 1]);
    if (branchIndex === 2) {
      ps.recordDuelSpecial('p1:char_017_huang', 'hand');
      assert.ok(cast(p, args).error);
      ps.round.duelSpecialSummons.pop();
    }
    assert.deepEqual(cast(p, args), { ok: true });
    assert.equal(ps.funds, funds - Number(branchIndex === 2));
    assert.equal(ps.round.duelLocks.length, Number(branchIndex === 2));
    if (branchIndex === 0) assert.ok(ps.hand.some((x) => x?.id === ids[2]));
    if (branchIndex === 1) assert.ok(ps.hand.some((x) => x?.id === 'duelx:spell_lethaniaShip_1'));
    if (branchIndex === 2) assert.equal(ps.find(target.uid).area, 'board');
    assert.equal(back(p).error, 'RATE');
  }
});

test('D1c 冰甲②先除外自身再选中自身冻结，解冻历史允许冰甲①', (t) => {
  const { h, ps, spell, cast, grave, back } = spellGame(t);
  const p = grave(spell('kjeragShip_4'));
  assert.ok(back(p, { targetZoneIdx: 4 }).error);
  assert.deepEqual(back(p, { targetZoneIdx: 0 }), { ok: true });
  assert.equal(ps.exileEntries().length, 0);
  assert.equal(ps.duelFrozen.entries[0].id, p.id);
  assert.equal(ps.duelFrozen.entries[0].unlockRound, 2);
  h.toPrep(2);
  const thawed = ps.hand.find((x) => x?.id === p.id);
  const id = Object.keys(data.chess).find((k) => data.chess[k].tier <= 4 && data.chess[k].bonds.includes('kjeragShip'));
  const op = give(h.m, ps, id);
  const [row, col] = legalTileFor(h.m, ps, id);
  assert.ok(cast(thawed, { sourceUid: op.uid, row, col }).ok);
  assert.equal(ps.find(op.uid).area, 'board');
});

test('D1c 阵线接替②仅下一次乌萨斯特召减费，献祭阶位与回收来源可追溯', (t) => {
  const { h, ps, spell, cast, grave, back } = spellGame(t);
  const p = grave(spell('ursusShip_3'));
  const victim = give(h.m, ps, 'p3:char_194_leto');
  deploy(h, ps, victim);
  const op = give(h.m, ps, 'p3:char_195_glassb');
  const [row, col] = legalTileFor(h.m, ps, op.id);
  const args = { sourceUid: op.uid, row, col, sacrificeUids: [victim.uid] };
  const next = spell('ursusShip_3');
  assert.ok(back(p).ok);
  assert.equal(cast(next, args).error, 'RATE');
  h.toPrep(2);
  assert.equal(ps.round.summonDiscount, null);
  // The same card's front must wait for the round reset.
  assert.ok(cast(next, args).ok);
  const graveIdx = ps.graveEntries().findIndex((e) => e.uid === victim.uid);
  assert.ok(cast(spell('ursusShip_2'), { graveIdx }).ok);
  assert.ok(ps.hand.some((x) => x?.id === victim.id));
});

test('D1c 乌萨斯减免按实付资金结算，失败不消耗、最低零、第二次恢复原价', (t) => {
  for (const cost of [0, 1, 3]) {
    const summon = activeProbe('discount', { kind: 'summonHand', field: 'ursusShip' }, { cost: { funds: cost } });
    const { h, ps } = probeMatch(t, [summon]);
    const card = giveItem(h.m, ps, 'duelx:spell_ursusShip_3');
    ps._detach(ps.find(card.uid));
    ps.toGrave(card, 'effect');
    const ef = data.items[card.id].effects[1];
    assert.ok(h.m.handle('p_0', { t: 'g.activate', zone: 'grave', zoneIdx: 0, effectId: ef.id }).ok);
    const source = give(h.m, ps, ANGEL);
    const funds = ps.funds;
    assert.ok(activate(h, source, summon.id, { sourceUid: source.uid }).error);
    assert.equal(ps.round.summonDiscount.n, 1);
    for (const id of ['p3:char_194_leto', 'p3:char_195_glassb']) {
      const target = give(h.m, ps, id);
      const [row, col] = legalTileFor(h.m, ps, id);
      assert.ok(activate(h, source, summon.id, { sourceUid: target.uid, row, col }).ok);
      assert.equal(ps.round.summonDiscount, null);
    }
    assert.equal(ps.funds, funds - Math.max(0, cost - 1) - cost);
  }
});

test('D1c 竞技规章只接受本家干员，效果送墓并洗切，荣光只回收不同名干员', (t) => {
  const { ps, spell, cast } = spellGame(t);
  const mill = spell('kazimierzShip_1');
  const a = 'p3:char_1014_nearl2';
  const b = 'p3:char_1036_fang2';
  ps.deck.unshift('duelx:spell_kazimierzShip_2', a);
  const seq = ps.deckSeq ?? 0;
  assert.ok(cast(mill, { deckIdx: 0 }).error);
  assert.ok(cast(mill, { deckIdx: 1 }).ok);
  assert.equal(ps.deckSeq, seq + 1);
  assert.equal(ps.graveEntries().at(-1).reason, 'effect');
  const x = ps.graveEntries().length - 1;
  ps._graveEntry({ kind: 'chess', id: a, uid: 10001 }, 'effect');
  ps._graveEntry({ kind: 'chess', id: b, uid: 10002 }, 'effect');
  const draw = spell('kazimierzShip_4');
  assert.ok(cast(draw, { pickIndices: [x, x + 1] }).error);
  assert.ok(cast(draw, { pickIndices: [x, x + 2] }).ok);
  assert.deepEqual(ps.deck.slice(-2), [a, b]);
});

test('D1c 征召满炎仍可检索，誓约①②满炎拒绝且代价不动', (t) => {
  const { h, ps, spell, cast, grave, back } = spellGame(t);
  ps.duelCounters.yan = 10;
  ps.deck.unshift('p2:char_1033_swire2');
  assert.ok(cast(spell('yanShip_1'), { deckIdx: 0 }).ok);
  const discard = ps.hand.find((x) => x?.id === 'p2:char_1033_swire2');
  const p = spell('yanShip_3');
  const q = grave(spell('yanShip_3'));
  assert.ok(cast(p, { discardUids: [discard.uid] }).error);
  assert.ok(back(q).error);
  assert.equal(ps.find(discard.uid).area, 'hand');
  assert.equal(ps.exileEntries().length, 0);
  ps.duelCounters.yan = 0;
  assert.ok(back(q).ok);
  assert.equal(ps.duelCounter('yan'), 1);
  assert.equal(cast(p, { discardUids: [discard.uid] }).error, 'RATE');
  assert.equal(ps.find(p.uid).area, 'hand');
});

test('D1c 复调②排除已用效果干员，除外自身后仍回收正确行', (t) => {
  const { h, ps, spell, cast, grave, back } = spellGame(t);
  const p = grave(spell('lethaniaShip_3'));
  const used = grave(give(h.m, ps, 'p3:char_183_skgoat'));
  const unused = grave(give(h.m, ps, 'p3:char_4031_liesel'));
  ps._recordDuelActivation(used, {});
  assert.ok(back(p, { graveIdx: 1 }).error);
  assert.equal(ps.exileEntries().length, 0);
  assert.ok(back(p, { graveIdx: 2 }).ok);
  assert.ok(ps.hand.some((x) => x?.id === unused.id));
  assert.deepEqual(ps.graveEntries().map((r) => r.id), [used.id]);
  assert.equal(cast(spell('lethaniaShip_3'), { branchIndex: 0 }).error, 'RATE');
});

test('D1c 黄金炼金①按墓地魔法种数与干员身份选择，成功后才自肃', (t) => {
  const { h, ps, spell, cast, grave } = spellGame(t);
  const p = spell('iberiaShip_3');
  const op = give(h.m, ps, 'p3:char_1039_thorn2');
  const [row, col] = legalTileFor(h.m, ps, op.id);
  const args = { sourceUid: op.uid, row, col };
  const funds = ps.funds;
  grave(spell('iberiaShip_1'));
  grave(spell('iberiaShip_2'));
  assert.ok(cast(p, { ...args, branchIndex: 1 }).error);
  grave(spell('iberiaShip_3'));
  assert.ok(cast(p, { ...args, branchIndex: 0 }).error);
  assert.equal(ps.funds, funds);
  assert.ok(cast(p, { ...args, branchIndex: 1 }).ok);
  assert.equal(ps.funds, funds - 1);
  assert.equal(ps.duelSpecialAllowed('p1:char_017_huang', 'hand'), false);
  assert.equal(ps.duelSpecialAllowed('p2:char_1033_swire2', 'hand'), true);
});

test('D1c 灌注除外通常魔法，单体法伤快照仅在当轮有效', (t) => {
  const { h, ps, spell, cast, grave } = spellGame(t);
  const op = give(h.m, ps, 'p3:char_195_glassb');
  deploy(h, ps, op);
  grave(giveItem(h.m, ps, 'duelx:staple_6'));
  grave(spell('yanShip_1'));
  const p = spell('arcaneShip_3');
  assert.ok(cast(p, { graveIdx: 0, targetUid: op.uid }).error);
  assert.ok(cast(p, { graveIdx: 1, targetUid: op.uid }).ok);
  assert.equal(ps.exileEntries()[0].id, 'duelx:spell_yanShip_1');
  const snap = () => ps.battleInput().units.find((u) => u.uid === op.uid).duelSnapshot;
  assert.equal(snap().buffs.artsPct, 0.2);
  h.toPrep(2);
  assert.equal(snap().buffs.artsPct, undefined);
});

test('D1b 饱和拦截设置弃牌，失败不扣费，成功跨同名、跨回合限一次', (t) => {
  const { h, ps } = probeMatch(t, []);
  const id = 'duelx:staple_8';
  const first = giveItem(h.m, ps, id);
  const second = giveItem(h.m, ps, id);
  const discard = give(h.m, ps, ANGEL);
  const use = (card, discardUids) => activate(h, card, data.items[id].effectId, { discardUids });
  const funds = ps.funds;
  assert.ok(use(first, []).error);
  assert.ok(use(first, [first.uid]).error);
  assert.equal(ps.funds, funds);
  assert.equal(ps.round.duelCombat.traps.length, 0);
  assert.ok(use(first, [discard.uid]).ok);
  assert.equal(ps.funds, funds - 1);
  assert.equal(ps.graveEntries().find((r) => r.uid === discard.uid).reason, 'cost');
  assert.equal(ps.battleInput().duelCombat.traps.length, 1);
  assert.equal(use(second, []).error, 'RATE');
  h.toPrep(2);
  assert.equal(use(second, []).error, 'RATE');
  assert.equal(ps.find(second.uid).area, 'hand');
  assert.equal(ps.round.duelCombat.traps.length, 0);
});

test('D1b 增援许可与其他来源共享一次追加通召，基础次数先用', (t) => {
  const ef = activeProbe('other_normal', { kind: 'grantExtraNormal', n: 1 });
  const { h, ps } = probeMatch(t, [ef]);
  const id = 'duelx:staple_3';
  const card = giveItem(h.m, ps, id);
  const other = give(h.m, ps, ANGEL);
  assert.ok(activate(h, card, data.items[id].effectId).ok);
  assert.deepEqual(ps.round.extraNormalPermit, { sourceCardId: id, allowedFields: null, maxTier: null, remaining: 1 });
  const funds = ps.funds;
  assert.ok(activate(h, other, ef.id).error);
  assert.equal(ps.funds, funds);
  deploy(h, ps, other);

  assert.equal(ps.round.extraNormalPermit.remaining, 1);
  deploy(h, ps, give(h.m, ps, 'p2:char_128_plosis'));
  assert.equal(ps.round.extraNormalPermit.remaining, 0);
  h.toPrep(2);
  assert.ok(activate(h, give(h.m, ps, ANGEL), ef.id).ok);
  const next = giveItem(h.m, ps, id);
  const before = ps.funds;
  assert.ok(activate(h, next, data.items[id].effectId).error);
  assert.equal(ps.funds, before);
  assert.equal(ps.find(next.uid).area, 'hand');
});

function spellProbe(t, id, effects) {
  const registry = duelRegistryFor(ROOM);
  const items = { ...data.items, [id]: { ...data.items[id], effects, effect: effects[0] } };
  registerDuelMeta(registry, { chess: {}, items: { [id]: items[id] } });
  const h = makeMatch({ ...ROOM, mode: 'solo', data: { ...data, items }, registry, fake: true, seed: 5 });
  t.after(() => h.m.dispose());
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  return { h, ps, card: giveItem(h.m, ps, id) };
}

test('D1a 双效果魔法使用同一卡名额度，墓地②次回合解锁', (t) => {
  const limit = { scope: 'cardName', per: 'turn', n: 1, sharedGroup: 'both' };
  const first = activeProbe('front', { kind: 'funds', n: 2 }, { limit });
  const second = activeProbe('back', { kind: 'funds', n: 1 }, { limit, regions: ['grave'], cost: { banishSelf: true } });
  const { h, ps, card } = spellProbe(t, spellOf('yanShip', 'search'), [first, second]);
  assert.ok(activate(h, card, first.id).ok);
  assert.equal(ps.round.activatedFieldsThisRound.yanShip, 1);
  const use = () => h.m.handle('p_0', { t: 'g.activate', zone: 'grave', zoneIdx: 0, effectId: second.id });
  assert.equal(ps.duelEffectsView().find((x) => x.id === second.id).usable, false);
  assert.equal(use().error, 'RATE');
  h.toPrep(2);
  assert.equal(ps.round.activatedFieldsThisRound.yanShip, undefined);
  assert.ok(use().ok);
  assert.ok(ps.exileEntries().some((e) => e.id === card.id));
});

test('D1a 四种陷阱时机均可从手牌设置，费用只在设置时支付', (t) => {
  for (const [trigger, op, key] of [
    ['onLeak', { kind: 'trapLeak', dmg: 50 }, 'traps'],
    ['onBeforeLeak', { kind: 'trapLeak', dmg: 50 }, 'traps'],
    ['onBeforeLethalDamage', { kind: 'trapLethal', mode: 'half' }, 'lethalTraps'],
    ['onExitWarning', { kind: 'exitZone' }, 'exitZones'],
  ]) {
    const ef = activeProbe('trap', op, { phase: 'combat', trigger });
    const { h, ps, card } = spellProbe(t, 'duelx:staple_6', [ef]);
    const funds = ps.funds;
    assert.ok(activate(h, card, ef.id).ok);
    assert.equal(ps.battleInput().duelCombat[key].length, 1);
    assert.equal(ps.funds, funds - 1);
    assert.equal(ps.find(card.uid), null);
  }
});

test('D1a A-09 仅选中分支参与条件、费用与全回合锁判定', (t) => {
  const msg = { t: 'g.activate', uid: 1, effectId: 'duelx.branch' };
  for (const branchIndex of [0, 9]) assert.equal(validateC2S({ ...msg, branchIndex }), null);
  for (const branchIndex of [-1, 10, 1.5, '0']) assert.ok(validateC2S({ ...msg, branchIndex }));
  const op = { kind: 'funds', n: 1 };
  const lock = { scope: 'fullRound', fields: ['yanShip'] };
  const branches = [
    { cost: { funds: 9999 }, op },
    { condition: { normalSummonedThisRound: 'yanShip' }, op },
    { cost: { funds: 3 }, op, lock },
    { cost: { funds: 2 }, op },
  ];
  const ef = activeProbe('branch', { kind: 'choose', branches }, { cost: null });
  const { h, ps, card } = spellProbe(t, 'duelx:staple_1', [ef]);
  ps.recordDuelSpecial(ANGEL, 'hand');
  const funds = ps.funds;
  assert.ok(ps.duelEffectsView().find((x) => x.id === ef.id).usable);
  for (const branchIndex of [undefined, 0, 1, 2, 4]) {
    assert.ok(activate(h, card, ef.id, { branchIndex }).error);
    assert.equal(ps.funds, funds);
    assert.equal(ps.find(card.uid).area, 'hand');
  }
  assert.ok(activate(h, card, ef.id, { branchIndex: 3 }).ok);
  assert.equal(ps.funds, funds - 1);
  assert.deepEqual(ps.round.duelLocks, []);
  const other = spellProbe(t, 'duelx:staple_1', [ef]);
  const before = other.ps.funds;
  assert.ok(activate(other.h, other.card, ef.id, { branchIndex: 2 }).ok);
  assert.equal(other.ps.funds, before - 2);
  assert.equal(other.ps.round.duelLocks.length, 1);
  for (const bad of [[], [{ op, cost: { funds: -1 } }], [{ op: { kind: 'unknown' } }], [{ op, lock: {} }]]) {
    assert.throws(() => activeProbe('bad', { kind: 'choose', branches: bad }));
  }
});

test('D1a sequence 条件按步骤重新检查，可选产能已满仍保留检索', (t) => {
  const add = { kind: 'addCounter', key: 'ammo', n: 1 };
  const ef = activeProbe('steps', { kind: 'sequence', steps: [
    { kind: 'search', field: 'yanShip', n: 1 },
    { optional: true, op: add },
    { kind: 'if', condition: { counterAtLeast: { key: 'ammo', n: 1 } }, op: { kind: 'funds', n: 3 } },
  ] });
  for (const [ammo, optional, expected] of [[0, true, 1], [0, false, 0], [5, true, 5]]) {
    const { h, ps, card } = spellProbe(t, 'duelx:staple_1', [ef]);
    ps.deck.unshift('p1:char_017_huang');
    ps.duelCounters.ammo = ammo;
    const funds = ps.funds;
    assert.ok(activate(h, card, ef.id, { optional }).ok);
    assert.equal(ps.offers.length, 1);
    assert.equal(ps.duelCounter('ammo'), expected);
    assert.equal(ps.funds, funds - 1 + (expected ? 3 : 0));
  }
  assert.throws(() => activeProbe('bad', { kind: 'sequence', steps: [add, { kind: 'nope' }] }));
});

test('D1a 检索后可选附着指定手牌，放弃追加不移动素材', (t) => {
  const ef = activeProbe('attach_after_search', { kind: 'sequence', steps: [
    { kind: 'search', field: 'yanShip', n: 1 },
    { kind: 'optional', op: { kind: 'attachMaterial', from: 'hand', field: 'yanShip' } },
  ] });
  for (const optional of [true, false]) {
    const { h, ps, card } = spellProbe(t, 'duelx:staple_1', [ef]);
    const host = give(h.m, ps, 'p1:char_017_huang');
    deploy(h, ps, host);
    const material = give(h.m, ps, 'p2:char_1033_swire2');
    ps.deck.unshift('p1:char_017_huang');
    assert.ok(activate(h, card, ef.id, { optional, hostUid: host.uid, materialUid: material.uid }).ok);
    assert.equal(ps.offers.length, 1);
    assert.equal(host.materials?.length ?? 0, Number(optional));
    if (optional) assert.equal(host.materials[0].uid, material.uid);
    else assert.equal(ps.find(material.uid).area, 'hand');
  }
});

test('D1a 必选步骤资源冲突整笔拒绝，预检不改资金、手牌或回合产量', (t) => {
  const add = { kind: 'addCounter', key: 'ammo', n: 1 };
  const ef = activeProbe('required', { kind: 'sequence', steps: [add, add] });
  const { h, ps, card } = spellProbe(t, 'duelx:staple_1', [ef]);
  ps.duelCounters.ammo = 4;
  const funds = ps.funds;
  assert.equal(ps.duelEffectsView().find((x) => x.id === ef.id).usable, false);
  assert.ok(activate(h, card, ef.id).error);
  assert.equal(ps.funds, funds);
  assert.equal(ps.find(card.uid).area, 'hand');
  assert.equal(ps.duelCounter('ammo'), 4);
  assert.equal(ps.round.ammoGainThisRound, 0);
});

test('D1a 通召与发动历史按回合重置，墓地排除苏生投影，整备快照按名去重', (t) => {
  const ef = activeProbe('history', { kind: 'funds', n: 1 }, { regions: ['board'] });
  const { h, ps } = probeMatch(t, [ef]);
  const p = give(h.m, ps, ANGEL);
  const why = (condition) => ps._duelConditionWhy({ condition }, p);
  const normal = { normalSummonedThisRound: 'lateranoShip' };
  assert.ok(why(normal));
  deploy(h, ps, p);
  assert.equal(why(normal), null);
  assert.ok(activate(h, p, ef.id).ok);
  assert.equal(why({ activatedFieldsThisRound: { field: 'lateranoShip', n: 1 } }), null);
  const kaz = 'p3:char_1014_nearl2';
  bury(h, ps, kaz);
  bury(h, ps, kaz);
  bury(h, ps, 'p3:char_1036_fang2');
  ps.graveEntries().at(-1).revived = 1;
  const distinct = { zone: 'grave', field: 'kazimierzShip', kind: 'operator', n: 1 };
  assert.equal(why({ distinct }), null);
  assert.ok(why({ distinct: { ...distinct, n: 2 } }));
  grantExtra(ps);
  deploy(h, ps, give(h.m, ps, 'p3:char_180_amgoat'));
  ps.addDuelCounter('yan', 2);
  ps.addDuelCounter('ammo', 3);
  ps.spendDuelCounter('ammo', 2);
  ps.round.excavatedNames.add('p2:char_1026_gvial2');
  ps.round.excavatedNames.add(ANGEL);
  const gear = giveItem(h.m, ps, GEAR);
  assert.ok(h.m.handle('p_0', { t: 'g.equip', itemUid: gear.uid, targetUid: p.uid }).ok);
  assert.equal(why({ distinctBoardEquipment: 1 }), null);
  assert.ok(why({ distinctBoardEquipment: 2 }));
  const snapshot = ps.battleInput().duelCombat.snapshot;
  assert.deepEqual(snapshot, { yan: 2, distinctBoardEquipment: 1, distinctGraveKazimierz: 1, distinctExcavated: 2,
    distinctExcavatedSargon: 1, ammoSpentThisRound: 2, distinctBoardLethania: 1 });
  h.toPrep(2);
  assert.equal(ps.round.normalSummonFieldsThisRound.size, 0);
  assert.equal(ps.round.activatedFieldsThisRound.lateranoShip, undefined);
  assert.equal(snapshot.ammoSpentThisRound, 2);
});

test('B2 锁仅约束命中门槛和来源的特殊召唤', (t) => {
  const { ps } = probeMatch(t, []);
  ps.round.duelLocks.push({ minTier: 4, fields: ['yanShip'] });
  assert.ok(ps.duelSpecialAllowed(GOLD, 'hand'));
  assert.equal(ps._matchesLock({ tier: 4, bonds: [], source: 'hand' }, ps.round.duelLocks[0]), false);
  ps.round.duelLocks.push({ source: 'grave', fields: ['kazimierzShip'] });
  assert.ok(ps.duelSpecialAllowed(GOLD, 'hand'));
  assert.equal(ps.duelSpecialAllowed(GOLD, 'grave'), false);
});

test('B2 协议校验多选、牌序、落点与素材下标', () => {
  const check = (args) => validateC2S({ t: 'g.activate', uid: 1, effectId: 'duelx.test', ...args });
  assert.equal(check({ order: [1, 0], pickIndices: [0, 2], tiles: [{ row: 9, col: 2 }], deckIdx: 0,
    equipUid: 2, hostUid: 3, materialIndices: [0, 3], targetZone: 'hand' }), null);
  for (const bad of [{ order: [0, 2] }, { pickIndices: [1, 1] }, { tiles: [{ row: -1, col: 1 }] },
    { deckIdx: -1 }, { materialIndices: [4] }, { hostUid: 0 }, { equipUid: '1' }, { targetZone: 'temp' }]) assert.ok(check(bad));
});

test('P4 冻结分区、上限、缩短和解冻装配只移动一次', (t) => {
  const shorten = activeProbe('short', { kind: 'shortenFreeze', n: 5 });
  const thaw = probe('thaw', { trigger: 'onThaw', op: { kind: 'equipFrom', from: 'frozen' } });
  const { h, ps } = probeMatch(t, [shorten], [thaw]);
  const a = give(h.m, ps, ANGEL);
  const host = give(h.m, ps, GOLD);
  deploy(h, ps, host);
  const gear = giveItem(h.m, ps, GEAR);
  assert.ok(ps.freezeHandCard(gear.uid, null, 3));
  assert.equal(ps.find(gear.uid), null);
  assert.equal(ps.exileEntries().length, 0);
  assert.equal(ps.freezeDeckTop(2, 3), 2);
  assert.equal(ps.freezeDeckTop(1), 0);
  assert.equal(ps.freezeHandCard(a.uid), false);
  assert.ok(activate(h, a, shorten.id, { freezeIdx: 0 }).ok);
  assert.equal(ps.duelFrozenView().entries[0].unlockRound, 2);
  assert.equal(activate(h, a, shorten.id, { freezeIdx: 0 }).error, 'BAD_TARGET');
  h.toPrep(2);
  assert.equal(ps.find(gear.uid).holder, host);
  assert.equal(host.items[0].actualRounds, 1);
  assert.equal(ps.hand.includes(gear), false);
  assert.equal(ps.duelFrozenView().entries.length, 2);
  assert.equal(ps.thawDuelFrozenHand(), 0);
  h.invariants();
});

test('B2 卡组直装限次、空栏拒绝、转移及本次献祭来源', (t) => {
  const deck = activeProbe('geardeck', { kind: 'equipFrom', from: 'deck', restrictDeckEquipThisRound: true });
  const hand = activeProbe('gearhand', { kind: 'equipFrom', from: 'hand' });
  const transfer = activeProbe('transfer', { kind: 'transferEquip' });
  const claim = activeProbe('claim', { kind: 'equipFrom', from: 'grave', fromSacrifice: true }, { cost: { sacrifice: 1 } });
  const { h, ps } = probeMatch(t, [deck, hand, transfer, claim]);
  const a = give(h.m, ps, ANGEL);
  const x = give(h.m, ps, GOLD);
  const y = give(h.m, ps, GOLD);
  deploy(h, ps, x);
  grantExtra(ps);
  deploy(h, ps, y);
  ps.deck.unshift(GEAR, GEAR);
  assert.ok(activate(h, a, deck.id, { deckIdx: 0, targetUid: x.uid }).ok);
  assert.equal(activate(h, a, deck.id, { deckIdx: 0, targetUid: y.uid }).error, 'BAD_TARGET');
  const first = x.items[0];
  assert.ok(activate(h, a, transfer.id, { equipUid: first.uid, targetUid: y.uid }).ok);
  assert.equal(x.items.length, 0);
  assert.equal(y.items[0], first);
  const item = giveItem(h.m, ps, GEAR);
  assert.ok(activate(h, a, hand.id, { equipUid: item.uid, targetUid: y.uid }).ok);
  const spare = giveItem(h.m, ps, GEAR);
  const funds = ps.funds;
  assert.equal(activate(h, a, hand.id, { equipUid: spare.uid, targetUid: y.uid }).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.equal(ps.find(spare.uid).area, 'hand');
  ps._detach(ps.find(spare.uid));
  ps.toGrave(spare, 'sacrifice');
  const args = { sacrificeUids: [y.uid], targetUid: x.uid };
  assert.equal(activate(h, a, claim.id, { ...args, equipUid: spare.uid }).error, 'BAD_TARGET');
  assert.ok(activate(h, a, claim.id, { ...args, equipUid: item.uid }).ok);
  assert.equal(x.items[0], item);
  assert.deepEqual(ps.graveEntries().filter((p) => p.kind === 'item').map((p) => p.uid), [spare.uid, first.uid]);
  h.invariants();
});

test('B2 自身回手按代价和效果分流，只有后者记名', (t) => {
  const cost = probe('pay', { trigger: 'onActivate', cost: { bounce: 1 } });
  const back = probe('back', { trigger: 'onActivate', op: { kind: 'bounceHand', target: 'self' } });
  const watch = ['cost', 'effect'].map((bounceReason) => probe('watch_' + bounceReason,
    { trigger: 'onSelfToHand', condition: { bounceReason } }));
  const { h, ps } = probeMatch(t, [cost, back, ...watch]);
  const a = give(h.m, ps, ANGEL);
  deploy(h, ps, a);
  assert.ok(activate(h, a, cost.id).ok);
  assert.equal(ps.round.effectBounceNames.size, 0);
  grantExtra(ps);
  deploy(h, ps, a);
  assert.ok(activate(h, a, back.id).ok);
  assert.deepEqual(ps.round.duelLog.map((e) => e.id), watch.map((e) => e.id));
  assert.deepEqual([...ps.round.effectBounceNames], [ANGEL]);
  h.invariants();
});

test('P3 接替继承、回合限额、取除触发及宿主回手清算', (t) => {
  const attach = activeProbe('attach', { kind: 'attachMaterial', from: 'hand' });
  const replace = activeProbe('replace', { kind: 'replaceHost', from: 'hand' });
  const detach = activeProbe('detach', { kind: 'funds', n: 2 }, { cost: { detach: 1 } });
  const watch = probe('detached', { condition: { graveReason: 'detach' } });
  const { h, ps } = probeMatch(t, [attach, replace, detach], [watch]);
  const a = give(h.m, ps, ANGEL);
  const host = give(h.m, ps, GOLD);
  deploy(h, ps, host);
  const mat = give(h.m, ps, GOLD);
  const next = give(h.m, ps, GOLD);
  const act = (ef, p, m) => activate(h, a, ef.id, { hostUid: p.uid, materialUid: m.uid });
  mat.fromRevive = true;
  assert.equal(act(attach, host, mat).error, 'BAD_TARGET');
  mat.fromRevive = false;
  assert.ok(act(attach, host, mat).ok);
  assert.equal(ps.find(mat.uid), null);
  assert.ok(act(replace, host, next).ok);
  assert.deepEqual(next.materials, [host, mat]);
  assert.equal(ps.round.materialAdds, 2);
  const spare = give(h.m, ps, GOLD);
  const funds = ps.funds;
  assert.equal(act(replace, next, spare).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.deepEqual(next.materials, [host, mat]);
  assert.ok(activate(h, a, detach.id, { hostUid: next.uid, materialIndices: [1] }).ok);
  assert.deepEqual(ps.round.duelLog.map((e) => e.id), [watch.id]);
  assert.ok(ps.bounceHand(next.uid).ok);
  assert.deepEqual(ps.graveEntries().map((e) => e.reason), ['detach', 'effect']);
  assert.equal(ps.round.duelLog.length, 1);
  h.invariants();
});

test('P3 墓地和卡组附着，四素材接替拒绝并保持牌序，主动取除', (t) => {
  const grave = activeProbe('g', { kind: 'attachMaterial', from: 'grave' });
  const deck = activeProbe('d', { kind: 'attachMaterial', from: 'deck' });
  const replace = activeProbe('r', { kind: 'replaceHost', from: 'deck' });
  const detach = activeProbe('cut', { kind: 'detachMaterial', n: 2 });
  const { h, ps } = probeMatch(t, [grave, deck, replace, detach]);
  const a = give(h.m, ps, ANGEL);
  const host = give(h.m, ps, GOLD);
  deploy(h, ps, host);
  const act = (ef, more) => activate(h, a, ef.id, { hostUid: host.uid, ...more });
  bury(h, ps, GOLD);
  assert.ok(act(grave, { graveIdx: 0 }).ok);
  assert.equal(ps.graveEntries().length, 0);
  for (let i = 0; i < 3; i++) {
    if (i === 1) h.toPrep(2);
    ps.deck.unshift(GOLD);
    assert.ok(act(deck, { deckIdx: 0 }).ok);
  }
  h.toPrep(3);
  ps.deck.unshift(GOLD);
  const before = ps.deck.slice();
  const funds = ps.funds;
  assert.equal(host.materials.length, 4);
  assert.equal(act(replace, { deckIdx: 0 }).error, 'BAD_TARGET');
  assert.equal(ps.round.materialAdds, 0);
  assert.deepEqual(ps.deck, before);
  assert.equal(ps.funds, funds);
  assert.equal(host.materials.length, 4);
  assert.ok(act(detach, { materialIndices: [3, 0] }).ok);
  assert.equal(host.materials.length, 2);
  assert.deepEqual(ps.graveEntries().slice(-2).map((e) => e.reason), ['detach', 'detach']);
  h.invariants();
});

test('P4 无宿主时冻结装备只回手一次，普通墓地可直装', (t) => {
  const equip = activeProbe('gravegear', { kind: 'equipFrom', from: 'grave' });
  const { h, ps } = probeMatch(t, [equip]);
  const gear = giveItem(h.m, ps, GEAR);
  assert.ok(ps.freezeHandCard(gear.uid));
  h.toPrep(2);
  assert.equal(ps.hand.filter((p) => p === gear).length, 1);
  assert.equal(ps.thawDuelFrozenHand(), 0);
  ps._detach(ps.find(gear.uid));
  ps.toGrave(gear, 'effect');
  const a = give(h.m, ps, ANGEL);
  const host = give(h.m, ps, GOLD);
  deploy(h, ps, host);
  assert.ok(activate(h, a, equip.id, { targetUid: host.uid, graveIdx: 0 }).ok);
  assert.equal(host.items[0].uid, gear.uid);
  assert.equal(ps.graveEntries().length, 0);
  h.invariants();
});

test('B schema rejects malformed locks, permits, counts and filters', () => {
  for (const op of [
    { kind: 'grantExtraNormal', maxTier: 7 }, { kind: 'extraSummon', n: 2 },
    { kind: 'excavate', n: 1, pick: 2, to: 'hand' }, { kind: 'reorderTop', n: 0 },
    { kind: 'sendDeckToGrave', excludeSameName: 1 },
  ]) assert.throws(() => activeProbe('bad', op));
  for (const lock of [{ scope: 'before' }, { scope: 'after', fields: 'yanShip' }, { scope: 'after', minTier: 0 }]) {
    assert.throws(() => probe('bad', { lock }));
  }
});

test('B-01..03 全回合追溯、发动后叠加、多字段取交集、通常召唤豁免', (t) => {
  const full = activeProbe('full', { kind: 'funds', n: 2 }, {
    lock: { scope: 'fullRound', fields: ['yanShip'] }, limit: { per: 'turn', n: 1 },
  });
  const after = activeProbe('after', { kind: 'funds', n: 2 }, { lock: { scope: 'after', fields: ['yanShip', 'lateranoShip'] } });
  const tier = activeProbe('tier', { kind: 'funds', n: 2 }, { lock: { scope: 'after', minTier: 4, fields: ['yanShip'] } });
  const revive = activeProbe('rev', { kind: 'revive', hpRatio: 0.5 });
  const { h, ps } = probeMatch(t, [full, after, tier, revive]);
  const card = give(h.m, ps, ANGEL);
  const free = give(h.m, ps, GOLD);
  free.duelFreeDeploy = true;
  deploy(h, ps, free);
  assert.deepEqual(ps.round.duelSpecialSummons.map((p) => p.source), ['hand']);
  const funds = ps.funds;
  assert.equal(activate(h, card, full.id).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.equal(ps._duelUsed(card, full), 0);
  for (const ef of [after, tier]) assert.ok(activate(h, card, ef.id).ok);
  assert.equal(ps.duelSpecialAllowed(ANGEL, 'hand'), true);
  assert.equal(ps.duelSpecialAllowed('p1:char_017_huang', 'deck'), true);
  bury(h, ps, GOLD);
  const [row, col] = legalTile(ps, { kind: 'chess', id: GOLD });
  assert.equal(activate(h, card, revive.id, { row, col }).error, 'BAD_TARGET');
  deploy(h, ps, give(h.m, ps, GOLD));
  assert.equal(ps.round.duelSpecialSummons.length, 1);
  h.toPrep(2);
  assert.deepEqual(ps.round.duelLocks, []);
  assert.deepEqual(ps.round.duelSpecialSummons, []);
  assert.ok(activate(h, card, full.id).ok);
});

test('B-06 限定追加先用基础次数，重复授予和错误字段或阶位均零消耗', (t) => {
  const grant = activeProbe('grant', { kind: 'grantExtraNormal', allowedFields: ['lateranoShip', 'yanShip'], maxTier: 3 });
  const again = activeProbe('again', { kind: 'extraSummon', n: 1 }, { limit: { per: 'game', n: 1 } });
  const { h, ps } = probeMatch(t, [grant, again]);
  const card = give(h.m, ps, ANGEL);
  assert.ok(activate(h, card, grant.id).ok);
  const funds = ps.funds;
  assert.equal(activate(h, card, again.id).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.equal(ps._duelUsed(card, again), 0);
  deploy(h, ps, give(h.m, ps, GOLD));
  for (const id of [GOLD, 'p1:char_017_huang']) {
    const p = give(h.m, ps, id);
    const [row, col] = legalTileFor(h.m, ps, id);
    assert.equal(h.m.handle('p_0', { t: 'g.move', uid: p.uid, to: { area: 'board', row, col } }).error, 'BAD_TARGET');
    assert.equal(ps.round.extraNormalPermit.remaining, 1);
  }
  deploy(h, ps, card);
  assert.equal(ps.round.extraNormalPermit.remaining, 0);
  assert.equal(ps.round.summons, 2);
  assert.deepEqual(ps.round.duelSpecialSummons, []);
  h.invariants();
});

test('D2-L01..04 周期产量、实际耗弹、跨回合截断与重置', (t) => {
  const prod = activeProbe('prod', { kind: 'addCounter', key: 'ammo', n: 2 });
  const { h, ps } = probeMatch(t, [prod]);
  const card = give(h.m, ps, ANGEL);
  assert.equal(ps.addDuelCounter('yan', 9), 4);
  assert.equal(ps.addDuelCounter('ammo', 9), 5);
  ps.spendDuelCounter('ammo', 1);
  const funds = ps.funds;
  assert.equal(activate(h, card, prod.id).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.equal(ps.privateView().duel.ammoSpentThisRound, 1);
  h.toPrep(2);
  assert.equal(ps.duelCounter('ammo'), 2);
  assert.equal(ps.duelCounter('yan'), 4);
  assert.deepEqual([ps.round.ammoSpentThisRound, ps.round.ammoGainThisRound, ps.round.yanGainThisRound], [0, 0, 0]);
  assert.ok(activate(h, card, prod.id).ok);
  assert.equal(ps.round.ammoGainThisRound, 2);
});

test('排序不计翻掘，翻掘按索引选牌，剩余按原序回底，精准送墓仅命中指定卡', (t) => {
  const sort = activeProbe('sort', { kind: 'reorderTop', n: 3 });
  const dig = activeProbe('dig', { kind: 'excavate', n: 3, pick: 1, to: 'hand' });
  const send = activeProbe('send', { kind: 'sendDeckToGrave', field: 'yanShip', tier: 4, excludeSameName: true });
  const { h, ps } = probeMatch(t, [sort, dig, send]);
  const card = give(h.m, ps, ANGEL);
  const yan = 'p1:char_017_huang';
  ps.deck = [GOLD, ANGEL, GOLD, yan];
  const funds = ps.funds;
  assert.equal(activate(h, card, sort.id, { order: [1, 1, 0] }).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.ok(activate(h, card, sort.id, { order: [1, 0, 2] }).ok);
  assert.deepEqual(ps.deck, [ANGEL, GOLD, GOLD, yan]);
  assert.equal(ps.round.excavatedNames.size, 0);
  assert.ok(activate(h, card, dig.id, { pickIndices: [1] }).ok);
  assert.deepEqual(ps.deck, [yan, ANGEL, GOLD]);
  assert.ok(ps.hand.some((p) => p?.id === GOLD));
  assert.equal(ps.graveEntries().length, 0);
  assert.deepEqual(ps.privateView().duel.excavatedNames, [ANGEL, GOLD]);
  assert.equal(activate(h, card, send.id, { deckIdx: 1 }).error, 'BAD_TARGET');
  const seq = ps.deckSeq ?? 0;
  assert.ok(activate(h, card, send.id, { deckIdx: 0 }).ok);
  assert.equal(ps.deckSeq, seq + 1);
  assert.deepEqual(ps.graveEntries().map((e) => [e.id, e.reason]), [[yan, 'effect']]);
  h.toPrep(2);
  assert.equal(ps.round.excavatedNames.size, 0);
  assert.deepEqual([...ps.duelExcavatedRounds], [1]);
});

test('短牌库翻掘特召校验来源锁、落点与历史', (t) => {
  const dig = activeProbe('deploy', { kind: 'excavate', n: 5, pick: 1, to: 'board' },
    { lock: { scope: 'fullRound', fields: ['preciShip'], source: 'deck' } });
  const { h, ps } = probeMatch(t, [dig]);
  const card = give(h.m, ps, ANGEL);
  ps.deck = [ANGEL, GOLD];
  const [row, col] = legalTile(ps, { kind: 'chess', id: GOLD });
  assert.equal(activate(h, card, dig.id, { pickIndices: [0], row, col }).error, 'BAD_TARGET');
  assert.equal(activate(h, card, dig.id, { pickIndices: [1], row: -1, col }).error, 'BAD_TARGET');
  assert.deepEqual(ps.deck, [ANGEL, GOLD]);
  assert.ok(activate(h, card, dig.id, { pickIndices: [1], row, col }).ok);
  assert.deepEqual(ps.deck, [ANGEL]);
  assert.equal(ps.round.duelSpecialSummons[0].source, 'deck');
  assert.equal(ps.round.summons, 0);
  assert.equal(ps.duelSpecialAllowed(GOLD, 'grave'), true);
  h.invariants();
});

test('g.activate 只能指定 uid 或完整的区域坐标，五元组拒绝非法区域及代价', () => {
  const check = (source) => validateC2S({ t: 'g.activate', effectId: 'duelx.x', ...source });
  for (const zone of ['grave', 'exile']) {
    for (const zoneIdx of [0, 500]) assert.equal(check({ zone, zoneIdx }), null);
    for (const zoneIdx of [-1, 501, 0.5, '1', undefined]) assert.ok(check({ zone, zoneIdx }));
    assert.ok(check({ zone, zoneIdx: 0, uid: 1 }));
  }
  for (const bad of [{}, { zoneIdx: 0 }, { zone: 'hand', zoneIdx: 0 }, { uid: 1, zone: 'grave' }]) assert.ok(check(bad));
  for (const regions of [[], 'board', ['temp'], ['hand', 'hand']]) assert.throws(() => probe('bad', { regions }));
  for (const reveal of [0, -1, 1.5, {}, { n: 1, field: 1 }, { n: 1, kind: false }]) {
    assert.throws(() => probe('bad', { cost: { reveal } }));
  }
  for (const cost of [{ banishSelf: 1 }, { returnSelfDeckBottom: 'yes' }, { banishSelf: true, returnSelfDeckBottom: true }]) {
    assert.throws(() => probe('bad', { cost }));
  }
  assert.throws(() => probe('bad', { limit: { per: 'turn', n: 1, passive: 1 } }));
});

test('默认干员限场上，显式手牌展示不能选自身，永续不记账', (t) => {
  const board = probe('board', { trigger: 'onActivate' });
  const show = probe('show', { trigger: 'onActivate', regions: ['hand'], cost: { reveal: 1 },
    limit: { per: 'turn', n: 1, passive: true, scope: 'cardName' } });
  const { h, ps } = probeMatch(t, [board, show]);
  const a = give(h.m, ps, ANGEL);
  assert.deepEqual(ps.duelEffectsView().map((v) => [v.id, v.usable]), [[show.id, false]]);
  assert.equal(activate(h, a, board.id).error, 'BAD_TARGET');
  assert.equal(activate(h, a, show.id).error, 'BAD_TARGET');
  give(h.m, ps, GOLD);
  const hand = ps.hand.slice();
  for (let i = 0; i < 2; i++) assert.deepEqual(activate(h, a, show.id), { ok: true });
  assert.deepEqual(ps.hand, hand);
  assert.equal(ps.graveEntries().length, 0);
  assert.equal(ps.duelNameUsed.turn.size, 0);
  deploy(h, ps, a);
  assert.equal(activate(h, a, show.id).error, 'BAD_TARGET');
  assert.deepEqual(activate(h, a, board.id), { ok: true });
  h.invariants();
});

function bury(h, ps, id) {
  const p = give(h.m, ps, id);
  ps._detach(ps.find(p.uid));
  ps.toGrave(p, 'effect');
  ps.recompute();
}

const nameLimit = { per: 'turn', n: 1, scope: 'cardName' };

test('16D-2a 翻掘多名干员时先完成落场，再按选中顺序结算特召诱发', (t) => {
  const dig = probe('dig', { trigger: 'onNormalSummon', regions: ['board'],
    op: { kind: 'excavate', n: 3, pick: 2, to: 'board', cardType: 'chess' } });
  const arrival = probe('dig_arrival', { trigger: 'onSpecialSummon', regions: ['board'],
    condition: { boardFieldAtLeast: { field: 'preciShip', n: 2 } }, limit: nameLimit });
  const { h, ps } = probeMatch(t, [dig], [arrival]);
  ps.deck = [GEAR, GOLD, GOLD];
  const a = give(h.m, ps, ANGEL);
  const funds = ps.funds;
  const seen = [];
  const original = ps.triggerDuelEffects.bind(ps);
  t.mock.method(ps, 'triggerDuelEffects', (trigger, opts) => {
    if (trigger === 'onSpecialSummon') seen.push(ps._hosts().length);
    return original(trigger, opts);
  });
  deploy(h, ps, a);
  assert.deepEqual(seen, [3, 3]);
  assert.deepEqual(ps.deck, [GEAR]);
  assert.deepEqual(ps.round.duelSpecialSummons.map((p) => p.source), ['deck', 'deck']);
  assert.equal(ps.funds, funds + 1);
  assert.deepEqual(ps.round.duelLog.map((x) => x.id), [arrival.id, dig.id]);
});

test('16D-2a 墓地支付后来源下标改变仍准确自召，不能支付自身', (t) => {
  const ef = activeProbe('grave_cost', { kind: 'deploySelf' }, { regions: ['grave'], limit: nameLimit,
    cost: { funds: 2, graveCost: { action: 'recycle', n: 2, cardType: 'chess' } } });
  const { h, ps } = probeMatch(t, [ef]);
  for (const id of [GOLD, 'p1:char_017_huang', ANGEL, ANGEL]) bury(h, ps, id);
  const [row, col] = legalTileFor(h.m, ps, ANGEL);
  const run = (pickIndices) => h.m.handle('p_0', { t: 'g.activate', effectId: ef.id, zone: 'grave', zoneIdx: 2,
    row, col, pickIndices });
  const funds = ps.funds;
  assert.equal(run([0, 2]).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.ok(run([0, 1]).ok);
  assert.deepEqual(ps.graveEntries().map((e) => e.revived), [1, 0]);
  assert.equal(ps.funds, funds - 2);
});

test('16D-2a 解冻自召没有合法空位时不付费、不记次、不写流水', (t) => {
  const ef = probe('no_tile', { trigger: 'onThaw', regions: ['hand'], cost: { funds: 2 },
    limit: nameLimit, op: { kind: 'deploySelf' } });
  const { h, ps } = probeMatch(t, [ef]);
  const a = give(h.m, ps, ANGEL);
  const funds = ps.funds;
  t.mock.method(ps, '_legal', () => false);
  const piece = { kind: 'chess', id: GOLD, uid: 10000 };
  assert.equal(ps.triggerDuelEffects('onThaw', { piece }), 0);
  assert.equal(ps._duelUsed(a, ef), 0);
  assert.equal(ps.funds, funds);
  assert.ok(!ps.round.duelLog?.some((x) => x.id === ef.id));
  assert.equal(ps.find(a.uid).area, 'hand');
});

test('16D-2a 拒绝非法费用选项、冻结时长与区域', () => {
  const option = { counter: { key: 'yan', n: 1 } };
  for (const costOptions of [[], [option], [option, { sendEquip: { from: 'grave', n: 1 } }],
    [option, { sendEquip: { from: 'board', n: 0 } }]]) {
    assert.throws(() => probe('bad', { costOptions }));
  }
  assert.throws(() => probe('bad', { condition: { thawedThisRound: { minActualRounds: 0 } } }));
  assert.throws(() => probe('bad', { condition: { distinctActivated: { zone: 'deck', field: 'yanShip', n: 1 } } }));
  assert.throws(() => probe('bad', { op: { kind: 'addPersonalCounter', key: 'growth', n: 1, cap: 5, artsPct: -1 } }));
});

test('16D-2a 通召只触发落场者，精准堆墓按牌序跳过同名，失败不占次', (t) => {
  const ef = probe('landing', { trigger: 'onNormalSummon', regions: ['board'], limit: nameLimit,
    cost: { funds: 1 }, op: { kind: 'sendDeckToGrave', cardType: 'chess', excludeSameName: true } });
  const { h, ps } = probeMatch(t, [ef]);
  const a = give(h.m, ps, ANGEL);
  const b = give(h.m, ps, ANGEL);
  ps.deck = [ANGEL, GEAR];
  const funds = ps.funds;
  deploy(h, ps, a);
  assert.equal(ps.funds, funds);
  assert.equal(ps._duelUsed(a, ef), 0);
  ps.deck.push(GOLD, 'p1:char_017_huang');
  grantExtra(ps);
  deploy(h, ps, b);
  assert.equal(ps.graveEntries().at(-1).id, GOLD);
  assert.equal(ps.funds, funds - 1);
  assert.equal(ps._duelUsed(a, ef), 1);
  assert.equal(ps.triggerDuelEffects('onNormalSummon', { piece: a }), 0);
  assert.equal(ps.round.duelLog.filter((x) => x.id === ef.id).length, 1);
  assert.equal(ps.triggerDuelEffects('onSpecialSummon', { piece: { kind: 'token' } }), 0);
});

test('16D-2a 墓地自召遵守来源锁，精确苏生，离场除外，墓地发动按双字段统计', (t) => {
  const ef = activeProbe('self_grave', { kind: 'deploySelf' }, { regions: ['grave'], limit: nameLimit });
  const arrival = probe('special', { trigger: 'onSpecialSummon', regions: ['board'], limit: nameLimit });
  const { h, ps } = probeMatch(t, [], [ef, arrival]);
  bury(h, ps, ANGEL);
  bury(h, ps, GOLD);
  const [row, col] = legalTileFor(h.m, ps, GOLD);
  const run = () => h.m.handle('p_0', { t: 'g.activate', effectId: ef.id, zone: 'grave', zoneIdx: 1, row, col });
  const funds = ps.funds;
  ps.round.duelLocks.push({ source: 'grave', fields: ['yanShip'] });
  assert.equal(run().error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  ps.round.duelLocks.pop();
  assert.ok(run().ok);
  assert.equal(ps.graveEntries()[1].revived, 1);
  assert.equal(ps.graveEntries()[0].revived, 0);
  const body = ps._hosts().find((p) => p.id === GOLD);
  assert.ok(body.fromRevive);
  assert.equal(ps.round.duelSpecialSummons.at(-1).source, 'grave');
  assert.equal(ps.round.duelLog.at(-1).id, arrival.id);
  assert.equal(ps.funds, funds);
  const why = (field) => ps._duelConditionWhy({ condition: { distinctActivated: { field, zone: 'grave', n: 1 } } }, body);
  assert.equal(why('preciShip'), null);
  assert.equal(why('skillfulShip'), null);
  assert.ok(why('yanShip'));
  assert.ok(ps.bounceHand(body.uid).ok);
  assert.equal(ps.exileEntries().at(-1).id, GOLD);
  h.toPrep(2);
  assert.ok(why('preciShip'));
});

test('16D-2a 自身送墓从普通除外区回墓，诱发回洗不触碰冻结区', (t) => {
  const ef = probe('exile_back', { regions: ['grave'], limit: nameLimit,
    op: { kind: 'recover', from: 'exile', to: 'grave', cardType: 'chess' } });
  const wash = probe('wash', { regions: ['grave'], limit: nameLimit,
    op: { kind: 'recover', to: 'deck', cardType: 'chess', excludeSameName: true } });
  const { h, ps } = probeMatch(t, [ef, wash]);
  ps._exileEntry({ id: GOLD, kind: 'chess', uid: 777 }, 'effect');
  ps.deck = [ANGEL];
  bury(h, ps, ANGEL);
  assert.equal(ps.exileEntries().length, 0);
  assert.deepEqual(ps.graveEntries().map((e) => e.id), [ANGEL]);
  assert.ok(ps.deck.includes(GOLD));
  assert.deepEqual(ps.round.duelLog.map((x) => x.id), [ef.id, wash.id]);
});

test('16D-2a 解冻监听手卡自召，实际冻结时长按字段判断并在回合重置', (t) => {
  const ef = probe('snow', { trigger: 'onThaw', regions: ['hand'], limit: nameLimit,
    op: { kind: 'deploySelf', thawField: 'preciShip' } });
  const { h, ps } = probeMatch(t, [ef]);
  const a = give(h.m, ps, ANGEL);
  const frozen = give(h.m, ps, GOLD);
  const cond = probe('duration', { condition: { thawedThisRound: { field: 'skillfulShip', minActualRounds: 2 } } });
  assert.ok(ps.freezeHandCard(frozen.uid, null, 2));
  h.toPrep(2);
  assert.ok(ps._duelConditionWhy(cond, a));
  const [r, c] = legalTile(ps, a);
  h.toPrep(3);
  assert.equal(ps._duelConditionWhy(cond, a), null);
  assert.equal(ps.board.get(r + ',' + c), a);
  assert.equal(ps.round.duelSpecialSummons.at(-1).source, 'hand');
  assert.ok(ps.round.duelLog.some((x) => x.id === ef.id));
  h.toPrep(4);
  assert.ok(ps._duelConditionWhy(cond, a));
});

test('16D-2a 二选一显式失败不换支，缺省按顺序支付，场上装备不复制', async (t) => {
  const counter = { counter: { key: 'yan', n: 3 } };
  const make = (from, n) => activeProbe('pay_' + from, { kind: 'funds', n: 1 }, {
    cost: { funds: 2 }, costOptions: [counter, { sendEquip: { from, n } }], limit: nameLimit,
  });
  const hand = make('hand', 1);
  const board = make('board', 2);
  const { formatDuelEffect } = await import('../../public/js/ui/duelx/effectText.js');
  assert.match(formatDuelEffect(board).costText, /资金 2.*炎佑指示物 3.*场上装备 2/);
  const { h, ps } = probeMatch(t, [hand, board]);
  const a = give(h.m, ps, ANGEL);
  const host = give(h.m, ps, GOLD);
  deploy(h, ps, host);
  const gear = giveItem(h.m, ps, GEAR);
  const funds = ps.funds;
  assert.equal(activate(h, a, hand.id, { branchIndex: 0 }).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.equal(ps._duelUsed(a, hand), 0);
  assert.ok(activate(h, a, hand.id).ok);
  assert.equal(ps.find(gear.uid), null);
  assert.equal(ps.graveEntries().at(-1).reason, 'cost');
  for (let i = 0; i < 2; i++) {
    const item = giveItem(h.m, ps, GEAR);
    ps._detach(ps.find(item.uid));
    host.items.push(item);
  }
  ps.duelCounters.yan = 3;
  const uid = host.items[0].uid;
  assert.equal(activate(h, a, board.id, { branchIndex: 1, discardUids: [uid, uid] }).error, 'BAD_TARGET');
  assert.equal(host.items.length, 2);
  assert.ok(activate(h, a, board.id, { branchIndex: 1 }).ok);
  assert.equal(ps.duelCounter('yan'), 3);
  assert.equal(host.items.length, 0);
  assert.equal(ps.graveEntries().filter((e) => e.reason === 'cost').length, 3);
  assert.equal(ps.funds, funds - 2);
});

test('墓地发动、展示筛选、除外与原顺序回底，卡名共享跨区有效', (t) => {
  const limit = { per: 'game', n: 1, scope: 'cardName' };
  const banish = probe('banish', { trigger: 'onActivate', regions: ['grave'], limit,
    cost: { funds: 2, banishSelf: true, reveal: { n: 1, field: 'yanShip', kind: 'chess' } } });
  const bottom = probe('bottom', { trigger: 'onActivate', regions: ['exile'], cost: { returnSelfDeckBottom: true } });
  const { h, ps } = probeMatch(t, [banish, bottom]);
  bury(h, ps, ANGEL);
  bury(h, ps, ANGEL);
  const run = (zone, effectId, zoneIdx = 0) => h.m.handle('p_0', { t: 'g.activate', zone, zoneIdx, effectId });
  const funds = ps.funds;
  giveItem(h.m, ps, spellOf('yanShip', 'search'));
  assert.equal(ps.duelEffectsView().find((v) => v.zone === 'grave').usable, false);
  assert.equal(run('grave', banish.id).error, 'BAD_TARGET');
  assert.equal(run('grave', bottom.id).error, 'BAD_TARGET');
  assert.equal(run('grave', banish.id, 2).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.equal(ps.duelNameUsed.game.size, 0);
  assert.equal(ps.graveEntries().length, 2);
  const shown = give(h.m, ps, 'p1:char_017_huang');
  const row = ps.privateView().duel.effects.find((v) => v.zone === 'grave');
  assert.equal(row.zoneIdx, 0);
  assert.equal(row.usable, true);
  assert.ok(!Object.hasOwn(row, 'uid'));
  assert.deepEqual(run('grave', banish.id), { ok: true });
  assert.equal(ps.funds, funds - 1);
  assert.equal(ps.find(shown.uid).area, 'hand');
  assert.equal(ps.graveEntries().length, 1);
  assert.equal(ps.exileEntries()[0].id, ANGEL);
  assert.equal(run('grave', banish.id).error, 'RATE');
  assert.ok(ps.duelEffectsView().some((v) => v.zone === 'exile' && v.zoneIdx === 0 && v.usable));
  const deck = ps.deck.slice();
  const seq = ps.deckSeq;
  assert.deepEqual(run('exile', bottom.id), { ok: true });
  assert.deepEqual(ps.deck, [...deck, ANGEL]);
  assert.equal(ps.deckSeq, seq);
  assert.equal(ps.exileEntries().length, 0);
  h.invariants();
});

test('墓地回底不能苏生自身，移出来源后仍苏生原索引目标，已苏生行不可发动', (t) => {
  const ef = probe('back', { trigger: 'onActivate', regions: ['grave'], cost: { returnSelfDeckBottom: true, funds: 1 },
    op: { kind: 'revive', hpRatio: 0.5 } });
  const { h, ps } = probeMatch(t, [ef]);
  bury(h, ps, ANGEL);
  assert.equal(ps.duelEffectsView()[0].usable, false);
  bury(h, ps, ANGEL);
  const [row, col] = legalTile(ps, { kind: 'chess', id: ANGEL });
  const run = (graveIdx) => h.m.handle('p_0', { t: 'g.activate', zone: 'grave', zoneIdx: 0, effectId: ef.id, graveIdx, row, col });
  const before = ps.funds;
  assert.equal(run(0).error, 'BAD_TARGET');
  assert.equal(ps.funds, before);
  assert.deepEqual(run(1), { ok: true });
  assert.equal(ps.graveEntries()[0].revived, 1);
  assert.equal(ps.deck.at(-1), ANGEL);
  assert.equal(run(0).error, 'BAD_TARGET');
  assert.ok(!ps.duelEffectsView().some((v) => v.zone === 'grave'));
  h.invariants();
});

for (const [key, cap] of [['yan', 10], ['ammo', 5]]) {
  test('A-02 ' + key + ' 满额不移动、不扣费、不记账，未满时封顶', (t) => {
    const ef = probe('cap', { trigger: 'onActivate', regions: ['grave'], cost: { funds: 2, banishSelf: true },
      op: { kind: 'addCounter', key, n: 3 }, limit: { per: 'turn', n: 1 } });
    const { h, ps } = probeMatch(t, [ef]);
    bury(h, ps, ANGEL);
    const run = () => h.m.handle('p_0', { t: 'g.activate', zone: 'grave', zoneIdx: 0, effectId: ef.id });
    ps.duelCounters[key] = cap; // carried stock, independent of this round's production
    const funds = ps.funds;
    assert.equal(ps.duelEffectsView()[0].why, '指示物已达上限');
    assert.equal(run().detail, '指示物已达上限');
    assert.equal(ps.funds, funds);
    assert.equal(ps.exileEntries().length, 0);
    assert.equal(ps.graveEntries().length, 1);
    assert.equal(ps.spendDuelCounter(key, 1), true);
    assert.deepEqual(run(), { ok: true });
    assert.equal(ps.duelCounter(key), cap);
    assert.equal(ps.funds, funds - 2);
    h.invariants();
  });
}

test('v0.4 schema: scope, sharedGroup and both grave filters are checked', () => {
  const limit = { per: 'turn', n: 1 };
  for (const scope of ['instance', 'cardName']) probe('ok', { limit: { ...limit, scope } });
  for (const bad of [{ scope: 'card' }, { sharedGroup: 1 }, { sharedGroup: ' ' }]) {
    assert.throws(() => probe('bad', { limit: { ...limit, ...bad } }), /limit/);
  }
  for (const graveReason of ['any', 'effect', 'cost', 'sacrifice', 'detach']) {
    probe('ok', { condition: { graveReason }, op: { kind: 'funds', n: 1, graveReason } });
  }
  for (const graveReason of ['sold', 'overflow', 'mill', null]) {
    assert.throws(() => probe('bad', { condition: { graveReason } }), /graveReason/);
    assert.throws(() => probe('bad', { op: { kind: 'draw', n: 1, graveReason } }), /graveReason/);
  }
});

test('v0.4 同名共享①②，弹回、换实例、苏生均不能重置，下一回合只恢复 turn', (t) => {
  const limit = { scope: 'cardName', sharedGroup: 'turn_shared', per: 'turn', n: 1 };
  const one = probe('one', { trigger: 'onActivate', regions: ['board', 'hand'], limit });
  const two = probe('two', { trigger: 'onActivate', regions: ['board', 'hand'], limit, cost: { funds: 2 } });
  const game = probe('game', { trigger: 'onActivate', regions: ['board', 'hand'], limit: { scope: 'cardName', per: 'game', n: 1 } });
  const { h, ps } = probeMatch(t, [one, two, game]);
  const a = give(h.m, ps, ANGEL);
  const b = give(h.m, ps, ANGEL);
  deploy(h, ps, a);
  assert.deepEqual(activate(h, a, one.id), { ok: true });
  assert.deepEqual(activate(h, a, game.id), { ok: true });
  assert.equal(ps._duelLimitKey(b, two), ANGEL + ':turn_shared');
  const funds = ps.funds;
  assert.equal(activate(h, b, two.id).error, 'RATE');
  assert.equal(ps.funds, funds);
  assert.equal(ps.bounceHand(a.uid).ok, true);
  assert.equal(activate(h, a, two.id).error, 'RATE');
  ps._detach(ps.find(a.uid));
  ps.toGrave(a, 'effect');
  const [row, col] = legalTileFor(h.m, ps, ANGEL);
  assert.equal(ps._duelOpRevive({ hpRatio: 0.5 }, { graveIdx: 0, row, col }), true);
  const revived = [...ps.board.values()].find((p) => p.fromRevive);
  assert.notEqual(revived.uid, a.uid);
  assert.equal(activate(h, revived, one.id).error, 'RATE');
  h.toPrep(2);
  assert.deepEqual(activate(h, b, two.id), { ok: true });
  assert.equal(activate(h, revived, one.id).error, 'RATE');
  assert.equal(activate(h, b, game.id).error, 'RATE');
  h.invariants();
});

test('v0.4 自身送墓按原因过滤，先监听后自身，跳过选牌代价与除外', (t) => {
  const any = probe('any');
  const filtered = ['effect', 'cost', 'sacrifice', 'detach'].map((graveReason, i) => probe(graveReason,
    i % 2 ? { condition: { graveReason } } : { op: { kind: 'funds', n: 1, graveReason } }));
  const watch = probe('watch', { trigger: 'onToGrave', condition: { graveReason: 'effect' } });
  const { h, ps } = probeMatch(t, [any, ...filtered, probe('skip', { cost: { discard: 1 } }),
    probe('skip2', { cost: { sacrifice: 1 } }), probe('condition', { condition: { counterAtLeast: { key: 'yan', n: 3 } } })], [watch]);
  give(h.m, ps, GOLD);
  for (const reason of Object.values(DUEL_GRAVE_REASONS)) {
    const card = give(h.m, ps, ANGEL);
    ps._detach(ps.find(card.uid));
    const start = ps.round.duelLog.length;
    const before = ps.funds;
    ps.toGrave(card, reason);
    const expected = reason === 'effect' ? [watch.id, any.id] : [any.id];
    if (['effect', 'cost', 'sacrifice', 'detach'].includes(reason)) expected.push('duelx.probe_' + reason);
    assert.equal(ps.graveEntries().at(-1).reason, reason);
    assert.deepEqual(ps.round.duelLog.slice(start).map((x) => x.id), expected);
    assert.equal(ps.funds, before + expected.length);
  }
  const exiled = give(h.m, ps, ANGEL);
  ps._detach(ps.find(exiled.uid));
  exiled.fromRevive = true;
  const before = ps.round.duelLog.length;
  ps.toGrave(exiled, 'effect');
  assert.equal(ps.round.duelLog.length, before);
  assert.equal(ps.exileEntries().at(-1).id, ANGEL);
  assert.equal(ps.graveEntries().length, Object.keys(DUEL_GRAVE_REASONS).length);
  ps.recompute();
  h.invariants();
});

test('v0.4 堆墓自身触发：递归前预占卡名限次，实例限次彼此独立', (t) => {
  const mill = probe('mill', { op: { kind: 'mill', n: 1, graveReason: 'effect' },
    limit: { per: 'turn', n: 1, scope: 'cardName' } });
  const own = probe('own', { limit: { per: 'turn', n: 1 } });
  const { ps } = probeMatch(t, [mill, own]);
  ps.deck.unshift(ANGEL, ANGEL, ANGEL);
  assert.equal(ps.millDeck(1), 1);
  assert.deepEqual(ps.round.duelLog.map((x) => x.id), [own.id, mill.id, own.id]);
  assert.equal(ps.graveEntries().length, 2);
  assert.equal(ps._duelGraveDepth, 0);
});

// ---- M5#13：被动触发流水 + 视图元数据 ---------------------------------------------------------------------------

test('M5#13：onToGrave / onRoundStart 触发写进 round.duelLog，duelEffectsView 带 phase 与 condition', () => {
  const h = operatorMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  assert.deepEqual(ps.round.duelLog, [], 'a fresh round starts with an empty log');

  // onToGrave（崖心）→ 一条流水
  give(h.m, ps, 'p2:char_173_slchan');
  ps.millDeck(1);
  assert.equal(ps.round.duelLog.length, 1);
  const row = ps.round.duelLog[0];
  assert.equal(row.seq, 1);
  assert.equal(row.cardId, 'p2:char_173_slchan');
  assert.equal(row.trigger, 'onToGrave');
  assert.equal(row.op.kind, 'funds');
  // 视图把它下发出去
  assert.deepEqual(ps.privateView().duel.log, [row]);

  // onRoundStart（黍：场上 ≥2【炎】）在下一回合开始时也留一条
  const yan = ['p1:char_017_huang', 'p2:char_128_plosis'];
  for (const id of yan) {
    const p = give(h.m, ps, id);
    const t = legalTileFor(h.m, ps, id);
    ps._moveChessToBoard(ps.find(p.uid), t[0], t[1], 'RIGHT', { countSummon: false });
  }
  give(h.m, ps, 'p3:char_2025_shu');
  const shu = ps.hand.filter(Boolean).find((p) => p.id === 'p3:char_2025_shu');
  const st = legalTileFor(h.m, ps, shu.id);
  ps._moveChessToBoard(ps.find(shu.uid), st[0], st[1], 'RIGHT', { countSummon: false });
  h.toPrep(2);
  assert.ok(ps.round.duelLog.some((x) => x.trigger === 'onRoundStart'), 'the round-start trigger is logged');

  // duelEffectsView 的元数据
  const view = ps.duelEffectsView();
  assert.ok(view.length > 0);
  for (const v of view) {
    assert.ok(v.phase === 'prep' || v.phase === 'combat', 'phase present');
    assert.ok(Object.hasOwn(v, 'condition'), 'condition present (null when none)');
  }
  // 流水上限 20 条
  for (let i = 0; i < 30; i++) ps.millDeck(1);
  assert.ok(ps.round.duelLog.length <= 20, `capped (${ps.round.duelLog.length})`);
  assert.deepEqual(collectViolations(h.m), []);
  h.m.dispose();
});

test('正式陷阱：五格、同名限次、保留未发卡、永续复用与奖励防重', (t) => {
  const { h, ps } = spellGame(t, () => duelMatch({ items: liveData.items }));
  const set = (piece) => activate(h, piece, liveData.items[piece.id].effectId);
  const card = (n) => giveItem(h.m, ps, 'duelx:staple_' + n);
  const order = [7, 9, 10, 11, 6].map((n) => {
    const piece = card(n);
    assert.ok(set(piece).ok);
    return piece.uid;
  });
  const sixth = giveItem(h.m, ps, 'duelx:trap_yanShip_4');
  const balance = ps.funds;
  assert.equal(set(sixth).error, 'BAD_TARGET');
  assert.equal(ps.funds, balance);
  assert.deepEqual(ps.battleInput().duelCombat.defenseTraps.map((x) => x.uid), order);
  const fires = [order[0], order[2], order[3]];
  for (let i = 0; i < 2; i++) h.m._collectSimErrors({ battle: { duelTrapFires: new Map([['p_0', fires]]) } }, {});
  assert.deepEqual(ps.graveEntries().map((r) => r.uid), [order[0]]);
  assert.deepEqual(ps.battleInput().duelCombat.defenseTraps.map((x) => x.uid), [order[1], order[4]]);
  assert.equal(ps.privateView().duel.traps.filter((x) => x.revealed).length, 2);
  assert.equal(set(card(7)).error, 'RATE');
  ps.startDuelRound(2);
  assert.equal(ps.funds, balance + 2);
  assert.equal(ps.battleInput().duelCombat.defenseTraps.length, 4);
  const reward = ps.duelEffectsView().find((ef) => ef.op.drawFirst);
  const use = (order) => h.m.handle('p_0', { t: 'g.activate', effectId: reward.id, uid: reward.uid, order });
  const [a, b, c] = reward.candidates;
  assert.equal(use([0, 0, 1]).error, 'BAD_TARGET');
  assert.ok(use([2, 1, 0]).ok);
  assert.ok(ps.hand.some((x) => x?.id === c));
  assert.deepEqual(ps.deckTop(2), [b, a]);
  assert.equal(use([2, 1, 0]).error, 'BAD_TARGET');
});

test('正式决斗 R1 → R2：空场警戒拦截，未达条件的救护留场', (t) => {
  const { h, ps } = spellGame(t, () => duelMatch({ items: liveData.items, fake: false }));
  assert.equal(h.m.clientCombat, false);
  for (const id of ['duelx:staple_6', 'duelx:staple_9']) {
    const p = giveItem(h.m, ps, id);
    assert.ok(activate(h, p, liveData.items[id].effectId).ok);
  }
  h.toPrep(2);
  assert.equal(h.m.simErrors, 0);
  assert.ok(ps.graveEntries().some((p) => p.id === 'duelx:staple_6'));
  assert.deepEqual(ps.duelTraps.map((t) => t.piece.id), ['duelx:staple_9']);
});

test('岁序将尽只去除场上卡的炎佑指示物，公共计数不能代付', (t) => {
  const { h, ps } = spellGame(t, () => duelMatch({ items: liveData.items }));
  const op = give(h.m, ps, 'p2:char_306_leizi');
  deploy(h, ps, op);
  const piece = giveItem(h.m, ps, 'duelx:trap_yanShip_5');
  ps.duelCounters.yan = 8;
  const use = () => activate(h, piece, liveData.items[piece.id].effectId);
  assert.equal(use().error, 'BAD_TARGET');
  op.personalCounters = { yan: 8 };
  assert.ok(use().ok);
  assert.equal(ps.duelCounters.yan, 8);
  assert.equal(op.personalCounters.yan, 6);
  assert.equal(ps.battleInput().duelCombat.snapshot.yan, 6);
});

test('岁序：场地独立、永续留场、炎接替只处理一次、换场只清旧场地', (t) => {
  const { h, ps } = spellGame(t, () => duelMatch({ items: liveData.items }));
  const cast = (n) => {
    const p = giveItem(h.m, ps, 'duelx:spell_yanShip_' + n);
    return activate(h, p, liveData.items[p.id].effectId);
  };
  assert.ok(cast(7).ok);
  assert.ok(cast(3).ok);
  assert.equal(cast(3).error, 'RATE');
  const base = give(h.m, ps, 'p2:char_306_leizi');
  deploy(h, ps, base);
  const card = give(h.m, ps, Object.keys(liveData.chess).find((id) => liveData.chess[id].name === '截云'));
  const ef = ps.duelEffectsView().find((e) => e.uid === card.uid);
  assert.deepEqual(ef.op.targets, [base.uid]);
  assert.equal(activate(h, card, ef.id, { targetUid: card.uid }).error, 'BAD_TARGET');
  assert.equal(ps._defenseYan(), 2);
  assert.ok(activate(h, card, ef.id, { targetUid: base.uid }).ok);
  assert.equal(card.materials[0].uid, base.uid);
  assert.deepEqual(ps.privateView().duel.supports.map((p) => p.yan), [1, 1]);
  assert.equal(ps.battleInput().duelCombat.yanStreet, 2);
  assert.equal(ps.duelSnapshot(card).shields[0].ratio, 0.15);
  assert.equal(ps.round.yanGainThisRound, 3);
  const old = ps.duelField;
  ps.startDuelRound(2);
  assert.ok(cast(7).ok);
  assert.equal(ps._defenseYan(), 1);
  assert.ok(ps.graveEntries().some((p) => p.uid === old.uid));
  assert.equal(ps.duelSnapshot(card).shields.length, 0);
});

test('岁序旧约：跨卡去除、非法支付原子拒绝、与陷阱共享五格', (t) => {
  const { h, ps } = spellGame(t, () => duelMatch({ items: liveData.items }));
  const cast = (id) => {
    const p = giveItem(h.m, ps, id);
    return activate(h, p, liveData.items[id].effectId);
  };
  assert.ok(cast('duelx:spell_yanShip_3').ok);
  ps.startDuelRound(2);
  assert.ok(cast('duelx:spell_yanShip_3').ok);
  const [a, b] = ps.duelContinuous;
  const trap = giveItem(h.m, ps, 'duelx:trap_yanShip_5');
  const ef = ps.duelEffectsView().find((e) => e.uid === trap.uid);
  assert.equal(ef.yanChoices.length, 3);
  const pay = (yanUids) => activate(h, trap, ef.id, { yanUids });
  const funds = ps.funds;
  assert.equal(pay([a.uid, trap.uid]).error, 'BAD_TARGET');
  assert.equal(ps.funds, funds);
  assert.equal(ps._defenseYan(), 4);
  assert.ok(pay([a.uid, b.uid]).ok);
  assert.deepEqual([a.personalCounters.yan, b.personalCounters.yan], [1, 1]);
  assert.equal(ps.round.yanGainThisRound, 2);
  assert.ok(cast('duelx:staple_7').ok);
  assert.ok(cast('duelx:staple_9').ok);
  assert.equal(cast('duelx:staple_10').error, 'BAD_TARGET');
  assert.ok(cast('duelx:spell_yanShip_7').ok);
});

function supportGame(t) {
  const { h, ps, grave } = spellGame(t, () => duelMatch({ items: liveData.items }));
  const cast = (key) => {
    const p = giveItem(h.m, ps, 'duelx:spell_' + key);
    assert.deepEqual(activate(h, p, liveData.items[p.id].effectId), { ok: true }, key);
    return p;
  };
  const op = (field) => give(h.m, ps, Object.keys(liveData.chess).find((id) => liveData.chess[id].bonds.includes(field)));
  const pick = (key, n, condition = () => true) => {
    const v = ps.privateView().duel.supportActions?.find((x) => x.cardId === 'duelx:spell_' + key && x.n === n && condition(x));
    assert.ok(v, key + '#' + n);
    const msg = { t: 'g.activate', effectId: v.effectId, ...(v.zone ? { zone: v.zone, zoneIdx: v.zoneIdx } : { uid: v.uid }) };
    assert.equal(validateC2S(msg), null);
    return msg;
  };
  const use = (...args) => {
    const msg = pick(...args);
    assert.deepEqual(h.m.handle('p_0', msg), { ok: true });
    assert.equal(h.m.handle('p_0', msg).error, 'BAD_TARGET');
  };
  return { h, ps, cast, grave, pick, use, op };
}

test('留场：11 单轴和 55 双轴在真实房间中逐张发动、换场并保留永续', (t) => {
  const fields = Object.values(liveData.items).filter((x) => x.spellType === 'FIELD').map((x) => x.field);
  assert.equal(fields.length, 11);
  let runs = 0;
  for (const [i, a] of fields.entries()) for (const b of fields.slice(i)) {
    const { h, ps, cast, op } = supportGame(t);
    const pair = [...new Set([a, b])];
    if (pair.includes('sargonShip')) deploy(h, ps, op('sargonShip'));
    for (const f of pair) {
      cast(f + '_7');
      const c = Object.values(liveData.items).find((x) => x.field === f && x.spellType === 'CONTINUOUS');
      cast(c.id.slice('duelx:spell_'.length));
    }
    assert.equal(ps.duelField.id, 'duelx:spell_' + b + '_7');
    assert.equal(ps.duelContinuous.length, pair.length);
    assert.equal(ps.battleInput().duelCombat.supports.keys.length, pair.length + 1);
    assert.equal(ps.privateView().duel.supports.length, pair.length + 1);
    if (a !== b) assert.equal(ps.graveEntries().at(-1).id, 'duelx:spell_' + a + '_7');
    runs++;
  }
  assert.equal(runs, 66);
});

test('骑士：先堆墓再回收异名陷阱，牌顶重排拒绝失效选择', (t) => {
  const { h, ps, cast, grave, pick, use, op } = supportGame(t);
  const trap = grave(giveItem(h.m, ps, 'duelx:trap_kazimierzShip_3'));
  cast('kazimierzShip_7');
  cast('kazimierzShip_4');
  ps.deck = [op('kazimierzShip').id, 'duelx:staple_2', 'duelx:staple_3', 'duelx:staple_4'];
  use('kazimierzShip_4', 1);
  use('kazimierzShip_4', 1);
  assert.ok(ps.hand.some((p) => p?.id === trap.id));
  const stale = pick('kazimierzShip_7', 1);
  ps.deck[0] = 'duelx:staple_1';
  assert.equal(h.m.handle('p_0', stale).error, 'BAD_TARGET');
  use('kazimierzShip_7', 1, (x) => x.targets[0].id.endsWith('_4'));
  assert.equal(ps.deck[0], 'duelx:staple_4');
});

test('黄沙与钟声：翻掘命中，盖放诱发，装填消费和战前快照', (t) => {
  const { h, ps, cast, use, op } = supportGame(t);
  deploy(h, ps, op('sargonShip'));
  cast('sargonShip_7');
  cast('sargonShip_4');
  ps.deck = ['duelx:staple_2', 'duelx:spell_sargonShip_1', 'duelx:staple_3', 'duelx:staple_4'];
  use('sargonShip_4', 1);
  use('sargonShip_7', 1);
  assert.deepEqual(ps.deck, ['duelx:staple_4', 'duelx:staple_2', 'duelx:staple_3']);
  assert.equal(ps.battleInput().duelCombat.supports.sand, 1);
  grantExtra(ps);
  const u = op('lateranoShip');
  deploy(h, ps, u);
  cast('lateranoShip_4');
  const trap = giveItem(h.m, ps, 'duelx:staple_7');
  assert.ok(activate(h, trap, liveData.items[trap.id].effectId).ok);
  use('lateranoShip_4', 1);
  use('lateranoShip_4', 2);
  assert.equal(ps.duelSnapshot(u).buffs.atkPct, 0.08);
  assert.equal(ps.round.ammoSpentThisRound, 1);
});

test('圣山冰衣墓地自冻、军旗交接墓地除外及效果共用限次', (t) => {
  const { h, ps, use, grave } = supportGame(t);
  for (const key of ['kjeragShip_4', 'ursusShip_3']) {
    grave(giveItem(h.m, ps, 'duelx:spell_' + key));
    use(key, 2);
  }
  assert.equal(ps._ice()[0].id, 'duelx:spell_kjeragShip_4');
  assert.deepEqual(ps.round.summonDiscount, { field: 'ursusShip', n: 1 });
  assert.equal(ps.exileEntries().length, 1);
});

test('乐章：两次小节各占一格，追加自肃只限制后续高阶特召', (t) => {
  const { h, ps, use, cast, op } = supportGame(t);
  deploy(h, ps, op('lethaniaShip'));
  cast('lethaniaShip_7');
  cast('lethaniaShip_3');
  use('lethaniaShip_3', 1);
  use('lethaniaShip_7', 1);
  assert.equal(ps.battleInput().duelCombat.supports.notes.length, 2);
  assert.deepEqual(ps.round.duelLocks[0].fields, ['lethaniaShip']);
});

test('留场专项：共生素材转移不计新增，抽后选弃且不复制', (t) => {
  const { h, ps, cast, use, op } = supportGame(t);
  const a = op('egirShip'), b = op('egirShip');
  deploy(h, ps, a);
  grantExtra(ps);
  deploy(h, ps, b);
  cast('egirShip_7');
  cast('egirShip_4');
  const m = ps.newPiece('chess', a.id);
  a.materials = [m];
  use('egirShip_4', 1);
  assert.equal(ps.round.materialAdds, 0);
  assert.equal(b.materials[0], m);
  use('egirShip_7', 3);
  assert.equal(ps.battleInput().duelCombat.supports.material.host, b.uid);
  use('egirShip_4', 2);
  use('egirShip_4', 2);
  assert.equal(ps.graveEntries().length, 1);
  h.invariants();
});

test('留场专项：装备转移后加攻及荣光资金，制剂只用在指定原生区', (t) => {
  const { h, ps, cast, use, op } = supportGame(t);
  const a = op('victoriaShip'), b = give(h.m, ps, 'p3:char_1039_thorn2');
  deploy(h, ps, a);
  grantExtra(ps);
  deploy(h, ps, b);
  cast('victoriaShip_7');
  cast('victoriaShip_3');
  const gear = giveItem(h.m, ps, GEAR);
  assert.ok(ps.equip(gear.uid, a.uid).ok);
  use('victoriaShip_3', 1);
  assert.equal(b.items[0], gear);
  const funds = ps.funds;
  use('victoriaShip_7', 1);
  assert.equal(ps.funds, funds + 1);
  assert.equal(ps.duelSnapshot(b).buffs.atkPct, 0.1);
  cast('iberiaShip_7');
  cast('iberiaShip_3');
  ps.duelReagents = 1;
  assert.ok(ps.assignDuelCrew(a, op('iberiaShip')));
  use('iberiaShip_7', 1);
  use('iberiaShip_3', 1);
  assert.equal(ps.duelReagents, 0);
  assert.equal(ps.battleInput().duelCombat.zoneBoosts[0].targetUid, b.uid);
  h.invariants();
});

test('留场专项：旧律回手后特召，同卡不复用，北境转旗占格', (t) => {
  for (const f of ['siracusaShip', 'ursusShip']) {
    const { h, ps, cast, use, op } = supportGame(t);
    const a = op(f), b = op(f);
    deploy(h, ps, a);
    cast(f + '_7');
    const bounce = f === 'siracusaShip';
    const key = f + (bounce ? '_4' : '_3');
    cast(key);
    use(key, 1, (v) => v.branch === (bounce ? 1 : 2) && v.targets[0].uid === a.uid);
    assert.equal(ps.find(b.uid).area, 'board');
    if (bounce) {
      assert.equal(ps.find(a.uid).area, 'hand');
      use(f + '_7', 1);
      assert.equal(ps.round.extraNormalPermit.maxTier, 3);
    } else {
      assert.equal(ps.battleInput().duelCombat.supports.flags, 1);
      assert.equal(ps.graveEntries().length, 0);
    }
    h.invariants();
  }
});

for (const rec of Object.values(liveData.items).filter((x) => !x.staple && x.effect?.op.kind === 'normalSpell')) {
  test('通常魔法：' + rec.name + ' 真实私有选项、失效拒绝与同名限次', (t) => {
    const { h, ps, grave } = supportGame(t);
    const key = rec.effect.op.key;
    const field = rec.field;
    const ids = Object.keys(liveData.chess).filter((id) => liveData.chess[id].bonds.includes(field))
      .sort((a, b) => ps.gd.tierOf(a) - ps.gd.tierOf(b));
    const [id, other] = ids;
    ps.deck = [...ids, id];
    const host = give(h.m, ps, id);
    if (key === 'lethaniaShip_2' || key === 'siracusaShip_2') ps.round.returnedUids.add(host.uid);
    else if (key === 'kjeragShip_2') ps.freezeHandCard(host.uid, null, 2);
    else deploy(h, ps, host);
    if (field === 'yanShip') ps._placeYan(host, 2);
    if (field === 'lateranoShip') ps.addDuelCounter('ammo', 3);
    if (key === 'egirShip_2') host.materials = [ps.newPiece('chess', other)];
    if (key === 'ursusShip_2') {
      const flag = ps.newPiece('chess', other);
      flag.duelBanner = true;
      ps.duelContinuous.push(flag);
    }
    if (key === 'victoriaShip_2') grave(giveItem(h.m, ps, 'p3:chess_item_1_01_e_a'));
    grave(give(h.m, ps, id));
    const p = giveItem(h.m, ps, rec.id);
    const current = (piece) => ps.privateView().duel.effects.find((e) => e.uid === piece.uid);
    const ef = current(p);
    assert.ok(ef?.usable, key);
    const v = ef.normalChoices.at(-1);
    const pos = v.tiles?.[0];
    const note = v.notes?.find((x) => x.row !== pos.row || x.col !== pos.col);
    const msg = { t: 'g.activate', uid: p.uid, effectId: ef.id, choiceId: v.choiceId, ...pos,
      ...(note ? { tiles: [note] } : {}), ...(v.orderIds ? { order: v.orderIds.map((_, i) => i).reverse() } : {}) };
    assert.equal(validateC2S(msg), null);
    const before = ps.funds;
    assert.equal(h.m.handle('p_0', { ...msg, choiceId: 'old' }).error, 'BAD_TARGET');
    assert.equal(ps.funds, before);
    assert.deepEqual(h.m.handle('p_0', msg), { ok: true });
    assert.ok(ps.graveEntries().some((r) => r.uid === p.uid));
    assert.equal(current(giveItem(h.m, ps, rec.id)).usable, false);
    if (pos) assert.ok(ps.board.has(pos.row + ',' + pos.col));
    if (note) assert.deepEqual(ps.round.support.notes, [note]);
    if (key === 'yanShip_1') assert.equal(host.personalCounters.yan, 3);
    if (key === 'egirShip_1') assert.equal(host.materials.length, 1);
    if (key === 'iberiaShip_2') assert.equal(host.duelCrew.id, id);
    if (key === 'kjeragShip_1') assert.equal(ps._ice().length, 1);
    if (key === 'ursusShip_1') assert.ok(ps.duelContinuous.some((x) => x.duelBanner));
    h.invariants();
  });
}

test('黄沙驿道：拒绝短排列，不支付、不换牌，完整排列按索引生效', (t) => {
  const { h, ps, op } = supportGame(t);
  const x = op('sargonShip');
  const p = giveItem(h.m, ps, 'duelx:spell_sargonShip_1');
  ps.deck = [x.id, ...ps.deck.slice(0, 3)];
  const before = [...ps.deck];
  const ef = ps.privateView().duel.effects.find((e) => e.uid === p.uid);
  const { choiceId } = ef.normalChoices[0];
  assert.equal(activate(h, p, ef.id, { choiceId, order: [0] }).error, 'BAD_TARGET');
  assert.deepEqual(ps.deck, before);
  assert.equal(ps.find(p.uid).area, 'hand');
  assert.deepEqual(activate(h, p, ef.id, { choiceId, order: [3, 2, 1, 0] }), { ok: true });
  assert.deepEqual(ps.deck, before.reverse());
});

test('旧律的引路人：检索洗切后再选顺序，不能重复重排或多抽', (t) => {
  const { h, ps, op } = supportGame(t);
  const x = op('siracusaShip');
  ps.round.returnedUids.add(x.uid);
  ps.deck = Object.keys(liveData.chess).filter((id) => liveData.chess[id].bonds.includes('siracusaShip'));
  const p = giveItem(h.m, ps, 'duelx:spell_siracusaShip_1');
  const ef = ps.privateView().duel.effects.find((e) => e.uid === p.uid);
  assert.deepEqual(activate(h, p, ef.id, { choiceId: ef.normalChoices[0].choiceId }), { ok: true });
  const before = ps.deck.slice();
  const choices = ps.privateView().duel.supportActions.filter((v) => v.uid === p.uid);
  assert.equal(choices.length, 2);
  assert.deepEqual(choices[0].targets.map((c) => c.id), before.slice(0, 2));
  const msg = { uid: p.uid, t: 'g.activate', effectId: choices[1].effectId };
  assert.equal(validateC2S(msg), null);
  assert.deepEqual(h.m.handle('p_0', msg), { ok: true });
  assert.deepEqual(ps.deck, [before[1], before[0], ...before.slice(2)]);
  assert.equal(h.m.handle('p_0', msg).error, 'BAD_TARGET');
});

for (const n of [1, 2, 3, 4, 5, 12, 13, 14, 15, 16]) {
  test('泛用通常魔法：' + liveData.items['duelx:staple_' + n].name, (t) => {
    const { h, ps, op, grave } = supportGame(t);
    const x = op('yanShip');
    if (n === 2 || n === 14) grave(x);
    if (n === 4 || n === 15) deploy(h, ps, x);
    if (n === 12) ps.deck = Object.keys(liveData.chess);
    if (n === 14) ps._exileEntry(ps.newPiece('item', 'duelx:staple_5'), 'effect');
    if (n === 15) {
      grantExtra(ps);
      deploy(h, ps, op('victoriaShip'));
      give(h.m, ps, Object.keys(liveData.chess).find((id) => liveData.chess[id].name === '煌'));
    }
    if (n === 16) giveItem(h.m, ps, 'p3:chess_item_1_01_e_a');
    const p = giveItem(h.m, ps, 'duelx:staple_' + n);
    const ef = ps.privateView().duel.effects.find((v) => v.uid === p.uid);
    assert.ok(ef.usable, ef.why);
    const v = ef.normalChoices.at(-1);
    const args = { choiceId: v.choiceId, ...v.tiles?.[0], ...(v.orderIds ? { order: [2, 1, 0] } : {}) };
    const funds = ps.funds;
    const top = ps.deck.slice(0, 4);
    assert.deepEqual(activate(h, p, ef.id, args), { ok: true });
    assert.equal(ps.funds, funds - (ef.cost?.funds ?? 0));
    assert.equal(ps._duelUsed(p, ef), 1);
    if (n === 1) assert.equal(ps.hand.filter(Boolean).length, 2);
    if (n === 2) assert.equal(ps.boardReviveCount(), 1);
    if (n === 3) assert.equal(ps.round.extraNormalPermit.remaining, 1);
    if (n === 4) assert.equal(ps.find(x.uid).area, 'hand');
    if (n === 5) assert.equal(ps._duelCombatSlot().buffs.at(-1).pct, 0.15);
    if (n === 12) {
      assert.equal(ps.deck.at(-1), x.id);
      assert.ok(ps.round.noSpecialUids.has(ps.hand.find(Boolean).uid));
    }
    if (n === 13) assert.deepEqual([...ps.deck.slice(0, 3), ps.deck.at(-1)], [top[2], top[1], top[0], top[3]]);
    if (n === 14) {
      assert.equal(ps.deck.at(-1), x.id);
      assert.equal(ps.exileEntries().length, 0);
    }
    if (n === 15) assert.equal(ps.round.duelLocks.at(-1).fields.length, 2);
    if (n === 16) assert.ok(ps.round.blockDeckEquip && ps._ice().length === 1);
    h.invariants();
  });
}

test('装备魔法：逐张装配、条件、预备选项与实际快照', (t) => {
  const records = Object.values(liveData.items).filter((x) => x.equipmentKey);
  assert.equal(records.length, 100);
  for (const rec of records) {
    const { h, ps, op } = supportGame(t);
    const host = op(rec.requiresBondId && rec.requiresBondId !== 'seesShip' ? rec.requiresBondId : rec.field || 'yanShip');
    deploy(h, ps, host);
    const item = giveItem(h.m, ps, rec.id);
    if (rec.requiresBondId === 'seesShip') {
      assert.equal(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: host.uid }).error, 'BAD_TARGET', rec.name);
      continue;
    }
    assert.deepEqual(h.m.handle('p_0', { t: 'g.equip', itemUid: item.uid, targetUid: host.uid }), { ok: true }, rec.name);
    const k = rec.equipmentKey;
    if (k === 'blade') host.materials = [ps.newPiece('chess', host.id)];
    if (k === 'signet') ps.round.returnedUids.add(host.uid);
    if (k === 'tea') op('sargonShip');
    if (k === 'carve') ps.gearEvent('replace', null, host);
    if (k === 'urn') ps.gearEvent('paid', true, host);
    if (['arm', 'tea', 'carve', 'urn', 'flag', 'echo', 'coin', 'dogtag', 'luckyCoin', 'docProj'].includes(k)) {
      const choice = ps.privateView().duel.supportActions?.findLast((v) => v.cardId === rec.id);
      assert.ok(choice, rec.name);
      const msg = { t: 'g.activate', uid: item.uid, effectId: choice.effectId };
      assert.equal(validateC2S(msg), null);
      const fundsBefore = ps.funds;
      const handBefore = ps.hand.filter(Boolean).length;
      assert.deepEqual(h.m.handle('p_0', msg), { ok: true }, rec.name);
      assert.equal(h.m.handle('p_0', msg).error, 'BAD_TARGET');
      if (k === 'coin') assert.equal(ps.funds, fundsBefore + 1);
      if (k === 'luckyCoin') assert.equal(ps.funds, fundsBefore + 3);
      if (k === 'dogtag') assert.equal(ps.hand.filter(Boolean).length, handBefore + 1);
    }
    const snap = ps.duelSnapshot(host);
    if (k === 'arm') assert.equal(snap.buffs.defPct, 0.18);
    if (k === 'shield') assert.equal(snap.buffs.blockCnt, 1);
    if (k === 'blade') assert.equal(snap.buffs.atkPct, ps.gd.chess(host.id).name === '浊心斯卡蒂' ? 0.22 : 0.04);
    if (k === 'hammer') assert.equal(snap.buffs.defPct, 0.12);
    if (k === 'signet') assert.equal(snap.shields[0].ratio, 0.2);
    if (k === 'watch') assert.ok(snap.gear.includes(k));
    if (k === 'echo') assert.equal(ps.duelCounter('ammo'), 1);
    if (k === 'carve' || k === 'urn') assert.equal(item.personalCounters.yan, 1);
    if (k === 'pocketRune') assert.equal(snap.buffs.resFlat, 20);
    if (k === 'aegisField') assert.equal(snap.buffs.blockCnt, 2);
    if (k === 'pegasusSpear') assert.ok(snap.buffs.atkPct >= 0.5);
    h.invariants();
  }
});

test('小盟约 18 张通常魔法：检索、回收、增益与限次', (t) => {
  const minor = ['skillfulShip', 'preciShip', 'steadShip', 'arcaneShip', 'swiftShip', 'raidShip'];
  for (const field of minor) {
    const { h, ps, op } = supportGame(t);
    const host = op(field);
    deploy(h, ps, host);
    const deckCard = Object.values(liveData.chess).find((c) => c.bonds.includes(field) && c.tier <= 3);
    assert.ok(deckCard, field);
    ps.deck = [deckCard.chessId];
    ps.graveEntries().push({ id: deckCard.chessId, kind: 'chess', reason: 'effect', round: 1, uid: 99100 });
    const buffId = field === 'raidShip' ? 'duelx:spell_raidShip_4' : `duelx:spell_${field}_3`;
    for (const id of [`duelx:spell_${field}_1`, `duelx:spell_${field}_2`, buffId]) {
      const card = giveItem(h.m, ps, id);
      const ef = ps.privateView().duel.effects.find((x) => x.uid === card.uid);
      assert.ok(ef?.usable && ef.normalChoices.length > 0, id);
      const res = h.m.handle('p_0', { t: 'g.activate', uid: card.uid, effectId: ef.id, choiceId: ef.normalChoices[0].choiceId });
      assert.deepEqual(res, { ok: true }, id);
    }
    const snap = ps.duelSnapshot(host);
    if (field === 'steadShip') assert.ok(snap.buffs.defPct >= 0.25 && snap.shields.length > 0);
    else if (field === 'arcaneShip') assert.ok(snap.buffs.artsPct >= 0.18);
    else if (field === 'preciShip' || field === 'raidShip') assert.ok(snap.buffs.atkPct >= 0.15);
    else assert.ok(snap.buffs.aspd >= 15);
    h.invariants();
  }
});

function bookletGame(t) {
  const { h, ps, grave } = supportGame(t);
  const id = (name) => Object.keys(liveData.chess).find((key) => liveData.chess[key].name === name);
  const take = (name) => give(h.m, ps, id(name));
  const board = (name) => {
    const x = take(name);
    const [row, col] = legalTile(ps, x);
    ps._detach(ps.find(x.uid));
    ps.board.set(row + ',' + col, x);
    ps.recompute();
    return x;
  };
  const effect = (x, n = 1) => ps.privateView().duel.effects.find((v) => v.op.kind === 'operatorCard'
    && v.op.number === n && (v.uid === x.uid || (v.zone && (v.zone === 'grave' ? ps.graveEntries() : ps.exileEntries())[v.zoneIdx]?.uid === x.uid)));
  const cast = (x, n = 1, select = () => true) => {
    const ef = effect(x, n);
    const v = ef?.normalChoices.find(select);
    assert.ok(v, x.id + ' #' + n + ' ' + ef?.why);
    const msg = { t: 'g.activate', effectId: ef.id, choiceId: v.choiceId, ...v.tiles?.[0],
      ...(v.notes ? { tiles: [v.notes.find((u) => u.row !== v.tiles[0].row || u.col !== v.tiles[0].col)] } : {}),
      ...(v.orderIds ? { order: v.orderIds.map((_, i) => i).reverse() } : {}),
      ...(ef.zone ? { zone: ef.zone, zoneIdx: ef.zoneIdx } : { uid: x.uid }) };
    assert.equal(validateC2S(msg), null);
    assert.equal(h.m.handle('p_0', { ...msg, choiceId: 'stale' }).error, 'BAD_TARGET');
    assert.deepEqual(h.m.handle('p_0', msg), { ok: true });
    h.invariants();
  };
  return { h, ps, grave, id, take, board, effect, cast };
}

test('设计册：惊蛰通召、卡上炎佑、手卡仇白和发动后自肃', (t) => {
  const { h, ps, take, board, effect, cast } = bookletGame(t);
  const a = take('惊蛰');
  deploy(h, ps, a);
  assert.equal(ps._defenseYan(), 0);
  cast(a);
  assert.equal(a.personalCounters.yan, 2);
  assert.equal(effect(a).usable, false);
  const x = board('诗怀雅');
  take('拜松');
  cast(x);
  assert.equal(x.personalCounters.yan, 2);
  const c = take('仇白');
  cast(c);
  assert.equal(ps._defenseYan(), 1);
  assert.equal(ps.find(c.uid).area, 'board');
  assert.deepEqual(ps.round.duelLocks.at(-1).fields, ['yanShip']);
});

test('设计册：万顷检索与墓地除外，小满自召，余检索岁序长街，夕成长', (t) => {
  const { h, ps, take, board, grave, cast, effect } = bookletGame(t);
  const w = take('万顷');
  deploy(h, ps, w);
  ps.deck = ['duelx:spell_yanShip_1', 'duelx:spell_yanShip_7'];
  cast(w);
  const y = board('余');
  ps.triggerDuelEffects('onSpecialSummon', { piece: y });
  cast(y);
  assert.equal(ps.deck.length, 0);
  grave(w);
  cast(w, 2);
  assert.equal(ps.exileEntries()[0].id, w.id);
  const x = grave(take('小满'));
  cast(x);
  cast(x, 2);
  assert.equal(ps.boardReviveCount(), 1);
  const dusk = board('夕');
  dusk.personalCounters = { yan: 3 };
  cast(dusk, 2);
  assert.equal(ps.duelSnapshot(dusk).buffs.artsPct, 0.07);
  assert.equal(effect(dusk, 3), undefined);
});

test('设计册：烛煌两件场上装备代价、追加通召；煌手牌装备代价', (t) => {
  for (const name of ['烛煌', '煌']) {
    const { h, ps, take, board, cast } = bookletGame(t);
    const x = take(name);
    const host = board('惊蛰');
    for (let i = 0; i < (name === '煌' ? 1 : 2); i++) {
      const equip = giveItem(h.m, ps, i ? 'p3:chess_item_1_03_e_a' : 'p3:chess_item_1_01_e_a');
      if (name === '烛煌') {
        ps._detach(ps.find(equip.uid));
        host.items.push(equip);
      }
    }
    cast(x, name === '煌' ? 2 : 1);
    assert.equal(ps.find(x.uid).area, 'board');
    assert.ok(ps.graveEntries().every((e) => e.reason === 'cost'));
    if (name === '烛煌') {
      cast(x, 2);
      assert.deepEqual(ps.round.extraNormalPermit.allowedFields, ['yanShip', 'victoriaShip']);
    }
  }
});

test('设计册：幽灵鲨附着、斯卡蒂接替并抽牌；共生取除归溟幽灵鲨', (t) => {
  const { h, ps, take, id, cast, board } = bookletGame(t);
  const a = take('幽灵鲨');
  deploy(h, ps, a);
  ps.deck = [id('安哲拉'), id('水月')];
  cast(a);
  const x = take('斯卡蒂');
  cast(x);
  assert.equal(x.materials.length, 2);
  cast(x, 2);
  const host = board('海霓');
  const m = ps.newPiece('chess', id('归溟幽灵鲨'));
  host.materials = [m];
  ps.deck = ['duelx:spell_egirShip_1'];
  cast(host);
  cast(m);
  assert.equal(ps.duelSnapshot(host).shields[0].ratio, 0.22);
});

test('设计册：卡西米尔墓地除外与回墓，玛恩纳统计墓地发动的不同名干员', (t) => {
  const { ps, take, id, cast, board, grave, effect } = bookletGame(t);
  const m = board('玛恩纳');
  const a = grave(take('灰毫'));
  const b = grave(take('瑕光'));
  grave(take('砾'));
  ps.deck = [id('砾'), id('野鬃')];
  cast(a);
  assert.equal(effect(m, 2).usable, false);
  cast(b);
  cast(m, 2);
  assert.equal(ps.duelSnapshot(m).buffs.atkPct, 0.06);
  const light = board('瑕光');
  cast(light, 2);
  assert.equal(ps.exileEntries().length, 1);
});

test('设计册：地灵、车尔尼的小节合成乐部，黑键检索陷阱', (t) => {
  const { ps, cast, board } = bookletGame(t);
  for (const name of ['地灵', '车尔尼']) {
    const piece = board(name);
    ps.triggerDuelEffects('onNormalSummon', { piece });
    cast(piece);
  }
  assert.equal(ps.round.support.notes.length, 2);
  ps.deck = ['duelx:trap_lethaniaShip_4'];
  cast(board('黑键'));
  assert.equal(ps.round.support.notes.length, 0);
  assert.ok(ps.battleInput().duelCombat.supports.chorusTile);
});

test('设计册：萨尔贡翻掘只选低阶、未选狮蝎可发动、顶牌重排保留余牌', (t) => {
  const { h, ps, take, id, board, cast, effect } = bookletGame(t);
  const a = take('艾丝黛尔');
  deploy(h, ps, a);
  ps.deck = ['狮蝎', '泡泡', '拜松', '娜仁图亚', '灰喉'].map(id);
  cast(a, 1, (v) => v.targets[0]?.id === id('泡泡'));
  assert.deepEqual(ps.deck, ['灰喉', '狮蝎', '拜松', '娜仁图亚'].map(id));
  assert.equal(ps.round.support.picks, 1);
  assert.ok(ps.hand.some((x) => x && ps.round.support.selected.has(x.uid) && x.id === id('泡泡')));
  const v = ps.privateView().duel.supportActions.find((x) => x.cardId === id('狮蝎'));
  const msg = { t: 'g.activate', uid: v.uid, effectId: v.effectId };
  assert.equal(validateC2S(msg), null);
  assert.deepEqual(h.m.handle('p_0', msg), { ok: true });
  assert.equal(h.m.handle('p_0', msg).error, 'BAD_TARGET');
  assert.ok(ps.round.support.buriedSand);
  const b = board('缇缇');
  assert.ok(effect(b, 2).usable);
  cast(b);
  assert.deepEqual(ps.deck, ['娜仁图亚', '拜松', '狮蝎', '灰喉'].map(id));
});

test('设计册：斥罪回手后缄默德克萨斯再登场才能第二次沉默', (t) => {
  const { h, ps, take, board, cast, effect } = bookletGame(t);
  const a = take('缄默德克萨斯');
  deploy(h, ps, a);
  cast(a, 2);
  assert.equal(effect(a, 2).usable, false);
  const b = board('斥罪');
  cast(b);
  assert.ok(ps.round.returnedUids.has(a.uid));
  cast(a);
  cast(a, 2);
  assert.equal(effect(a, 2).usable, false);
  assert.equal(ps.duelSnapshot(b).buffs.defPct, 0.07);
});

test('设计册：维多利亚检索装备、丢弃装备特召与护盾', (t) => {
  const { h, ps, take, cast } = bookletGame(t);
  const a = take('梅');
  deploy(h, ps, a);
  const gear = Object.values(liveData.items).find((x) => x.itemType === 'EQUIP' && x.bonds?.includes('victoriaShip'));
  ps.deck = [gear.id];
  cast(a);
  const b = take('涤火杰西卡');
  cast(b);
  assert.equal(ps.graveEntries().at(-1).id, gear.id);
  assert.equal(ps.duelSnapshot(b).shields[0].ratio, 0.28);
});

test('设计册：哈洛德两回合后可选装配且不复制装备', (t) => {
  const { h, ps, board, cast, grave } = bookletGame(t);
  const a = board('哈洛德');
  const gear = Object.values(liveData.items).find((x) => x.itemType === 'EQUIP' && ps._fits(a, x.id, {}));
  grave(giveItem(h.m, ps, gear.id));
  cast(a);
  assert.equal(ps.thawDuelFrozenHand(), 0);
  h.m.round += 2;
  assert.equal(ps.thawDuelFrozenHand(), 1);
  const v = ps.privateView().duel.supportActions.find((x) => x.cardId === a.id);
  const msg = { t: 'g.activate', uid: v.uid, effectId: v.effectId };
  assert.equal(validateC2S(msg), null);
  assert.deepEqual(h.m.handle('p_0', msg), { ok: true });
  assert.equal(h.m.handle('p_0', msg).error, 'BAD_TARGET');
  assert.equal(a.items.length, 1);
  assert.equal(a.items[0].id, gear.id);
  assert.equal(ps.duelSnapshot(a).shields.find((x) => x.key === 'operator').ratio, 0.22);
  h.invariants();
});

test('设计册：隐现装填，送葬人特召并消耗弹药，能天使不足时原子拒绝', (t) => {
  const { h, ps, board, take, cast, effect } = bookletGame(t);
  const a = take('隐现');
  deploy(h, ps, a); cast(a);
  assert.equal(ps.duelCounter('ammo'), 2);
  const b = take('送葬人');
  cast(b);
  assert.equal(ps.round.ammoSpentThisRound, 1);
  assert.deepEqual(ps.duelSnapshot(b).operators, ['firstPhys']);
  assert.equal(effect(board('能天使'), 2).usable, false);
});

test('设计册：红豆高阶禁令和整备结束回手，夏栎不能追补通召', (t) => {
  const { ps, id, board, take, cast, effect } = bookletGame(t);
  const a = take('红豆');
  cast(a);
  assert.equal(ps.duelSpecialAllowed(id('星熊'), 'grave'), false);
  assert.equal(ps.duelSpecialAllowed(id('惊蛰'), 'deck'), true);
  const b = board('夏栎');
  ps.triggerDuelEffects('onNormalSummon', { piece: b });
  assert.equal(effect(b).usable, false);
  ps.finishSupports();
  assert.equal(ps.find(a.uid).area, 'hand');
});

test('设计册：冻结、缩短、真实回合门槛与历战快照', (t) => {
  const { h, ps, board, take, cast, grave, effect } = bookletGame(t);
  const a = board('凛御银灰');
  grave(take('雪猎'));
  cast(a, 2);
  assert.equal(ps.duelSnapshot(a).buffs.atkPct, 0.06);
  const b = board('崖心');
  cast(b);
  const funds = ps.funds;
  h.m.round++;
  assert.equal(ps.thawDuelFrozenHand(), 1);
  assert.equal(ps.funds, funds + 1);
  assert.equal(effect(ps.hand.find((v) => v?.thawRound)).usable, false);
});

test('设计册：维伊战旗破坏与塔露拉特召，怒潮凛冬识别本回合破坏', (t) => {
  const { ps, board, take, cast, effect, grave } = bookletGame(t);
  const a = take('维伊'), b = take('塔露拉');
  cast(a);
  const x = board('冻河');
  grave(take('烈夏'));
  cast(x);
  assert.equal(ps.duelContinuous.length, 2);
  cast(b);
  assert.equal(ps.duelContinuous.length, 0);
  assert.deepEqual(ps.duelSnapshot(b).operators, ['doubleFlag']);
  assert.ok(effect(take('怒潮凛冬')).usable);
});

test('设计册：乌啾从战旗区域回手并强化指定干员', (t) => {
  const { ps, board, take, cast, grave } = bookletGame(t);
  const h = board('冻河');
  grave(take('乌啾'));
  cast(h);
  const flag = ps.duelContinuous[0];
  cast(flag);
  assert.equal(ps.find(flag.uid).area, 'hand');
  assert.equal(ps.duelSnapshot(h).buffs.hpPct, 0.17);
});

test('设计册：旅骨与船员制剂只强化对应炼金师的第一次投制', (t) => {
  const { h, ps, board, take, cast } = bookletGame(t);
  const a = take('旅骨');
  deploy(h, ps, a); cast(a); cast(a, 2);
  assert.equal(ps.duelReagents, 0);
  assert.deepEqual(ps.round.duelCombat.zoneBoosts, [{ targetUid: a.uid, first: true, durationBonus: 3 }]);
  const b = board('瑰盐');
  const c = board('引星棘刺');
  const crew = take('惊蛰');
  cast(b, 1, (v) => v.targets[0].uid === c.uid);
  assert.equal(c.duelCrew.uid, crew.uid);
  cast(c);
  assert.equal(ps.duelReagents, 0);
  assert.equal(ps.round.duelCombat.zoneBoosts[1].powerPct, 0.45);
});

test('设计册：缪尔赛思选择两个不同落点，史尔特尔只在解放后特召', (t) => {
  const { ps, take, board, cast, effect } = bookletGame(t);
  const a = take('缪尔赛思');
  cast(a);
  assert.equal(ps.round.support.notes.length, 1);
  const b = take('史尔特尔');
  assert.equal(effect(b).usable, false);
  cast(board('赫德雷'));
  cast(b);
  assert.ok(ps.duelSnapshot(b).operators.includes('tributeSelf'));
});

test('设计册：219 名干员在各自来源区域可枚举，视图重建无副作用', (t) => {
  const { h, ps } = bookletGame(t);
  let checked = 0;
  for (const [id, rec] of Object.entries(liveData.chess)) {
    const piece = give(h.m, ps, id);
    const [row, col] = legalTile(ps, piece);
    const pos = row + ',' + col;
    ps._detach(ps.find(piece.uid));
    for (const ef of rec.effects) {
      const src = ef.regions[0];
      const banner = ef.op.key === 'flagReturn';
      if (banner) { piece.duelBanner = true; ps.duelContinuous.push(piece); }
      else if (src === 'board') ps.board.set(pos, piece);
      else if (src === 'hand') ps.hand[0] = piece;
      else if (src === 'grave') ps.graveEntries().push({ ...piece, revived: 0 });
      else ps.exile.push(piece);
      const s = ps.round.support;
      for (const set of [s.normal, s.sent, s.replaced, ps.round.specialUids]) set.add(piece.uid);
      const before = JSON.stringify([ps.deck, ps.hand, ps.funds, ps.graveEntries(), ps.duelCounters]);
      const view = () => ps.duelEffectsView().find((v) => v.id === ef.id);
      if (ef.limit.passive) {
        assert.equal(view(), undefined);
        assert.deepEqual(ps.duelSnapshot(piece), ps.duelSnapshot(piece));
      } else {
        const v = view();
        assert.ok(v, rec.name + ef.id);
        assert.deepEqual(view(), v);
        assert.equal(v.usable, v.normalChoices.length > 0);
        assert.equal(new Set(v.normalChoices.map((x) => x.choiceId)).size, v.normalChoices.length, rec.name);
      }
      assert.equal(JSON.stringify([ps.deck, ps.hand, ps.funds, ps.graveEntries(), ps.duelCounters]), before);
      if (banner) { delete piece.duelBanner; ps.duelContinuous.pop(); }
      else if (src === 'board') ps.board.delete(pos);
      else if (src === 'hand') ps.hand[0] = null;
      else if (src === 'grave') ps.graveEntries().pop();
      else ps.exile.pop();
      checked++;
    }
    ps.returnCopies(piece);
  }
  assert.equal(checked, 267);
  h.invariants();
});

test('设计册：场上复制大盟约可用作整备目标，战斗仍使用自身字段', (t) => {
  const { h, ps, board, take, cast } = bookletGame(t);
  const x = take('盟约·辅助干员');
  deploy(h, ps, x);
  board('惊蛰');
  cast(x);
  assert.ok(ps._duelBondsOf(x).includes('yanShip'));
  assert.ok(!ps.battleInput().units.find((u) => u.uid === x.uid).duelTraits.bonds.includes('yanShip'));
  ps.bounceHand(x.uid);
  assert.ok(!ps._duelBondsOf(x).includes('yanShip'));
});

test('设计册：伺夜召唤的小节能被折光解放，回底后清除强制选择', (t) => {
  const { ps, h, take, board, cast } = bookletGame(t);
  const a = take('伺夜');
  deploy(h, ps, a);
  cast(a);
  assert.equal(ps.round.support.notes.length, 1);
  cast(board('折光'));
  assert.equal(ps.round.support.notes.length, 0);
  const v = ps.privateView().duel.supportActions[0];
  assert.deepEqual(h.m.handle('p_0', { t: 'g.activate', uid: v.uid, effectId: v.effectId }), { ok: true });
  assert.equal(ps.round.support.bottom, undefined);
  assert.equal(ps.deck.at(-1), v.targets[0].id);
});
