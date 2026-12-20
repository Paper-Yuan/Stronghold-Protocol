// test/match/zhajing-economy.test.js — 炸惊模拟 规则10（业主 2026-12-18 批准修复）的回归锁：
//   ① 资金跨回合保留（mode.economy.leftoverFundsLost === false → gd.leftoverFundsKept）
//   ② 模式利息（mode.economy.interest → 回合开始折进收入，min(max, floor(funds / capital) × interest)）
//   ③ 结算表：同盟炸惊的奖杯与奖励不再按「未配置 → 0 / ×1」掉档
//   ④ 客户端难度配色不再把炸惊落到 FUNNY
// 全部是对既有路径的**加法**：官方四档 / 湮灭 / 超限 / 决斗没有 leftoverFundsLost === false、没有 interest、没有
// ZHAJING 列以外的改动，所以这里逐条钉住「官方侧逐字节不变」的那一半。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch, DATA, zhajingData } from './harness.js';
import { GameData } from '../../server/match/gamedata.js';
import { trophiesFor, rewardFor } from '../../server/match/results.js';
import { difficultyTheme } from '../../shared/constants.js';

const ZJ = 'mode_multi_zhajing';
const OFFICIAL = 'mode_multi_normal';

test('gd.leftoverFundsKept / gd.interest: 炸惊开，官方四档关（null）', () => {
  const zj = new GameData(zhajingData(), ZJ);
  assert.equal(zj.zhajing, true);
  assert.equal(zj.leftoverFundsKept, true, 'mode.economy.leftoverFundsLost === false');
  assert.deepEqual(zj.interest, { capital: 5, interest: 1, max: 2 });

  const official = new GameData(DATA, OFFICIAL);
  assert.equal(official.leftoverFundsKept, false, '官方没有这个键 → 仍然清资金');
  assert.equal(official.interest, null, '官方没有模式利息');
});

test('资金跨回合保留：炸惊 endPrep 不清零，官方局仍然清零', () => {
  for (const [difficulty, expected] of [['ZHAJING', 37], ['NORMAL', 0]]) {
    const h = makeMatch({ mode: 'coop', difficulty });
    const m = h.m;
    const ps = [...m.players.values()][0];
    ps.funds = 37;
    ps.ready = false;
    ps.endPrep();
    assert.equal(ps.funds, expected, `${difficulty}: endPrep 后的资金`);
  }
});

test('模式利息：回合开始按 min(max, floor(funds / capital) × interest) 折进收入', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  const ps = [...h.m.players.values()][0];
  ps.funds = 37;
  const base = h.m.gd.income(2);
  ps.startRound(2);
  // floor(37 / 5) = 7 → 上限 2
  assert.equal(ps.funds, 37 + base + 2, `37 资金：${base} 基础收入 + 2 利息`);

  const capped = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  const ps2 = [...capped.m.players.values()][0];
  ps2.funds = 100;
  ps2.startRound(2);
  assert.equal(ps2.funds, 100 + capped.m.gd.income(2) + 2, '100 资金也封顶 +2（max）');

  const none = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  const ps3 = [...none.m.players.values()][0];
  ps3.funds = 3;
  ps3.startRound(2);
  assert.equal(ps3.funds, 3 + none.m.gd.income(2), '不足 capital 没有利息');

  const official = makeMatch({ mode: 'coop', difficulty: 'NORMAL' });
  const ps4 = [...official.m.players.values()][0];
  ps4.funds = 37;
  ps4.startRound(2);
  assert.equal(ps4.funds, 37 + official.m.gd.income(2), '官方局没有模式利息，逐字节不变');
});

test('惊天魔盗团先清上回合资金，再发基础收入 → 本回合没有利息', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  const m = h.m;
  const ps = [...m.players.values()][0];
  ps.funds = 37;
  m.enemyJibianCards = ['ejibian_jingtianmodaotuan'];
  ps.startRound(2);
  assert.equal(ps.funds, m.gd.income(2), '上回合资金被清 0，只剩基础收入');
});

test('结算表：同盟炸惊按 JS 列走奖杯/奖励，不再恒 0 或 ×1', () => {
  const zj = new GameData(zhajingData(), ZJ);
  // 官方表没有 ZHAJING 列 → 修复前恒 0；现在取与终极同档 [ASSUMED]
  assert.equal(trophiesFor(zj, 14, false), 6);
  assert.equal(trophiesFor(zj, 14, true), 8, '通关隐秘核心');
  const hard = new GameData(DATA, 'mode_multi_hard');
  assert.equal(trophiesFor(hard, 14, false), 5, '官方 HARD 行不动');
  assert.equal(trophiesFor(hard, 14, true), 7);

  const base = DATA.config.rewards.baseByRoundsPassed.filter((r) => r.round <= 14).pop().count;
  const multi = DATA.config.rewards.modeFactor.MULTI;
  assert.equal(rewardFor(zj, 14), Math.round(base * 2.2 * multi), 'ZHAJING 系数 2.2（[ASSUMED]，与湮灭同档）');
  assert.equal(rewardFor(hard, 14), Math.round(base * 1.7 * multi), '官方 HARD 系数不动');
});

test('难度配色：ZHAJING / ANNIHILATION 用自己的颜色，规程数字仍按档位回退', () => {
  assert.equal(difficultyTheme('ZHAJING'), 'ZHAJING');
  assert.equal(difficultyTheme('ANNIHILATION'), 'ANNIHILATION');
  assert.equal(difficultyTheme('NORMAL'), 'NORMAL');
  assert.equal(difficultyTheme(15), 'ABYSS');
  assert.equal(difficultyTheme(9), 'HARD');
  assert.equal(difficultyTheme(5), 'NORMAL');
  assert.equal(difficultyTheme(1), 'FUNNY');
});
