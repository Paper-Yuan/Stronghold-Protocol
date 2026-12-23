// test/match/duel-bot.test.js — 决斗模拟's AI teammate (M1-PLAN §9 R6).
//
// A DUEL room has no shop, so the official prep skeleton (sell → buy → level → arrange) had nothing to act on: an AI
// seat held its auto-built deck, drew its hand and never played a card. bot.js now routes duel rooms to
// `duelBotPrepSteps` (summon from the hand within the round's budget + equip the hand's 装备魔法). What this pins:
//   * an AI seat in a co-op DUEL room summons in R1 and the summon counter agrees with `normalSummonLimit`;
//   * every equipped item is an EQUIP spell on a board 干员;
//   * the same seed produces the same board (id + tile + equipment) — no rng is drawn by this routine;
//   * an official room still runs the official prep (no deck, shop-driven board);
//   * engine invariants hold.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DUEL_DIFFICULTY } from '../../shared/duel-constants.js';
import { legalTiles } from '../../server/match/board.js';
import { loadDuelx, duelRegistryFor } from '../../server/duelx/index.js';
import { duelPlanMessage, duelResolveMandatorySupports } from '../../server/match/bot.js';
import { makeMatch } from './harness.js';

const data = loadDuelx();
/** The room a duel registry is built for (the K5 gate needs one; the lobby passes the same in real play). */
const ROOM = Object.freeze({ difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel' });

/** Let the scheduler run the sliced bot prep to its end (each flush advances 200 ms of match time). */
function settle(h, pred, label) {
  for (let i = 0; i < 60 && !pred(); i++) h.flushAll();
  assert.ok(pred(), label);
  return h;
}

/** The bot's board as data: tile, pool id, equipped item ids — the comparable half of a snapshot. */
function boardOf(ps) {
  return [...ps.board.entries()]
    .map(([tile, piece]) => ({ tile, id: piece.id, items: (piece.items || []).map((it) => it.id) }))
    .sort((a, b) => (a.tile < b.tile ? -1 : a.tile > b.tile ? 1 : 0));
}

function duelMatch(seed) {
  const h = makeMatch({ mode: 'coop', difficulty: DUEL_DIFFICULTY, humans: 1, bots: 1, data, fake: true, seed,
    registry: duelRegistryFor(ROOM) });
  h.start();
  h.toPrep(1);
  // 等到整备真正结束（Ready），否则两次运行可能一次停在召唤后、一次停在装备后，比较的就不是同一个时刻
  settle(h, () => h.ps('ai_0').ready, `the AI seat did not finish its R1 prep (seed ${seed})`);
  assert.ok(h.ps('ai_0').board.size > 0, `the AI seat summoned nothing (seed ${seed})`);
  return h;
}

test('DUEL AI 队友：R1 从手牌通常召唤，装备只挂在场上干员上，召唤数不超额度', () => {
  const h = duelMatch(7);
  try {
    const bot = h.ps('ai_0');
    assert.equal(bot.round.summons, 1, 'R1 的通常召唤额度是 1，且记账与实际落场一致');
    assert.equal(bot.board.size, 1);
    assert.ok(bot.deployCount <= bot.deployCap);
    for (const piece of bot.board.values()) {
      assert.equal(piece.kind, 'chess', 'only an operator is normal-summoned');
      for (const item of piece.items || []) {
        assert.equal(h.m.gd.item(item.id).itemType, 'EQUIP', `${item.id} is an 装备魔法`);
        assert.ok(bot.hand.every((p) => p?.uid !== item.uid), 'a worn item left the hand');
      }
    }
    // 召唤成功之后手牌确实少了一张干员
    assert.ok(bot.hand.every((p) => p?.kind !== 'chess' || p.uid !== [...bot.board.values()][0].uid));
    h.invariants();
  } finally {
    h.m.dispose();
  }
});

test('DUEL AI 队友：会打出手牌里的魔陷（通常魔法 / 永续场地 / 陷阱），且不抽随机数', () => {
  // 三个 seed 各抽到一类牌：10 = 通常魔法入手即用，14 = 场地/永续 placeSpell，15 = 陷阱 setTrap
  const withBot = (seed, fn) => {
    const h = duelMatch(seed);
    try { fn(h.ps('ai_0')); } finally { h.m.dispose(); }
  };
  withBot(10, (bot) => {
    const cast = bot.graveEntries().some((g) => g.reason === 'effect' && bot.gd.item(g.id)?.itemType === 'SPELL');
    assert.ok(cast, 'seed 10: the AI cast a 通常魔法 into the grave');
  });
  withBot(14, (bot) => {
    assert.ok(bot.duelContinuous.length + (bot.duelField ? 1 : 0) > 0, 'seed 14: the AI placed a 场地/永续魔陷');
  });
  withBot(15, (bot) => {
    assert.ok(bot.duelTraps.length > 0, 'seed 15: the AI set a 陷阱');
    for (const row of bot.duelTraps) assert.equal(bot.gd.item(row.piece.id).itemType, 'TRAP');
  });
});

test('DUEL AI 队友：同 seed 同结果（该例程不抽随机数）', () => {
  const a = duelMatch(12);
  const snapA = boardOf(a.ps('ai_0'));
  const handA = a.ps('ai_0').hand.filter(Boolean).map((p) => p.id);
  a.m.dispose();
  const b = duelMatch(12);
  const snapB = boardOf(b.ps('ai_0'));
  const handB = b.ps('ai_0').hand.filter(Boolean).map((p) => p.id);
  b.m.dispose();
  assert.deepEqual(snapA, snapB);
  assert.deepEqual(handA, handB);
  assert.ok(snapA.length > 0);
});

test('官方房不受影响：AI 仍走商店那一套（无牌库、商店照常开）', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'NORMAL', humans: 1, bots: 1, fake: true, seed: 7 });
  try {
    h.start();
    h.toPrep(1);
    const bot = h.ps('ai_0');
    settle(h, () => bot.ready || bot.shop.slots.length > 0, '官方房的 AI 应在 R1 前走完商店那一套');
    assert.equal(bot.deck, null, 'official seats carry no deck');
    assert.equal(bot.deckFields.length, 0);
    assert.ok(bot.shop.slots.length > 0, 'rollShop ran: the official shop has slots');
    h.invariants();
  } finally {
    h.m.dispose();
  }
});

test('g.activate 消息：通常魔法与干员整卡效果共用同一构造（choiceId / 落点 / 笔记 / 顺序）', () => {
  const row = {
    uid: 7, id: 'duelx.op_x', op: { kind: 'operatorCard' },
    normalChoices: [{ choiceId: 'c1', tiles: [{ row: 12, col: 4 }], notes: [{ row: 11, col: 3 }], orderIds: ['a', 'b', 'c'] }],
  };
  assert.deepEqual(duelPlanMessage(row), {
    uid: 7, effectId: 'duelx.op_x', choiceId: 'c1', row: 12, col: 4, tiles: [{ row: 11, col: 3 }], order: [0, 1, 2],
  });
  assert.equal(duelPlanMessage({ uid: 1, id: 'x', op: { kind: 'normalSpell' }, normalChoices: [] }), null,
    '没有合法计划就一条消息都不发（绝不猜 choiceId）');
  assert.equal(duelPlanMessage({ uid: 1, id: 'x', normalChoices: [{ tiles: [] }] }), null, '缺 choiceId 也不发');
  const zoned = duelPlanMessage({
    zone: 'grave', zoneIdx: 2, id: 'duelx.op_g', op: { kind: 'operatorCard' },
    normalChoices: [{ choiceId: 'g1' }],
  });
  assert.deepEqual(zoned, { zone: 'grave', zoneIdx: 2, effectId: 'duelx.op_g', choiceId: 'g1' });
  assert.equal(Object.hasOwn(zoned, 'uid'), false, '墓地/除外消息不得带 uid');
});

test('DUEL AI 队友：必修 support.discard / support.bottom 会自动结算，避免后续效果被锁死', () => {
  const h = makeMatch({ mode: 'coop', difficulty: DUEL_DIFFICULTY, humans: 1, bots: 1, data, fake: true, seed: 7,
    registry: duelRegistryFor(ROOM) });
  try {
    h.start();
    h.toPrep(1);
    const bot = h.ps('ai_0');
    const handCount = () => bot.hand.filter(Boolean).length;
    const host = bot.hand.find((p) => p?.kind === 'chess');
    assert.ok(host);
    const rec = bot.gd.chess(host.id);
    const cls = rec?.position === 'RANGED' ? 'RANGED' : (rec?.deployable || 'MELEE');
    let moved = null;
    for (const [row, col] of legalTiles(bot.deployMap(), cls)) {
      moved = bot.move(host.uid, { area: 'board', row, col }, 'RIGHT');
      if (moved?.ok) break;
    }
    assert.equal(moved?.ok, true, '测试部署应成功');
    if (!handCount()) bot.drawOne();
    const beforeDiscard = handCount();
    bot.round.support.discard = host.uid;
    assert.deepEqual(bot.duelEffectsView(), []);
    assert.equal(duelResolveMandatorySupports(bot), 1);
    assert.equal(bot.round.support.discard, undefined);
    assert.equal(handCount(), beforeDiscard - 1);

    if (!handCount()) bot.drawOne();
    const beforeBottom = handCount();
    bot.round.support.bottom = host;
    assert.deepEqual(bot.duelEffectsView(), []);
    assert.equal(duelResolveMandatorySupports(bot), 1);
    assert.equal(bot.round.support.bottom, undefined);
    assert.equal(handCount(), beforeBottom - 1);
    h.invariants();
  } finally {
    h.m.dispose();
  }
});

test('DUEL AI 队友：会发动墓地/除外区的干员效果', () => {
  const h = makeMatch({ mode: 'coop', difficulty: DUEL_DIFFICULTY, humans: 1, bots: 1, data, fake: true, seed: 7,
    registry: duelRegistryFor(ROOM) });
  try {
    h.start();
    h.toPrep(1);
    const bot = h.ps('ai_0');
    // 桑葚（p1:char_473_mberry）：在墓地除外自身，给场上炎卡放 2 个炎佑指示物
    const yanHost = bot.newPiece('chess', 'p2:char_306_leizi');
    const tile = [...bot.deployMap().keys()].find((k) => bot.gd.chess(yanHost.id)?.deployable === 'MELEE'
      ? bot.deployMap().get(k) === 'MELEE' || bot.deployMap().get(k) === 'ALL'
      : true);
    assert.ok(tile);
    bot.board.set(tile, yanHost);
    bot.graveEntries().push({ id: 'p1:char_473_mberry', kind: 'chess', reason: 'effect', round: 1, uid: 9901 });
    settle(h, () => bot.ready, 'AI 队友应完成 R1 整备');
    assert.ok(bot.exileEntries().some((e) => e.id === 'p1:char_473_mberry'), '墓地桑葚应被 AI 除外发动');
    h.invariants();
  } finally {
    h.m.dispose();
  }
});
