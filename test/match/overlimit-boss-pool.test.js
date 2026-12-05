// test/match/overlimit-boss-pool.test.js — 词条（负面）的「敌方生命值 +X%」要作用在首领的共享血池上。
//
// 业主 2026-11-03：「首领血池要受我词条影响」。
//
// 现状（修前）：首领的共享血池由 `bossRounds.startFinalAssault` 用 `bossPoolHp(...)` 建，**不经过 sim 的敌方入场
// 属性** —— 负面词条 LC-D02 / D04 / D05 / D06 的「敌方生命值 +X%」只改了首领本体那条 `hpPct`，而首领的血量被血池
// 覆盖，于是血条、伤害预算都不受影响（与已删除的 Boss 词缀「生命 +10%」同一个坑）。
//
// 修法：建池时按**全队负面词条的并集**乘一次 `enemyHpMulOf`（口径与 sim 的 `negativeOf` 一致：同一 id 取第一个
// 持有它的人）。普通模式没有负面词条 ⇒ 恒为 1，血池逐字节不变。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { bossPoolHp } from '../../server/match/finalAssault.js';
import { enemyHpMulOf } from '../../server/sim/content/overlimitNegative.js';

/** 给玩家塞几条已选的负面词条（生产里由 relicDraft 写入，这里直接按同一形状落盘）。 */
function grantNegatives(h, pid, list) {
  const ps = h.ps(pid);
  ps.relicsOverlimit = {
    picked: [],
    negPicked: list.map((n) => ({ id: n.id, at: n.at ?? 5, tier: Number.isInteger(n.tier) ? n.tier : null })),
    log: list.map((n) => ({ id: n.id, round: n.at ?? 5, neg: true })),
  };
}

/** 走到某一轮并开打，返回 harness。 */
function fightRound({ round = 20, negatives = [] } = {}) {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', seed: 11, fake: true, test: true, humans: 1 });
  h.start();
  h.toPrep(1);
  if (negatives.length) grantNegatives(h, 'p_0', negatives);
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'round', args: { round } }), { ok: true });
  assert.ok(h.run(() => h.m.phase === 'PREP' && h.m.round === round), `进入 R${round} 整备期`);
  h.m.handle('p_0', { t: 'g.ready', ready: true });
  assert.ok(h.run(() => h.m.phase === 'FINAL_ASSAULT'), `R${round} 开打`);
  return h;
}

test('enemyHpMulOf：D02/D04/D05/D06 的 hp 相加，并集去重、未知名与无档位都不炸', () => {
  assert.equal(enemyHpMulOf([]), 1);
  assert.equal(enemyHpMulOf(null), 1);
  assert.equal(enemyHpMulOf([{ id: 'LC-D05', tier: 4 }]), 1 + 1.15);
  assert.equal(enemyHpMulOf([{ id: 'LC-D05', tier: 0 }]), 1 + 0.25);
  assert.equal(enemyHpMulOf([{ id: 'LC-D06', tier: 4 }]), 1 + 0.6);
  // 并集：同一 id 取第一个持有它的人（与 sim 的 negativeOf 同口径）
  assert.equal(enemyHpMulOf([{ id: 'LC-D05', tier: 0 }, { id: 'LC-D05', tier: 4 }]), 1 + 0.25);
  // 多条叠加
  assert.ok(Math.abs(enemyHpMulOf([{ id: 'LC-D02', tier: 4 }, { id: 'LC-D05', tier: 4 }]) - (1 + 0.8 + 1.15)) < 1e-9);
  // 没有 hp 项的（D01 经费、D03 伤害）与未知名不影响生命
  assert.equal(enemyHpMulOf([{ id: 'LC-D01', tier: 4 }, { id: 'LC-D03', tier: 4 }, { id: 'nope' }]), 1);
  // 档位缺失按 Ⅰ 读（表里最轻的一档）
  assert.equal(enemyHpMulOf([{ id: 'LC-D05' }]), 1 + 0.25);
});

test('超限 Boss 血池吃负面词条：R20 生长Ⅴ → ×2.15，HUD 的 bossHp.max 同步', () => {
  const plain = fightRound({ round: 20 });
  try {
    const base = bossPoolHp(plain.m.gd, 'boss_9', 1, 20);
    assert.equal(Math.round(plain.m.bossPool.maxHp), Math.round(base), '没选负面时血池 = 基础值');
    assert.equal(Math.round(plain.m.publicView().bossHp.max), Math.round(base));
  } finally {
    plain.m.dispose();
  }
  const h = fightRound({ round: 20, negatives: [{ id: 'LC-D05', tier: 4 }] });
  try {
    const base = bossPoolHp(h.m.gd, 'boss_9', 1, 20);
    assert.equal(Math.round(h.m.bossPool.maxHp), Math.round(base * 2.15), 'D05 Ⅴ（+115%）必须乘进血池');
    assert.equal(Math.round(h.m.publicView().bossHp.max), Math.round(base * 2.15), 'HUD 的血条上限同步');
    assert.equal(h.m.bossPool.hp, h.m.bossPool.maxHp, '开局满血');
  } finally {
    h.m.dispose();
  }
});

test('双 Boss 轮两阶段的血池都吃词条（各自的基础血池 × 同一个倍率）', () => {
  const h = fightRound({ round: 45, negatives: [{ id: 'LC-D05', tier: 4 }, { id: 'LC-D06', tier: 4 }] });
  try {
    const mul = 1 + 1.15 + 0.6;
    assert.equal(Math.round(h.m.bossPool.maxHp), Math.round(bossPoolHp(h.m.gd, 'boss_10', 1, 45) * mul), '第一阶段（管）');
    h.m.handle('p_0', { t: 'g.test', cmd: 'hp', args: { value: 0 } });
    assert.ok(h.run(() => h.m.phase === 'FINAL_ASSAULT' && h.m.bossPhaseNo === 2), '进入第二阶段');
    assert.equal(h.m.publicView().bossId, 'boss_8');
    assert.equal(Math.round(h.m.bossPool.maxHp), Math.round(bossPoolHp(h.m.gd, 'boss_8', 1, 45) * mul), '第二阶段（胄）');
  } finally {
    h.m.dispose();
  }
});

test('普通模式的血池不变（没有负面词条，也没有超限口径）', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ABYSS', seed: 5, fake: true, test: true, humans: 1 });
  try {
    h.start();
    h.toPrep(1);
    const r = h.m.gd.bossRound;
    assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'round', args: { round: r } }), { ok: true });
    assert.ok(h.run(() => h.m.phase === 'PREP' && h.m.round === r));
    h.m.handle('p_0', { t: 'g.ready', ready: true });
    assert.ok(h.run(() => h.m.phase === 'FINAL_ASSAULT'));
    assert.equal(Math.round(h.m.bossPool.maxHp), Math.round(bossPoolHp(h.m.gd, h.m.bossId, 1, undefined)));
  } finally {
    h.m.dispose();
  }
});
