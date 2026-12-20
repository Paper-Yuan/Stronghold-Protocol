// test/match/zhajing-enemy-scale.test.js — 炸惊敌方数值的三项「有配置、没人读」的键（2026-12-18 业主批准打开）：
//   ① `enemyScale[r].def` → `defMul`（小怪防御）
//   ② `enemyScale[r].bossDef` / `mode.bossHpScale.atkMul` → `bossDefMul` / `bossAtkMul`（领袖防/攻）
//   ③ 出怪量：`enemyScale[r].countMul`（单人 R4 起 ×2）+ `mode.enemyCountMul`（同盟 1.2），在波次数量上只乘一次
//   ④ `mode.enemyResMul {add, cap}` → **加算**（业主口径）：敌方基础法抗 +add，结果夹到 cap
// 官方四档的 enemyScale 行没有 def / bossDef / countMul，`enemyResMul` / `enemyCountMul` 也只有炸惊模式有
// → 官方数值一个字节不动。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DATA, zhajingData } from './harness.js';
import { GameData } from '../../server/match/gamedata.js';
import { roundMods } from '../../server/match/waves.js';
import { makeBattle } from '../helpers/battleHarness.js';

const ZJ_MULTI = 'mode_multi_zhajing';
const ZJ_SINGLE = 'mode_single_zhajing';

test('enemyScale：炸惊带 defMul/bossDefMul/bossAtkMul/resAdd，官方局一个都没有', () => {
  const zj = new GameData(zhajingData(), ZJ_MULTI);
  const s = zj.enemyScale(8);
  assert.equal(s.defMul, 8, 'R8 def = 8');
  assert.equal(s.bossDefMul, 9, 'bossDef = 9');
  assert.equal(s.bossAtkMul, 6, 'bossHpScale.atkMul = 6');
  assert.equal(s.resAdd, 20, 'enemyResMul.add = 20');
  assert.equal(s.resCap, 70, 'enemyResMul.cap = 70');

  const nm = new GameData(DATA, 'mode_multi_normal');
  const n = nm.enemyScale(8);
  for (const key of ['defMul', 'bossDefMul', 'bossAtkMul', 'countMul', 'resAdd', 'resCap']) {
    assert.equal(n[key], undefined, `官方局没有 ${key}`);
  }
});

test('出怪量：同盟走模式级 1.2，单人走逐回合（R1 1.2 / R4 起 2）', () => {
  const multi = new GameData(zhajingData(), ZJ_MULTI);
  assert.equal(multi.enemyCountMul, 1.2);
  assert.equal(multi.enemyScale(8).countMul, undefined, '同盟表没有逐回合 countMul');

  const single = new GameData(zhajingData(), ZJ_SINGLE);
  assert.equal(single.enemyCountMul, 1, '单人模式级是 1');
  assert.equal(single.enemyScale(1).countMul, 1.2);
  assert.equal(single.enemyScale(4).countMul, 2);

  const nm = new GameData(DATA, 'mode_multi_normal');
  assert.equal(nm.enemyCountMul, 1, '官方模式级恒 1（乘了也不变）');
});

test('roundMods：小怪吃 def 与加算法抗，领袖吃 bossAtk/bossDef，countMul 不进逐只倍率', () => {
  const s = new GameData(zhajingData(), ZJ_MULTI).enemyScale(8);
  const mob = roundMods(s, false);
  assert.equal(mob.defMul, 8);
  assert.equal(mob.resAdd, 20);
  assert.equal(mob.resCap, 70);
  assert.equal(mob.countMul, undefined, 'countMul 由 applyJibianPlan 统一乘，不逐只透传');

  const boss = roundMods(s, true);
  assert.equal(boss.atkMul, 6, '领袖攻击走 bossAtkMul');
  assert.equal(boss.defMul, 9, '领袖防御走 bossDefMul');
  assert.equal(boss.hpMul, undefined, '领袖血量仍是服务器血池');

  const nm = new GameData(DATA, 'mode_multi_normal').enemyScale(8);
  const nBoss = roundMods(nm, true);
  assert.equal(nBoss.bossDefMul, undefined);
  assert.equal(nBoss.atkMul, nm.atkMul, '官方领袖仍用 atkMul');
});

test('spawns：enemyResMul 是加算并夹到 cap（0 → 20；+500 夹到 70）', () => {
  const h = makeBattle({ modeId: ZJ_SINGLE });
  const KEY = 'enemy_1007_slime';
  const plain = h.spawn(KEY, { pos: [5, 5], mods: { speedMul: 0 } });
  const baseRes = plain.base.res;
  const u = h.spawn(KEY, { pos: [5, 6], mods: { speedMul: 0, resAdd: 20, resCap: 70 } });
  assert.equal(u.base.res, Math.min(70, baseRes + 20), `基础 ${baseRes} + 20`);

  const capped = h.spawn(KEY, { pos: [5, 7], mods: { speedMul: 0, resAdd: 500, resCap: 70 } });
  assert.equal(capped.base.res, 70, '结果不超过 cap');

  const unscaled = h.spawn(KEY, { pos: [5, 8], mods: { speedMul: 0 } });
  assert.equal(unscaled.base.res, baseRes, '没有 resAdd 时逐字节等于改前');
});
