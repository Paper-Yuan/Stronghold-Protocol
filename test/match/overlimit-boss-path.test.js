// test/match/overlimit-boss-path.test.js — 超限 R20+ 的领袖必须走**官方模板的巡逻路线**，不能沿普通地面路径走进蓝门。
//
// 业主 2026-11-03：「15 轮之后的铳还会进入蓝门，路径不正确」。
//
// 超限 R20/25/30… 自己拼 Boss 波次（server/match/infiniteWaves.js），以前整张波次只有一份地面路径表
// （`Match._infiniteRoutes` 的结果），首领的 routeIndex 固定是 0 —— 那是普通怪走的那条折线，终点恰好就是蓝门
// [2,2]，也没有任何 `steps`。于是「假想敌：铳」（enemy_9017_achunt_2，无法被阻挡）像普通怪一样一路走到蓝门、
// 触发 enemyLeak（server/match/match/bossRounds.js 的 `_bossLeak` 直接扣团队 LP），血池却还是满的：
// 玩家看到的是「Boss 走进蓝门、然后就没了」。
//
// 官方的做法写在首领模板自己的路线里：`act1autochess_h08_02_s` 的 routes[0] 是
// [4,10] →（巡逻 [3,9] / [2,3] / [5,9]）→ [2,2]，`steps:[{t:'patrol'…}]` 由
// server/sim/content/bosses.js 的 patrolLoop 变成**循环**（「a leader / part walking patrol steps loops them
// (never reaches the goal: 卢西恩 lpr 30, 铳, 碎铳之簧)」）—— 首领只有冲破巡逻循环才会走向终点。
//
// 修法：首领（以及模板自带的随从，例如碎铳之簧）按官方模板里的 routeIndex 取路线，模板的 routes 排在地面路径
// 之前（索引原样保留）；波次同时带上 `templateId`，sim 靠它解析模板、给首领挂上巡逻循环。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { makeBattle } from '../helpers/battleHarness.js';
import { buildInfiniteBossWave } from '../../server/match/infiniteWaves.js';
import { SharedBossPool, bossPoolHp } from '../../server/match/finalAssault.js';
import { GEO } from '../../shared/constants.js';
import { prepCamera, deployFieldOf as clientDeployFieldOf } from '../../public/js/ui/gameLogic.js';

const isPatrol = (route) => !!route && Array.isArray(route.steps) && route.steps.some((s) => s && s.t === 'patrol');

/** R20 的超限 Boss 波（ABYSS 口径：档位 R20 = boss_9「假想敌：铳」）。 */
function r20Wave() {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', seed: 11, fake: true }).start();
  const m = h.m;
  const wave = buildInfiniteBossWave(m.gd, m.rngWaves, 20, m._infiniteRoutes(20, GEO.BOSS_RECT));
  return { h, m, wave };
}

test('超限 R20 的领袖走官方模板路线（带 patrol 步骤），不是地面路径', () => {
  const { h, m, wave } = r20Wave();
  try {
    assert.equal(wave.primaryBoss, 'boss_9', 'ABYSS 口径 R20 的档位是铳（池血量最弱的一档）');
    assert.equal(wave.templateId, 'act1autochess_h08_02_s', '单人超限用这名领袖单人的官方模板');
    const rec = m.gd.boss(wave.primaryBoss);
    const tpl = m.gd.wave(wave.templateId);
    const bossSpawn = (tpl.spawns || []).find((s) => s && s.tag === 'boss');
    const official = tpl.routes[bossSpawn.routeIndex];
    assert.ok(isPatrol(official), '官方模板的首领路线必须带 patrol 步骤');
    const boss = wave.spawns.find((s) => s && s.tag === 'boss');
    assert.equal(boss.enemyKey, rec.enemyKey);
    assert.deepEqual(wave.routes[boss.routeIndex], official, '首领取到的那条路线必须就是官方模板里它自己那条');
    // 地面路径仍在地图里、也没有被删掉：它们排在模板路线之后，只留给模板里没有的召唤物
    const ground = m._infiniteRoutes(20, GEO.BOSS_RECT);
    assert.ok(ground.length > 0, '这张图本来就有 Boss 半场的地面路径');
    assert.deepEqual(wave.routes.slice(tpl.routes.length, tpl.routes.length + ground.length), ground,
      '模板路线之后接的是这一张图的地面路径');
    // 部件（碎铳之簧）同理：它们各有一条自己的巡逻路线，而不是被塞到地面路径上
    for (const sp of wave.spawns.filter((s) => s && s.tag === 'part')) {
      assert.ok(isPatrol(wave.routes[sp.routeIndex]), sp.enemyKey + ' 的路线必须带 patrol 步骤');
    }
  } finally {
    h.m.dispose();
  }
});

test('无防守打满 300 游戏秒：铳与碎铳之簧都留在场上，只有普通随从按地面路线进蓝门', () => {
  const { h, m, wave } = r20Wave();
  try {
    const bossSpawn = wave.spawns.find((s) => s && s.tag === 'boss');
    const partKeys = [...new Set(wave.spawns.filter((s) => s && s.tag === 'part').map((s) => s.enemyKey))];
    const pool = new SharedBossPool(bossPoolHp(m.gd, wave.primaryBoss, 1, 20));
    const bh = makeBattle({
      kind: 'boss', stage: m.stage, round: 20, modeId: m.modeId,
      routes: wave.routes,
      enemies: wave.spawns.map((s) => ({ key: s.enemyKey, time: s.time, route: s.routeIndex, tag: s.tag, mods: s.mods })),
      sharedBoss: pool,
      flags: { overlimit: true, layerGainsEnabled: false },
      timeLimit: Infinity,
      autoFinish: false,
      // 生产路径是 bossRounds.js 的 bopts.waveId（= wave.templateId）；harness 没有转发这个键，这里照同样口径补上
      setup: (b) => { b.opts.waveId = wave.templateId; },
    });
    // 首领 3 s 才出场：先跑 10 s 再记它的位置，然后看它有没有沿巡逻循环挪动
    bh.run(10);
    const at10 = bh.b.units.find((u) => u.side === 'enemy' && u.defId === bossSpawn.enemyKey);
    assert.ok(at10, '10 秒时铳已经出场');
    const before = { x: at10.x, y: at10.y };
    bh.run(290);
    const leaks = bh.hooksOf('enemyLeak').map((e) => e.enemy && e.enemy.defId);
    assert.ok(!leaks.includes(bossSpawn.enemyKey), '铳 不能走进蓝门：' + leaks.join(', '));
    for (const key of partKeys) assert.ok(!leaks.includes(key), key + ' 也不能走进蓝门');
    const boss = bh.b.units.find((u) => u.side === 'enemy' && u.defId === bossSpawn.enemyKey);
    assert.ok(boss && boss.alive, '300 秒后铳还在场上巡逻');
    assert.ok(before && (boss.x !== before.x || boss.y !== before.y), '首领确实沿巡逻循环移动了');
    // 对照组：同一张场上的普通随从仍然走地面路径、照常进蓝门（这次修的不该把漏怪判定的整条链关掉）
    assert.ok(leaks.length > 0, '普通随从照旧会漏怪');
    assert.ok(bh.b.time >= 300, '战斗跑满了观察窗口');
  } finally {
    h.m.dispose();
  }
});

test('无限段的 Boss 轮：准备期就落子在 Boss 场（业主 2026-11-03）', () => {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', seed: 11, fake: true, test: true, humans: 1 });
  try {
    h.start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    assert.equal(h.m.deployFieldOf(ps), 'normal', 'R1 是普通场');
    h.m.handle('p_0', { t: 'g.test', cmd: 'round', args: { round: 19 } });
    assert.ok(h.run(() => h.m.phase === 'PREP' && h.m.round === 19));
    assert.equal(h.m.deployFieldOf(ps), 'normal', 'R19 不是 Boss 轮');
    h.m.handle('p_0', { t: 'g.test', cmd: 'round', args: { round: 20 } });
    assert.ok(h.run(() => h.m.phase === 'PREP' && h.m.round === 20));
    assert.equal(h.m.deployFieldOf(ps), 'bossL', 'R20 的准备期就把玩家放在 Boss 场（客户端 prepCamera 同一口径）');
    // 客户端镜头/落子场地与服务端一致：同一份 m.public 交给 prepCamera 得到 bossPrep
    assert.equal(prepCamera(h.m.publicView(), ps.playerId).kind, 'bossPrep');
    assert.equal(clientDeployFieldOf(h.m.publicView(), ps.playerId), h.m.deployFieldOf(ps) === 'bossR' ? 'bossR' : 'bossL');
  } finally {
    h.m.dispose();
  }
});
