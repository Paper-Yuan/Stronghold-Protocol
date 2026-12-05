// test/match/overlimit-double-boss.test.js — 超限 R45+ 的双 Boss 轮：两阶段各自的首领、模板与血池。
//
// 业主 2026-11-03「给我把双boss轮看一眼」。复查发现两处**早就存在**的错位（不是路线修复引入的）：
//   ① 第二阶段换的是**副首领**（buildInfiniteBossWave 的 phase 2 只刷 secondaryBoss），但
//      `startFinalAssault` 两阶段都拿 `wave.primaryBoss` 建血池 —— 场上站的是胄、血条却是管的那条血量
//      （R45：管 38,000,000 / 胄 36,000,000）。
//   ② `m.public.bossId` 一直是开局定下的 this.bossId（普通模式的 R14 领袖），敌方情报 / 领袖牌 / 本地战绩
//      于是在超限 Boss 轮显示的是「萨米的意志」之类，而不是真正在场的铳 / 管 / 胄。
// 修法都只在超限 Boss 轮生效：血池与 `m.public.bossId` 都取「这一阶段在场的那一个」。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { bossPoolHp } from '../../server/match/finalAssault.js';

/** 超限局走到 R45 的整备期，再开打（第一阶段），返回 harness。 */
function arriveAtR45() {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', seed: 11, fake: true, test: true, humans: 1 });
  h.start();
  h.toPrep(1);
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'round', args: { round: 45 } }), { ok: true });
  assert.ok(h.run(() => h.m.phase === 'PREP' && h.m.round === 45), '进入 R45 的整备期');
  h.m.handle('p_0', { t: 'g.ready', ready: true });
  assert.ok(h.run(() => h.m.phase === 'FINAL_ASSAULT'), '整备期结束进入最终攻势');
  return h;
}

test('R45 是双 Boss 轮：两阶段各用自己的官方模板与首领路线', () => {
  const h = arriveAtR45();
  try {
    const w1 = h.m.bossWaves[0].wave;
    assert.equal(w1.isDouble, true);
    assert.equal(w1.primaryBoss, 'boss_10');
    assert.equal(w1.secondaryBoss, 'boss_8');
    assert.equal(w1.bossPhase, 1);
    assert.equal(w1.templateId, 'act1autochess_h08_03_s', '第一阶段用主首领（管）的模板');
    const s1 = w1.spawns.find((s) => s.tag === 'boss');
    assert.equal(s1.enemyKey, 'enemy_9021_acduml_2');
    assert.deepEqual(w1.routes[s1.routeIndex], h.m.gd.wave(w1.templateId).routes[s1.routeIndex],
      '第一阶段首领的那条路线来自它自己的模板');
    // 第二阶段：清空血池 → 2.6 s 预警 → 重新开一场，换副首领（胄）
    h.m.handle('p_0', { t: 'g.test', cmd: 'hp', args: { value: 0 } });
    assert.ok(h.run(() => h.m.phase === 'FINAL_ASSAULT' && h.m.bossPhaseNo === 2), '进入第二阶段');
    const w2 = h.m.bossWaves[0].wave;
    assert.equal(w2.bossPhase, 2);
    assert.equal(w2.templateId, 'act1autochess_h08_01_s', '第二阶段用副首领（胄）的模板');
    const s2 = w2.spawns.find((s) => s.tag === 'boss');
    assert.equal(s2.enemyKey, 'enemy_9013_acstmk_2');
    // 第二阶段只带副首领自己的模板与随从（业主 2026-11-03「先打一个，出切屏再打第二个」）：
    // 路线表里是它自己模板那一段（base 0），主首领的管 / 余音一只都不刷
    const tpl2 = h.m.gd.wave(w2.templateId);
    const sp2t = tpl2.spawns.find((s) => s.tag === 'boss');
    assert.equal(s2.routeIndex, sp2t.routeIndex, '副首领的 routeIndex 落在它自己模板那一段');
    assert.deepEqual(w2.routes[s2.routeIndex], tpl2.routes[sp2t.routeIndex], '副首领取到的是它自己模板里那条路线');
    const keys2 = new Set(w2.spawns.map((s) => s.enemyKey));
    for (const k of ['enemy_9021_acduml_2', 'enemy_9022_acdumm', 'enemy_9023_acdums', 'enemy_9010_acpupp']) {
      assert.equal(keys2.has(k), false, '第二阶段不该刷主首领那一套：' + k);
    }
  } finally {
    h.m.dispose();
  }
});

test('第一阶段只刷主首领那一套（第二只首领的部件留到第二阶段）', () => {
  const h = arriveAtR45();
  try {
    const w1 = h.m.bossWaves[0].wave;
    assert.equal(w1.bossPhase, 1);
    const bosses = w1.spawns.filter((s) => s.tag === 'boss');
    assert.equal(bosses.length, 1, '第一阶段场上一只首领');
    assert.equal(bosses[0].enemyKey, 'enemy_9021_acduml_2');
    const keys = new Set(w1.spawns.map((s) => s.enemyKey));
    // 胄那一套（剑 / 锤 / 刺胄之弹 / 死亡集群无人机）一只都不能出现在第一阶段
    for (const k of ['enemy_9013_acstmk_2', 'enemy_9014_acstma', 'enemy_9015_acstmb', 'enemy_9016_acstmr', 'enemy_10027_vtsk']) {
      assert.equal(keys.has(k), false, '第一阶段不该刷副首领那一套：' + k);
    }
    // 它自己那一套在
    assert.ok(keys.has('enemy_9022_acdumm') || keys.has('enemy_9023_acdums'), '管的余音在第一阶段');
    assert.ok(keys.has('enemy_9010_acpupp'), '管的侍从在第一阶段');
  } finally {
    h.m.dispose();
  }
});

test('双 Boss 轮：血池与 m.public.bossId 都跟着这一阶段在场的首领走', () => {
  const h = arriveAtR45();
  try {
    const p1 = h.m.publicView();
    assert.equal(p1.bossPhase, 1);
    assert.equal(p1.bossId, 'boss_10', '第一阶段的领袖是管');
    assert.equal(Math.round(h.m.bossPool.maxHp), Math.round(bossPoolHp(h.m.gd, 'boss_10', 1, 45)));
    h.m.handle('p_0', { t: 'g.test', cmd: 'hp', args: { value: 0 } });
    assert.ok(h.run(() => h.m.phase === 'FINAL_ASSAULT' && h.m.bossPhaseNo === 2));
    const p2 = h.m.publicView();
    assert.equal(p2.bossPhase, 2);
    assert.equal(p2.bossId, 'boss_8', '第二阶段的领袖是胄（修前仍是 primaryBoss = 管）');
    assert.equal(Math.round(h.m.bossPool.maxHp), Math.round(bossPoolHp(h.m.gd, 'boss_8', 1, 45)),
      '第二阶段的血池必须是副首领的血池（修前复用了主首领的 38,000,000）');
  } finally {
    h.m.dispose();
  }
});

test('普通模式的 m.public.bossId 仍是开局定下的那一个（不被超限口径带偏）', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ABYSS', seed: 5, fake: true }).start();
  try {
    assert.equal(h.m.publicView().bossId, h.m.bossId, '普通模式没有 bossWaves 的领袖覆盖');
    // R14 最终攻势也一样：波次是 buildBossWave 用同一个 bossId 建的
    h.toPrep(h.m.gd.bossRound);
    assert.equal(h.m.publicView().bossId, h.m.bossId);
  } finally {
    h.m.dispose();
  }
});
