// test/match/zhajing-swift-layers.test.js — 炸惊模拟【迅捷】(swiftShip) 的层数到底从哪来。
//
// 业主截图：顶栏 `迅捷 2/2`、层数 **17**，队伍里没有「休整期加层」类干员，也没选惊变「迅捷」。
// 逐条查完的结论是**没有写错 id / 没有加载期默认值 / 没有预览层重复**，17 出自数据里的两条官方规则，
// 两条的中文文案都**不提「迅捷」**，所以界面上看不出「条件」：
//
//   ① 2/2 名成员（可以一个【迅捷】干员都没有）：变形同构体 `chess_item_6_09_e_a`（`canGiveBond`）+ 迅捷作战粮
//      `chess_item_3_05_e_a`（`giveBondId: swiftShip`）同时装备在同一名干员身上 ⇒ 该干员获得【迅捷】成员资格
//      （server/match/bondsMeta.js `pieceBonds` → shared/plugins/rules.js `grantedBondsByMorph`；sim 侧同一口径：
//      server/sim/content/support/index.js `unitBonds`）。炸惊的商店礼包就发这件变形同构体
//      （data/config.json `modes.mode_single_zhajing.shopGift = { levels: [3, 5, 6], itemId: chess_item_6_09_e_a }`）。
//
//   ② 17 层：迅捷一旦激活，「使**自身**已激活盟约层数+N」这类 `bond_self` 特质喂的就是【迅捷】。炸惊常驻池里
//      唯一这种「每名敌人只算一次、每次 +1」的干员是 **岳羽由加莉** `chess_zj_60_4_a/_b`
//      （bonds = S.E.E.S / 迅捷 / 助力；`garrison_zj_60_4_c`：每对一名敌人施加浮空，使自身已激活盟约 +1，
//      每名敌人仅一次）。17 层 = 17 只敌人各被浮空过一次 × `bb.bond_add_count`(1)。走的是
//      server/sim/content/garrisons/battle.js `act1autochess_gar_levitate_once` → `targetBonds` 的 `bond_self` 分支
//      → `S.gainLayers` → `ps.layers.swiftShip`（settle：server/match/match/settle.js:106-118）。
//
// 本文件钉住四件事（都不会动到任何数值）：
//   1. 一局炸惊跑几回合，**没有任何加层来源**时 `ps.layers` 里不会出现 swiftShip（不存在隐藏的无条件来源）；
//   2. 迅捷未激活时，由加莉浮空 17 只敌人 → 0 层（「已激活」是硬门槛）；
//   3. 迅捷激活时，同一场景 → 恰好 17 层 = 17 × `bb.bond_add_count`（业主看到的数字可复跑）；
//   4. 2/2 可以由「变形同构体 + 迅捷作战粮」凑出来，不需要任何【迅捷】干员。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch, give, legalTileFor, zhajingData } from './harness.js';
import { makeBattle, enemyRec } from '../helpers/battleHarness.js';
import { GameData } from '../../server/match/gamedata.js';
import { computeBonds } from '../../server/match/bondsMeta.js';

const DATA = zhajingData();

const ZJ = 'mode_single_zhajing';
/** 岳羽由加莉（炸惊池）——她本人就是【迅捷】成员，特质是「自身已激活盟约 +1 / 浮空每名敌人一次」。 */
const YUKARI = 'chess_zj_60_4_a';
const MORPH = 'chess_item_6_09_e_a';
const SWIFT_FOOD = 'chess_item_3_05_e_a';
/**
 * 两只**不给【迅捷】加层**的炸惊【迅捷】干员：异客 chess_zj_82_a（只按层数给攻击力，GAIN_BUFF）、
 * 能天使 chess_zj_01_a（获得时只给【拉特兰】，且按调度中心等级）。名册里的其它【迅捷】干员都带加层特质 —— 见下一个用例。
 */
const SWIFT_PAIR = ['chess_zj_82_a', 'chess_zj_01_a'];

describe('炸惊模拟 ·【迅捷】层数的来源', () => {
  test('没有任何加层来源时，炸惊整局都不会给 swiftShip 写层数', () => {
    const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', seed: 7, fake: true }).start();
    // 策略选一个没有加层效果的（华法琳 band_bldsk 会「开始作战时…所属盟约层数+2」，余 band_yu 第 8 回合 +12）
    h.toPrep(1, { band: 'band_kirara' });
    const ps = h.ps('p_0');
    for (const id of SWIFT_PAIR) {
      const at = legalTileFor(h.m, ps, id);
      assert.ok(at, `${id} 有合法落点`);
      give(h.m, ps, id, 'board', at);
    }
    ps.recompute();
    assert.equal(ps.bonds.swiftShip.count, 2, '两名【迅捷】干员在场');
    assert.equal(ps.bonds.swiftShip.active, true, '2/2 ⇒ 已激活');
    assert.equal(ps.bonds.swiftShip.layers, 0, '起始 0 层');
    for (let r = 1; r <= 3; r++) {
      assert.equal(ps.layers.swiftShip ?? 0, 0, `R${r}：没有任何来源 ⇒ 仍是 0 层`);
      h.drive(() => h.m.round > r || h.ended != null);
    }
    assert.equal(ps.layers.swiftShip ?? 0, 0, '跑完 3 回合仍然没有任何 swiftShip 层数');
    h.dispose?.();
  });

  test('真正的那条来源：买入炸惊【迅捷】干员时，他们「自身所属盟约层数+N（无需激活盟约）」直接写到迅捷上', () => {
    // 锡人 chess_zj_13_a：<获得时>自身所属盟约层数+4（无需激活盟约）→ swiftShip +4
    // 忍冬 chess_zj_42_a：<获得时>自身所属盟约层数+12（无需激活盟约）→ swiftShip +12
    // 两条都在「买到人的那一刻」结算，且**不要求【迅捷】已激活**（文案写的就是「无需激活盟约」）。
    assert.equal(DATA.garrisons.garrison_zj_13_a.effectType, 'SERVER_ADD_BOND_CHESS_ALL');
    assert.equal(DATA.garrisons.garrison_zj_13_a.bb.count, 4);
    assert.equal(DATA.garrisons.garrison_zj_42_a.bb.count, 12);
    const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', seed: 7, fake: true }).start();
    h.toPrep(1, { band: 'band_kirara' });
    const ps = h.ps('p_0');
    assert.equal(ps.bonds.swiftShip.count, 0, '起始没有任何【迅捷】成员');
    ps.acquireChess('chess_zj_13_a', { source: 'probe' });   // 锡人
    ps.recompute();
    assert.equal(ps.layers.swiftShip, 4, '锡人：+4（此时迅捷还没激活）');
    ps.acquireChess('chess_zj_42_a', { source: 'probe' });   // 忍冬
    ps.recompute();
    assert.equal(ps.layers.swiftShip, 16, '忍冬：+12 ⇒ 4 + 12 = 16');
    assert.equal(ps.bonds.swiftShip.active, false, '这 16 层是在【迅捷】未激活时就攒下的');
    // 16 再补任意一笔「+1」就是业主看到的 17（由加莉一次浮空 / 塑心一次技能 / 波登可一次休整期结束），
    // 见下一个用例的 17 层复跑。
    h.dispose?.();
  });

  test('数据说：由加莉是【迅捷】成员，她的浮空特质是 bond_self / 每次 +1', () => {
    assert.ok(DATA.chess[YUKARI].bonds.includes('swiftShip'), '由加莉带【迅捷】');
    const g = DATA.garrisons.garrison_zj_60_4_c;
    assert.equal(g.bb.bond_add_count, 1, '每次浮空 +1 层');
    assert.equal(g.bbStr.bond_type, 'bond_self', '目标 = 她自己的已激活盟约（文案不提具体盟约名）');
    assert.equal(g.bbStr.status, 'levitate', '触发 = 对敌方施加浮空');
  });

  test('迅捷未激活：浮空 17 只敌人一层的量也不给', () => {
    const r = levitateAll(17, false);
    assert.equal(r.sworn, 17, '17 只敌人都进了浮空');
    assert.equal(r.swift, 0, '未激活 ⇒ 0 层');
    assert.deepEqual(r.gains, {}, '战报里没有任何 layerGains');
  });

  test('迅捷激活：17 只敌人各浮空一次 ⇒ 恰好 17 层（业主看到的数字）', () => {
    const r = levitateAll(17, true);
    assert.equal(r.sworn, 17);
    assert.equal(r.swift, 17, '17 × bb.bond_add_count(1) = 17');
    assert.deepEqual(r.gains, { swiftShip: 17 }, '战斗内层数走 layerGains 落地');
  });

  test('同一只敌人反复浮空只算一次（不是「每次施加都 +1」）', () => {
    const r = levitateAll(2, true, 3);
    assert.equal(r.swift, 2, '2 只敌人 × 1 次 = 2 层');
  });

  test('没有迅捷干员也能凑出 2/2：变形同构体 + 迅捷作战粮', () => {
    assert.equal(DATA.items[SWIFT_FOOD].giveBondId, 'swiftShip');
    assert.equal(DATA.items[MORPH].canGiveBond, true);
    const gd = new GameData(DATA, ZJ);
    const board = new Map();
    const units = [
      { id: 'chess_zj_60_3_a', items: [MORPH, SWIFT_FOOD] },   // 埃癸斯：自身盟约里没有迅捷
      { id: 'chess_zj_60_5_a', items: [MORPH, SWIFT_FOOD] },   // 结城理：自身盟约里没有迅捷
    ];
    units.forEach((u, i) => {
      assert.ok(!DATA.chess[u.id].bonds.includes('swiftShip'), `${u.id} 本身不带【迅捷】`);
      board.set(`${10},${5 + i}`, { id: u.id, kind: 'chess', uid: i + 1, items: u.items, row: 10, col: 5 + i, area: 'board' });
    });
    const bonds = computeBonds(gd, { board, hand: [], layers: {}, m: null });
    assert.equal(bonds.swiftShip.count, 2, '两名装备者都算【迅捷】成员');
    assert.equal(bonds.swiftShip.active, true, '2/2 ⇒ 已激活');
    // 少了变形同构体这一半就不算（官方配对规则的另一半）
    const bare = new Map();
    units.forEach((u, i) => bare.set(`${10},${5 + i}`, { id: u.id, kind: 'chess', uid: i + 1, items: [SWIFT_FOOD], row: 10, col: 5 + i, area: 'board' }));
    assert.equal(computeBonds(gd, { board: bare, hand: [], layers: {}, m: null }).swiftShip.count, 0, '只有迅捷作战粮不算成员');
  });
});

/**
 * 一个只有由加莉 + `n` 只呆敌人的炸惊战斗：每只敌人浮空 `times` 次（默认一次）。
 * @returns {{ sworn: number, swift: number, gains: Record<string, number> }}
 */
function levitateAll(n, active, times = 1) {
  const keys = Array.from({ length: n }, (_, i) => `zj_bag_${i}`);
  const defs = { enemies: Object.fromEntries(keys.map((k) => [k, enemyRec({ key: k, hp: 1e6, def: 0, res: 0, atk: 0, speed: 0.001 })])) };
  const h = makeBattle({
    modeId: ZJ,
    units: [{ chessId: YUKARI, row: 10, col: 5 }],
    defs,
    enemies: keys.map((k, i) => ({ key: k, time: 0, pos: [10, 8 + (i % 4)] })),
    bonds: { swiftShip: { count: 2, active, tier: active ? 1 : 0, layers: 0 } },
    seed: 7,
  });
  assert.equal(h.b.flags.layerGainsEnabled, true, '炸惊普通战斗：战斗内层数照常落地');
  const u = h.unit(YUKARI);
  assert.ok(u, '由加莉在场');
  h.run(0.1);
  let sworn = 0;
  for (let t = 0; t < times; t++) {
    for (const e of h.enemies()) {
      const ok = h.b.applyStatus(e, 'levitate', { duration: 0.05, source: u, force: true });
      if (ok && t === 0) sworn++;
    }
    h.run(0.06);
  }
  const p = h.b.getPlayer('p1');
  return { sworn, swift: p.bonds.swiftShip?.layers ?? 0, gains: { ...h.result().perPlayer.p1.layerGains } };
}
