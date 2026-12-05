// test/match/overlimit-test-round.test.js — 超限模拟的「测试模式跳轮」不受 lastRound / hiddenRound 封顶。
//
// 背景：`g.test {cmd:'round'}` 以前一律按 `max(gd.lastRound, gd.hiddenRound)` 封顶（超限沿用单人的模式表 ⇒ 14 / 15），
// 于是**测试房里跳不进 R16+ 的无限段**——想复现「R20 首领路线」「R25 双档位」这类问题只能手工打 20 个回合。
// 超限没有终点（R16 起无限，真正的上限是 shared/infiniteMode.js 的 INFINITE_MAX_ROUND），
// 所以封顶改用测试模式自己的 99（shared/testMode.js 的 TEST_ROUND_MAX）；普通 / 湮灭 / 炸惊照旧按各自终点封顶。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { TEST_ROUND_MAX } from '../../shared/testMode.js';

const jump = (h, round) => h.m.handle('p_0', { t: 'g.test', cmd: 'round', args: { round } });

test('超限：测试模式可以跳到 R20 的 Boss 轮（以前封顶在 hiddenRound=15）', () => {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', seed: 11, fake: true, test: true, humans: 1 });
  h.start();
  h.toPrep(1);
  assert.equal(h.m.round, 1);
  assert.deepEqual(jump(h, 20), { ok: true }, 'R20 必须能跳（超限没有 lastRound 终点）');
  assert.ok(h.run(() => h.m.phase === 'PREP' && h.m.round === 20), '跳到 R20 后进入 Boss 轮的整备期');
  assert.equal(h.m.gd.isBossRound(20), false, '超限的 R20 不走 gd.bossRounds（那是普通模式的表）');
  assert.equal(h.m.isInfinite, true);
  h.m.dispose();
});

test('超限：跳轮上限是 testMode 的 TEST_ROUND_MAX，不是 gd 的终点', () => {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', seed: 11, fake: true, test: true, humans: 1 });
  h.start();
  h.toPrep(1);
  assert.equal(jump(h, TEST_ROUND_MAX).ok, true, '99 仍然可跳');
  assert.equal(jump(h, TEST_ROUND_MAX + 1).error, 'BAD_TARGET', '超过 99 才拒绝');
  h.m.dispose();
});

test('普通模式不变：R14 的局仍然封顶在 14 / 15', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ABYSS', seed: 5, fake: true, test: true, humans: 1 });
  h.start();
  h.toPrep(1);
  const hi = Math.max(h.m.gd.lastRound, h.m.gd.hiddenRound);
  assert.equal(hi, 15);
  assert.equal(jump(h, 16).error, 'BAD_TARGET', '普通模式跳过 hiddenRound 仍被拒');
  assert.equal(jump(h, hi).ok, true, '终点本身可以跳');
  h.m.dispose();
});
