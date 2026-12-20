// test/content/zj-fix-items.test.js — 炸惊两张「可兑现」道具（2026-12-18 第四批）：
//   板藤 (chess_item_jibian_banteng)：卖掉它兑现 4 起步、每回合 +4 的计数器；
//   高卢银行支票 (chess_item_jibian_gaoluzhipiao)：卖掉它兑现每整备阶段 ±10 累出来的金额。
// 普通道具仍然不可出售；官方四档卖掉同样的东西必须照旧返回 BAD_TARGET。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { zhajingData, makeMatch, giveItem } from '../match/harness.js';

const BANTENG = 'chess_item_jibian_banteng';
const CHEQUE = 'chess_item_jibian_gaoluzhipiao';
const BANTENG_KEY = 'jibian:banteng:value';
const CHEQUE_KEY = 'jibian:gaoluzhipiao:value';

/** 拿到手上的道具槽（giveItem 不给 uid 时用它取最后一个）。 */
function handItem(ps, id) {
  return [...ps.hand].reverse().find((p) => p && p.kind === 'item' && p.id === id) || null;
}

test('板藤：卖掉按计数器兑现（4 → 资金 +4），计数器归零、手牌清空', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  h.start().toPrep(1);
  const ps = [...h.m.players.values()][0];
  giveItem(h.m, ps, BANTENG, 'hand');
  const piece = handItem(ps, BANTENG);
  assert.ok(piece, '拿到板藤');
  ps.counters[BANTENG_KEY] = 4;
  ps.funds = 10;
  assert.equal(ps.sell(piece.uid).error, undefined, '可兑现');
  assert.equal(ps.funds, 14, '资金 +4');
  assert.equal(ps.counters[BANTENG_KEY], 0, '计数器清零');
  assert.ok(!ps.hand.some((p) => p && p.uid === piece.uid), '手牌里那张消失');
});

test('高卢银行支票：兑现累出来的金额（37 → +37），并且只兑现一次', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  h.start().toPrep(1);
  const ps = [...h.m.players.values()][0];
  giveItem(h.m, ps, CHEQUE, 'hand');
  const piece = handItem(ps, CHEQUE);
  assert.ok(piece);
  ps.counters[CHEQUE_KEY] = 37;
  ps.funds = 5;
  assert.equal(ps.sell(piece.uid).error, undefined);
  assert.equal(ps.funds, 42);
  assert.equal(ps.counters[CHEQUE_KEY], 0);
  // 第二次卖同一 uid：已经没有这张卡
  assert.equal(ps.sell(piece.uid).error, 'BAD_TARGET');
  assert.equal(ps.funds, 42, '不重复加钱');
});

test('官方四档：同样的道具仍然不可出售；非白名单道具在炸惊房也不可出售', () => {
  const official = makeMatch({ data: zhajingData(), mode: 'coop', difficulty: 'NORMAL' });
  official.start().toPrep(1);
  const ops = [...official.m.players.values()][0];
  giveItem(official.m, ops, BANTENG, 'hand');
  const op = handItem(ops, BANTENG);
  assert.ok(op);
  ops.counters[BANTENG_KEY] = 4;
  assert.equal(ops.sell(op.uid).error, 'BAD_TARGET', '官方局 items cannot be sold');

  const zj = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  zj.start().toPrep(1);
  const zs = [...zj.m.players.values()][0];
  giveItem(zj.m, zs, 'chess_item_1_01_e_a', 'hand');
  const plain = handItem(zs, 'chess_item_1_01_e_a');
  if (plain) {
    assert.equal(zs.sell(plain.uid).error, 'BAD_TARGET', '普通道具不可卖');
  }
});
