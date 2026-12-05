// test/match/zhajing-harmony-count.test.js — 调和 (maniShip) 的「激活人数」加成按数据的 `bb.count` 生效：
// 官方 +1、炸惊模拟 +2（玩家报告：「调和应该 +2，实际只 +1」）。
//
// 数据已经在位：`data/bonds.json` 的 `maniShip.bb.count = 1`（官方记录），炸惊覆盖块 `maniShip.zj.bb.count = 2`，
// `GameData` 合并后 `gd.bond('maniShip').bb.count` 就是 2。以前 `server/match/bondsMeta.js` 把加成硬编码成 1
// （`harmonyBonus = … ? 1 : 0`），于是炸惊里调和激活数比记录的 +2 少 1。参考实现 modref/v2.1 读的是 bb.count：
// `harmonyAdd = Math.max(0, Math.floor(Number(harmony.bb.count) || 1))`。
//
// 断言：
//   ① 记录：官方 bb.count 1、炸惊 2（服务端只负责读它，不再有自己的常量）；
//   ② 同一个盘面（1 名 炎 干员 + 1 名 调和 干员）：官方 炎 人数 2（[3,6,9] 第一档都没到），炸惊 3（激活，跨过第一档）；
//   ③ `harmony` 记的是实际加上的数（官方 1、炸惊 2），bondList 把它带给客户端弹窗（DESIGN §21.26）；
//   ④ 记录里没有 `bb`（旧数据 / 手搭的 gd）仍是 +1 —— 缺省值照参考实现 `|| 1`，不会静默变成 0。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { computeBonds, bondList, HARMONY_BOND } from '../../server/match/bondsMeta.js';
import { makeMatch, give, legalTileFor } from './harness.js';

const CORE = 'yanShip';        // 核心盟约，阈値 [3,6,9]（data/bonds.json）
const HARMONY_OP = 'chess_char_6_11_a'; // 缪尔赛思：可见的 调和 干员
const CORE_OP = 'chess_char_1_03_a';    // 一名 炎 干员

/** Start a match of `difficulty`, put one 炎 and one 调和 operator on the board, return the player's bond states. */
function boardWithHarmony(difficulty) {
  const h = makeMatch({ mode: 'solo', difficulty, seed: 7, fake: true }).start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  assert.ok(give(h.m, ps, CORE_OP, 'board', legalTileFor(h.m, ps, CORE_OP)), `${difficulty}: the 炎 operator is placed`);
  const tile = legalTileFor(h.m, ps, HARMONY_OP);
  assert.ok(give(h.m, ps, HARMONY_OP, 'board', tile), `${difficulty}: the 调和 operator is placed`);
  ps.recompute();
  return { h, ps, gd: h.m.gd };
}

describe('调和 (maniShip) 的激活人数加成读 bb.count：官方 +1、炸惊 +2', () => {
  test('① 记录：官方 bb.count = 1，炸惊合并后 bb.count = 2', () => {
    const plain = makeMatch({ mode: 'solo', difficulty: 'NORMAL', seed: 7, fake: true }).start();
    assert.equal(plain.m.gd.bond(HARMONY_BOND).bb.count, 1, '官方记录是 +1');
    const zj = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', seed: 7, fake: true }).start();
    assert.equal(zj.m.gd.bond(HARMONY_BOND).bb.count, 2, '炸惊的 zj 覆盖块把它抬到 +2');
    plain.m.dispose();
    zj.m.dispose();
  });

  test('② 同一个盘面：官方 炎 2 人未激活，炸惊 3 人跨过第一档激活', () => {
    const plain = boardWithHarmony('NORMAL');
    assert.equal(plain.ps.bonds[CORE].count, 2, '官方：1 名成员 + 调和 +1');
    assert.equal(plain.ps.bonds[CORE].active, false, '官方：2 < 3，第一档都没到');
    plain.h.m.dispose();

    const zj = boardWithHarmony('ZHAJING');
    assert.equal(zj.ps.bonds[CORE].count, 3, '炸惊：1 名成员 + 调和 +2（旧实现这里只有 2）');
    assert.equal(zj.ps.bonds[CORE].active, true, '炸惊：3 达到 [3,6,9] 的第一档');
    assert.equal(zj.ps.bonds[CORE].tier, 1);
    zj.h.m.dispose();
  });

  test('③ harmony 记的是实际加上的数：官方 1、炸惊 2；bondList 带给客户端', () => {
    const plain = boardWithHarmony('NORMAL');
    assert.equal(plain.ps.bonds[CORE].harmony, 1);
    plain.h.m.dispose();

    const zj = boardWithHarmony('ZHAJING');
    assert.equal(zj.ps.bonds[CORE].harmony, 2, '弹窗要说清楚「+2 来自调和」');
    const list = bondList(zj.gd, zj.ps.bonds);
    const entry = list.find((b) => b.bondId === CORE);
    assert.equal(entry.harmony, 2);
    assert.equal(entry.count, zj.ps.bonds[CORE].count, 'count 里已经含着这 2 点');
    zj.h.m.dispose();
  });

  test('④ 记录没有 bb（旧数据 / 手搭的 gd）时仍是 +1', () => {
    const gd = {
      bondIds: [HARMONY_BOND, CORE],
      modeInactiveBonds: new Set(),
      bond: (id) => (id === HARMONY_BOND
        ? { bondId: HARMONY_BOND, isCore: false, thresholds: [1], countMode: 'BOARD' }
        : id === CORE ? { bondId: CORE, isCore: true, thresholds: [3, 6, 9], countMode: 'BOARD' } : null),
      chess: (id) => (id === HARMONY_OP ? { chessId: id, bonds: [HARMONY_BOND] } : id === CORE_OP ? { chessId: id, bonds: [CORE] } : null),
      baseIdOf: (id) => id,
      isGolden: () => false,
    };
    const ps = {
      board: new Map([['9,4', { kind: 'chess', id: CORE_OP }], ['9,5', { kind: 'chess', id: HARMONY_OP }]]),
      hand: [], layers: {},
    };
    const bonds = computeBonds(gd, ps);
    assert.equal(bonds[CORE].count, 2, '没有 bb ⇒ 官方口径 +1');
    assert.equal(bonds[CORE].harmony, 1);
  });
});
