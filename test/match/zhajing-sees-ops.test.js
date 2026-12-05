// test/match/zhajing-sees-ops.test.js — 业主 2026-11-01「局内所有 S.E.E.S 干员不生效」的服务端验收。
//
// 这条报的是**局内**，所以本文件不再用 test/helpers/battleHarness.js 直接摆棋子，而是走真实的 Match：
//   makeMatch(ZHAJING, 真实 Battle) → 用抽卡的真实路径 `applyCard` 发下「总攻击」「三月五日」两张惊变卡
//   → 四人（虎狼丸 / 埃癸斯 / 岳羽由加莉 / 结城理）到手 → 摆上场 → `_normalBattle` 建真战斗 → 在模拟里读她们的
//   kit / 技能 spec / S.E.E.S 盟约数值。
//
// 为什么必须这样钉（每一个环节都曾是「静默降级」的样子，界面上看不出错）：
//   ① 卡只发得出**精锐**形态（`_b`），本仓的 kit 词表按 baseId 查 —— 只要基础/精锐任一形态的 kit 掉了，
//      四人上场就退回 generic kit（技能条、天赋、替身全没了），而服务器一条日志都不打；
//   ② 她们的共享机制只有【S.E.E.S】这一条盟约：`server/sim/content/bonds/addon/zjbonds.js` 原来只装了
//      岁 / 企鹅物流 / 医师 三条，S.E.E.S 的 `bond:seesShip` 一行都没有 ⇒ 四人各自的白值加成整条缺失，
//      看起来就是「干员不生效」（kit 本身却是好的，所以 test/content/zj-ops.test.js 一直绿）；
//   ③ 盟约的两处倍率/里程碑在数据里（bonds.json 的 `zj.bb` + items.json 的召唤器 desc），漏一处就是静默少一截。
//
// 数值一律从 data/*.json 现算（不写死）：期望值 = bb 的公式 × 战斗里的实际层数，改动数据时断言跟着走。
// 只读：不起 ws、不写文件、不依赖 Math.random / 真实时钟（harness 的虚拟调度器）。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeMatch, give, legalTileFor } from './harness.js';
import { applyCard } from '../../server/match/choices.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const BONDS = JSON.parse(readFileSync(join(ROOT, 'data/bonds.json'), 'utf8'));
const CHESS = JSON.parse(readFileSync(join(ROOT, 'data/chess.json'), 'utf8'));
/** S.E.E.S 的数值袋（data/bonds.json 的 `zj.bb`；炸惊视图把它合并进记录）。 */
const BB = BONDS.seesShip.zj.bb;
/** 四人（本体）；惊变卡发的是精锐 `_b`。 */
const BASE = ['chess_zj_60_2_a', 'chess_zj_60_3_a', 'chess_zj_60_4_a', 'chess_zj_60_5_a'];
const ELITE = ['chess_zj_60_2_b', 'chess_zj_60_3_b', 'chess_zj_60_4_b', 'chess_zj_60_5_b'];
/** 两张发 S.E.E.S 成员的卡（jibian.js 的 ON_PICK）。 */
const CARDS = ['jibian_zonggongji', 'jibian_sanyuewuri'];
/** 召唤器：装备者的【S.E.E.S】盟约效果翻倍（data/items.json）。 */
const EVOKER = 'chess_item_sees_evoker_a';

/** 走完 INFO_CHECK → 惊变/策略草稿，停在第一个 PREP。 */
function drive(h, until, maxSteps = 200000) {
  const m = h.m;
  for (let i = 0; i < maxSteps; i++) {
    if (until()) return true;
    for (const ps of m.players.values()) {
      if (ps.isBot || ps.left) continue;
      if (m.phase === 'INFO_CHECK' && !ps.infoReady) m.handle(ps.playerId, { t: 'g.infoReady' });
      if (m.phase === 'BAND_DRAFT' && m.draftTurn() === ps.playerId) m.handle(ps.playerId, { t: 'g.band', bandId: 'band_bldsk' });
      if (m.phase === 'SP_DRAFT' && m.spTurn() === ps.playerId) {
        const idx = m.sp.cards.map((c) => c.idx).find((k) => m.sp.taken[k] == null);
        if (idx != null) m.handle(ps.playerId, { t: 'g.choice', idx });
      }
    }
    if (until()) return true;
    if (!h.sched.runNext()) return until();
  }
  return until();
}

/** 一场停在 PREP 的真实炸惊局（真实 BattleClass、真实 data/*.json）。 */
function zjMatch(seed = 7) {
  const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', seed });
  h.start();
  assert.ok(drive(h, () => h.m.phase === 'PREP'), `没有走到 PREP（停在 ${h.m.phase} R${h.m.round}）`);
  assert.equal(h.m.modeId, 'mode_single_zhajing');
  return h;
}

/** 一张惊变卡（applyCard 的形状：`{ kind: 'jibian', id }`，pool 里有它的名字/品质）。 */
function jibianCard(gd, id) {
  const c = gd.jibian().pool.find((x) => (x.effectId || x.id) === id);
  assert.ok(c, `${id} 在惊变池里`);
  return { kind: 'jibian', id, effectId: id, name: c.name, desc: c.desc, family: 'jibian', rarity: c.rarity, idx: 0, team: false };
}

/** 抽卡路径把四人的精锐形态发到手上，再全体摆上作战区。 */
function fieldSees(h, { extra = [] } = {}) {
  const m = h.m;
  const ps = h.ps('p_0');
  for (const id of CARDS) applyCard(m, ps, jibianCard(m.gd, id));
  for (const id of ELITE) assert.ok(ps.hand.some((p) => p && p.id === id), `${id} 到了手上`);
  for (const id of [...ELITE, ...extra]) {
    const tile = legalTileFor(m, ps, id);
    assert.ok(tile, `${id} 有合法格子`);
    give(m, ps, id, 'board', tile);
  }
  ps.recompute();
  return ps;
}

/** 建这场战斗并跑两拍（让 kit / 盟约的 install 与首帧结算都落下来）。 */
function fight(h, ps) {
  const m = h.m;
  const battle = m._normalBattle(ps);
  for (let i = 0; i < 3; i++) battle.step();
  const layers = () => {
    const st = battle.getPlayer(ps.playerId).bonds;
    return (st && st.seesShip && st.seesShip.layers) || 0;
  };
  return { battle, layers };
}

const byId = (battle, id) => battle.allyUnits.find((u) => u.defId === id) || null;

describe('炸惊模拟 · 局内 S.E.E.S 四人真的生效（业主 2026-11-01）', () => {
  test('① 总攻击 / 三月五日 把四人（精锐）发到手上，并记下两张卡的 ref', () => {
    const h = zjMatch();
    const ps = fieldSees(h);
    const hand = ps.hand.map((p) => p && p.id).filter(Boolean).sort();
    const chessInHand = hand.filter((id) => id.startsWith('chess_zj_60_'));
    assert.deepEqual(chessInHand, [...ELITE].sort(), '手上正是四人的精锐形态（精锐优先，data 里有 `_b`）');
    // 首次获得三名成员同时发下三件赠礼（bonds/addon/meta.js 的 SEES_GIFTS；见 ⑦）
    assert.deepEqual(
      hand.filter((id) => id.startsWith('chess_item_sees_')).sort(),
      ['chess_item_sees_armband_a', 'chess_item_sees_evoker_a', 'chess_item_sees_uniform_a'],
      '虎狼丸 / 由加莉 / 埃癸斯 的「首次获得」赠礼各一件',
    );
    for (const id of CARDS) {
      assert.equal(ps.effects.filter((e) => e && e.key === `jibian:${id}`).length, 1, `effects 里有 jibian:${id}`);
    }
    assert.deepEqual([...ps.board.values()].map((p) => p.id).sort(), [...ELITE].sort(), '四人都摆上了作战区');
    h.dispose?.();
  });

  test('② 上场后跑的是炸惊 kit：技能 spec 来自 kit、精锐模组解析出来、没有退回 generic', () => {
    const h = zjMatch();
    const ps = fieldSees(h);
    const { battle } = fight(h, ps);
    for (let i = 0; i < ELITE.length; i++) {
      const rec = CHESS[ELITE[i]];
      const u = byId(battle, ELITE[i]);
      assert.ok(u, `${ELITE[i]} 在战斗里`);
      assert.ok(u.kit && !u.kit.generic, `${ELITE[i]}: 不是 generic kit`);
      assert.ok((u.kit.talents || []).length >= 1, `${ELITE[i]}: 带天赋（${(u.kit.talents || []).length}）`);
      // 技能：有技能的三位必须有 kit 的 spec；虎狼丸（1★，无技能）只带天赋
      if (rec.skills.length) {
        assert.equal(u.kit.skillSource, 'skills', `${ELITE[i]}: 技能 spec 来自 kit.skills`);
        assert.equal(u.def.loadout.skillIndex, rec.skill.index, `${ELITE[i]}: 用记录的默认技能`);
        assert.equal(u.skill.spec, u.kit.skills[rec.skill.skillId] ?? u.kit.skill, `${ELITE[i]}: 选中的就是该技能`);
      } else {
        assert.equal(u.skill && u.skill.noSkill !== undefined ? true : false, true, `${ELITE[i]}: 无技能棋子照常建出来`);
      }
      // 精锐模组：记录上有 module 的必须解析到 loadout.moduleId（base_atk 那条盟约不读它，但四人靠它吃模组数值）
      if (rec.module) assert.equal(u.def.loadout.moduleId, rec.module.id, `${ELITE[i]}: 精锐模组解析`);
    }
    h.dispose?.();
  });

  test('③ 四人都吃到【S.E.E.S】被动：atk% / aspd 正好等于 bb 的公式 × 实际层数', () => {
    const h = zjMatch();
    const ps = fieldSees(h);
    const { battle, layers } = fight(h, ps);
    const L = layers();
    const wantAtk = BB.base_atk + BB.atk_per_stack * L;
    const wantAspd = BB.base_attack_speed + BB.attack_speed_per_stack * L;
    for (const id of ELITE) {
      const u = byId(battle, id);
      const b = u.findBuff('bond:seesShip');
      assert.ok(b, `${id}: 装了 bond:seesShip（这条缺失就是业主说的「不生效」）`);
      assert.equal(b.mods.atkPct, wantAtk, `${id}: ATK% = base_atk + atk_per_stack×L（L=${L}）`);
      assert.equal(b.mods.aspd, wantAspd, `${id}: ASPD = base_attack_speed + attack_speed_per_stack×L（L=${L}）`);
      assert.ok(u.s.atk > u.base.atk, `${id}: 攻击力真的被抬起来了（${u.base.atk} → ${u.s.atk}）`);
    }
    // 非成员不在名单里（袖章才把它算进来）——四个人之外一个都不该有
    const withBuff = battle.allyUnits.filter((u) => u.findBuff('bond:seesShip')).map((u) => u.defId).sort();
    assert.deepEqual(withBuff, [...ELITE].sort(), '只有四名成员吃到这条盟约');
    h.dispose?.();
  });

  test('④ 人格面具召唤器：装备者的【S.E.E.S】盟约效果整体 ×2（数据里就是「翻倍」）', () => {
    const h = zjMatch();
    const ps = fieldSees(h);
    const piece = [...ps.board.values()].find((p) => p.id === 'chess_zj_60_4_b');
    piece.items = [...(piece.items || []), ps.newPiece('item', EVOKER)];
    ps.recompute();
    const { battle, layers } = fight(h, ps);
    const L = layers();
    const wantAtk = (BB.base_atk + BB.atk_per_stack * L) * 2;
    const wantAspd = (BB.base_attack_speed + BB.attack_speed_per_stack * L) * 2;
    const holder = byId(battle, 'chess_zj_60_4_b');
    const b = holder.findBuff('bond:seesShip');
    assert.ok(b, '装备者仍在名单里');
    assert.equal(b.mods.atkPct, wantAtk, 'ATK% 翻倍');
    assert.equal(b.mods.aspd, wantAspd, 'ASPD 翻倍');
    // 其他人不受影响
    const other = byId(battle, 'chess_zj_60_3_b').findBuff('bond:seesShip');
    assert.equal(other.mods.atkPct, BB.base_atk + BB.atk_per_stack * L, '没戴召唤器的成员拿的是原值');
    h.dispose?.();
  });

  test('⑤ 每叠加 100 层：四人的技力需求 -1，且永远至少留 1 点（技力条不会整条消失）', () => {
    const h = zjMatch();
    const ps = fieldSees(h);
    const { battle, layers } = fight(h, ps);
    const before = layers();
    const costs0 = new Map(ELITE.map((id) => [id, byId(battle, id).skill.spCost]));
    assert.equal(battle.addLayers(ps.playerId, 'seesShip', 100, 'test'), 100, '真的加了 100 层');
    for (let i = 0; i < 3; i++) battle.step(); // 层数变化后的下一拍重算
    assert.equal(layers(), before + 100, '层数读回来');
    for (const id of ELITE) {
      const u = byId(battle, id);
      const b = u.findBuff('bond:seesShip');
      const base = u.skill.baseSpCost;
      if (!(base > 0)) continue; // 虎狼丸没有技能 ⇒ 没有技力需求可减（buff 上的 spCostFlat 对它无意义）
      assert.equal(b.mods.spCostFlat, -1, `${id}: 每 100 层 -1`);
      assert.equal(u.skill.spCost, costs0.get(id) - 1, `${id}: 技力需求真的 -1（${costs0.get(id)} → ${u.skill.spCost}）`);
      assert.ok(u.skill.spCost >= 1, `${id}: 至少留 1 点（${u.skill.spCost}）`);
    }
    h.dispose?.();
  });

  test('⑥ 非炸惊局一条都不装：同样的四人摆上去没有 bond:seesShip', () => {
    const h = makeMatch({ mode: 'solo', difficulty: 'NORMAL', seed: 7 });
    h.start();
    assert.ok(drive(h, () => h.m.phase === 'PREP'));
    const ps = h.ps('p_0');
    for (const id of BASE) {
      const tile = legalTileFor(h.m, ps, id);
      if (!tile) continue;
      give(h.m, ps, id, 'board', tile);
    }
    ps.recompute();
    const { battle } = fight(h, ps);
    const stripped = battle.allyUnits.filter((u) => /zj_60_/.test(String(u.defId)));
    assert.ok(stripped.length > 0, '棋子上场了');
    for (const u of stripped) assert.equal(u.findBuff('bond:seesShip'), null, `${u.defId}: 普通难度不装 S.E.E.S`);
    h.dispose?.();
  });

  test('⑦ 「首次获得虎狼丸 / 由加莉 / 埃癸斯」各发一件赠礼，且同一名干员只发一次', () => {
    const GIFT = [
      ['chess_zj_60_2_a', 'chess_item_sees_armband'],
      ['chess_zj_60_4_a', 'chess_item_sees_uniform'],
      ['chess_zj_60_3_a', 'chess_item_sees_evoker'],
    ];
    for (const [chessId, itemPrefix] of GIFT) {
      const h = zjMatch();
      const ps = h.ps('p_0');
      // 走真实的获得路径（acquireChess 才会派发 onGain；harness 的 give 是直接塞进手里）
      ps.acquireChess(chessId, { source: 'test' });
      const held = [...ps.hand, ...ps.temp].filter((p) => p && String(p.id).startsWith(itemPrefix));
      assert.equal(held.length, 1, `${chessId} → ${itemPrefix}_a 到手一件`);
      // 再拿一张同一名干员：不再发第二件
      ps.acquireChess(chessId, { source: 'test' });
      const again = [...ps.hand, ...ps.temp].filter((p) => p && String(p.id).startsWith(itemPrefix));
      assert.equal(again.length, 1, `${chessId} 第二次获得不再重复发（计数器 bondaddon:sees:gift:*）`);
      h.dispose?.();
    }
    // 非 S.E.E.S 的干员不触发任何一件
    const h2 = zjMatch();
    const p2 = h2.ps('p_0');
    p2.acquireChess('chess_zj_01_a', { source: 'test' });
    const anySees = [...p2.hand, ...p2.temp].filter((p) => p && /chess_item_sees_(armband|uniform|evoker)/.test(String(p.id)));
    assert.deepEqual(anySees, [], '别的干员不给 S.E.E.S 的道具');
    h2.dispose?.();
  });

  test('⑦b 精锐（_b）直达与本体×3 合成（_a → _b）两条获得路径都发赠礼，且同一名干员只发一次', () => {
    // ① 精锐直达：惊变卡发的就是 `_b` 形态，acquireChess 派发的 onGain 里 piece.id 是 `_b`（acquire.js:64
    //    的 ev.piece 是 owned —— 合成时是精锐）。所以赠礼表的 chess 列表必须同时列 `_a` 与 `_b`。
    const h = zjMatch();
    const ps = h.ps('p_0');
    assert.ok(!ps.bonds.seesShip?.active, '获得第一人时 S.E.E.S 必然还没激活（阈值 2）—— 赠礼不要求盟约已激活');
    ps.acquireChess('chess_zj_60_3_b', { source: 'test' });
    assert.equal(
      [...ps.hand, ...ps.temp].filter((p) => p && String(p.id).startsWith('chess_item_sees_evoker')).length, 1,
      '埃癸斯「精锐」入手 ⇒ 人格面具召唤器一件',
    );
    // ② 本体三连合成精锐：第三次 acquireChess 的 onGain 带的是 `_b`（_mergeChess 返回的 elite）—— 与本体那条
    //    共用同一个计数器，所以不会因为「换了个 id」再发一次。
    const h2 = zjMatch();
    const p2 = h2.ps('p_0');
    p2.acquireChess('chess_zj_60_2_a', { source: 'test' });
    p2.acquireChess('chess_zj_60_2_a', { source: 'test' });
    const merged = p2.acquireChess('chess_zj_60_2_a', { source: 'test' });
    assert.equal(merged && merged.id, 'chess_zj_60_2_b', '第三次获得合成了精锐');
    assert.ok(p2.stats.merges >= 1, '真的走了一次合成（onGain 拿到的是精锐）');
    assert.equal(
      [...p2.hand, ...p2.temp].filter((p) => p && String(p.id).startsWith('chess_item_sees_armband')).length, 1,
      '合成出的精锐再触发一次 onGain，但袖章仍然只有一件（bondaddon:sees:gift:kormr 闩着）',
    );
    h.dispose?.();
    h2.dispose?.();
  });

  test('⑦c 三件赠礼的 id 都在 data/items.json 里，且是「炸惊专属、不在商店」的赠品', () => {
    const ITEMS = JSON.parse(readFileSync(join(ROOT, 'data/items.json'), 'utf8'));
    for (const [id, bondId, name] of [
      ['chess_item_sees_armband_a', 'seesShip', '“S.E.E.S”袖章'],
      ['chess_item_sees_uniform_a', null, '月光馆学园校服'],
      ['chess_item_sees_evoker_a', null, '人格面具召唤器'],
    ]) {
      const it = ITEMS[id];
      assert.ok(it, `${id} 在 data/items.json 里`);
      assert.equal(it.name, name, `${id} 的名字`);
      assert.equal(it.zjOnly, true, `${id} 是炸惊专属（普通难度不出）`);
      assert.equal(it.giveBondId, bondId, `${id} 的 giveBondId`);
    }
    // 袖章是唯一能把成员数推到 5 的那件（giveBondId 让戴它的人算成员）
    assert.equal(ITEMS.chess_item_sees_armband_a.giveBondId, 'seesShip');
    // 三件都是「首次获得」赠品：不进商店（袖章除外：它是变形同构体槽位的装备，源数据就是这么配的）
    assert.equal(ITEMS.chess_item_sees_uniform_a.shopExcluded, true);
    assert.equal(ITEMS.chess_item_sees_evoker_a.shopExcluded, true);
  });

  test('⑧ 赠礼真的把盟约推到第二档：四人 + 戴袖章者 = 5 名 → tier 2（结城理「S.E.E.S队长」的门槛）', () => {
    const h = zjMatch();
    const ps = h.ps('p_0');
    // 走真实的赠礼路径拿到袖章，再戴到一名非成员身上
    ps.acquireChess('chess_zj_60_2_a', { source: 'test' });
    const armband = [...ps.hand, ...ps.temp].find((p) => p && String(p.id).startsWith('chess_item_sees_armband'));
    assert.ok(armband, '虎狼丸给了袖章');
    for (const id of [...BASE, 'chess_zj_01_a']) {
      const tile = legalTileFor(h.m, ps, id);
      if (tile) give(h.m, ps, id, 'board', tile);
    }
    const wearer = [...ps.board.values()].find((p) => p.id === 'chess_zj_01_a');
    wearer.items = [...(wearer.items || []), armband];
    ps.recompute();
    assert.equal(ps.bonds.seesShip.count, 5, '袖章戴上就算【S.E.E.S】成员（4 + 1）');
    assert.equal(ps.bonds.seesShip.tier, 2, '第二档（thresholds 的 5）真的亮了');
    const { battle } = fight(h, ps);
    const b = byId(battle, 'chess_zj_01_a').findBuff('bond:seesShip');
    assert.ok(b, '戴袖章的那名干员也吃到盟约加成');
    h.dispose?.();
  });

  test('⑨ 她们是**可抽的**：四人都在炸惊卡池（visibleChess）里，池子副本数 > 0，商店按 tier 加权也摇得到', () => {
    const h = zjMatch();
    const ps = h.ps('p_0');
    const pool = h.m.poolFor(ps);
    for (const id of BASE) {
      assert.ok(h.m.gd.visibleChess.includes(id), `${id} 在 visibleChess 里（才可能出现在商店）`);
      assert.ok(h.m.gd.poolCopies(id) > 0, `${id} 的池子副本数 > 0（0 就永远抽不到）`);
      assert.ok(pool.entries.get(id), `${id} 在玩家的池子里`);
      assert.equal(pool.entries.get(id).tier, CHESS[id].tier, `${id} 的 tier 与记录一致`);
    }
    // 真摇 300 次：tier 的档位规则与商店同一套（rollShop），四人各自至少要露一次面
    const seen = new Set();
    for (let i = 0; i < 300; i++) {
      ps.shop.level = 6;
      ps.rollShop();
      for (const s of ps.shop.slots) if (s && s.kind === 'chess') seen.add(s.id);
    }
    for (const id of BASE) assert.ok(seen.has(id), `${id} 在 300 次刷新里出现过（商店真的抽得到）`);
    h.dispose?.();
  });
});
