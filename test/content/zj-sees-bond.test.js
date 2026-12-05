// 炸惊模拟 ·【S.E.E.S】(seesShip) 的战斗侧 —— `test/content/zj-sees-bond.test.js`.
//
// 业主报的局内问题「局内所有 S.E.E.S 干员不生效」的真因：这条盟约在模拟侧**一行都没有**。
//   * data/bonds.json 的 seesShip 带着 `bb.base_atk` / `atk_per_stack` / `base_attack_speed` /
//     `attack_speed_per_stack`（spec：攻击力 = (10 + 0.25x)/100 ⇒ 0.10 + 0.0025x；攻速 = 10 + 0.2x），
//     成员全是 chess_zj_*（虎狼丸 / 由加莉 / 埃癸斯 / 结城理），可是 `server/sim/content/bonds/addon/zjbonds.js`
//     当时只装了 岁 / 企鹅物流 / 医师 三条 —— `grep -r seesShip server/sim` 只命中 makoto 那条 5 人档。
//   * handoff/ZHAJING-COVERAGE.md 第 82 行把这条写在「未开始」。
// 现在 zjbonds.js 装上它：门是「这场战斗有没有炸惊视图」（`battle.zj`），数值全部读 bb，层数变时重算。
//
// 数值一律来自数据（不写死）：期望值用 bonds.json 的 bb 与**战斗里的实际层数**现算，改动数据时断言跟着走。
// （虎狼丸自己的卫戍「部署时使自身已激活盟约+3」会在 t=0 加 3 层，所以层数从战斗里读，不假设 0。）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeBattle, enemyRec } from '../helpers/battleHarness.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const BONDS = JSON.parse(readFileSync(join(ROOT, 'data/bonds.json'), 'utf8'));
const BB = BONDS.seesShip.bb;
const ZJ = 'mode_single_zhajing';
/** 一个没有 DEF / RES 的靶子（只为让战斗跑起来，不参与断言）。 */
const BAG = 'zj_bag';
const bag = () => enemyRec({ key: BAG, hp: 1e6, def: 0, res: 0, atk: 0, speed: 0.001 });

/** 打一场：`seesShip` 已激活（4 名成员）；`modeId` 默认炸惊。 */
function field({ modeId = ZJ } = {}) {
  const h = makeBattle({
    modeId,
    units: [{ chessId: 'chess_zj_60_2_a', row: 10, col: 5 }],
    defs: { enemies: { [BAG]: bag() } },
    enemies: [{ key: BAG, time: 0, pos: [10, 6] }],
    bonds: { seesShip: { count: 4, active: true, tier: 1, layers: 0 } },
    seed: 7,
  });
  const u = h.unit('chess_zj_60_2_a');
  assert.ok(u, 'chess_zj_60_2_a fielded');
  h.run(0.05);
  const layers = () => h.b.getPlayer('p1').bonds.seesShip.layers || 0;
  return { h, u, layers, buff: () => u.findBuff('bond:seesShip') };
}

// =====================================================================================================================
// <每叠加200层>【S.E.E.S】成员持续类技能的持续时间-1s（最多减到1s）
//
// 期望值**全部从数据文案现读**（不是把 200 / 1 / 1 抄进测试）：`data/bonds.json` 的 `seesShip.zj.desc` 第 4 行就是
// 这条效果，代码里的常量（zjbonds.js 的 SEES_DUR_LAYER / SEES_DUR_SEC / SEES_DUR_FLOOR）必须与它逐字相符 ——
// 改文案或改常量任一边，下面三条都会红。
// 埃癸斯（chess_zj_60_3_a）的 S1「启动狂宴模式」是这条盟约里唯一的有限时长技能（时长在 data/chess.json 里）。
// =====================================================================================================================
const AIGIS = 'chess_zj_60_3_a';
const AIGIS_DUR = JSON.parse(readFileSync(join(ROOT, 'data/chess.json'), 'utf8'))[AIGIS].skill.duration;
/** 从官方文案里读出这条效果的三个数字（「每叠加{N}层 … -{S}s … 最多减到{F}s」）。 */
function durClause() {
  const text = BONDS.seesShip.zj.desc;
  const m = /每叠加(\d+)层>【S\.E\.E\.S】成员持续类技能的持续时间-(\d+)s（最多减到(\d+)s）/.exec(text);
  assert.ok(m, `seesShip.zj.desc 里有「每叠加…层 持续类技能 -…s（最多减到…s）」那一行：\n${text}`);
  return { layers: Number(m[1]), sec: Number(m[2]), floor: Number(m[3]) };
}
/** 带层数（可带召唤器）摆一名成员：返回开技后的 skill（`base` = 开技前的原时长）。 */
function castAs({ chessId = AIGIS, layers = 0, evoker = false, extra = [], modeId = ZJ } = {}) {
  const units = [{ chessId, row: 10, col: 5, ...(evoker ? { items: ['chess_item_sees_evoker_a'] } : {}) }, ...extra];
  const h = makeBattle({
    modeId,
    units,
    defs: { enemies: { [BAG]: bag() } },
    enemies: [{ key: BAG, time: 0, pos: [10, 6] }],
    bonds: { seesShip: { count: 4, active: true, tier: 1, layers } },
    seed: 7,
  });
  h.run(0.05);
  const u = h.unit(chessId);
  assert.ok(u, `${chessId} fielded`);
  const base = u.skill.duration;   // 开技前 = kit / 数据的原时长（缩短发生在 skillStart）
  // 直接开技（S1 的触发规则是 SEARCH，要范围里有飞行单位；这里只测「开技那一刻的窗口」）
  if (!u.skill.active) {
    u.skill.sp = u.skill.spCost;
    u.skill.charges = 1;
    assert.ok(u.skill.activate('test'), `${chessId} 的技能开出来了`);
  }
  return { h, u, skill: u.skill, base };
}

test('S.E.E.S <每叠加200层>：持续类技能的持续时间 -1s/200 层（数字取自官方文案）', () => {
  const c = durClause();
  for (const k of [1, 2, 3]) {
    const { h, skill } = castAs({ layers: c.layers * k });
    const want = Math.max(c.floor, AIGIS_DUR - c.sec * k);
    assert.equal(skill.kind, 'duration', '埃癸斯 S1 是有限时长的持续类技能');
    assert.equal(skill.duration, want, `${c.layers * k} 层 ⇒ 时长 ${AIGIS_DUR} − ${c.sec * k} = ${want}`);
    assert.equal(skill.timeLeft, want, 'timeLeft 与 duration 同步（技力条 timeLeft/duration 才是 1）');
    h.run(0.1);
  }
});

test('S.E.E.S <每叠加200层>：不到阈值（199 层）一点不减，到达 200 层才减', () => {
  const c = durClause();
  const below = castAs({ layers: c.layers - 1 });
  assert.equal(below.skill.duration, AIGIS_DUR, `${c.layers - 1} 层：原时长 ${AIGIS_DUR}`);
  below.h.run(0.1);
  const at = castAs({ layers: c.layers });
  assert.equal(at.skill.duration, AIGIS_DUR - c.sec, `${c.layers} 层：减 1 档`);
  at.h.run(0.1);
});

test('S.E.E.S <每叠加200层>：层数是开技那一拍现读的，且重复开技不会越减越多（基线取改动前的时长）', () => {
  const c = durClause();
  const want = AIGIS_DUR - c.sec;
  // ① 局内涨到阈值（0 → 200 层）后的下一次开技就减
  const h = makeBattle({
    modeId: ZJ,
    units: [{ chessId: AIGIS, row: 10, col: 5 }],
    defs: { enemies: { [BAG]: bag() } },
    enemies: [{ key: BAG, time: 0, pos: [10, 6] }],
    bonds: { seesShip: { count: 4, active: true, tier: 1, layers: 0 } },
    seed: 7,
  });
  h.run(0.05);
  const u = h.unit(AIGIS);
  assert.equal(u.skill.duration, AIGIS_DUR, '0 层：原时长');
  assert.equal(h.b.addLayers('p1', 'seesShip', c.layers, 'test'), c.layers, '局内 +200 层');
  h.run(0.1);
  u.skill.sp = u.skill.spCost;
  u.skill.charges = 1;
  assert.ok(u.skill.activate('test'));
  assert.equal(u.skill.duration, want, `局内到 ${c.layers} 层后开技 ⇒ ${want}s`);
  // ② 等这一拍结束，再开一次：仍是 want（SkillRuntime 跨多次开技复用，基线必须记在改动之前）
  h.run(want + 0.5);
  u.skill.sp = u.skill.spCost;
  u.skill.charges = 1;
  assert.ok(u.skill.activate('test'), '第二次开技');
  assert.equal(u.skill.duration, want, '第二次开技还是同一个窗口，不会变成 18s');
  h.run(0.1);
});

test('S.E.E.S <每叠加200层>：接到引擎的真实字段 —— 技能真的提前结束（timeLeft 走完即 end）', () => {
  const c = durClause();
  const { h, u, skill } = castAs({ layers: c.layers });
  const want = AIGIS_DUR - c.sec;
  assert.equal(skill.duration, want);
  const t0 = h.b.time;
  h.run(want + 0.5);
  const end = h.hooksOf('skillEnd').find((e) => e.unit === u && e.reason === 'duration');
  assert.ok(end, '技能以 duration 结束（不是被打断 / 撤退）');
  assert.ok(Math.abs(end.t - (t0 + want)) <= 0.2, `结束时刻 ≈ 开技 + ${want}s（实际 +${(end.t - t0).toFixed(2)}s），不是原来的 ${AIGIS_DUR}s`);
  assert.equal(u.findBuff(`skill:${u.id}`), null, '技能自己的 mod buff 随之撤掉');
});

test('S.E.E.S <每叠加200层>：最多减到 1s（文案的「最多减到1s」），不会减成 0 或负数', () => {
  const c = durClause();
  const { h, skill } = castAs({ layers: c.layers * Math.ceil(AIGIS_DUR / c.sec) + c.layers });
  assert.equal(skill.duration, c.floor, `层数足够多 ⇒ 夹在文案的下限 ${c.floor}s`);
  assert.ok(skill.timeLeft <= c.floor && skill.timeLeft >= 0, `timeLeft 也在 ${c.floor}s 以内（${skill.timeLeft}）`);
  h.run(0.1);
});

test('S.E.E.S <每叠加200层>：人格面具召唤器让装备者这条效果也 ×2（「盟约效果翻倍」）', () => {
  const c = durClause();
  const { h, skill } = castAs({ layers: c.layers, evoker: true });
  assert.equal(skill.duration, AIGIS_DUR - c.sec * 2, `${c.layers} 层 + 召唤器 ⇒ 减 2s`);
  h.run(0.1);
});

test('S.E.E.S <每叠加200层>：非成员、非炸惊都不减', () => {
  const c = durClause();
  const mixed = castAs({ layers: c.layers * 2, extra: [{ chessId: 'chess_zj_01_a', row: 9, col: 6 }] });
  assert.equal(mixed.skill.duration, AIGIS_DUR - c.sec * 2, `同场成员照减（${AIGIS_DUR - c.sec * 2}）`);
  const other = mixed.h.unit('chess_zj_01_a');
  const otherBase = other.skill.duration;   // 开技前
  if (!other.skill.active) { other.skill.sp = other.skill.spCost; other.skill.charges = 1; assert.ok(other.skill.activate('test')); }
  assert.equal(other.skill.kind, 'duration', '能天使的技能也是有限时长（对照组有效）');
  assert.equal(other.skill.duration, otherBase, '非成员按 kit / 数据的原时长');
  mixed.h.run(0.1);
  const plain = castAs({ layers: c.layers * 2, modeId: 'mode_multi_normal' });
  assert.equal(plain.skill.duration, AIGIS_DUR, '非炸惊：一点不减');
  plain.h.run(0.1);
});

test('S.E.E.S：sees_milestone / sees_milestone_per 是「每叠加100层」那条的触发计数，不是 200 层这条的数值', () => {
  // 证据链（全部来自 data/bonds.json 与官方 effectDesc）：
  //   ① `effectDescParams[3]` = { base: 'sees_milestone', perStack: 'sees_milestone_per', divisor: 100 }；
  //   ② `effectDesc` 里 {3} 只出现在「<每叠加100层>…技力需求-1（已触发 {3:0} 次）」这一行；
  //   ③ 按 (0 + 1×L)/100 算出来正好是 100 层那条的触发次数 —— 与 200 层/持续时间毫无关系。
  const p = (BONDS.seesShip.effectDescParams || []).find((x) => x && x.index === 3);
  assert.ok(p, 'effectDescParams 里有 {3}');
  assert.equal(p.base, 'sees_milestone');
  assert.equal(p.perStack, 'sees_milestone_per');
  assert.equal(p.divisor, 100, 'divisor 100 ⇒ 每 100 层一次');
  assert.equal(BB.sees_milestone, 0, '初始触发 0 次');
  assert.equal(BB.sees_milestone_per, 1, '每 100 层 +1 次');
  const line = BONDS.seesShip.effectDesc.split('\n').find((s) => s.includes('{3:'));
  assert.ok(line && line.includes('每叠加100层') && line.includes('技力需求-1'), `{3} 只属于 100 层那条：${line}`);
  // 数据里根本没有与「持续时间」有关的 bb 键（这条的 200 / 1 / 1 只在文案里）
  assert.deepEqual(
    Object.keys(BB).filter((k) => /dur|layer|milestone/i.test(k) && k !== 'sees_milestone' && k !== 'sees_milestone_per'),
    [],
    'bb 里没有持续时间的键（所以 zjbonds.js 的 SEES_DUR_* 是常量 + 文案比对，不是读 bb）',
  );
});


test('S.E.E.S: a member gets ATK +(base_atk + atk_per_stack×layers) and ASPD +(base_attack_speed + attack_speed_per_stack×layers)', () => {
  const { u, layers, buff } = field();
  const b = buff();
  assert.ok(b, 'bond:seesShip installed on the member');
  const L = layers();
  assert.equal(b.mods.atkPct, BB.base_atk + BB.atk_per_stack * L, `ATK 直接乘算 = bb.base_atk + per×L (L=${L})`);
  assert.equal(b.mods.aspd, BB.base_attack_speed + BB.attack_speed_per_stack * L, `ASPD 平值 = bb.base_attack_speed + per×L (L=${L})`);
  assert.ok(u.s.aspd > 0, 'attack speed applied to the unit');
});

test('S.E.E.S: the passive follows the layers gained inside the battle (+100 layers ⇒ ATK/ASPD grow by bb\'s per-stack values ×100)', () => {
  const { h, u, layers, buff } = field();
  const L0 = layers();
  const before = u.s.atk;
  assert.equal(h.b.addLayers('p1', 'seesShip', 100, 'test'), 100, '100 layers recorded');
  h.run(0.1); // the refresh runs on the tick after the gain (core.js's own onLayers idiom)
  const L = layers();
  assert.equal(L, L0 + 100, 'layers read back');
  assert.equal(buff().mods.atkPct, BB.base_atk + BB.atk_per_stack * L, 'ATK% follows the layers');
  assert.equal(buff().mods.aspd, BB.base_attack_speed + BB.attack_speed_per_stack * L, 'ASPD follows the layers');
  assert.ok(u.s.atk > before, `ATK grew with the layers (${before} → ${u.s.atk})`);
});

test('S.E.E.S: no 炸惊 view ⇒ nothing is installed (every other mode is untouched)', () => {
  const { u } = field({ modeId: 'mode_multi_normal' });
  assert.equal(u.findBuff('bond:seesShip'), null, 'no bond:seesShip outside 炸惊模拟');
});
