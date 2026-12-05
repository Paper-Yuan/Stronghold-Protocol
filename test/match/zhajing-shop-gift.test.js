// test/match/zhajing-shop-gift.test.js — 炸惊模拟：商店升到 3 / 5 / 6 级各送一件「转职球」（变形同构体）。
//
// 数据：`data/config.json` 的两个炸惊模式都有
//   shopGift: { levels: [3, 5, 6], itemId: 'chess_item_6_09_e_a' }   // = 变形同构体
// 现状：gamedata 没有 shopGift，economy.levelUp() 只升等级、不发奖 —— 玩家报「3/5/6 本没给转职球」。
// 修法（参考包 modref/v2.1 的语义）：gamedata.shopGift getter（校验 levels / itemId，非法 ⇒ null）+
// levelUp() 在 shop.level++ 与 onLevelUp dispatch 之后按等级发 acquireItem(itemId, { source: 'shopLevel' })。
// 变形同构体 `mergeable: false` / `upgradeNum: 100`，所以两件不会合成精锐，而是各自占一个手牌格（本文件据此断言）。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch } from './harness.js';
import { GameData } from '../../server/match/gamedata.js';

const MORPH = 'chess_item_6_09_e_a';   // 变形同构体（玩家口中的「转职球」）
const MORPH_G = 'chess_item_6_09_e_b'; // 它的精锐形态（数据里永不合并，只用来防止误判）
const GIFT_LEVELS = [3, 5, 6];

/** 这名玩家手里 / 备用地 / 已装备的某 id 件数 */
function owned(ps, id) {
  let n = 0;
  const scan = (p) => { if (p && p.kind === 'item' && p.id === id) n++; };
  for (const p of ps.hand) scan(p);
  for (const p of ps.temp) scan(p);
  for (const p of ps.board.values()) if (p.kind === 'chess') for (const it of p.items || []) scan(it);
  return n;
}

/** 一名玩家、PREP R1、资金充足、商店等级停在 `level - 1`（下一手 levelUp 正好升到 `level`） */
function prepAt(level, difficulty = 'ZHAJING') {
  const h = makeMatch({ mode: 'solo', difficulty, seed: 7, fake: true }).start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  ps.funds = 200;
  ps.shop.level = level - 1;
  ps.shop.upgradePrice = h.m.gd.upgradeBase(level - 1) ?? 0;
  return { h, ps, gd: h.m.gd };
}

describe('炸惊模拟 · 3/5/6 本商店赠礼（shopGift）', () => {
  test('gamedata.shopGift：炸惊读得到，非炸惊是 null', () => {
    const zj = prepAt(1);
    assert.deepEqual(zj.gd.shopGift, { levels: GIFT_LEVELS, itemId: MORPH });
    zj.h.m.dispose();

    for (const difficulty of ['NORMAL', 'HARD', 'ABYSS', 'FUNNY']) {
      const plain = prepAt(1, difficulty);
      assert.equal(plain.gd.shopGift, null, `${difficulty} 没有商店赠礼`);
      plain.h.m.dispose();
    }
  });

  test('炸惊：升到 3 / 5 / 6 级各得一件变形同构体，其它等级不发', () => {
    for (let level = 2; level <= 6; level++) {
      const { h, ps, gd } = prepAt(level);
      assert.equal(owned(ps, MORPH), 0, `升到 ${level} 级之前不该有赠礼`);
      assert.deepEqual(h.m.handle('p_0', { t: 'g.levelUp' }), { ok: true }, `升到 ${level} 级`);
      assert.equal(ps.shop.level, level, '等级确实升上去了');
      const want = GIFT_LEVELS.includes(level) ? 1 : 0;
      assert.equal(owned(ps, MORPH), want, `${level} 级：${want} 件（shopGift.levels = ${GIFT_LEVELS.join('/')}）`);
      assert.equal(owned(ps, MORPH_G), 0, `${level} 级：没有精锐（变形同构体不可合并）`);
      assert.equal(ps.shop.upgradePrice, gd.upgradeBase(level) ?? 0, '下一级的价格照旧');
      h.invariants();
      h.m.dispose();
    }
  });

  test('炸惊：一路升到 6 级共 3 件（每次赠礼都不吞掉上一件）', () => {
    const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', seed: 7, fake: true }).start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    ps.funds = 200;
    const seen = [];
    while (ps.shop.level < h.m.gd.maxShopLevel) {
      assert.deepEqual(h.m.handle('p_0', { t: 'g.levelUp' }), { ok: true });
      seen.push([ps.shop.level, owned(ps, MORPH)]);
    }
    assert.deepEqual(seen, [[2, 0], [3, 1], [4, 1], [5, 2], [6, 3]], '只有 3 / 5 / 6 级各多一件');
    h.invariants();
    h.m.dispose();
  });

  test('官方模式：同样升到 6 级也一件都不发', () => {
    const h = makeMatch({ mode: 'solo', difficulty: 'NORMAL', seed: 7, fake: true }).start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    ps.funds = 200;
    while (ps.shop.level < h.m.gd.maxShopLevel) {
      assert.deepEqual(h.m.handle('p_0', { t: 'g.levelUp' }), { ok: true });
      assert.equal(owned(ps, MORPH), 0, `${ps.shop.level} 级：官方模式没有商店赠礼`);
    }
    assert.equal(ps.shop.level, 6);
    h.invariants();
    h.m.dispose();
  });

  test('同盟炸惊同样发奖（两条炸惊 mode 都写了 shopGift）', () => {
    const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING', seed: 7, fake: true }).start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    ps.funds = 200;
    assert.equal(h.m.gd.zhajing, true, '同盟炸惊局的模式判定');
    assert.deepEqual(h.m.gd.shopGift, { levels: GIFT_LEVELS, itemId: MORPH });
    ps.shop.level = 2;
    ps.shop.upgradePrice = h.m.gd.upgradeBase(2) ?? 0;
    assert.deepEqual(h.m.handle('p_0', { t: 'g.levelUp' }), { ok: true });
    assert.equal(owned(ps, MORPH), 1, '3 级：同盟炸惊也送一件');
    h.invariants();
    h.m.dispose();
  });

  test('非法 shopGift 块 ⇒ null（不炸、也不发奖）', () => {
    const data = {
      config: { modes: {
        mode_single_zhajing: { difficulty: 'ZHAJING', type: 'SINGLE', shopGift: { levels: [], itemId: MORPH } },
        mode_multi_zhajing: { difficulty: 'ZHAJING', type: 'MULTI', shopGift: { levels: [3], itemId: 'no_such_item' } },
      } },
      chess: {},
      items: { [MORPH]: { id: MORPH, itemType: 'EQUIP', tier: 6 } },
    };
    assert.equal(new GameData(data, 'mode_single_zhajing').shopGift, null, 'levels 为空 ⇒ null');
    assert.equal(new GameData(data, 'mode_multi_zhajing').shopGift, null, 'itemId 解析不到 ⇒ null');
  });
});
