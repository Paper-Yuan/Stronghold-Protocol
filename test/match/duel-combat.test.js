import { duelStrength } from '../../server/duelx/strength.js';
// test/match/duel-combat.test.js — 决斗模拟 M2a: 苏生 @50% HP 进战, and the `combat` 五元组 (buffAtk / trapLeak) in the sim.
//
// Sources: handoff/ygo-mode/gdd/deck-summon.md §4.4 (苏生 @50% 生命), §5.1 / §5.6 (强化 / 陷阱), and M2a's brief.
//
// What this suite pins, all on REAL battles (test/helpers/battleHarness.js, no stub battle):
//   * `PlayerState.battleInput` hands a revived body `carryState.hpPct`, and the engine really deploys it at 50 % HP
//     (sim/battle/deploy.js restores `hp = maxHp * hpPct`) — with a full-HP control;
//   * `duelCombat.buffs` (buffAtk) raises a FIELD member's ATK by exactly +25 % and leaves a non-member alone;
//   * `duelCombat.traps` (trapLeak) kills a weak enemy right before it leaks (60 法术 damage, 1 trap = 1 shot) and slows a
//     healthy one for 3 s instead;
//   * an official room's `battleInput` grows no `duelCombat` key, and `install()` on a non-duel battle registers ZERO hooks.
//
// Run: node --test test/match/duel-combat.test.js

import { test } from 'node:test';
import { spellFixture } from '../helpers/duelSpells.js';
import { operatorFixture } from '../helpers/duelOperators.js';
import { registerDuelMeta } from '../../server/duelx/meta.js';
import assert from 'node:assert/strict';

import { DUEL_DIFFICULTY } from '../../shared/duel-constants.js';
import { loadDuelx, resetDuelx, duelRegistryFor } from '../../server/duelx/index.js';
import { buildDeckForSeat } from '../../server/duelx/deck.js';
import { validateDuelEffect } from '../../server/duelx/effects.js';
import * as DUELX from '../../server/sim/content/duelx.js';
import { give, giveItem, legalTileFor, makeMatch } from './harness.js';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';

resetDuelx();
const liveData = loadDuelx();
const data = { ...liveData, items: spellFixture(liveData.items) };
const FIELDS = Object.freeze(['yanShip', 'skillfulShip']);
const ROOM = Object.freeze({ difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel' });

/** A solo duel room playing the play set's own registry. */
function duelMatch({ seed = 5, chess = data.chess } = {}) {
  const registry = duelRegistryFor(ROOM);
  registerDuelMeta(registry, { chess, items: data.items });
  const built = buildDeckForSeat(99, [...FIELDS], data);
  assert.equal(built.ok, true, `reference deck: ${built.code}`);
  return makeMatch({
    seats: [{ seat: 0, playerId: 'p_0', name: 'P0', isBot: false, connected: true, deck: built.deck, deckFields: [...FIELDS] }],
    mode: 'solo', difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel', data: chess === data.chess ? data : { ...data, chess }, fake: true, seed, registry,
  });
}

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

/** A deployed hand piece (real `g.move`). */
function deploy(h, ps, piece) {
  const tile = legalTileFor(h.m, ps, piece.id);
  assert.ok(tile, `a legal tile for ${piece.id}`);
  assert.deepEqual(h.m.handle('p_0', { t: 'g.move', uid: piece.uid, to: { area: 'board', row: tile[0], col: tile[1] } }), { ok: true });
}

/** A battle with ONLY the play set's content installed (`content: 'none'` + this module). */
function duelBattle(opts) {
  return makeBattle({ ...opts, content: 'none', extraContent: [{ install: (b) => DUELX.install(b) }] });
}

const approx = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

// ---- 苏生 @50% HP ------------------------------------------------------------------------------------------------

test('苏生 @50% HP：battleInput 带 carryState.hpPct，真实战斗里首帧血量 = 最大生命 × 0.5（满血对照）', () => {
  // 1) the match side: a revived body's input carries the ratio
  const h = duelMatch();
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const piece = give(h.m, ps, 'p1:char_017_huang');
  deploy(h, ps, piece);
  piece.fromRevive = true;
  piece.reviveHpRatio = 0.5;
  const input = ps.battleInput();
  const unit = input.units.find((u) => u.uid === piece.uid);
  assert.ok(unit, 'the revived body is in the battle input');
  assert.equal(unit.carryState.hpPct, 0.5, 'the ratio rides the engine continuity channel');
  // an ordinary operator of the same board keeps no hpPct
  const plain = give(h.m, ps, 'p2:char_128_plosis');
  plain.duelFreeDeploy = true;
  deploy(h, ps, plain);
  const unit2 = ps.battleInput().units.find((u) => u.uid === plain.uid);
  assert.equal(unit2.carryState === undefined || unit2.carryState.hpPct === undefined, true, 'a normal body is untouched');
  h.m.dispose();

  // 2) the engine really deploys it at 50 % (sim/battle/deploy.js reads carryState.hpPct)
  const run = (carryState) => {
    const b = makeBattle({
      content: 'none',
      defs: { chess: { t_guard: chessRec({ id: 't_guard', profession: 'WARRIOR', stats: { atk: 100, blockCnt: 0 } }) } },
      players: [{ playerId: 'p1', seat: 0, side: 'L', colOffset: 0, units: [{ uid: 1, kind: 'chess', chessId: 't_guard', row: 9, col: 5, ...(carryState ? { carryState } : {}) }] }],
      autoFinish: false,
    });
    b.step();
    const u = b.unit('t_guard');
    return { hp: u.hp, max: u.s.maxHp };
  };
  const revived = run({ hpPct: 0.5 });
  approx(revived.hp, revived.max * 0.5);
  const full = run(null);
  approx(full.hp, full.max, 1e-9);
});

// ---- buffAtk ---------------------------------------------------------------------------------------------------

test('buffAtk：本回合【炎】干员攻击力 +25%（直接乘算），非【炎】干员不吃加成', () => {
  const defs = {
    chess: {
      t_yan: chessRec({ id: 't_yan', profession: 'WARRIOR', bonds: ['yanShip'], stats: { atk: 400, blockCnt: 0 } }),
      t_other: chessRec({ id: 't_other', profession: 'WARRIOR', bonds: ['preciShip'], stats: { atk: 400, blockCnt: 0 } }),
    },
  };
  const run = (armed) => {
    const b = duelBattle({
      modeId: 'mode_single_duel',
      defs,
      players: [{
        playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
        units: [{ uid: 1, kind: 'chess', chessId: 't_yan', row: 9, col: 5 }, { uid: 2, kind: 'chess', chessId: 't_other', row: 12, col: 5 }],
        ...(armed ? { duelCombat: { buffs: [{ id: 'duelx.spell_yanShip_buff', field: 'yanShip', pct: 0.25 }], traps: [] } } : {}),
      }],
      autoFinish: false,
    });
    b.step();
    return { yan: b.unit('t_yan'), other: b.unit('t_other') };
  };
  const off = run(false);
  const on = run(true);
  approx(on.yan.s.atk, off.yan.s.atk * 1.25, 1e-6);
  approx(on.other.s.atk, off.other.s.atk, 1e-9);
  assert.ok(on.yan.buffs.some((x) => x.key === 'duelx:duelx.spell_yanShip_buff'), 'the buff is keyed by the tuple id');
  assert.equal(on.other.buffs.some((x) => x.key && x.key.startsWith('duelx:')), false);
});

/** Use actual card ids and setting costs before projecting to battle. */
function armStaple(n) {
  return armCard(`duelx:staple_${n}`);
}

function armCard(id) {
  const h = duelMatch();
  try {
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    emptyHand(ps);
    ps.addFunds(10, { reason: 'test' });
    const card = giveItem(h.m, ps, id);
    const msg = { t: 'g.activate', uid: card.uid, effectId: data.items[card.id].effectId };
    if (id === 'duelx:staple_8') msg.discardUids = [give(h.m, ps, 'p1:char_017_huang').uid];
    assert.deepEqual(h.m.handle('p_0', msg), { ok: true });
    return ps.battleInput().duelCombat;
  } finally {
    h.m.dispose();
  }
}

test('buffAtk all：己方跨字段 +15%，重部署不叠加，其他玩家和召唤物不受益', () => {
  const duelCombat = armStaple(5);
  assert.deepEqual(duelCombat.buffs, [{ id: 'duelx.staple_5_buff', field: 'all', pct: 0.15 }]);
  const op = (id, field) => chessRec({ id, profession: 'WARRIOR', bonds: [field], stats: { atk: 400, blockCnt: 0 } });
  const h = duelBattle({
    modeId: 'mode_multi_duel',
    defs: { chess: { t_yan: op('t_yan', 'yanShip'), t_other: op('t_other', 'preciShip'), t_guest: op('t_guest', 'yanShip') } },
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [{ uid: 1, kind: 'chess', chessId: 't_yan', row: 9, col: 5 }, { uid: 2, kind: 'chess', chessId: 't_other', row: 12, col: 5 }],
      duelCombat: { ...duelCombat, dragons: [{ id: 'duelx.op_x_yanyou', atkScale: 1 }] },
    }, {
      playerId: 'p2', seat: 1, side: 'R', colOffset: 0,
      units: [{ uid: 3, kind: 'chess', chessId: 't_guest', row: 10, col: 6 }],
    }],
    autoFinish: false,
  });
  h.step();
  const yan = h.unit('t_yan');
  const guest = h.unit('t_guest');
  const dragon = h.allies().find((u) => u.defId === 'enemy_9012_acloon');
  assert.ok(dragon);
  const hasBuff = (u) => u.buffs.some((b) => b.key === 'duelx:duelx.staple_5_buff');
  assert.equal(hasBuff(dragon), false);
  assert.equal(hasBuff(guest), false);
  approx(yan.s.atk, guest.s.atk * 1.15);
  approx(h.unit('t_other').s.atk, guest.s.atk * 1.15);
  h.b.retreat(yan);
  assert.equal(h.b.redeploy(yan), true);
  h.step();
  approx(yan.s.atk, guest.s.atk * 1.15);
});

// ---- trapLeak --------------------------------------------------------------------------------------------------

test('泛用陷阱：纯伤害不减速，减速比例和时长由各自五元组决定', () => {
  for (const [n, dmg, slowPct, dur] of [[6, 80, 0, 0], [7, 35, 0.5, 4], [8, 100, 0.3, 3]]) {
    const h = duelBattle({
      modeId: 'mode_single_duel',
      defs: {
        chess: { t_guard: chessRec({ id: 't_guard', profession: 'WARRIOR', stats: { blockCnt: 0 } }) },
        enemies: { enemy_tank: enemyRec({ key: 'enemy_tank', hp: 1e6, atk: 0, speed: 1, res: 0 }) },
      },
      players: [{
        playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
        units: [{ uid: 1, kind: 'chess', chessId: 't_guard', row: 12, col: 5 }],
        duelCombat: armStaple(n),
      }],
      enemies: [{ key: 'enemy_tank' }],
      autoFinish: false,
    });
    h.step();
    const e = h.enemy('enemy_tank');
    h.run(16);
    approx(e.s.maxHp - e.hp, dmg, 1);
    const slows = h.hooksOf('statusApplied').filter((c) => c.status === 'slow');
    assert.deepEqual(slows.map((s) => [s.value, s.duration]), slowPct ? [[slowPct, dur]] : []);
  }
});

test('trapLeak：临近终点的低血敌人被 60 法术伤害击毙（不漏怪）；高血敌人只被减速，且一条陷阱只触发一次', () => {
  const defs = {
    chess: { t_guard: chessRec({ id: 't_guard', profession: 'WARRIOR', stats: { atk: 100, blockCnt: 0 } }) },
    enemies: {
      enemy_weak: enemyRec({ key: 'enemy_weak', hp: 40, atk: 0, speed: 1, res: 0 }),
      enemy_tank: enemyRec({ key: 'enemy_tank', hp: 1e6, atk: 0, speed: 1, res: 0 }),
    },
  };
  const run = (key, armed = true) => {
    const h = duelBattle({
      modeId: 'mode_single_duel',
      defs,
      players: [{
        playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
        units: [{ uid: 1, kind: 'chess', chessId: 't_guard', row: 12, col: 5 }],
        ...(armed ? { duelCombat: { buffs: [], traps: [{ id: 'duelx.trap_yanShip_leak', dmg: 60, slowPct: 0.3 }] } } : {}),
      }],
      enemies: [{ key }],
      autoFinish: false,
      timeLimit: 30,
    });
    // the flat route puts the enemy within 0.75 tiles of the goal at t ≈ 14.5 s (speed 1, 8 tiles)
    h.run(16);
    return h;
  };

  // a weak enemy dies to the trap BEFORE it leaks
  const weak = run('enemy_weak');
  assert.equal(weak.enemies().length, 0, 'the enemy is gone');
  const weakResult = weak.result();
  assert.equal(weak.b.leakedCount, 0, 'nothing leaked');
  assert.equal(weakResult.perPlayer.p1.killed, 1, 'the kill is credited to the player');
  assert.equal(weak.hooksOf('statusApplied').length, 0, 'a dead enemy is not slowed');

  // a healthy enemy survives the shot: −60 HP and one 3 s 减速, and the trap never fires twice
  const tank = run('enemy_tank');
  const e = tank.enemy('enemy_tank');
  assert.ok(e && e.alive, 'the tank lives');
  const slowed = tank.hooksOf('statusApplied').filter((c) => c.status === 'slow');
  assert.equal(slowed.length, 1, 'exactly one trap went off');
  assert.equal(slowed[0].target, e);
  assert.equal(slowed[0].value, 0.3);
  approx(slowed[0].duration, 3);
  assert.ok(Math.abs(e.s.maxHp - e.hp - 60) <= 1, `60 法术伤害 landed (${e.s.maxHp - e.hp})`);
  // and it really walks slower than the same battle without the trap (sim/units.js folds moveMul into moveSpeed)
  const control = run('enemy_tank', false);
  approx(e.s.moveSpeed, control.enemy('enemy_tank').s.moveSpeed * 0.7, 1e-6);
});

// ---- 官方隔离 ---------------------------------------------------------------------------------------------------

test('官方隔离：普通房 battleInput 无 duelCombat 键；非决斗战斗 install() 零监听', () => {
  const off = makeMatch({ fake: true, seed: 5 });
  off.start();
  off.toPrep(1);
  const input = off.ps('p_0').battleInput();
  assert.equal(Object.hasOwn(input, 'duelCombat'), false, 'an official battle input keeps exactly its keys');
  off.m.dispose();

  // the battle-side gate: a non-duel battle gets no hook at all
  const plain = makeBattle({
    content: 'none',
    defs: { chess: { t_guard: chessRec({ id: 't_guard', profession: 'WARRIOR', stats: { blockCnt: 0 } }) } },
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [{ uid: 1, kind: 'chess', chessId: 't_guard', row: 9, col: 5 }],
      duelCombat: { buffs: [{ id: 'duelx.spell_yanShip_buff', field: 'yanShip', pct: 0.25 }], traps: [{ id: 'duelx.trap_yanShip_leak', dmg: 60, slowPct: 0.3 }] },
    }],
    modeId: 'mode_multi_normal',
    autoFinish: false,
  });
  const hooksBefore = Object.keys(plain.b._hooks).length;
  const tickBefore = (plain.b._hooks.tick || []).length;
  DUELX.install(plain.b);
  assert.equal(Object.keys(plain.b._hooks).length, hooksBefore, 'a non-duel battle installs nothing');
  assert.equal((plain.b._hooks.tick || []).length, tickBefore, 'in particular no extra tick listener');

  // the same battle WITH the play set's modeId does install
  const duel = makeBattle({
    content: 'none',
    defs: plain.b.data ? {} : {},
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [{ uid: 1, kind: 'chess', chessId: 't_guard', row: 9, col: 5 }],
      duelCombat: { buffs: [], traps: [{ id: 'duelx.trap_yanShip_leak', dmg: 60, slowPct: 0.3 }] },
    }],
    modeId: 'mode_single_duel',
    autoFinish: false,
  });
  DUELX.install(duel.b);
  assert.ok((duel.b._hooks.tick || []).length >= 1, 'a duel battle arms its trap listener');
});

// ---- M2b: 干员 combat 五元组 -------------------------------------------------------------------------------------

/** One combat tuple in the shape data/duelx/chess.json carries. */
const combatTuple = (id, trigger, op, limit = null) => ({ id, phase: 'combat', trigger, cost: null, condition: null, op, limit });

test('M2b onDeploy：最近的敌人吃 120% 攻击法伤并被眩晕，每场只触发一次', () => {
  const defs = {
    chess: { t_strike: chessRec({ id: 't_strike', profession: 'WARRIOR', stats: { atk: 400, blockCnt: 0 } }) },
    enemies: { enemy_walker: enemyRec({ key: 'enemy_walker', hp: 5000, atk: 0, speed: 1, res: 0 }) },
  };
  const h = duelBattle({
    modeId: 'mode_single_duel',
    defs,
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [{
        uid: 1, kind: 'chess', chessId: 't_strike', row: 9, col: 5,
        duelEffects: [combatTuple('duelx.op_x_strike', 'onDeploy', { kind: 'damage', target: 'nearest', n: 1, pct: 1.2, dur: 1 }, { per: 'game', n: 1 })],
      }],
    }],
    enemies: [{ key: 'enemy_walker' }],
    autoFinish: false,
  });
  h.step();
  const e = h.enemy('enemy_walker');
  assert.ok(e && e.alive, 'the enemy lives');
  approx(e.s.maxHp - e.hp, 480, 1);
  const stun = h.hooksOf('statusApplied').filter((c) => c.status === 'stun');
  assert.equal(stun.length, 1, 'the same tuple stuns');
  assert.equal(stun[0].source, h.unit('t_strike'));
  // the per-game limit holds: a redeploy does not strike again
  const u = h.unit('t_strike');
  h.b.retreat(u);
  assert.equal(h.b.redeploy(u), true);
  h.step();
  assert.equal(h.hooksOf('statusApplied').filter((c) => c.status === 'stun').length, 1, 'limit { per: game, n: 1 }');
});

test('M2b aura：同字段干员 +8% 攻击、异字段不吃；光环源阵亡后 buff 立即撤除', () => {
  const defs = {
    chess: {
      t_aura: chessRec({ id: 't_aura', profession: 'SUPPORT', bonds: ['siracusaShip'], stats: { atk: 100, blockCnt: 0 } }),
      t_mate: chessRec({ id: 't_mate', profession: 'WARRIOR', bonds: ['siracusaShip'], stats: { atk: 500, blockCnt: 0 } }),
      t_mate2: chessRec({ id: 't_mate2', profession: 'WARRIOR', bonds: ['siracusaShip'], stats: { atk: 500, blockCnt: 0 } }),
      t_other: chessRec({ id: 't_other', profession: 'WARRIOR', bonds: ['kjeragShip'], stats: { atk: 500, blockCnt: 0 } }),
    },
    enemies: { enemy_walker: enemyRec({ key: 'enemy_walker', hp: 1e6, atk: 0, speed: 0.2, res: 0 }) },
  };
  const h = duelBattle({
    modeId: 'mode_single_duel',
    defs,
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [
        { uid: 1, kind: 'chess', chessId: 't_aura', row: 12, col: 4, duelEffects: [combatTuple('duelx.op_x_aim', 'aura', { kind: 'buffAtk', target: 'field', field: 'siracusaShip', pct: 0.08 })] },
        { uid: 2, kind: 'chess', chessId: 't_mate', row: 9, col: 5 },
        { uid: 3, kind: 'chess', chessId: 't_other', row: 10, col: 6 },
        { uid: 4, kind: 'chess', chessId: 't_mate2', row: 9, col: 7 },
      ],
    }],
    enemies: [{ key: 'enemy_walker' }],
    autoFinish: false,
  });
  h.step();
  const mate = h.unit('t_mate');
  const mate2 = h.unit('t_mate2');
  const other = h.unit('t_other');
  const hasAura = (u) => u.buffs.some((b) => b.key && b.key.startsWith('duelx:aura:'));
  // BOTH same-field allies must receive it (M2b review: the key used to be overwritten)
  approx(mate.s.atk / other.s.atk, 1.08, 1e-6);
  approx(mate2.s.atk / other.s.atk, 1.08, 1e-6);
  assert.equal(hasAura(mate), true);
  assert.equal(hasAura(mate2), true);
  assert.equal(hasAura(other), false);

  // the source dies ⇒ the aura is removed in the same death pass
  h.b.kill(h.unit('t_aura'));
  h.step();
  approx(mate.s.atk / other.s.atk, 1, 1e-6);
  approx(mate2.s.atk / other.s.atk, 1, 1e-6);
  assert.equal(hasAura(mate), false);
  assert.equal(hasAura(mate2), false);
});

test('M2b aura：同字段干员射程 +1，异字段不变', () => {
  const defs = {
    chess: {
      t_radar: chessRec({ id: 't_radar', profession: 'SUPPORT', bonds: ['egirShip'], stats: { atk: 100, blockCnt: 0 } }),
      t_deep: chessRec({ id: 't_deep', profession: 'WARRIOR', bonds: ['egirShip'], stats: { atk: 500, blockCnt: 0 } }),
      t_plain: chessRec({ id: 't_plain', profession: 'WARRIOR', bonds: ['yanShip'], stats: { atk: 500, blockCnt: 0 } }),
    },
    enemies: { enemy_walker: enemyRec({ key: 'enemy_walker', hp: 1e6, atk: 0, speed: 0.2, res: 0 }) },
  };
  const h = duelBattle({
    modeId: 'mode_single_duel',
    defs,
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [
        { uid: 1, kind: 'chess', chessId: 't_radar', row: 12, col: 4, duelEffects: [combatTuple('duelx.op_x_deep', 'aura', { kind: 'buffRange', target: 'field', field: 'egirShip', n: 1 })] },
        { uid: 2, kind: 'chess', chessId: 't_deep', row: 9, col: 5 },
        { uid: 3, kind: 'chess', chessId: 't_plain', row: 10, col: 6 },
      ],
    }],
    enemies: [{ key: 'enemy_walker' }],
    autoFinish: false,
  });
  h.step();
  assert.equal(h.unit('t_deep').s.rangeExtend, 1, 'the 阿戈尔 member gains one range');
  assert.equal(h.unit('t_plain').s.rangeExtend || 0, 0, 'a non-member does not');
});

test('M2b onKill 只回血（每回合 2 次，不再战斗内叠攻）与 onDown 原地 1 血复活（每场 1 次）', () => {
  const defs = {
    chess: {
      t_hunter: chessRec({ id: 't_hunter', profession: 'WARRIOR', bonds: ['siracusaShip'], stats: { atk: 1000, blockCnt: 0 } }),
      t_ghost: chessRec({ id: 't_ghost', profession: 'WARRIOR', bonds: ['egirShip'], stats: { atk: 100, blockCnt: 0 } }),
    },
    enemies: { enemy_weak: enemyRec({ key: 'enemy_weak', hp: 10, atk: 0, speed: 0.1, res: 0 }) },
  };
  const h = duelBattle({
    modeId: 'mode_single_duel',
    defs,
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [
        { uid: 1, kind: 'chess', chessId: 't_hunter', row: 9, col: 5, duelEffects: [combatTuple('duelx.op_x_feast', 'onKill', { kind: 'heal', target: 'self', pct: 0.2 }, { per: 'turn', n: 2 })] },
        { uid: 2, kind: 'chess', chessId: 't_ghost', row: 10, col: 6, duelEffects: [combatTuple('duelx.op_x_undying', 'onDown', { kind: 'revive', target: 'self', hp: 1 }, { per: 'game', n: 1 })] },
      ],
    }],
    enemies: [{ key: 'enemy_weak', time: 0, count: 8, interval: 0.2 }],
    autoFinish: false,
  });
  h.step();
  const hunter = h.unit('t_hunter');
  const ghost = h.unit('t_ghost');
  const atkBefore = hunter.s.atk;
  // hurt the hunter so the heal is observable (and give its per-turn budget something to spend)
  h.b.dealDamage(null, hunter, { amount: hunter.s.maxHp * 0.5, type: 'true' });
  const hpBefore = hunter.hp;

  for (let i = 0; i < 4; i++) {
    h.run(0.5); // let the next wave arrive
    const list = h.enemies();
    if (!list.length) break;
    h.b.kill(list[0], hunter);
    h.step();
  }
  // two heals of 20% (the third kill is over the per-turn limit), and NOT a single point of ATK gained in battle
  approx(hunter.hp - hpBefore, hunter.s.maxHp * 0.4, 2);
  approx(hunter.s.atk, atkBefore, 1e-9);

  // onDown: the first knock-out revives at exactly 1 HP, the second one does not revive at all
  h.b.kill(ghost);
  h.step();
  assert.equal(ghost.alive, true, 'revived in place');
  assert.equal(ghost.hp, 1, 'at 1 HP');
  h.b.kill(ghost);
  h.step();
  assert.equal(ghost.alive, false, 'the per-game limit is spent');
});

// ---- M2-Archetypes：炎佑大龙与炼金结算进战斗 ---------------------------------------------------------------------

test('M2-Archetypes：summonDragon 生成炎佑（按场上【炎】0.3 加成 + atkScale），旧 amplify 不再加攻', () => {
  const defs = {
    chess: { t_yan: chessRec({ id: 't_yan', profession: 'WARRIOR', bonds: ['yanShip'], stats: { atk: 1000, maxHp: 3000, blockCnt: 0 } }) },
    enemies: { enemy_walker: enemyRec({ key: 'enemy_walker', hp: 1e6, atk: 0, speed: 0.2, res: 0 }) },
  };
  const run = (extra) => {
    const h = duelBattle({
      modeId: 'mode_single_duel',
      defs,
      players: [{
        playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
        units: [{ uid: 1, kind: 'chess', chessId: 't_yan', row: 9, col: 5 }],
        duelCombat: { buffs: [], traps: [], dragons: [], alchemies: [], ...extra },
      }],
      enemies: [{ key: 'enemy_walker' }],
      autoFinish: false,
    });
    h.step();
    return h;
  };

  for (const count of [2, 3, 5, 6, 8, 9, 10]) {
    const field = run({ yanStreet: count });
    const u = field.unit('t_yan');
    approx(u.s.atk, 1000 * (1 + 0.02 * count));
    const tokens = field.allies().filter((v) => v.defId === 'enemy_9012_acloon');
    assert.equal(tokens.length, count >= 9 ? 2 : count >= 6 ? 1 : 0);
    for (const token of tokens) {
      approx(token.s.dmgTakenMul, count >= 9 ? 0.1 : 1);
      approx(token.s.atk, token.base.atk * (count >= 9 ? 1.5 : 1));
    }
    assert.equal(field.b.errorCount, 0);
  }
  const plain = run({});
  const yanAtk = plain.unit('t_yan').s.atk;

  // 抽象槽不再影响战斗。
  const alch = run({ alchemies: [{ id: 'duelx.op_x_transmute', count: 2, units: ['amplify', 'amplify'] }] });
  approx(alch.unit('t_yan').s.atk, yanAtk, 1e-6);

  // 炎佑大龙：按场上【炎】攻击 / 生命各 0.3 加成入场
  const dragon = run({ dragons: [{ id: 'duelx.op_x_yanyou', dragonId: 'enemy_9012_acloon', atkScale: 1 }] });
  const d = dragon.allies().find((u) => u.defId === 'enemy_9012_acloon');
  assert.ok(d, 'the 炎佑 token is on the field');
  const dPlain = run({});
  assert.equal(dPlain.allies().some((u) => u.defId === 'enemy_9012_acloon'), false, 'no dragon without the tuple');
  assert.ok(d.s.atk > 0);
  // atkScale 1.5 只放大模板 + 加成后的攻击力
  const boosted = run({ dragons: [{ id: 'duelx.op_x_yanyou', dragonId: 'enemy_9012_acloon', atkScale: 1.5 }] });
  const d2 = boosted.allies().find((u) => u.defId === 'enemy_9012_acloon');
  assert.ok(d2, 'the scaled dragon is on the field');
  approx(d2.s.atk / d.s.atk, 1.5, 1e-3);
});

test('旧 corrode / stasis 不再干预开局或后续刷怪', () => {
  const defs = {
    chess: { t_guard: chessRec({ id: 't_guard', profession: 'WARRIOR', stats: { atk: 100, blockCnt: 0 } }) },
    enemies: { enemy_walker: enemyRec({ key: 'enemy_walker', hp: 1e6, atk: 0, speed: 0.2, res: 0 }) },
  };
  const run = (alchemies) => duelBattle({
    modeId: 'mode_single_duel',
    defs,
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [{ uid: 1, kind: 'chess', chessId: 't_guard', row: 12, col: 5 }],
      duelCombat: { buffs: [], traps: [], dragons: [], alchemies },
    }],
    enemies: [{ key: 'enemy_walker', time: 0, count: 2, interval: 1 }],
    autoFinish: false,
  });

  const plain = run([]);
  plain.step();
  const plainE = plain.enemy('enemy_walker');
  const plainHp = plainE.hp;
  plain.b.dealDamage(null, plainE, { amount: 100, type: 'true' });
  const plainTaken = plainHp - plainE.hp;

  const armed = run([{ id: 'duelx.op_x_transmute', count: 2, units: ['corrode', 'stasis'] }]);
  armed.step();
  const e = armed.enemy('enemy_walker');
  const hp0 = e.hp;
  armed.b.dealDamage(null, e, { amount: 100, type: 'true' });
  approx(hp0 - e.hp, plainTaken);
  assert.equal(armed.hooksOf('statusApplied').filter((c) => c.status === 'slow').length, 0);
  armed.run(1.5);
  const late = armed.enemies().find((x) => x !== e && x.alive);
  assert.ok(late, 'the second wave arrived');
  const lateHp = late.hp;
  armed.b.dealDamage(null, late, { amount: 100, type: 'true' });
  approx(lateHp - late.hp, plainTaken);
});

function phaseC(duelCombat, duelSnapshot, items = [], modeId = ROOM.modeId, duelTraits = undefined) {
  const h = makeBattle({
    modeId, autoFinish: false,
    defs: {
      chess: { t_guard: chessRec({ id: 't_guard', profession: 'WARRIOR', bonds: [],
        stats: { maxHp: 2000, atk: 100, aspd: 100, bat: 1, blockCnt: 0 } }) },
      enemies: { e: enemyRec({ key: 'e', hp: 1e7, atk: 0, speed: 0, res: 0 }) },
    },
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0, duelCombat,
      units: [{ uid: 1, kind: 'chess', chessId: 't_guard', row: 10, col: 4, items, duelSnapshot, duelTraits }],
    }],
    enemies: [{ key: 'e', pos: [10, 9] }],
  });
  h.step();
  return h;
}

test('16D-2b 历史样例：夕②③与星熊、林的历战只在开战时兑现，永续不占主动次数', (t) => {
  const chess = operatorFixture(data.chess);
  for (const [id, stat, pct, price] of [
    ['p3:char_2015_dusk', 'artsPct', 0.06, 3],
    ['p2:char_136_hsguma', 'defPct', 0.05, 2],
    ['p1:char_4080_lin', 'hpPct', 0.05, 3],
  ]) {
    const h = duelMatch({ chess });
    t.after(() => h.m.dispose());
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    emptyHand(ps);
    const p = give(h.m, ps, id);
    deploy(h, ps, p);
    const [grow, passive] = chess[id].effects.slice(-2);
    const use = (ef) => h.m.handle('p_0', { t: 'g.activate', uid: p.uid, effectId: ef.id });
    ps.addDuelCounter('yan', price);
    assert.equal(use(passive).error, 'BAD_TARGET');
    assert.ok(use(grow).ok);
    assert.equal(ps.duelCounter('yan'), 0);
    assert.equal(ps._duelUsed(p, passive), 0);
    assert.equal(use(grow).error, 'RATE');
    const snap = ps.battleInput().units.find((u) => u.uid === p.uid).duelSnapshot;
    assert.equal(snap.buffs[stat], pct);
    if (stat === 'artsPct') {
      const b = phaseC({}, snap);
      const mob = b.spawn('e', { pos: [10, 6] });
      const hp = mob.hp;
      b.b.dealDamage(b.unit('t_guard'), mob, { amount: 100, type: 'arts', canDodge: false });
      approx(hp - mob.hp, 106);
    }
  }
});

test('成长随实例留场，满层不扣费不记次，回手清零，建战快照独立', (t) => {
  const id = 'p1:char_017_huang';
  const ef = validateDuelEffect({
    id: 'duelx.test_growth', phase: 'prep', trigger: 'onActivate', condition: null,
    limit: { per: 'game', n: 3 }, cost: { funds: 1 },
    op: { kind: 'addPersonalCounter', key: 'growth', cap: 2, n: 1,
      atkPct: 0.1, aspdPct: 0.1, shieldRatio: 0.1, dur: 2 },
  });
  const registry = duelRegistryFor(ROOM);
  registry.effect(ef.id, { duelxEffect: ef });
  const passive = validateDuelEffect({
    ...ef, id: 'duelx.test_growth_arts', limit: { ...ef.limit, passive: true }, cost: null,
    op: { ...ef.op, artsPct: 0.06 },
  });
  registry.effect(passive.id, { duelxEffect: passive });
  const chess = { ...data.chess, [id]: { ...data.chess[id], effects: [ef, passive] } };
  const h = makeMatch({ ...ROOM, mode: 'solo', data: { ...data, chess }, registry, fake: true, seed: 5 });
  t.after(() => h.m.dispose());
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  ps.addFunds(30, { reason: 'test' });
  const p = give(h.m, ps, id);
  deploy(h, ps, p);
  const activate = () => h.m.handle('p_0', { t: 'g.activate', uid: p.uid, effectId: ef.id });
  assert.ok(activate().ok);
  h.toPrep(2);
  assert.ok(activate().ok);
  const funds = ps.funds;
  assert.equal(activate().detail, '指示物已达上限');
  assert.equal(ps.funds, funds);
  assert.equal(ps._duelUsed(p, ef), 2);
  const snap = ps.battleInput().units.find((u) => u.uid === p.uid).duelSnapshot;
  assert.ok(ps.bounceHand(p.uid).ok);
  assert.equal(p.personalCounters, undefined);
  assert.equal(snap.buffs.artsPct, 0.12);
  assert.equal(snap.buffs.aspdPct, 0.2);
  assert.equal(snap.buffs.atkPct, data.chess[p.id].tier <= 3 ? 1 : 0.2);
  assert.deepEqual(snap.shields, [{ key: 'growth', ratio: 0.2, dur: 2 }]);
  assert.ok(!ps.duelEffectsView().some((v) => v.id === passive.id));
  const battle = phaseC({}, snap);
  const source = battle.unit('t_guard');
  const target = battle.spawn('e', { pos: [10, 6] });
  approx(source.s.artsDealtMul, 1.12);
  const before = target.hp;
  battle.b.dealDamage(source, target, { amount: 100, type: 'arts', canDodge: false });
  approx(before - target.hp, 112);
  approx(phaseC({}, snap, [], 'mode_single').unit('t_guard').s.artsDealtMul, 1);
});

function hit(h, amount) {
  h.b.dealDamage(h.enemy('e'), h.unit('t_guard'), { amount, type: 'true', canDodge: false });
}

test('成长百分比转攻速点，最大生命先于护盾，护盾到期，官方模式忽略快照和陷阱', () => {
  const snap = { buffs: { aspd: 5, aspdPct: 0.2, hpPct: 0.5 }, shields: [{ key: 's', ratio: 0.2, dur: 2 }] };
  const armed = { lethalTraps: [{ mode: 'negate' }] };
  const h = phaseC(armed, snap);
  const u = h.unit('t_guard');
  approx(u.s.aspd, 125);
  approx(u.hp, 3000);
  hit(h, 3000);
  approx(u.hp, 600);
  assert.ok(h.b.duelLethal.has('p1'));
  const late = phaseC({}, snap);
  late.run(2.2);
  hit(late, 500);
  approx(late.unit('t_guard').hp, 2500);
  const official = phaseC(armed, snap, [], 'mode_single');
  assert.equal(official.b.duelLethal, undefined);
  approx(official.unit('t_guard').s.aspd, 100);
});

test('致命伤逐段只用一张，先无效后减半，过量伤害仍可阵亡', () => {
  const h = phaseC({ lethalTraps: [{ mode: 'half', setOrder: 0 }, { mode: 'negate', setOrder: 1 }, { mode: 'half', setOrder: 2 }] });
  const u = h.unit('t_guard');
  hit(h, 2000);
  approx(u.hp, 2000);
  hit(h, 2000);
  approx(u.hp, 1000);
  hit(h, 3000);
  assert.equal(u.alive, false);
  assert.equal(h.b.duelLethal.size, 0);
});

test('原生重锤锁血优先，锁血结束后才消耗陷阱', () => {
  const h = phaseC({ lethalTraps: [{ mode: 'negate' }] }, null, ['chess_item_3_09_e_a']);
  hit(h, 1e7);
  approx(h.unit('t_guard').hp, 1);
  assert.ok(h.b.duelLethal.has('p1'));
  h.run(8.2);
  hit(h, 1e7);
  assert.equal(h.b.duelLethal.size, 0);
  assert.ok(h.unit('t_guard').alive);
});

test('决斗原生炼金区域按施术者只追加一次，增益合计封顶', () => {
  for (const id of ['p3:char_1039_thorn2', 'p3:char_4232_hbound']) {
    const h = makeBattle({
      modeId: ROOM.modeId, autoFinish: false,
      defs: { chess: { [id]: data.chess[id] }, enemies: { e: enemyRec({ key: 'e', hp: 1e6, speed: 0 }) } },
      players: [{
        playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
        units: [{ uid: 1, kind: 'chess', chessId: id, row: 10, col: 4, dir: 'RIGHT', skillIndex: 1 }],
        duelCombat: { zoneBoosts: Array(2).fill({ extra: true, powerPct: 0.4, durationBonus: 4 }) },
      }],
    });
    h.step();
    const u = h.b.allyUnits[0];
    h.spawn('e', { pos: [10, 5] });
    u.skill.gainSp(999, 'test');
    assert.ok(u.skill.activate('manual'));
    if (id.endsWith('thorn2')) {
      assert.equal(u.mem.zones.length, 2);
      for (const z of u.mem.zones) {
        approx(z.dur, 18);
        approx(z.duelPower, 1.5);
      }
    } else assert.equal(u.mem.hZones, 2);
    assert.deepEqual(h.b.duelZones.get('p1')(u), { copy: false, duration: 6, power: 1.5 });
  }
});

test('D1c 双重投制②只让指定炼金师首次追加 70% 区域', (t) => {
  const m = duelMatch();
  t.after(() => m.m.dispose());
  m.start();
  m.toPrep(1);
  const ps = m.ps('p_0');
  emptyHand(ps);
  const id = 'p3:char_1039_thorn2';
  const target = give(m.m, ps, id);
  deploy(m, ps, target);
  const card = giveItem(m.m, ps, 'duelx:spell_iberiaShip_3');
  ps._detach(ps.find(card.uid));
  ps.toGrave(card, 'effect');
  const msg = { t: 'g.activate', zone: 'grave', zoneIdx: 0, effectId: data.items[card.id].effects[1].id };
  assert.ok(m.m.handle('p_0', { ...msg, targetUid: 9999 }).error);
  assert.deepEqual(m.m.handle('p_0', { ...msg, targetUid: target.uid }), { ok: true });
  const h = makeBattle({
    modeId: ROOM.modeId, autoFinish: false,
    defs: { chess: { [id]: data.chess[id] }, enemies: { e: enemyRec({ key: 'e', hp: 1e6, speed: 0 }) } },
    players: [{ playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [{ uid: target.uid, kind: 'chess', chessId: id, row: 10, col: 4, dir: 'RIGHT', skillIndex: 1 }],
      duelCombat: ps.battleInput().duelCombat }],
  });
  h.step();
  const u = h.b.allyUnits[0];
  assert.equal(h.b.duelZones.get('p1')({ uid: 9999 }).copy, false);
  h.spawn('e', { pos: [10, 5] });
  u.skill.gainSp(999, 'test');
  assert.ok(u.skill.activate('manual'));
  const [original, copy] = u.mem.zones;
  assert.equal(u.mem.zones.length, 2);
  approx(copy.dur, original.dur * 0.7);
  approx(copy.duelPower, original.duelPower * 0.7);
  assert.equal(h.b.duelZones.get('p1')(u).copy, false);
});

test('D1c 旅骨的原生追加区域独立计时，首次伤害按原区域 70% 计算', () => {
  const id = 'p3:char_4232_hbound';
  const h = makeBattle({
    modeId: ROOM.modeId, autoFinish: false,
    defs: { chess: { [id]: data.chess[id] }, enemies: { e: enemyRec({ key: 'e', hp: 1e6, speed: 0, res: 0 }) } },
    players: [{ playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [{ uid: 1, kind: 'chess', chessId: id, row: 10, col: 4, dir: 'RIGHT', skillIndex: 1 }],
      duelCombat: { zoneBoosts: [{ ...data.items['duelx:spell_iberiaShip_3'].effects[1].op, targetUid: 1 }] } }],
  });
  h.step();
  const u = h.b.allyUnits[0];
  h.spawn('e', { pos: [10, 5] });
  const hits = [];
  h.b.on('damaged', (ctx) => {
    if (ctx.dmg?.tags?.includes('zone')) hits.push(ctx.amount);
  });
  u.skill.gainSp(999, 'test');
  assert.ok(u.skill.activate('manual'));
  h.run(1.1);
  const zones = h.eventsOf('fx').filter((e) => e[1] === 'zone');
  assert.equal(zones.length, 2);
  approx(zones[1][4].dur, zones[0][4].dur * 0.7);
  assert.ok(hits[0] > 0);
  approx(hits[1], hits[0] * 0.7, 1);
});

test('无效陷阱先设先发，同序按实体号，其他目标仍可用剩余陷阱', () => {
  for (const [setOrder, entityId] of [[0, 3], [1, 1]]) {
    const h = phaseC({ lethalTraps: [
      { mode: 'negate', setOrder: 1, entityId: 2 },
      { mode: 'negate', setOrder, entityId, targetUid: 1 },
    ] });
    hit(h, 2000);
    assert.equal(h.b.duelLethal.get('p1')({ uid: 2 }), 0);
    assert.equal(h.b.duelLethal.size, 0);
  }
});

test('D1b 致命陷阱按字段、阶位、素材筛选，无效先于减半', () => {
  const testHit = (combat, bonds, tier, hasMaterials) => {
    const h = phaseC(combat, null, [], ROOM.modeId, { bonds, tier, hasMaterials });
    const u = h.unit('t_guard');
    hit(h, 2000);
    return [u.hp, h.b.duelLethal.has('p1')];
  };
  for (const [id, field, tier, material, hp] of [
    ['duelx:trap_kjeragShip_3', 'kjeragShip', 1, false, 1000],
    ['duelx:trap_egirShip_3', 'yanShip', 1, true, 1000],
    ['duelx:trap_ursusShip_4', 'ursusShip', 4, false, 2000],
    ['duelx:trap_steadShip_4', 'steadShip', 1, false, 1000],
  ]) {
    const combat = armCard(id);
    assert.deepEqual(testHit(combat, ['raidShip'], 6, false), [0, true], id);
    assert.deepEqual(testHit(combat, [field], tier, material), [hp, false], id);
    if (tier === 4) assert.deepEqual(testHit(combat, [field], 3, false), [0, true]);
  }
  const both = ['egirShip_3', 'ursusShip_4'].flatMap((suffix) => armCard('duelx:trap_' + suffix).lethalTraps);
  assert.deepEqual(testHit({ lethalTraps: both }, ['ursusShip'], 4, true), [2000, true]);
});

test('D1b 建战只携带宿主的字段、阶位和素材存在标记', (t) => {
  const h = duelMatch();
  t.after(() => h.m.dispose());
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  emptyHand(ps);
  const p = give(h.m, ps, 'p1:char_017_huang');
  deploy(h, ps, p);
  const unit = () => ps.battleInput().units.find((u) => u.uid === p.uid);
  assert.equal(unit().duelTraits.hasMaterials, false);
  p.materials = [{ id: 'p2:char_128_plosis', kind: 'chess' }];
  assert.deepEqual(unit().duelTraits, { tier: data.chess[p.id].tier, bonds: data.chess[p.id].bonds, hasMaterials: true });
  assert.equal(unit().materials, undefined);
});

test('D1b 全部字段漏怪陷阱按整备末快照、封顶值及控制时长结算一次', () => {
  for (const [suffix, snapshot, dmg, slow = 0, dur = 0, stun = 0] of [
    ['yanShip_4', { yan: 4 }, 100],
    ['victoriaShip_4', { distinctBoardEquipment: 3 }, 120],
    ['sargonShip_3', { distinctExcavatedSargon: 9 }, 110],
    ['sargonShip_3', { distinctExcavatedSargon: 2, distinctExcavated: 7 }, 80],
    ['kazimierzShip_3', { distinctGraveKazimierz: 4 }, 60],
    ['kazimierzShip_3', { distinctGraveKazimierz: 5 }, 60, 0.5, 4],
    ['lateranoShip_3', { ammoSpentThisRound: 7 }, 130],
    ['lateranoShip_3', { ammoSpentThisRound: 2 }, 100],
    ['lethaniaShip_4', { distinctBoardLethania: 3 }, 90],
    ['siracusaShip_3', {}, 60, 0.4, 3],
    ['skillfulShip_4', {}, 50, 0.4, 3],
    ['preciShip_4', {}, 100],
    ['arcaneShip_4', {}, 70, 0.3, 3],
    ['swiftShip_4', {}, 0, 0.6, 4],
    ['raidShip_3', {}, 100, 0, 0, 1],
  ]) {
    const h = phaseC({ ...armCard('duelx:trap_' + suffix), snapshot });
    h.spawn('e', { pos: [10, 9] });
    const e = h.enemies()[0];
    e.route = { legs: [{ t: 'move', final: true, c: e.x, r: e.y }], legIdx: 0 };
    const before = e.hp;
    h.b.emit('tick', {});
    h.b.emit('tick', {});
    assert.equal(before - e.hp, dmg, suffix);
    const status = h.hooksOf('statusApplied');
    assert.deepEqual(status.filter((x) => x.status === 'slow').map((x) => [x.value, x.duration]), slow ? [[slow, dur]] : [], suffix);
    assert.deepEqual(status.filter((x) => x.status === 'stun').map((x) => x.duration), stun ? [stun] : [], suffix);
  }
});

test('D1b 黄金炼金·蚀海警戒在敌人位置生成六次地面脉冲并减速', () => {
  const h = phaseC(armCard('duelx:trap_iberiaShip_4'));
  h.spawn('e', { pos: [10, 9] });
  const e = h.enemies()[0];
  const edge = h.spawn('e', { pos: [10, 8] });
  const outside = h.spawn('e', { pos: [12, 9] });
  assert.equal(e.x - edge.x, 1);
  assert.equal(outside.y - e.y, 2);
  const edgeHp = edge.hp;
  const outsideHp = outside.hp;
  const route = e.route;
  e.route = { legs: [{ t: 'move', final: true, c: e.x + 0.7, r: e.y }], legIdx: 0 };
  const before = e.hp;
  h.b.emit('tick', {});
  e.route = route;
  h.run(6.2);
  approx(before - e.hp, 240);
  approx(edgeHp - edge.hp, 240);
  approx(outsideHp - outside.hp, 0);
  assert.ok(h.hooksOf('statusApplied').some((c) => c.status === 'slow' && c.value === 0.25));
});

test('DUEL 满练基值与整备加成分离，过渡、终端及首领战分段结算', () => {
  const opening = duelStrength(2, 1, 'TANK');
  assert.deepEqual(opening, { atkPct: 0.8, hpPct: 0.8, defPct: 0.4, aspd: 15 });
  assert.equal(duelStrength(5, 1).atkPct, 0);
  assert.ok(duelStrength(2, 4).atkPct < opening.atkPct);
  const mage = duelStrength(6, 13, 'CASTER');
  assert.equal(mage.atkPct, 6);
  assert.equal(mage.aspd, 80);
  assert.ok(duelStrength(6, 13, 'TANK').hpPct > mage.hpPct);
  assert.ok(duelStrength(6, 13, 'MEDIC').aspd > mage.aspd);
  assert.ok(duelStrength(5, 13).atkPct < mage.atkPct);
  assert.ok(duelStrength(6, 15).atkPct > duelStrength(6, 14).atkPct);
  const h = phaseC({}, { buffs: mage });
  approx(h.unit('t_guard').s.atk, 700);
  approx(phaseC({}, { buffs: mage }, [], 'mode_single_hard').unit('t_guard').s.atk, 100);
});

function defense(keys, traits = {}, snapshot = {}) {
  const defenseTraps = keys.map((key, uid) => ({ key, uid }));
  return phaseC({ defenseTraps, snapshot }, null, [], ROOM.modeId, { tier: 2, ...traits });
}

test('防线：同一入区只触发一张，临门独立判定，普通敌人被截杀', () => {
  const h = defense(['rampart', 'hunt', 'alarm'], {}, { yan: 6 });
  const e = h.spawn('e', { pos: [10, 9] });
  e.route = { legs: [{ t: 'move', final: true, c: e.x + 1, r: e.y }], legIdx: 0 };
  h.step();
  h.step();
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [0]);
  approx(e.hp, 6e6);
  assert.ok(h.b.duelExit[0](e));
  assert.equal(e.alive, false);
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [0, 2]);
  assert.equal(h.b.errorCount, 0);
});

test('防线：延迟打击只追踪仍在警戒区的原目标', () => {
  const h = defense(['barrage']);
  const e = h.spawn('e', { pos: [10, 9] });
  const door = { t: 'move', final: true, c: e.x + 1, r: e.y };
  e.route = { legs: [door], legIdx: 0 };
  h.step();
  approx(e.hp, 6.5e6);
  const late = h.spawn('e', { pos: [10, 9] });
  late.route = { legs: [door], legIdx: 0 };
  for (let i = 0; i < 70; i++) h.step();
  approx(e.hp, 3e6);
  approx(late.hp, 1e7);
  assert.equal(h.b.errorCount, 0);
});

test('防线：致命伤无效保留回复，半血护盾不误触，先盖放者先结算', () => {
  const h = defense(['aid', 'yearEnd', 'outpost'], { bonds: ['yanShip', 'ursusShip'] });
  hit(h, 1000);
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [2]);
  hit(h, 10000);
  approx(h.unit('t_guard').hp, 2000);
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [2, 0]);
  hit(h, 10000);
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [2, 0, 1]);
  assert.equal(h.b.errorCount, 0);
});

test('防线：技能开启、弹匣耗尽和击倒由原生事件驱动', () => {
  const h = defense(['guard', 'reload', 'receipt'], { bonds: ['victoriaShip', 'lateranoShip'], equipped: true });
  const unit = h.unit('t_guard');
  h.b.emit('skillStart', { unit });
  let ammo = 0;
  h.b.emit('ammoUsed', { unit, left: 0, skill: { addAmmo(n) { ammo += n; } } });
  assert.equal(ammo, 4);
  approx(unit.s.aspd, 155);
  hit(h, 10000);
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [0, 1, 2]);
  assert.equal(h.b.errorCount, 0);
});

test('防线：逐张核验字段警戒、强化条件与领袖换算', () => {
  for (const [key, damage] of [['hunt', 30], ['finale', 15], ['burial', 45], ['verdict', 25], ['bell', 45], ['delay', 0], ['fog', 5]]) {
    const h = defense([key], { bonds: ['lethaniaShip'] }, { distinctExcavatedSargon: 3, ammoSpentThisRound: 3 });
    const e = h.spawn('e', { pos: [10, 9] });
    e.route = { legs: [{ t: 'move', final: true, c: e.x + 1, r: e.y }], legIdx: 0 };
    h.step();
    h.step();
    assert.deepEqual(h.b.duelTrapFires.get('p1'), [0], key);
    assert.equal(h.b.errorCount, 0, key);
    approx(e.hp, 1e7 - 1e5 * damage);
  }
  const h = defense(['hunt']);
  const e = h.spawn('e', { pos: [10, 9] });
  e.isBoss = true;
  e.route = { legs: [{ t: 'move', final: true, c: e.x + 1, r: e.y }], legIdx: 0 };
  h.step();
  approx(e.hp, 1e7 - 750000);
});

test('防线：字段、共生、装备、复活身份与半血事件', () => {
  for (const [key, traits, dmg] of [
    ['compensate', { materials: 2 }], ['pardon', { revived: true }],
    ['decoy', { bonds: ['siracusaShip'] }], ['avalanche', { bonds: ['kjeragShip'] }],
    ['lastStand', { tier: 4, bonds: ['ursusShip'] }], ['membrane', { materials: 1 }, 1000],
    ['warmth', { equipped: true }, 1000], ['embers', { bonds: ['ursusShip'] }],
    ['echo', { firstMaterial: 't_guard' }],
  ]) {
    const h = defense([key], traits);
    hit(h, dmg ?? 9999);
    assert.deepEqual(h.b.duelTrapFires.get('p1'), [0], key);
    assert.equal(h.b.errorCount, 0, key);
    if (key === 'echo') assert.ok(h.b.allyUnits.some((u) => u.kind === 'token' && u.hpRatio === 1));
    else if (key !== 'embers') assert.ok(h.unit('t_guard').alive, key);
  }
});

test('防线：原生区域、流沙、冻结解除及弹匣射程', () => {
  const h = defense(['signal', 'anchor', 'march', 'mirage', 'volley'], { bonds: ['lateranoShip', 'sargonShip'] });
  const unit = h.unit('t_guard');
  const e = h.spawn('e', { pos: [10, 5] });
  e.isBoss = true;
  h.b.duelAlchemy.get('p1')(unit, 2, 6);
  h.b.emit('skillStart', { unit });
  h.step();
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [0, 2, 4, 3, 1]);
  assert.equal(h.b.errorCount, 0);
  const ice = defense(['fissure']);
  const v = ice.spawn('e', { pos: [10, 9] });
  ice.b.applyStatus(v, 'freeze', { duration: 0.2 });
  for (let i = 0; i < 12; i++) ice.step();
  approx(v.hp, 7e6);
});

test('防线：命中、回手再登场、满阻挡与衍生物', () => {
  const h = defense(['beacon', 'crown', 'amendment', 'fall'], { bonds: ['yanShip', 'kazimierzShip'], returned: true, equipped: true });
  const u = h.unit('t_guard');
  const e = h.spawn('e', { pos: [10, 5] });
  e.isBoss = true;
  h.b.emit('enemySpawn', { enemy: e });
  h.b.emit('skillStart', { unit: u });
  h.b.addBuff(u, { key: 'block', mods: { blockCnt: 1 } });
  u.blocking.push(e);
  h.b.emit('blocked', { blocker: u, enemy: e });
  const before = e.hp;
  for (let i = 0; i < 2; i++) h.b.emit('hit', { source: u, target: e, dmg: { attackId: 1 } });
  approx(before - e.hp, 330);
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [2, 0, 1, 3]);
  assert.deepEqual(h.b.errors, []);
  const t = defense(['pilgrimage', 'rest', 'reprise']);
  const token = (id, col) => t.b.spawnToken('p1', id, 10, col, { def: t.unit('t_guard').def });
  const giant = token('enemy_9024_acsgnt', 5);
  t.b.dealDamage(null, giant, { amount: 99999, type: 'true' });
  assert.ok(giant.alive);
  t.b.dealDamage(null, token('enemy_9025_aclts', 6), { amount: 99999, type: 'true' });
  assert.deepEqual(t.b.duelTrapFires.get('p1'), [0, 1, 2]);
  assert.equal(t.b.errorCount, 0);
});

test('换防日志检查特召者，原生战斗开始时给予护盾与攻速', () => {
  for (const distinct of [false, true]) {
    const h = makeBattle({
      modeId: ROOM.modeId, autoFinish: false,
      defs: { chess: { a: chessRec({ id: 'a' }), b: chessRec({ id: 'b' }) } },
      players: [{ playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
        duelCombat: { defenseTraps: [{ uid: 22, key: 'rotation' }] },
        units: ['a', distinct ? 'b' : 'a'].map((chessId, i) => ({
          uid: i + 1, kind: 'chess', chessId, row: 10, col: 4 + i, duelTraits: { special: true },
        })) }],
    });
    h.step();
    assert.deepEqual(h.b.duelTrapFires.get('p1'), [22]);
    for (const u of h.allies()) assert.equal(!!u.findBuff('duel:shield:rotation'), true);
    assert.equal(h.b.errorCount, 0);
  }
});

function supportBattle(name, traits = {}, state = {}, snapshot = {}) {
  const keys = [name + 'Ship_field', name + 'Ship_continuous'];
  const h = phaseC({ supports: { keys, ...state }, snapshot }, null, [], ROOM.modeId, { bonds: [name + 'Ship'], ...traits });
  h.foe = h.spawn('e', { pos: [10, 9] });
  assert.equal(h.b.errorCount, 0, name);
  return h;
}

test('共生海域按素材强化，双向共生仅首次倒下半血回场', () => {
  const h = supportBattle('egir', { materials: 2, hasMaterials: true });
  const u = h.unit('t_guard');
  approx(u.s.maxHp, 2200);
  hit(h, 4000);
  approx(u.hp, 1100);
  hit(h, 4000);
  assert.equal(u.alive, false);
  assert.equal(h.b.errorCount, 0);
});

test('大骑士领按种数封顶，首次命中追加真伤，技能重开窗口', () => {
  const h = supportBattle('kazimierz', {}, { names: 6 }, { distinctGraveKazimierz: 7 });
  const u = h.unit('t_guard'), e = h.foe;
  approx(u.s.atk, 120);
  const fire = () => h.b.emit('hit', { source: u, target: e, dmg: { attackId: 1 } });
  fire();
  const after = e.hp;
  assert.ok(after < 1e7);
  fire();
  approx(e.hp, after);
  h.b.emit('skillStart', { unit: u });
  fire();
  approx(e.hp, 2 * after - 1e7);
  assert.equal(h.b.errorCount, 0);
});

test('钟声只改首匣，荣光按装备数，黄沙技能加速，旧律隐匿只触发一次', () => {
  const h = supportBattle('laterano', {}, {}, { ammoSpentThisRound: 5 });
  const unit = h.unit('t_guard'), skill = { kind: 'ammo', ammoLeft: 20 };
  approx(unit.s.atk, 120);
  h.b.emit('skillStart', { unit, skill });
  h.b.emit('skillStart', { unit, skill });
  assert.equal(skill.ammoLeft, 25);
  approx(supportBattle('victoria', { equipped: true, equipment: 2 }).unit('t_guard').s.atk, 120);
  const sand = supportBattle('sargon');
  sand.b.emit('skillStart', { unit: sand.unit('t_guard') });
  approx(sand.unit('t_guard').s.aspd, 112);
  const law = supportBattle('siracusa');
  const u = law.unit('t_guard'), e = law.foe;
  approx(u.s.aspd, 125);
  for (let i = 0; i < 2; i++) law.b.emit('hit', { source: u, target: e, dmg: { attackId: i + 1 } });
  approx(e.hp, 1e7 - 100);
  for (const game of [h, law, sand]) assert.equal(game.b.errorCount, 0);
});

test('北境按战旗计数，护盾后分摊，来源死亡取消剩余流失', () => {
  const h = supportBattle('ursus', {}, { flags: 2 });
  const u = h.unit('t_guard');
  approx(u.s.atk, 112);
  approx(u.s.maxHp, 2240);
  h.b.addBuff(u, { key: 'test:shield', shield: 100 });
  h.b.dealDamage(h.foe, u, { amount: 600, type: 'true', canDodge: false });
  approx(u.hp, 1840);
  for (let i = 0; i < 35; i++) h.step();
  approx(u.hp, 1830);
  h.b.dealHPLose({ source: u, target: h.foe, amount: 1e8 });
  for (let i = 0; i < 70; i++) h.step();
  approx(u.hp, 1830);
  assert.equal(h.b.errorCount, 0);
});

test('黄金航迹非持续伤害不重复挂载，圣山对寒冷增伤，乐章基础倍率', () => {
  const h = supportBattle('iberia', { crew: true });
  const u = h.unit('t_guard'), e = h.foe;
  approx(u.s.atk, 112);
  for (let i = 0; i < 2; i++) h.b.dealDamage(u, e, { type: 'arts', amount: 100, canDodge: false });
  const before = e.hp;
  for (let i = 0; i < 35; i++) h.step();
  approx(e.hp, before - 11.2);
  const k = supportBattle('kjerag');
  k.b.applyStatus(k.foe, 'cold', { duration: 4, source: null });
  k.b.dealDamage(k.unit('t_guard'), k.foe, { type: 'true', amount: 100, canDodge: false });
  approx(k.foe.hp, 1e7 - 125);
  approx(supportBattle('lethania').unit('t_guard').s.atk, 110);
  assert.equal(h.b.errorCount + k.b.errorCount, 0);
});

test('留场专项：真实敌人原型生成小节和冰巨像，不启用官方盟约', () => {
  for (const [name, id, extra] of [
    ['lethania', 'enemy_9025_aclts', { notes: [{ row: 10, col: 5 }] }],
    ['kjerag', 'enemy_9024_acsgnt', { giant: true }],
  ]) {
    const h = makeBattle({
      modeId: ROOM.modeId, autoFinish: false, defs: { enemies: liveData.enemies },
      players: [{ playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
        duelCombat: { supports: { keys: [name + 'Ship_field'], ...extra } }, units: [] }],
    });
    h.step();
    assert.equal(h.b.errorCount, 0);
    assert.ok(h.allies().some((u) => u.defId === id), id);
  }
});

test('留场专项：11 单轴、55 双轴的混合战斗输入可重复，官方模式忽略留场效果', () => {
  const records = Object.values(liveData.items);
  const fields = records.filter((x) => x.spellType === 'FIELD').map((x) => x.field);
  const run = (bonds) => {
    const keys = records.filter((x) => bonds.includes(x.field) && (x.spellType === 'CONTINUOUS'
      || (x.spellType === 'FIELD' && x.field === bonds.at(-1)))).map((x) => x.effect.op.key);
    const h = phaseC({ supports: { keys, flags: 1, names: 2 }, snapshot: { ammoSpentThisRound: 2 } },
      null, [], ROOM.modeId, { bonds, materials: 1, hasMaterials: true, crew: true, equipped: true, equipment: 1 });
    const unit = h.unit('t_guard');
    const e = h.spawn('e', { pos: [10, 8] });
    h.b.emit('skillStart', { unit });
    h.b.dealDamage(unit, e, { amount: 100, type: 'arts', canDodge: false });
    for (let i = 0; i < 33; i++) h.step();
    assert.equal(h.b.errorCount, 0, bonds.join('/'));
    return [unit.s.atk, unit.s.aspd, unit.s.maxHp, e.hp];
  };
  let count = 0;
  for (const [i, a] of fields.entries()) for (const b of fields.slice(i)) {
    const bonds = [...new Set([a, b])];
    assert.deepEqual(run(bonds), run(bonds));
    count++;
  }
  assert.equal(count, 66);
  const official = phaseC({ supports: { keys: ['ursusShip_field'], flags: 4 } }, null, [], 'mode_single_14', { bonds: ['ursusShip'] });
  approx(official.unit('t_guard').s.atk, 100);
});

test('装备魔法：免死先于陷阱，首次免死后战斗内不重复，官方模式隔离', () => {
  const snap = { gear: ['immortal'] };
  const h = phaseC({}, snap);
  hit(h, 4000);
  assert.equal(h.unit('t_guard').hp, 1);
  assert.ok(h.b.duelImmortalSpent.has('p1'));
  const u = h.unit('t_guard');
  hit(h, 3000);
  assert.equal(u.hp, 0);
  const off = phaseC({}, snap, [], 'mode_single_14');
  hit(off, 3000);
  assert.equal(off.b.duelImmortalSpent, undefined);
});

test('装备魔法：急救箱、弹匣、技能追加真伤、首击冻结与阻挡快照', () => {
  const stats = { maxHp: 2000, atk: 100, aspd: 100, bat: 1, blockCnt: 0 };
  const h = makeBattle({
    modeId: ROOM.modeId, autoFinish: false,
    defs: {
      chess: { t_guard: chessRec({ id: 't_guard', profession: 'WARRIOR', bonds: [], stats }), ally2: chessRec({ id: 'ally2', profession: 'WARRIOR', bonds: [], stats }) },
      enemies: { e: enemyRec({ key: 'e', hp: 1e7, atk: 0, speed: 0, res: 0 }) },
    },
    players: [{ playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: [
        { uid: 1, kind: 'chess', chessId: 't_guard', row: 10, col: 4, duelSnapshot: { buffs: { blockCnt: 1 }, gear: ['kit', 'reload', 'tear', 'code', 'steam'] } },
        { uid: 2, kind: 'chess', chessId: 'ally2', row: 10, col: 5, duelSnapshot: { gear: ['watch'] } },
      ] }],
  });
  h.step();
  const u = h.unit('t_guard');
  const e = h.spawn('e', { pos: [10, 6] });
  assert.equal(u.s.blockCnt, 1);
  hit(h, 1400);
  approx(u.hp, 1000);
  h.b.emit('skillStart', { unit: u, skill: {} });
  approx(u.hp, 1400);
  let ammo = 0;
  for (let i = 0; i < 2; i++) h.b.emit('ammoUsed', { unit: u, left: 0, skill: { addAmmo(n) { ammo += n; } } });
  assert.equal(ammo, 2);
  const before = e.hp;
  for (let i = 0; i < 2; i++) h.b.emit('damaged', { source: u, target: e, amount: 10, dmg: { isAttack: true, isSkill: true } });
  approx(before - e.hp, 80);
  assert.ok(e.s.flags.freeze);
});

test('设计册：远牙初始范围、耀骑士首次真伤、薇薇安娜至多两次回复', () => {
  const h = phaseC({}, { operators: ['range', 'firstTrue', 'skillHeal'] });
  const u = h.unit('t_guard');
  assert.equal(u.s.rangeExtend, 1);
  hit(h, 1200);
  const target = h.spawn('e', { pos: [10, 6] });
  const hp = target.hp;
  for (let i = 0; i < 3; i++) {
    h.b.emit('skillStart', { unit: u });
    h.b.emit('damaged', { source: u, target, amount: 10, dmg: { isAttack: true } });
  }
  approx(u.hp, 1680);
  approx(hp - target.hp, 170);
});

test('设计册：远端易伤与眩晕、首击增伤只消费一次', () => {
  const h = phaseC({}, { operators: ['farPhysical', 'farStun', 'firstStrong'] });
  const source = h.unit('t_guard');
  const target = h.b.enemies[0];
  assert.ok(target.s.flags.stun);
  approx(target.s.physTakenMul, 1.13);
  for (const expected of [188, 100]) {
    const c = { source, target, amount: 100, dmg: { isAttack: true } };
    h.b.emit('damageApplying', c);
    approx(c.amount, expected);
  }
});

test('设计册：两名炼金师各自首次加成，后续区域回归原值', () => {
  const h = phaseC({ zoneBoosts: [{ first: true, targetUid: 1, durationBonus: 3 }, { first: true, targetUid: 2, powerPct: 0.45 }] });
  const cast = h.b.duelZones.get('p1');
  assert.deepEqual(cast({ uid: 1 }), { duration: 3, power: 1, copy: false });
  assert.deepEqual(cast({ uid: 2 }), { duration: 0, power: 1.45, copy: false });
  assert.deepEqual(cast({ uid: 1 }), { duration: 0, power: 1, copy: false });
  assert.equal(cast({ uid: 2 }).power, 1);
});

test('设计册：弹匣只增强首次装填，淬羽赫默只保命一次', () => {
  const h = phaseC({}, { operators: ['magazine', 'bigMagazine', 'prevent'] });
  const unit = h.unit('t_guard');
  for (const expected of [37, 20]) {
    const skill = { kind: 'ammo', ammoLeft: 20 };
    h.b.emit('skillStart', { unit, skill });
    assert.equal(skill.ammoLeft, expected);
  }
  hit(h, 3000); assert.equal(unit.hp, 1);
  hit(h, 3000); assert.equal(unit.hp, 0);
});

test('设计册：阿米娅首次技能期间法伤全程转真伤', () => {
  const h = phaseC({}, { operators: ['convertArts'] });
  const source = h.unit('t_guard');
  for (let i = 0; i < 2; i++) {
    h.b.emit('skillStart', { unit: source, skill: {} });
    for (let j = 0; j < 2; j++) {
      const dmg = { type: 'arts' };
      h.b.emit('damageCalculate', { source, dmg });
      assert.equal(dmg.type, i === 0 ? 'true' : 'arts');
    }
    h.b.emit('skillEnd', { unit: source });
  }
});

test('Token 卫戍规则与陷阱新触发：小节允许同格且突破 3 上限，hunt 可开技能主动触发，barrage 防残血骗陷阱', () => {
  const h = makeBattle({
    modeId: ROOM.modeId, autoFinish: false,
    defs: {
      chess: {
        le: chessRec({ id: 'le', profession: 'CASTER', bonds: ['lethaniaShip'], stats: { maxHp: 2000, atk: 500, aspd: 100, bat: 1, blockCnt: 0 } }),
        kz: chessRec({ id: 'kz', profession: 'WARRIOR', bonds: ['kazimierzShip'], stats: { maxHp: 2000, atk: 500, aspd: 100, bat: 1, blockCnt: 1 } }),
      },
      enemies: {
        e: enemyRec({ key: 'e', hp: 10000, atk: 0, speed: 0, res: 0 }),
        enemy_9025_aclts: enemyRec({ key: 'enemy_9025_aclts', hp: 1000, atk: 100, speed: 1, res: 0 }),
      },
    },
    players: [{ playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      duelCombat: {
        defenseTraps: [{ uid: 1, key: 'hunt' }, { uid: 2, key: 'barrage' }],
        supports: {
          keys: ['lethaniaShip_field'],
          notes: [
            { row: 10, col: 4 }, { row: 10, col: 4 }, { row: 10, col: 4 }, { row: 10, col: 4 },
          ],
        },
      },
      units: [
        { uid: 1, kind: 'chess', chessId: 'le', row: 10, col: 4, duelTraits: { bonds: ['lethaniaShip'] } },
        { uid: 2, kind: 'chess', chessId: 'kz', row: 10, col: 5, duelTraits: { bonds: ['kazimierzShip'] } },
      ] }],
  });
  h.step();
  const notes = h.b.allyUnits.filter((u) => u.ownerId === 'p1' && u.kind === 'token');
  assert.equal(notes.length, 4);
  const lowTrash = h.spawn('e', { pos: [10, 9] });
  lowTrash.hp = 1000;
  lowTrash.route = { legs: [{ t: 'move', final: true, c: lowTrash.x + 1, r: lowTrash.y }], legIdx: 0 };
  const target = h.spawn('e', { pos: [10, 5] });
  h.b.emit('skillStart', { unit: h.unit('kz') });
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [1]);
  approx(target.hp, 7000);
  h.step();
  // barrage 不被 10% 血量小怪骗掉
  assert.deepEqual(h.b.duelTrapFires.get('p1'), [1]);
  assert.equal(h.b.errorCount, 0);
});
