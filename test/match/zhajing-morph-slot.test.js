// test/match/zhajing-morph-slot.test.js — 炸惊模拟：变形同构体（转职球）占自己的「第三格」，但**配对语义不变**。
//
// 数据：`data/config.json` 的两个炸惊模式都有 `morphEquipSlot: true`。
// 口径（Lead 2026-11-03 决定）：槽位与配对解耦。
//   · 槽位借现成 `morphPairing: 'plus'` 的算术（变形同构体不占格、只能带一件、替换最左普通件）；
//   · 配对仍是官方口径 —— 物品文案「携带者其它装备上写明的盟约也会一并生效」：佩戴的其它装备的 giveBondId 全部生效，
//     而 'plus' 的配对语义（只给最左一件）**不能**带进炸惊。
// 所以 `rulesOf('morphPairing')` 在炸惊默认仍是 'official'，槽位由 `gd.morphEquipSlot` 显式参与
// （player/items.js `_slotPolicy`、invariants.js、bot.js `slotFree` 三处同一个表达式）。
//
// 断言：
//   1. 炸惊：morphEquipSlot = true、rulesOf('morphPairing') = 'official'（默认）；官方四档两者都不动；同盟炸惊同。
//   2. 炸惊槽位：2 普通 + 1 变形同构体合法（3 件、算 2 格）、第三件普通替换最左普通件、第二个变形同构体被拒；
//      invariants 不误报。
//   3. 炸惊配对：prep 视图（pieceBonds）与战斗侧（_morphBattleOpt + rulesOf）都是官方口径，两件盟约都算成员。
//   4. 内容集规则只管配对语义：写 'plus' ⇒ 只给最左一件（槽位仍是第三格）；写 'official' ⇒ 两件都给（槽位仍是第三格）。
//   5. 官方模式仍然只 2 格：第三件（含变形同构体）替换最左件。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { ERR } from '../../shared/constants.js';
import { morphSlotPolicy } from '../../shared/plugins/rules.js';
import { makeMatch, give, giveItem, DATA } from './harness.js';
import { collectViolations } from '../../server/match/invariants.js';
import { slotFree } from '../../server/match/bot.js';
import { pieceBonds } from '../../server/match/bondsMeta.js';



const MORPH = 'chess_item_6_09_e_a';  // 变形同构体（canGiveBond: true）
const ZJ_OP = 'chess_zj_39_a';        // 至简的炸惊记录
const HAMMER = 'chess_item_1_01_e_a'; // giveBondId: victoriaShip
const INDOM = 'chess_item_2_01_e_a';  // giveBondId: indomShip
const OK = (r) => assert.deepEqual(r, { ok: true });

/** 几件 canGiveBond = false 的普通装备（按数据挑，避免写死某个版本的 id 列表） */
function plainItems(n) {
  const out = Object.values(DATA.items)
    .filter((it) => it && it.itemType === 'EQUIP' && it.canGiveBond !== true && !it.isGolden
      && !String(it.kind || '').startsWith('consume_on_equip'))
    .map((it) => it.id)
    .sort();
  return out.slice(0, n);
}

function prep(difficulty, opts = {}) {
  const h = makeMatch({ mode: 'solo', seed: 7, fake: true, difficulty, ...opts }).start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  ps.funds = 200;
  return { h, ps };
}

/** 一件棋（手上）+ 依次装上 itemIds */
function wearer(h, ps, chessId, itemIds) {
  const p = give(h.m, ps, chessId, 'hand');
  for (const id of itemIds) OK(h.m.handle('p_0', { t: 'g.equip', itemUid: giveItem(h.m, ps, id).uid, targetUid: p.uid }));
  return p;
}

const isMorph = (gd, it) => !!(it && gd.item(it.id) && gd.item(it.id).canGiveBond);
/** 该局实际生效的**槽位**策略：炸惊的 morphEquipSlot 显式当 'plus'，其它模式用房间规则 */
const slotRule = (gd) => (gd.morphEquipSlot === true ? 'plus' : gd.rulesOf('morphPairing'));
const slotsUsed = (gd, items) => morphSlotPolicy(slotRule(gd), (it) => isMorph(gd, it)).slotsUsed(items);

describe('炸惊模拟 · 变形同构体第三格（槽位与配对解耦）', () => {
  test('gamedata：炸惊有第三格但 rulesOf 仍是 official；官方四档两者都不动', () => {
    const zj = prep('ZHAJING');
    assert.equal(zj.h.m.gd.morphEquipSlot, true, '炸惊：第三格（数据事实）');
    assert.equal(zj.h.m.gd.rulesOf('morphPairing'), 'official', '炸惊默认配对仍是官方口径');
    zj.h.m.dispose();

    for (const difficulty of ['NORMAL', 'HARD', 'ABYSS', 'FUNNY']) {
      const plain = prep(difficulty);
      assert.equal(plain.h.m.gd.morphEquipSlot, false, `${difficulty}: 没有第三格`);
      assert.equal(plain.h.m.gd.rulesOf('morphPairing'), 'official', `${difficulty}: 官方装备槽语义`);
      plain.h.m.dispose();
    }

    const coop = makeMatch({ mode: 'coop', difficulty: 'ZHAJING', seed: 7, fake: true }).start();
    coop.toPrep(1);
    assert.equal(coop.m.gd.zhajing, true);
    assert.equal(coop.m.gd.morphEquipSlot, true, '同盟炸惊同样有第三格');
    assert.equal(coop.m.gd.rulesOf('morphPairing'), 'official');
    coop.m.dispose();
  });

  test('炸惊槽位：2 普通 + 1 变形同构体合法，第三件普通替换最左普通件，第二个变形同构体被拒', () => {
    const [a, b, c] = plainItems(3);
    assert.ok(a && b && c, '数据里至少三件可用的普通装备');
    const { h, ps } = prep('ZHAJING');
    const p = wearer(h, ps, ZJ_OP, [a, b]);
    OK(h.m.handle('p_0', { t: 'g.equip', itemUid: giveItem(h.m, ps, MORPH).uid, targetUid: p.uid }));

    assert.deepEqual(p.items.map((it) => it.id), [a, b, MORPH], '变形同构体排在最后，普通件一件都不掉');
    assert.equal(p.items.length, 3);
    assert.equal(slotsUsed(h.m.gd, p.items), 2, '只占 2 格');
    assert.deepEqual(collectViolations(h.m), [], 'invariants 不误报（旧实现会报 carries 3 items）');

    // 再来一件普通装备：替换最左的普通件（a），变形同构体留下
    OK(h.m.handle('p_0', { t: 'g.equip', itemUid: giveItem(h.m, ps, c).uid, targetUid: p.uid }));
    assert.deepEqual(p.items.map((it) => it.id), [b, MORPH, c], '最左普通件 a 被替换，变形同构体不动');
    assert.equal(p.items.length, 3);
    assert.equal(slotsUsed(h.m.gd, p.items), 2);
    assert.deepEqual(collectViolations(h.m), []);

    // 第二个变形同构体：拒绝
    const second = h.m.handle('p_0', { t: 'g.equip', itemUid: giveItem(h.m, ps, MORPH).uid, targetUid: p.uid });
    assert.equal(second.error, ERR.BAD_TARGET);
    assert.equal(second.detail, 'morph already equipped');
    assert.equal(p.items.filter((it) => it.id === MORPH).length, 1, '仍然只有一个变形同构体');
    assert.deepEqual(collectViolations(h.m), []);
    h.m.dispose();
  });

  test('炸惊配对：prep 视图与战斗侧都是官方口径，两件盟约都算成员（plus 口径会只剩一件）', () => {
    const { h, ps } = prep('ZHAJING');
    const p = wearer(h, ps, ZJ_OP, [HAMMER, INDOM, MORPH]);
    const gd = h.m.gd;
    assert.equal(p.items.length, 3, '第三格装得下，两件盟约装都在身上');

    // prep 视图：effectsMeta / views 传的是房间原始 rules（炸惊是 undefined ⇒ 官方配对）
    const prepView = pieceBonds(gd, p, h.m.rules);
    assert.ok(prepView.includes('victoriaShip') && prepView.includes('indomShip'), `prep 两件盟约都算成员（实际 ${prepView}）`);

    // 战斗侧：_morphBattleOpt 走 rulesOf ⇒ 炸惊默认不加 morphPairing 键，战斗的配对也是官方口径
    assert.deepEqual(h.m._morphBattleOpt(), {}, '炸惊默认战斗侧不加 morphPairing（官方配对）');
    const battleView = pieceBonds(gd, p, { morphPairing: gd.rulesOf('morphPairing') });
    assert.deepEqual(battleView, prepView, 'prep 与战斗两侧的盟约集合相同');

    // 反证：若按 'plus' 的配对语义，只会有最左一件（这正是本轮解耦要避免的）
    const plusView = pieceBonds(gd, p, { morphPairing: 'plus' });
    assert.deepEqual(plusView.filter((b) => b === 'victoriaShip' || b === 'indomShip'), ['victoriaShip'], 'plus 只给最左一件');
    assert.notDeepEqual(plusView, prepView, 'plus 与炸惊的官方配对不是一回事');
    h.m.dispose();
  });

  test('内容集规则只管配对语义，不改变槽位的数据事实：写 official 炸惊仍是第三格', () => {
    const official = prep('ZHAJING', { rules: { morphPairing: 'official' } });
    assert.equal(official.h.m.gd.morphEquipSlot, true, '内容集不改变 morphEquipSlot 的数据事实');
    assert.equal(official.h.m.gd.rulesOf('morphPairing'), 'official');
    // 内容集「配对用官方」，槽位仍是第三格 ⇒ 2 普通 + morph 依然合法
    const [a, b] = plainItems(2);
    const p = wearer(official.h, official.ps, ZJ_OP, [a, b, MORPH]);
    assert.equal(p.items.length, 3);
    assert.equal(slotsUsed(official.h.m.gd, p.items), 2);
    assert.deepEqual(collectViolations(official.h.m), []);
    official.h.m.dispose();
  });

  test('内容集声明 plus：配对只给最左一件（炸惊与官方一致），槽位仍是第三格', () => {
    const zj = prep('ZHAJING', { rules: { morphPairing: 'plus' } });
    const gd = zj.h.m.gd;
    assert.equal(gd.rulesOf('morphPairing'), 'plus', '内容集压过官方缺省');
    assert.equal(gd.morphEquipSlot, true, '槽位仍是第三格');
    const p = wearer(zj.h, zj.ps, ZJ_OP, [HAMMER, INDOM, MORPH]);
    assert.equal(p.items.length, 3, '槽位不受配对口径影响');
    assert.equal(slotsUsed(gd, p.items), 2);
    const bonds = pieceBonds(gd, p, zj.h.m.rules);
    assert.deepEqual(bonds.filter((b) => b === 'victoriaShip' || b === 'indomShip'), ['victoriaShip'], 'plus：只给最左一件');
    assert.deepEqual(zj.h.m._morphBattleOpt(), { morphPairing: 'plus' }, '战斗侧同样收到 plus');
    assert.deepEqual(collectViolations(zj.h.m), []);
    zj.h.m.dispose();

    // 官方模式 + 内容集 plus：配对同样只给最左一件，但槽位来自房间规则本身（不是 morphEquipSlot）
    const plain = prep('NORMAL', { rules: { morphPairing: 'plus' } });
    const pp = wearer(plain.h, plain.ps, 'chess_char_1_01_a', [HAMMER, INDOM, MORPH]);
    assert.equal(slotRule(plain.h.m.gd), 'plus', '官方模式的槽位来自房间规则本身');
    assert.equal(pp.items.length, 3, 'plus 也不占格（这是房间规则原有的语义）');
    assert.equal(plain.h.m.gd.morphEquipSlot, false, '官方模式没有第三格的数据字段');
    plain.h.m.dispose();
  });

  test('官方模式仍然只有 2 格：第三件（含变形同构体）替换最左件', () => {
    const [a, b] = plainItems(3);
    const { h, ps } = prep('NORMAL');
    const p = wearer(h, ps, 'chess_char_1_01_a', [a, b, MORPH]);
    assert.equal(p.items.length, 2, '官方：变形同构体占一个普通格');
    assert.deepEqual(p.items.map((it) => it.id), [b, MORPH], '最左件 a 被替换，新来的变形同构体占下这一格');
    assert.equal(slotsUsed(h.m.gd, p.items), 2);
    assert.deepEqual(collectViolations(h.m), [], '官方口径不变，不误报');
    h.m.dispose();
  });

  test('bot 的装备容量与 g.equip 同口径（slotFree 也把 morphEquipSlot 当槽位）', () => {
    const [a, b, c] = plainItems(3);
    const zj = prep('ZHAJING');
    const p = wearer(zj.h, zj.ps, ZJ_OP, [a, b]);
    const gd = zj.h.m.gd;
    assert.equal(slotFree(zj.h.m, zj.ps, p, gd.item(c)), false, '普通格已满');
    assert.equal(slotFree(zj.h.m, zj.ps, p, gd.item(MORPH)), true, '变形同构体塞得下（第三格）');
    OK(zj.h.m.handle('p_0', { t: 'g.equip', itemUid: giveItem(zj.h.m, zj.ps, MORPH).uid, targetUid: p.uid }));
    assert.equal(slotFree(zj.h.m, zj.ps, p, gd.item(MORPH)), false, '第二个变形同构体不行');
    zj.h.m.dispose();

    const plain = prep('NORMAL');
    const pp = wearer(plain.h, plain.ps, 'chess_char_1_01_a', [a]);
    const pgd = plain.h.m.gd;
    assert.equal(slotFree(plain.h.m, plain.ps, pp, pgd.item(b)), true, '官方：还有一格');
    OK(plain.h.m.handle('p_0', { t: 'g.equip', itemUid: giveItem(plain.h.m, plain.ps, b).uid, targetUid: pp.uid }));
    assert.equal(slotFree(plain.h.m, plain.ps, pp, pgd.item(c)), false, '官方：两格已满');
    assert.equal(slotFree(plain.h.m, plain.ps, pp, pgd.item(MORPH)), false, '官方：变形同构体同样占格');
    plain.h.m.dispose();
  });

  test('转职装备不止变形同构体：谜の假面 / “S.E.E.S”袖章 也占第三格、单件即算盟约', () => {
    const MASK = 'chess_item_mujica_mask_a';
    const ARM = 'chess_item_sees_armband_a';
    const [a, b] = plainItems(2);
    for (const [item, bond] of [[MASK, 'mujicaShip'], [ARM, 'seesShip']]) {
      const { h, ps } = prep('ZHAJING');
      const gd = h.m.gd;
      const p = wearer(h, ps, ZJ_OP, [a, b, item]);
      assert.deepEqual(p.items.map((it) => it.id), [a, b, item], `${item}: 第三格，两件普通件都不掉`);
      assert.equal(slotsUsed(gd, p.items), 2);
      // 单件（只有这件转职装备）也算该盟约的成员：组合表 zj.equipCombo，与战斗侧 support.unitBonds 同一张表
      const solo = wearer(h, ps, ZJ_OP, [item]);
      assert.ok(pieceBonds(gd, solo, h.m.rules).includes(bond), `${item} 单件 ⇒ ${bond}`);
      assert.deepEqual(collectViolations(h.m), []);
      // 第二件 canGiveBond（换另一件）被拒：独立第三格只有一格
      const other = item === MASK ? ARM : MASK;
      const again = h.m.handle('p_0', { t: 'g.equip', itemUid: giveItem(h.m, ps, other).uid, targetUid: p.uid });
      assert.equal(again.error, ERR.BAD_TARGET);
      assert.equal(again.detail, 'morph already equipped');
      h.m.dispose();
    }
  });
});
