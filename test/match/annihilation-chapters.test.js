// 湮灭模拟 · 蚀流 3+ 的章回合（2026-12-18 审计 P0 的回归锁）
//
// gamedata 的 `bossHiddenPairs()` 给出多章队列（蚀流 3/4 两章、5 四章、无尽每 3 回合一对），但选路曾经只问
// `r === gd.bossRound` ⇒ 章回合进 buildNormalWave，而 roundCfg 返回的 Boss 行没有 `template`，一回合 0 个敌人。
// 这里锁住三件事：章回合真的走 Boss 波（`m.wave` 为 null、`m.bossWaves` 非空）、非章回合仍有正常波次、
// 官方四档的判据逐值不变。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeMatch } from './harness.js';

/** A match whose players may already start a round (band needed by the prep paths). */
function matchAt(erosion, difficulty = 'ANNIHILATION') {
  const h = makeMatch({ mode: 'solo', difficulty, erosion, test: true, instant: true });
  for (const ps of h.m.order) if (!ps.bandId) ps.bandId = 'band_bldsk';
  return h.m;
}

/** Start round `r` and report what the phases built for it. */
function roundOf(m, r) {
  m.startRound(r, () => {});
  return { wave: m.wave, bossWaves: m.bossWaves, spawns: m.wave ? (m.wave.spawns || []).length : null };
}

test('蚀流 3/4：R14/R15 是章回合（Boss 波），不是 0 敌的普通关', () => {
  for (const erosion of [3, 4]) {
    const m = matchAt(erosion);
    assert.deepEqual(m.gd.bossHiddenPairs(), [[14, 15], [19, 20]], `e${erosion}: 两章`);
    const r13 = roundOf(m, 13);
    assert.equal(r13.wave !== null, true, `e${erosion}: R13 仍是普通关`);
    assert.ok(r13.spawns > 0, `e${erosion}: R13 有敌人`);
    for (const r of [14, 15]) {
      const out = roundOf(m, r);
      assert.equal(out.wave, null, `e${erosion}: R${r} 不建普通波`);
      assert.ok(out.bossWaves && out.bossWaves.length, `e${erosion}: R${r} 建了 Boss 波`);
      assert.ok(out.bossWaves.every((w) => w.wave && (w.wave.spawns || []).length > 0), `e${erosion}: R${r} 的 Boss 波非空`);
    }
    // 最后一章仍是原来的 R19/R20
    const r19 = roundOf(m, 19);
    assert.equal(r19.wave, null, `e${erosion}: R19 最终攻势`);
    assert.ok(r19.bossWaves && r19.bossWaves.length);
  }
});

test('蚀流 5：四章都在（R14/15、R19/20、R24/25、R29/30），中间回合有正常波次', () => {
  const m = matchAt(5);
  assert.deepEqual(m.gd.bossHiddenPairs(), [[14, 15], [19, 20], [24, 25], [29, 30]]);
  for (const r of [14, 15, 19, 20, 24, 25, 29, 30]) {
    const out = roundOf(m, r);
    assert.equal(out.wave, null, `e5: R${r} 是章回合`);
    assert.ok(out.bossWaves && out.bossWaves.length, `e5: R${r} 有 Boss 波`);
  }
  for (const r of [13, 16, 21, 26]) {
    const out = roundOf(m, r);
    assert.notEqual(out.wave, null, `e5: R${r} 是普通关`);
    assert.ok(out.spawns > 0, `e5: R${r} 有敌人`);
  }
});

test('无尽湮灭：R19/20 之后的每一章都按队列开，不再退化成 0 敌普通关', () => {
  const m = matchAt(6);
  for (const r of [19, 20, 24, 25, 29, 30, 33, 34]) {
    const out = roundOf(m, r);
    assert.equal(out.wave, null, `e6: R${r} 是章回合`);
    assert.ok(out.bossWaves && out.bossWaves.length, `e6: R${r} 有 Boss 波`);
  }
  const normal = roundOf(m, 21);
  assert.ok(normal.wave && normal.spawns > 0, 'e6: R21 普通关有敌人');
});

test('官方四档：判据逐值不变（队列只有一对，R14 最终攻势 / R15 隐秘核心）', () => {
  const m = matchAt(undefined, 'NORMAL');
  assert.deepEqual(m.gd.bossHiddenPairs(), [[14, 15]], 'NORMAL 只有一对');
  const r13 = roundOf(m, 13);
  assert.ok(r13.wave && r13.spawns > 0, 'NORMAL R13 普通关');
  for (const r of [14, 15]) {
    const out = roundOf(m, r);
    assert.equal(out.wave, null, `NORMAL R${r} 是 Boss 回合`);
    assert.ok(out.bossWaves && out.bossWaves.length, `NORMAL R${r} 有 Boss 波`);
  }
});

test('FUNNY ends with a standalone final assault on R9', () => {
  const m = matchAt(undefined, 'FUNNY');
  assert.equal(m.gd.hiddenRound, null);
  assert.deepEqual(m.gd.bossRounds(), [9]);
  assert.equal(m.gd.hiddenAfter(9), null);
  const out = roundOf(m, 9);
  assert.equal(out.wave, null);
  assert.ok(out.bossWaves?.length);
});
