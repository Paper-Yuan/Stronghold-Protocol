// test/content/act3-iso-gaps.test.js — 规程 V3_1_1 的两个 iso 引擎 diff H 级缺口（handoff/repo-isomerpoi/ENGINE-DIFF.md §4.1/§4.2）：
//
//   H1 `trap_039_dstnta`（子代）：pinned gamedata（9a712102）的 enemy_database / enemy_handbook **都没有**这条记录，
//      但 h07_04 / h07_04_s 的 4 个预设装置（`devices[*]`，别名 #1..#4）与昆图斯【断裂生殖】的分支
//      `dslily_dstnta`（7 相）会用到它。现在由 tools/build-data.mjs 的 `AUXILIARY_ENEMIES` 按 [ASSUMED] 生成
//      （数值来自 isomerpoi enemies/auxiliary.js：3000 HP / 150 ATK / applyWay NONE / notCountInTotal）。
//   H2 `enemy_1435_dsflys`（纤核漂游者）：数据天赋「攻击附带神经损伤，优先攻击高台单位」，之前没有 kit（只走飞行/通用
//      AI）。现在 content/enemies/regulation.js 的 `kitDsflys` 用 `ep('neural', bb 0.15)` + 高台优先的选择规则
//      （isomerpoi v3traits.js:242-245 同一条）。
//
// M `enemy_1438_dspred`（赘生捕猎者）不在这里实现：本季 h07_04 不刷 `enemy_1434_dsshel`、数据也没有
// `trap_156_dsshell`，无壳可吃（见 server/sim/content/enemies.js 的 STATS_ONLY 注释）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData, versionDataDir } from '../../server/data.js';
import { DataSource } from '../../server/sim/simdata.js';
import { makeBattle } from '../helpers/battleHarness.js';

const QUIET = Object.freeze({ info() {}, warn() {}, error() {} });
const DIR = versionDataDir('act3autochess@V3_1_1');
const RAW = loadData(DIR, { log: QUIET });
const DATA = new DataSource(RAW, null);
const read = (name) => JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8'));

test('H1 子代 (trap_039_dstnta): the [ASSUMED] record carries iso\'s numbers and stays out of the enemy total', () => {
  const rec = read('enemies').trap_039_dstnta;
  assert.ok(rec, 'generated (AUXILIARY_ENEMIES): the official enemy_database has no such entry');
  assert.equal(rec.name, '子代');
  assert.equal(rec.rank, 'NORMAL');
  assert.equal(rec.applyWay, 'NONE');
  assert.equal(rec.stats.maxHp, 3000);
  assert.equal(rec.stats.atk, 150);
  assert.equal(rec.stats.def, 0);
  assert.equal(rec.stats.dmgType, 'none');
  assert.equal(rec.stats.moveSpeed, 0, 'a stationary device');
  assert.equal(rec.notCountInTotal, true);
  assert.deepEqual(rec.talents.bb, { grow_duration: 12, duration: 35 });
  // the runtime definition the engine spawns from (simdata normalizeEnemy flattens the stats)
  const def = DATA.getEnemy('trap_039_dstnta');
  assert.ok(def);
  assert.equal(def.maxHp, 3000);
  assert.equal(def.atk, 150);
  assert.equal(def.notCountInTotal, true);
  assert.equal(def.applyWay, 'NONE');
});

test('H1 boss_4\'s h07_04 templates: every preset device and 断裂生殖 branch key resolves', () => {
  for (const id of ['act3autochess_h07_04', 'act3autochess_h07_04_s']) {
    const wave = DATA.getWave(id);
    assert.ok(wave, id);
    const devices = wave.devices || [];
    assert.equal(devices.length, 4, `${id}: four preset devices`);
    assert.deepEqual(devices.map((d) => d.alias).sort(), ['trap_039_dstnta#1', 'trap_039_dstnta#2', 'trap_039_dstnta#3', 'trap_039_dstnta#4']);
    for (const d of devices) {
      assert.equal(d.key, 'trap_039_dstnta', `${id} ${d.alias}`);
      assert.ok(DATA.getEnemy(d.key), `${id} ${d.alias}: the key resolves (no FALLBACK_ENEMY)`);
    }
    const branch = wave.branches?.dslily_dstnta;
    assert.ok(Array.isArray(branch) && branch.length === 7, `${id}: 断裂生殖 has 7 phases`);
    for (const phase of branch) for (const a of phase) assert.ok(devices.some((d) => d.alias === a.key), `${id}: ${a.key} names a preset device`);
  }
});

test('H1 a spawned 子代 fights at 3000 HP / 150 ATK and moves neither the HUD total nor an unknown-enemy fallback', () => {
  const h = makeBattle({ data: DATA, stageId: 'act3autochess_m01', kind: 'boss', units: [], timeLimit: 30 });
  const logs = [];
  h.b.log = (...a) => logs.push(a.join(' '));
  const total = h.b.total;
  const u = h.b.spawnEnemy('trap_039_dstnta', { pos: [5, 9] });
  assert.ok(u, 'spawned');
  assert.equal(u.base.maxHp, 3000);
  assert.equal(u.base.atk, 150);
  assert.equal(u.counted, false, 'notCountInTotal: LP / 破坏完美作战 / kills still count it, the capsule total does not');
  assert.equal(h.b.total, total, 'the HUD capsule total does not move');
  assert.deepEqual(logs.filter((l) => /unknown enemy/.test(l)), [], 'no FALLBACK_ENEMY (2000 HP / 200 ATK / 未知敌人)');
});

test('H2 纤核漂游者: data carries the neural ratio, and h07_10 / boss_13 really field it', () => {
  const rec = read('enemies').enemy_1435_dsflys;
  assert.ok(rec, 'the enemy record exists');
  assert.equal(rec.talents.bb['0.attack@ep_damage_ratio'], 0.15, 'neural ratio blackboard');
  assert.match(rec.desc, /神经损伤/);
  assert.match(rec.desc, /高台/);
  for (const id of ['act3autochess_h07_10', 'act3autochess_h07_10_s']) {
    const keys = (read('waves')[id]?.spawns || []).map((s) => s.enemyKey ?? s.key);
    assert.ok(keys.includes('enemy_1435_dsflys'), `${id}: spawns it`);
  }
  assert.match(JSON.stringify(read('bosses').boss_13), /1435_dsflys/, 'boss_13 escorts it');
});

test('H2 kitDsflys: an attack fills the neural gauge, and a HIGH-tile operator is picked before a closer ground one', () => {
  // m05 的真实地块：H (12,4) 是高台 RANGED 部署位，L (11,5) 是低地道路（离敌人 1 格），E (10,5) 是敌人所在道路
  // （H–E 2.24 格 ≤ rangeRadius 2.5；L 比 H 更近，只有这样才证明「优先」而不是「最近」）。
  const h = makeBattle({
    data: DATA, stageId: 'act3autochess_m05', timeLimit: 20, autoFinish: false,
    units: [
      { chessId: 'chess_char_1_07_a', row: 12, col: 4 },   // ranged operator on the HIGH tile
      { chessId: 'chess_char_1_02_a', row: 11, col: 5 },   // ground operator, 1 tile from the enemy — nearer
    ],
    enemies: [{ key: 'enemy_1435_dsflys', pos: [10, 5], count: 1 }],
  });
  const high = h.unit('chess_char_1_07_a');
  const low = h.unit('chess_char_1_02_a');
  assert.ok(high && low);
  // 4 s: the enemy walks in unblocked, so the 高台 priority applies the whole window (a blocked enemy must attack its
  // blocker, which is the engine's own rule and outside this kit's choice — the closer ground operator sits on the road
  // the enemy passes at ~8 s).
  h.run(4);
  assert.equal(high.ground, false, 'the ranged tile is high ground');
  assert.equal(low.ground, true, 'the road tile is ground');
  assert.ok(high.hp < high.base.maxHp, 'the high-tile operator is attacked (优先攻击高台单位)');
  assert.ok(high.elem.neural > 0, 'the attack carries 神经损伤 (neural element fill)');
  assert.equal(low.hp, low.base.maxHp, 'the closer ground operator is skipped while a high-ground target is in range');
  assert.equal(low.elem.neural, 0, 'no neural on the ground operator: the enemy never attacked it before blocking');
});
