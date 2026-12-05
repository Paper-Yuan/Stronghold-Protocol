// test/match/zhajing-simplified-price.test.js — 炸惊模拟：「至简只卖 1 块」（玩家报「两块钱至简」）。
//
// 根因：`data/garrisons.json` 的 garrison_zj_39_a/_b（effectKey SERVER_CHESS_PRICE, bb { price: 1 }）挂在
// chess_zj_39_a/_b 上，而炸惊这两条 garrison 的 `bb.price` 是**最终价**（desc「购买价格为1」），不是折扣：
//   · gamedata.chessPrice 只读到记录自带的 price = 3 → 商店 basePrice = 3；
//   · garrisons/meta.js 的 onPrice 又把 bb.price 当折扣 → 3 − 1 = 2。
// 修法（与参考包 modref/v2.1 的语义一致，但只对炸惊 zj 记录生效）：
//   · gamedata 建「炸惊 zj 棋硬价格表」（SERVER_CHESS_PRICE 的 bb.price = 最终价），chessPrice 最高优先级返回；
//   · garrisons/meta.js 的 onPrice 在「炸惊 + 该棋是 zj 记录」时 ctx.setPrice(p)。
// 官方四档一个字节都不动：至简仍是 3 − 2 = 1、红豆仍是 2 − 1 = 1（折扣口径），这两条是本文件的防回归断言。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch } from './harness.js';

const ZJ_SIMPLIFIED = 'chess_zj_39_a';   // 至简（炸惊 zj 记录）, garrison_zj_39_a: bb.price = 1
const ZJ_SIMPLIFIED_G = 'chess_zj_39_b'; // 至简 精锐
const OFFICIAL_SIMPLIFIED = 'chess_char_3_13_a'; // 至简（官方记录）, price 3, garrison_13_a: bb.price = 2（折扣）
const OFFICIAL_BEAN = 'chess_char_1_05_a';       // 红豆（官方记录）, price 2, garrison_04_a: bb.price = 1（折扣）

/** 一名玩家、PREP R1 的局 */
function prep(difficulty) {
  const h = makeMatch({ mode: 'solo', difficulty, seed: 7, fake: true }).start();
  h.toPrep(1);
  return h;
}

/** 商店档位的形状（economy.priceOf 只看 kind / id / basePrice） */
const slotOf = (gd, id) => ({ kind: 'chess', id, basePrice: gd.chessPrice(id), frozen: false, sold: false });

describe('炸惊模拟 · 至简卖 1 块（SERVER_CHESS_PRICE 的 bb.price 是最终价）', () => {
  test('炸惊：gamedata.chessPrice 与商店 priceOf 都是 1（普通和精锐）', () => {
    const h = prep('ZHAJING');
    const { m } = h;
    const ps = h.ps('p_0');
    assert.equal(m.gd.zhajing, true);

    assert.equal(m.gd.chessPrice(ZJ_SIMPLIFIED), 1, '炸惊至简：bb.price = 1 是最终价（旧实现 3）');
    assert.equal(m.gd.chessPrice(ZJ_SIMPLIFIED_G), 1, '炸惊至简 精锐同样是 1');
    assert.equal(ps.priceOf(slotOf(m.gd, ZJ_SIMPLIFIED)), 1, '商店里的最终价（旧实现 3 − 1 = 2）');
    assert.equal(ps.priceOf(slotOf(m.gd, ZJ_SIMPLIFIED_G)), 1);
    h.invariants();
    h.m.dispose();
  });

  test('炸惊：硬价格表只收 zj 记录，官方记录在炸惊里仍按记录价/折扣', () => {
    const h = prep('ZHAJING');
    const { m } = h;
    const ps = h.ps('p_0');
    // 官方记录没有 `zhajing: true`，不该进硬价格表：basePrice 仍是记录自带价
    assert.equal(m.gd.chessPrice(OFFICIAL_SIMPLIFIED), 3);
    // 而它的折扣口径照旧：3 − 2 = 1
    assert.equal(ps.priceOf(slotOf(m.gd, OFFICIAL_SIMPLIFIED)), 1);
    h.m.dispose();
  });

  test('官方四档不回归：至简 3 − 2 = 1、红豆 2 − 1 = 1（折扣口径原样）', () => {
    for (const difficulty of ['NORMAL', 'HARD', 'ABYSS', 'FUNNY']) {
      const h = prep(difficulty);
      const { m } = h;
      const ps = h.ps('p_0');
      assert.equal(m.gd.zhajing, false, `${difficulty} 不是炸惊`);
      assert.equal(m.gd.chessPrice(OFFICIAL_SIMPLIFIED), 3, `${difficulty}: 至简 basePrice = 记录价 3`);
      assert.equal(ps.priceOf(slotOf(m.gd, OFFICIAL_SIMPLIFIED)), 1, `${difficulty}: 至简 3 − 2 = 1`);
      assert.equal(m.gd.chessPrice(OFFICIAL_BEAN), 2, `${difficulty}: 红豆 basePrice = 记录价 2`);
      assert.equal(ps.priceOf(slotOf(m.gd, OFFICIAL_BEAN)), 1, `${difficulty}: 红豆 2 − 1 = 1`);
      h.m.dispose();
    }
  });

  test('炸惊没有硬价格的棋仍按记录价走（不被硬价格表整体改写）', () => {
    const h = prep('ZHAJING');
    const { m } = h;
    const gd = m.gd;
    // 一条没有 SERVER_CHESS_PRICE 特质的 zj 记录
    const plain = Object.values(m.gd.raw.chess).find((c) => c && c.zhajing === true && !c.isGolden
      && Array.isArray(c.garrisonIds) && c.garrisonIds.every((gid) => gid && !/garrison_zj_39_/.test(gid)));
    assert.ok(plain, '数据里至少有一条不带价格特质的 zj 记录');
    assert.equal(gd.chessPrice(plain.chessId), plain.price, `${plain.chessId} 仍是记录自带 price`);
    h.m.dispose();
  });
});
