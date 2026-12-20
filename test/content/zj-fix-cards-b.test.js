// test/content/zj-fix-cards-b.test.js — 2026-12-18 第五张 inert 卡「维多利亚的秘密」的回归锁。
// 卡面：每回合获得一次特殊刷新（无视商店等级、只出【维多利亚】干员），此次刷新后购买的首个干员 -1 资金。
// 修复前 onRefresh 的门 `vicRefresh === 1` 没有任何置 1 的点（只写 vicCharge），所以整张卡零生效。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { registerMeta } from '../../server/sim/content/jibian.js';

const KEY = 'jibian:jibian_weiduoliyademimi';
const K = {
  charge: 'jibian:weiduoliyademimi:charge',
  refresh: 'jibian:weiduoliyademimi:pending',
  discount: 'jibian:weiduoliyademimi:discount',
};

function registryOf() {
  const seen = {};
  registerMeta({ seen, register(name, defs) { seen[name] = defs; }, has: () => false });
  return seen;
}

/** 最小整备期 ctx：计数器 + 商店槽 + 必现的 rollChess。 */
function makeCtx(slots) {
  const counters = new Map();
  const rolls = [];
  const priceMods = [];
  const ctx = {
    counters,
    rolls,
    priceMods,
    counter: (k) => counters.get(k) ?? 0,
    setCounter: (k, v) => counters.set(k, v),
    shopSlots: () => slots,
    setShopSlot: (i, s) => { slots[i] = { ...s }; },
    rollChess: (o) => { rolls.push(o); return `chess_vic_${rolls.length}`; },
    toast: () => {},
    modifyPrice: (d) => priceMods.push(d),
  };
  return ctx;
}

test('回合开始把 vicRefresh 上膛；一次刷新消费掉，且只换棋子槽、只出维多利亚', () => {
  const card = registryOf()[KEY];
  assert.equal(typeof card.onRoundStart, 'function');
  assert.equal(typeof card.onRefresh, 'function');

  const slots = [
    { kind: 'chess', id: 'chess_char_1_01_a' },
    { kind: 'item', id: 'chess_item_1_01_e_a' },
    { kind: 'chess', id: 'chess_char_2_02_a' },
  ];
  const ctx = makeCtx(slots);

  card.onRoundStart(ctx, { round: 5 });
  assert.equal(ctx.counters.get(K.refresh), 1, 'vicRefresh 上膛');

  card.onRefresh(ctx, {});
  assert.equal(ctx.counters.get(K.refresh), 0, '用掉即清零');
  assert.equal(ctx.counters.get(K.discount), 1, '首购 -1 的折扣挂上');
  assert.deepEqual(ctx.rolls, [{ bond: 'victoriaShip', maxTier: 6 }, { bond: 'victoriaShip', maxTier: 6 }],
    '每个棋子槽各摇一次，bond 过滤 + maxTier 6（无视商店等级）');
  assert.equal(slots[0].id, 'chess_vic_1');
  assert.equal(slots[1].kind, 'item', '装备槽不动');
  assert.equal(slots[2].id, 'chess_vic_2');

  // 同一回合再刷新一次：没有第二次特殊刷新
  const before = ctx.rolls.length;
  card.onRefresh(ctx, {});
  assert.equal(ctx.rolls.length, before, '一次上膛只生效一次');

  // 下一回合重新上膛
  card.onRoundStart(ctx, { round: 6 });
  assert.equal(ctx.counters.get(K.refresh), 1);
});

test('折扣只作用于「刷新后买的第一个干员」，买完即清；装备 / 已售槽不消耗也不打折', () => {
  const card = registryOf()[KEY];
  const slots = [{ kind: 'chess', id: 'chess_char_1_01_a' }];
  const ctx = makeCtx(slots);
  card.onRoundStart(ctx, { round: 3 });
  card.onRefresh(ctx, {});

  // 装备槽：不打折、不清折扣
  card.onPrice(ctx, { slot: { kind: 'item', id: 'x' } });
  assert.deepEqual(ctx.priceMods, [], '装备不吃折扣');
  assert.equal(ctx.counters.get(K.discount), 1);

  // 棋子槽：-1
  card.onPrice(ctx, { slot: { kind: 'chess', id: 'chess_vic_1' } });
  assert.deepEqual(ctx.priceMods, [-1]);
  assert.equal(ctx.counters.get(K.discount), 1, '看价不改计数器');

  // 买了干员 → 折扣清零；再买不重复打折
  card.onBuy(ctx, { kind: 'chess' });
  assert.equal(ctx.counters.get(K.discount), 0);
  card.onPrice(ctx, { slot: { kind: 'chess', id: 'chess_vic_1' } });
  assert.deepEqual(ctx.priceMods, [-1], '只用一次');
});

test('没有上膛时刷新是普通刷新：不换槽、不给折扣', () => {
  const card = registryOf()[KEY];
  const slots = [{ kind: 'chess', id: 'keep_me' }];
  const ctx = makeCtx(slots);
  card.onRefresh(ctx, {});
  assert.deepEqual(ctx.rolls, []);
  assert.equal(slots[0].id, 'keep_me');
  assert.equal(ctx.counters.get(K.discount) ?? 0, 0);
  card.onPrice(ctx, { slot: { kind: 'chess', id: 'keep_me' } });
  assert.deepEqual(ctx.priceMods, []);
});
