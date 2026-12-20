import { modeTable } from '../helpers/modeTable.js';
// 炸惊模拟 · 舰船类盟约的 `zj` 覆盖块落地（`test/content/zj-fix-ships.test.js`）。
//
// 背景：`data/modes/zhajing/bonds.json` 的 11 条盟约带 `zj` 覆盖块（shared/zjBonds.js 在炸惊下把 `zj.bb` 合并进基础记录），但
// `grep -r <key> server/ shared/` 对下面这些键**零命中** —— 数据写了、模拟侧没人读。本文件逐条钉住「谁在读」：
//
//   swiftShip  zj_sp_per_layer                                   addon/battle.js      swiftShip skillEnd
//   steadShip  zj_hp_to_atk_ratio / _char_cnt / zj_block_every / _add   addon/battle.js  applyPassives(stead)
//   raidShip   zj_sp_refund / _per_stack / zj_raid_char_cnt / zj_aspd_every  addon/battle.js  raidPoll / applyPassives
//   visiShip   visi_hits / visi_hits_per                          addon/meta.js        visiHitCount → settleCoins
//   egirShip   zj_devour_cur_atk / zj_devour_knockout / zj_hp_to_atk_ratio / _tier   core.js devour / installEgir
//   siracusa   zj_hide_atk_pct / _per_stack                       core.js             installSiracusa
//   kazimierz  atk_when_born_per_stack / double_deploy             core.js             installKazimierz
//   laterano   zj_damage_up / _per_stack                           core.js             installLaterano
//   kjerag     [storm].damage_value / _per_stack                   core.js             installKjerag
//   sargon     max_buff_stack_cnt / base_atk                       core.js             installSargon
//
// 期望值**全部从数据现算**（`zjBb(id)` = 基础 `bb` 叠 `zj.bb`，与 shared/zjBonds.js 同一套合并顺序），不把数字抄进测试：
// 改 data 时断言跟着走。每个用例同时跑一次**非炸惊**（`mode_multi_normal`）的那一半，钉住「官方局零变化」。
// 战斗侧随机只走 `battle.rng()`：迅捷的概率在 100% 那一档恒中，其余用例不掷骰。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';
import { registerMeta } from '../../server/sim/content/bonds/addon/meta.js';
import { zjBondRecord } from '../../shared/zjBonds.js';

const BONDS = modeTable('zhajing', 'bonds');

/** 炸惊模式 id（`Battle.zj` 非 null 的唯一来源，Battle.js zjViewFor）。 */
const ZJ = 'mode_single_zhajing';
/** 官方四档里的一个（非炸惊）：新键在这些模式下不存在，所以下面每条都要在这一模式里零变化。 */
const OFFICIAL = 'mode_multi_normal';

/** 炸惊视图下这条盟约的数值袋：基础 `bb` 叠 `zj.bb`（与 shared/zjBonds.js 的合并顺序逐位相同）。 */
function zjBb(id) {
  const rec = zjBondRecord(BONDS[id], BONDS[id].zj);
  return { ...(rec.bb || {}), ...((rec.bbStr) || {}) };
}

const BAG = 'zj_bag';
/** 一个不还手的靶子（只为把战斗跑起来；血量够大，不吃击倒判定）。 */
const bag = (hp = 1e6) => enemyRec({ key: BAG, hp, def: 0, res: 0, atk: 0, speed: 0.001 });
const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/** 一条合成的干员记录（不依赖 data/modes/zhajing/chess.json，测试改数据不会连带红）。 */
function op(id, bonds, stats = {}, extra = {}) {
  return chessRec({ id, bonds, stats: { maxHp: 2000, atk: 500, def: 0, ...stats }, ...extra });
}

// =====================================================================================================================
// swiftShip · zj_sp_per_layer
// =====================================================================================================================

const SW = zjBb('swiftShip');
/** p(L) = base_prob + prob_per_stack·L ≥ 1 的层数（数据 0.2 / 0.0035 ⇒ 229；与 `swiftShip.zj.spec` 的「L≥229」相同）。 */
const SW_FULL = Math.ceil((1 - SW.base_prob) / SW.prob_per_stack);

/** 摆一名迅捷成员，开一次技能让它自然结束；`gainSp` 的请求值被记下来（SP 会被 spCost 夹住，读不到真实请求量）。 */
function swiftCast({ layers, modeId = ZJ }) {
  const rec = op('zj_swift_a', ['swiftShip'], {}, {
    skill: { skillType: 'MANUAL', durationType: 'DURATION', duration: 0.2, spType: 'INCREASE_WITH_TIME', spCost: 10, initSp: 0 },
  });
  const h = makeBattle({
    modeId,
    units: [{ chessId: 'zj_swift_a', row: 10, col: 5 }],
    defs: { chess: { zj_swift_a: rec }, enemies: { [BAG]: bag() } },
    enemies: [{ key: BAG, time: 0, pos: [10, 7] }],
    bonds: { swiftShip: { count: 1, active: true, tier: 1, layers } },
    seed: 5,
  });
  const u = h.unit('zj_swift_a');
  assert.ok(u, '迅捷成员上场');
  const calls = [];
  const orig = u.skill.gainSp.bind(u.skill);
  u.skill.gainSp = (n, src) => { calls.push({ n, src }); return orig(n, src); };
  h.run(0.05);
  u.skill.sp = u.skill.spCost;
  u.skill.charges = 1;
  assert.ok(u.skill.activate('test'), '技能开出来了');
  h.run(0.6);
  return { h, u, bondCalls: calls.filter((c) => c.src === 'bond').map((c) => c.n) };
}

/**
 * 一次技能结束时【迅捷】该发的技力请求，按调用顺序：
 *   ① 成员自己那行「立刻回复 normal_sp 点技力」（炸惊下再叠每层 zj_sp_per_layer 的补差）
 *   ② 40 层档「所有干员…额外回复 power_sp 点技力」（`lv ≥ power_bond_stack_cnt`）
 */
function swiftExpected(layers) {
  const per = SW.zj_sp_per_layer;
  const extra = per * Math.max(0, layers - SW_FULL);
  const out = [SW.normal_sp + extra];
  if (layers >= SW.power_bond_stack_cnt) out.push(SW.power_sp);
  return out;
}

test('swiftShip · zj_sp_per_layer：概率封顶后每层 +0.1 技力（层数从数据现算，官方 0 层不加）', () => {
  const per = SW.zj_sp_per_layer;
  assert.ok(per > 0, 'swiftShip.zj.bb.zj_sp_per_layer 存在');
  // ① 差一层到 100%：不加
  const below = swiftCast({ layers: SW_FULL - 1 });
  assert.deepEqual(below.bondCalls, swiftExpected(SW_FULL - 1), `${SW_FULL - 1} 层：只有基础 ${SW.normal_sp} 点`);
  // ② 刚好 100%：仍然不加（「达到 100% 后，每**额外**叠加 1 层」）
  const at = swiftCast({ layers: SW_FULL });
  assert.deepEqual(at.bondCalls, swiftExpected(SW_FULL), `${SW_FULL} 层：只到 100%，extra = 0`);
  // ③ 多 20 层：+0.1 × 20 = +2
  const over = swiftCast({ layers: SW_FULL + 20 });
  assert.deepEqual(over.bondCalls, swiftExpected(SW_FULL + 20), `${SW_FULL + 20} 层：${SW.normal_sp} + ${per}×20`);
  // ④ 官方局：同样的层数也一分不加（没有 zj 覆盖块 ⇒ 键不存在）
  const off = swiftCast({ layers: SW_FULL + 20, modeId: OFFICIAL });
  assert.deepEqual(off.bondCalls, [SW.normal_sp, SW.power_sp], '官方局：没有 zj_sp_per_layer，逐位不变');
});

// =====================================================================================================================
// steadShip · zj_hp_to_atk_ratio / zj_hp_to_atk_char_cnt / zj_block_every / zj_block_add
// =====================================================================================================================

const ST = zjBb('steadShip');
const STEAD_N = 5;

function steadField({ count = STEAD_N, tier = 3, layers = 0, modeId = ZJ } = {}) {
  const ids = [];
  const units = [];
  for (let i = 0; i < count; i++) {
    const id = `zj_stead_${i}`;
    ids.push(id);
    units.push({ chessId: id, row: 10, col: 3 + i });
  }
  const chess = {};
  for (const id of ids) chess[id] = op(id, ['steadShip']);
  const h = makeBattle({
    modeId,
    units,
    defs: { chess },
    bonds: { steadShip: { count, active: true, tier, layers } },
    seed: 3,
  });
  h.run(0.05);
  return { h, members: ids.map((id) => h.unit(id)) };
}

test('steadShip · zj_hp_to_atk_ratio/_char_cnt：5 名档成员获得「生命值 20%」的攻击力（最终加算）', () => {
  const ratio = ST.zj_hp_to_atk_ratio, need = ST.zj_hp_to_atk_char_cnt, layers = 40;
  assert.ok(ratio > 0 && need > 0, '两个键都存在');
  const { members } = steadField({ layers });
  const hpPct = ST.base_max_hp + ST.max_hp_per_stack * layers;
  for (const u of members) {
    const maxHp = 2000 * (1 + hpPct);
    // 最终加算（atkFinal）：不吃攻击力百分比 ⇒ atk = 基础 + ratio×maxHp
    assert.ok(close(u.s.atk, 500 + ratio * maxHp, 1e-6), `${u.defId}: ${u.s.atk} = 500 + ${ratio}×${maxHp}`);
    assert.ok(u.findBuff('bond:steadShip:zj:hp-atk'), `${u.defId}: 5 名档的最终加算 buff 挂上了`);
  }
  // 只有 3 名（tier 2）：这一档给的是「伤害平分 + 反伤」，不给生命转攻击
  const short = steadField({ count: 3, tier: 2, layers });
  for (const u of short.members) {
    assert.equal(u.findBuff('bond:steadShip:zj:hp-atk'), null, `${u.defId}: 3 名档没有生命转攻击`);
    assert.ok(close(u.s.atk, 500, 1e-9), '攻击力仍是基础值');
  }
  // 官方局：同一份层数、同样 5 名，一样没有
  const off = steadField({ layers, modeId: OFFICIAL });
  for (const u of off.members) {
    assert.equal(u.findBuff('bond:steadShip:zj:hp-atk'), null, '官方局：没有 zj 键');
    assert.ok(close(u.s.atk, 500, 1e-9), '官方局攻击力不变');
  }
});

test('steadShip · zj_block_every/_add：每 30 层【坚守】成员阻挡数 +1', () => {
  const every = ST.zj_block_every, add = ST.zj_block_add, layers = 65;
  assert.ok(every > 0 && add !== 0, '两个键都存在');
  const { members } = steadField({ layers });
  const steps = Math.floor(layers / every) * add;
  for (const u of members) {
    assert.equal(u.s.blockCnt, 2 + steps, `${layers} 层 ⇒ 2 + ${steps} = ${2 + steps}（基础 2）`);
  }
  const below = steadField({ layers: every - 1 });
  for (const u of below.members) assert.equal(u.s.blockCnt, 2, `不到 ${every} 层：阻挡数不变`);
  const off = steadField({ layers, modeId: OFFICIAL });
  for (const u of off.members) assert.equal(u.s.blockCnt, 2, '官方局：没有 zj_block_every');
});

// =====================================================================================================================
// raidShip · zj_aspd_every / zj_raid_char_cnt / zj_sp_refund / _per_stack
// =====================================================================================================================

const RD = zjBb('raidShip');

test('raidShip · zj_aspd_every：攻速里程碑改为「每 power_bond_stack_cnt 层各叠一次」，且只给【突袭】成员', () => {
  const step = Math.max(1, Math.floor(RD.power_bond_stack_cnt * RD.zj_aspd_every));
  const layers = step * 2 + 3;   // 两档
  const n = Math.floor(layers / step);
  assert.ok(RD.zj_aspd_every > 0 && n >= 2, '数据足以叠两档');
  const mk = (modeId) => {
    const chess = { zj_raid_a: op('zj_raid_a', ['raidShip']), zj_other_a: op('zj_other_a', []) };
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_raid_a', row: 11, col: 5 }, { chessId: 'zj_other_a', row: 11, col: 7 }],
      defs: { chess },
      bonds: { raidShip: { count: 3, active: true, tier: 2, layers } },
      seed: 9,
    });
    h.run(0.05);
    return h;
  };
  const zj = mk(ZJ);
  assert.equal(zj.unit('zj_raid_a').s.aspd, 100 + RD.power_attack_speed * n, `${layers} 层 ⇒ +${RD.power_attack_speed * n} 攻速`);
  assert.equal(zj.unit('zj_other_a').s.aspd, 100, '非【突袭】干员不吃这条');
  const off = mk(OFFICIAL);
  assert.equal(off.unit('zj_raid_a').s.aspd, 100 + RD.power_attack_speed, '官方局：仍只有「达到一次」那一档');
});

test('raidShip · zj_raid_char_cnt / zj_sp_refund / _per_stack：3 名档再部署后返还 10+0.1×层数 点技力', () => {
  const need = RD.zj_raid_char_cnt, base = RD.zj_sp_refund, per = RD.zj_sp_refund_per_stack, layers = 40;
  assert.ok(need > 0 && base > 0 && per > 0, '三个键都存在');
  const want = base + per * layers;
  const mk = (modeId) => {
    const rec = op('zj_raid_b', ['raidShip'], { blockCnt: 0 }, {
      rangeGrid: [[0, 0], [0, 1], [0, 2]],
      skill: { skillType: 'MANUAL', durationType: 'NONE', spType: 'INCREASE_WITH_TIME', spCost: 100, initSp: 0 },
    });
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_raid_b', row: 10, col: 5 }],
      defs: { chess: { zj_raid_b: rec }, enemies: { [BAG]: bag() } },
      enemies: [{ key: BAG, time: 0, pos: [9, 6] }],
      bonds: { raidShip: { count: need, active: true, tier: 2, layers } },
      seed: 9,
    });
    const u = h.unit('zj_raid_b');
    const calls = [];
    const orig = u.skill.gainSp.bind(u.skill);
    u.skill.gainSp = (n, src) => { calls.push({ n, src }); return orig(n, src); };
    return { h, u, calls };
  };
  // 10 秒不攻击 → 突袭瞬移（`no_attack_duration`），落地后按这条把技力还回去
  const zj = mk(ZJ);
  zj.h.run(11);
  const jumped = zj.h.hooksOf('deploy').filter((c) => c.unit === zj.u && c.t > 9.9);
  assert.ok(jumped.length >= 1, '成员在 10 秒闲置后瞬移了一次');
  const refunds = zj.calls.filter((c) => c.src === 'bond' && c.n === want);
  assert.ok(refunds.length >= 1, `落地返还 ${want} 点技力（收到 ${JSON.stringify(zj.calls.filter((c) => c.src === 'bond'))}）`);
  // 官方局：同一个动作不返还（没有 zj_sp_refund）
  const off = mk(OFFICIAL);
  off.h.run(11);
  assert.equal(off.h.hooksOf('deploy').filter((c) => c.unit === off.u && c.t > 9.9).length, 1, '官方局也瞬移');
  assert.deepEqual(off.calls.filter((c) => c.src === 'bond'), [], '官方局：没有返还');
});

// =====================================================================================================================
// visiShip · visi_hits / visi_hits_per（prep 侧：兑付次数与弹窗「已触发 N 次」同源）
// =====================================================================================================================

/** 一个够用的 prep ctx：只实现 settleCoins / latchVisiDiscount 读到的那些面。 */
function prepCtx(data, { layers, counters = new Map(), funds = [] } = {}) {
  return {
    data,
    round: 1,
    phase: 'PREP',
    bondActive: () => true,
    layers: () => layers,
    counter: (k) => counters.get(k) ?? 0,
    setCounter: (k, v) => { counters.set(k, v); },
    addFunds: (n) => { funds.push(n); },
    addPendingFunds: (n) => { funds.push(n); },
    toast: () => {},
    chessRecord: () => null,
    modifyPrice: () => {},
    _funds: funds,
  };
}

test('visiShip · visi_hits/_per_stack：兑付次数与弹窗「已触发 N 次」同一个式子（divisor 从 effectDescParams 现读）', () => {
  const handler = { bond: null };
  registerMeta({
    global: () => {},
    bond: (id, h) => { if (id === 'visiShip') handler.bond = h; },
    get: () => null,
  });
  assert.ok(handler.bond && typeof handler.bond.onPrepStart === 'function', '远见的 handler 拿到了');
  const zjRec = zjBondRecord(BONDS.visiShip, BONDS.visiShip.zj);
  const bb = zjRec.bb;
  const per = bb.visi_hits_per;
  assert.ok(per > 0, 'visiShip.zj.bb.visi_hits_per 存在');
  const div = zjRec.effectDescParams.find((x) => x && x.perStack === 'visi_hits_per').divisor;
  const count = zjRec.buffs.find((b) => b.key === 'bond_layer_gain_coin').bb.count;
  const layers = 45;
  // ① 真实数据（divisor 10, per 1）：floor((0 + 1×45)/10) = 4 次 ⇒ 8 资金
  const ctx1 = prepCtx({ bonds: { visiShip: zjRec } }, { layers });
  handler.bond.onPrepStart(ctx1);
  assert.deepEqual(ctx1._funds, [Math.floor((bb.visi_hits + per * layers) / div) * count], '按 visi_hits 那条式子兑付');
  // ② 把 divisor 改成 5：同一个层数兑付翻倍 —— 证明服务端确实在读 visi_hits / visi_hits_per / divisor 这组数
  const alt = { ...zjRec, effectDescParams: zjRec.effectDescParams.map((x) => ({ ...x, divisor: 5 })) };
  const ctx2 = prepCtx({ bonds: { visiShip: alt } }, { layers });
  handler.bond.onPrepStart(ctx2);
  assert.deepEqual(ctx2._funds, [Math.floor((bb.visi_hits + per * layers) / 5) * count], 'divisor 一变，兑付次数跟着变');
  // ③ 官方记录（没有 visi_hits 两个键）：仍按 bond_layer_gain_coin 的 layer 算 —— floor(45/10)=4 次，与本轮改动前一致
  const ctx3 = prepCtx({ bonds: { visiShip: zjBondRecord(BONDS.visiShip, null) } }, { layers });
  handler.bond.onPrepStart(ctx3);
  assert.deepEqual(ctx3._funds, [Math.floor(layers / 10) * count], '官方局：走 layer 口径');
});

// =====================================================================================================================
// egirShip · zj_hp_to_atk_ratio / zj_hp_to_atk_tier / zj_devour_cur_atk / zj_devour_knockout
// =====================================================================================================================

const EG = zjBb('egirShip');

test('egirShip · zj_hp_to_atk_ratio/_tier：6 名档成员获得「生命值 30%」的攻击力（最终加算）', () => {
  const ratio = EG.zj_hp_to_atk_ratio, tier = EG.zj_hp_to_atk_tier, layers = 40;
  const hpPct = EG.base_max_hp + EG.max_hp_per_stack * layers;
  const maxHp = 2000 * (1 + hpPct);
  const mk = (modeId, tierIdx) => {
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_egir_a', row: 10, col: 5 }],
      defs: { chess: { zj_egir_a: op('zj_egir_a', ['egirShip']) } },
      bonds: { egirShip: { count: tierIdx >= tier ? 6 : 3, active: true, tier: tierIdx, layers } },
      seed: 11,
    });
    h.run(0.05);
    return h.unit('zj_egir_a');
  };
  const six = mk(ZJ, tier);
  assert.ok(close(six.s.atk, 500 + ratio * maxHp, 1e-6), `6 名档：${six.s.atk} = 500 + ${ratio}×${maxHp}`);
  assert.ok(six.findBuff('bond:egir:hp-atk'), 'buff 挂上了');
  const three = mk(ZJ, Math.max(1, tier - 1));
  assert.equal(three.findBuff('bond:egir:hp-atk'), null, '不到 6 名档：不给');
  assert.ok(close(three.s.atk, 500, 1e-9), '攻击力仍是基础值');
  const off = mk(OFFICIAL, tier);
  assert.equal(off.findBuff('bond:egir:hp-atk'), null, '官方局：没有 zj_hp_to_atk_ratio');
});

/** 吞噬：`zj_food_a` 站在 `zj_egir_b` 身前（默认朝向 RIGHT ⇒ 身前一格是右边）；食物攻击力 +100%（基础 500 / 当前 1000）。 */
function devourField({ modeId = ZJ } = {}) {
  const marker = op('zj_egir_b', ['egirShip']);
  const food = op('zj_food_a', ['egirShip'], { maxHp: 100000 });
  /** 食物吃到的吞噬流失（`bond:egir:devour` 那笔物理流失的金额）。 */
  const loss = [];
  const h = makeBattle({
    modeId,
    units: [{ chessId: 'zj_egir_b', row: 10, col: 5 }, { chessId: 'zj_food_a', row: 10, col: 6 }],
    defs: { chess: { zj_egir_b: marker, zj_food_a: food } },
    // 「当前攻击力」与「基础攻击力」必须不同：给食物一份 +100% 攻击力
    setup: (b) => {
      const f = b.allyUnits.find((u) => u.defId === 'zj_food_a');
      if (f) b.addBuff(f, { key: 'zjtest:atk', mods: { atkPct: 1 }, persist: true, allowDead: true });
      b.on('damaged', (c) => {
        if (!c.target || c.target.defId !== 'zj_food_a') return;
        if (!Array.isArray(c.dmg?.tags) || !c.dmg.tags.includes('bond:egir:devour')) return;
        loss.push(c.amount);
      });
    },
    bonds: { egirShip: { count: 3, active: true, tier: 1, layers: 0 } },
    seed: 13,
  });
  return { h, marker: h.unit('zj_egir_b'), food: h.unit('zj_food_a'), loss };
}

test('egirShip · zj_devour_cur_atk：吞噬继承被吞者的【当前攻击力】而不是基础面板', () => {
  const zj = devourField({ modeId: ZJ });
  zj.h.run(0.05);
  assert.ok(close(zj.food.s.atk, 1000, 1e-6), `食物当前攻击力 = 500×2 = ${zj.food.s.atk}`);
  assert.ok(close(zj.marker.s.atk, 500 + 1000, 1e-6), `吞噬拿到当前值 ⇒ ${zj.marker.s.atk} = 500 + 1000`);
  const off = devourField({ modeId: OFFICIAL });
  off.h.run(0.05);
  assert.ok(close(off.marker.s.atk, 500 + 500, 1e-6), `官方局仍拿基础值 ⇒ ${off.marker.s.atk} = 500 + 500`);
});

test('egirShip · zj_devour_knockout：没被吞死的【阿戈尔】视为被击倒并再部署', () => {
  const zj = devourField({ modeId: ZJ });
  zj.h.run(0.05);
  // 初始部署的 `deploy` 带 `initial: true`：这里只数「又部署了一次」的那种
  const again = (h, u) => h.hooksOf('deploy').filter((c) => c.unit === u && !c.initial);
  assert.equal(zj.food.alive, true, '食物还站着');
  assert.equal(again(zj.h, zj.food).length, 1, '「视为被击倒且再部署」⇒ 初始部署之后又部署了一次');
  assert.equal(zj.food.removeReason, 'killed', '走的是击倒那条路（death 钩子 / 不屈 / 复活名额都按击倒算）');
  assert.ok(zj.food.hp > 0, '再部署后是满血站着的（吞噬的流失被这一次再部署复原）');
  // 官方局：伤害 5000 打不死，也没有这条 ⇒ 一动不动
  const off = devourField({ modeId: OFFICIAL });
  off.h.run(0.05);
  assert.equal(off.food.alive, true);
  assert.equal(again(off.h, off.food).length, 0, '官方局没有再部署');
  const offAmount = BONDS.egirShip.bb.damage_value;   // 官方记录的 damage_value（不是 zj 覆盖块里的 32500）
  assert.deepEqual(off.loss, [offAmount], `官方局：只吃 ${offAmount} 点吞噬流失`);
  assert.deepEqual(zj.loss, [EG.damage_value], `炸惊：吞噬伤害换成 zj 块的 ${EG.damage_value}`);
});

// =====================================================================================================================
// siracusaShip · zj_hide_atk_pct / zj_hide_atk_per_stack
// =====================================================================================================================

const SIRA = zjBb('siracusaShip');

test('siracusaShip · zj_hide_atk_pct/_per_stack：6 名档隐匿中攻击力 +（50% + 0.1%×层数）', () => {
  const pct = SIRA.zj_hide_atk_pct, per = SIRA.zj_hide_atk_per_stack, layers = 40;
  const mk = (modeId, count) => {
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_sira_a', row: 10, col: 5 }],
      defs: { chess: { zj_sira_a: op('zj_sira_a', ['siracusaShip']) } },
      bonds: { siracusaShip: { count, active: true, tier: count >= SIRA.power_bond_char_cnt ? 2 : 1, layers } },
      seed: 17,
    });
    h.run(0.6);
    return h.unit('zj_sira_a');
  };
  const six = mk(ZJ, SIRA.power_bond_char_cnt);
  assert.equal(six.s.flags.stealth, true, '6 名档部署即隐匿');
  const want = 500 * (1 + pct + per * layers);
  assert.ok(close(six.s.atk, want, 1e-6), `隐匿中攻击力 ${six.s.atk} = 500×(1 + ${pct} + ${per}×${layers})`);
  assert.ok(six.findBuff('bond:siracusa:hide-atk'), '隐匿中挂着这条 buff');
  const three = mk(ZJ, SIRA.power_bond_char_cnt - 3);
  assert.ok(!three.s.flags.stealth, '不到 6 名档：连隐匿都没有，自然也没有攻击力加成');
  assert.ok(close(three.s.atk, 500, 1e-9), '不到 6 名档：隐匿也没有攻击力加成');
  const off = mk(OFFICIAL, SIRA.power_bond_char_cnt);
  assert.ok(close(off.s.atk, 500, 1e-9), '官方局：没有 zj_hide_atk_pct');
});

// =====================================================================================================================
// kazimierzShip · atk_when_born_per_stack / double_deploy
// =====================================================================================================================

const KAZ = zjBb('kazimierzShip');

test('kazimierzShip · atk_when_born_per_stack：每次部署的加成随层数涨（初始部署算一次）', () => {
  const per = KAZ.atk_when_born_per_stack, layers = 100;
  assert.ok(per > 0, 'kazimierzShip.zj.bb.atk_when_born_per_stack 存在');
  const mk = (modeId) => {
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_kaz_a', row: 10, col: 5 }],
      defs: { chess: { zj_kaz_a: op('zj_kaz_a', ['kazimierzShip']) } },
      bonds: { kazimierzShip: { count: 3, active: true, tier: 1, layers } },
      seed: 19,
    });
    h.run(0.05);
    return h.unit('zj_kaz_a');
  };
  const zj = mk(ZJ);
  const each = KAZ.atk_when_born + per * layers;
  const cap = KAZ.base_max_atk_when_born + KAZ.max_atk_when_born_per_stack * layers;
  assert.ok(close(zj.s.atk, 500 * (1 + Math.min(cap, each)), 1e-6), `一次部署 ⇒ +${Math.min(cap, each)}`);
  const off = mk(OFFICIAL);
  assert.ok(close(off.s.atk, 500 * (1 + KAZ.atk_when_born), 1e-9), '官方局：仍是不随层数变的 atk_when_born');
});

test('kazimierzShip · double_deploy：6 名档每次部署计 2 次（上限仍咬住）', () => {
  const layers = 100;
  const mk = (modeId, count, tier) => {
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_kaz_b', row: 10, col: 5 }],
      defs: { chess: { zj_kaz_b: op('zj_kaz_b', ['kazimierzShip']) } },
      bonds: { kazimierzShip: { count, active: true, tier, layers } },
      seed: 19,
    });
    h.run(0.05);
    return h.unit('zj_kaz_b');
  };
  const cap = KAZ.base_max_atk_when_born + KAZ.max_atk_when_born_per_stack * layers;
  const eachZj = KAZ.atk_when_born + KAZ.atk_when_born_per_stack * layers;
  const six = mk(ZJ, 6, 2);
  assert.equal(KAZ.double_deploy > 0, true, 'double_deploy 存在');
  assert.ok(close(six.s.atk, 500 * (1 + Math.min(cap, 2 * eachZj)), 1e-6), '6 名档：一次部署计 2 次');
  const three = mk(ZJ, 3, 1);
  assert.ok(close(three.s.atk, 500 * (1 + Math.min(cap, eachZj)), 1e-6), '不到 6 名档：仍计 1 次');
});

// =====================================================================================================================
// lateranoShip · zj_damage_up / zj_damage_up_per_stack
// =====================================================================================================================

const LAT = zjBb('lateranoShip');

test('lateranoShip · zj_damage_up/_per_stack：成员对敌人的伤害 ×(1 + 60% + 0.2%×层数)，任何档都生效', () => {
  const up = LAT.zj_damage_up, per = LAT.zj_damage_up_per_stack, layers = 40;
  assert.ok(up > 0 && per > 0, '两个键都存在');
  const mk = (modeId) => {
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_lat_a', row: 10, col: 5 }],
      defs: { chess: { zj_lat_a: op('zj_lat_a', ['lateranoShip']) } },
      bonds: { lateranoShip: { count: 1, active: true, tier: 1, layers } },
      seed: 23,
    });
    h.run(0.05);
    return h.unit('zj_lat_a');
  };
  const zj = mk(ZJ);
  assert.ok(close(zj.s.dmgDealtMul, 1 + up + per * layers, 1e-9), `伤害乘区 ${zj.s.dmgDealtMul}`);
  const off = mk(OFFICIAL);
  assert.equal(off.findBuff('bond:laterano:zj-dmg'), null, '官方局：没有这条 buff');
  assert.ok(close(off.s.dmgDealtMul, 1, 1e-9), '官方局伤害乘区 1');
});

// =====================================================================================================================
// kjeragShip · bond_eff_kjerag[storm].damage_value / _per_stack
// =====================================================================================================================

const KJ = zjBb('kjeragShip');

/** 只有一名拉不了伤害的成员：靶子的掉血只可能来自寒风。 */
function kjeragField({ modeId = ZJ, layers = 40 } = {}) {
  const rec = op('zj_kj_a', ['kjeragShip'], { atk: 0 }, { skill: null });
  const h = makeBattle({
    modeId,
    units: [{ chessId: 'zj_kj_a', row: 10, col: 5 }],
    defs: { chess: { zj_kj_a: rec }, enemies: { [BAG]: bag() } },
    enemies: [{ key: BAG, time: 0, pos: [10, 8] }],
    bonds: { kjeragShip: { count: KJ.power_bond_char_cnt, active: true, tier: 2, layers } },
    seed: 29,
  });
  h.run(0.05);   // 敌人是 Battle.start 里才生成的（t=0 的那一拍）
  // 生成时会被套上 `enemy_` 前缀（simdata 的敌人定义键），所以按「场上的敌人」取，不按 spawn key
  const e = h.enemies()[0];
  assert.ok(e, '靶子上场');
  return { h, e };
}

test('kjeragShip · 【storm】damage_value/_per_stack：每一阵寒风造成 2000+50×层数 真实伤害', () => {
  const base = KJ['bond_eff_kjerag[storm].damage_value'];
  const per = KJ['bond_eff_kjerag[storm].damage_value_per_stack'];
  const interval = KJ['bond_eff_kjerag[storm].interval'];
  const layers = 40;
  assert.ok(base > 0 && per > 0, '两个键都存在');
  const zj = kjeragField({ layers });
  const before = zj.e.hp;
  zj.h.run(interval + 1);
  const want = base + per * layers;
  assert.ok(close(before - zj.e.hp, want, 1e-6), `一阵风掉 ${before - zj.e.hp} 血（期望 ${want}）`);
  // 官方局：风照样吹（寒冷），但一分血都不掉
  const off = kjeragField({ modeId: OFFICIAL, layers });
  const hp0 = off.e.hp;
  off.h.run(interval + 1);
  assert.equal(hp0 - off.e.hp, 0, '官方局：寒风不带伤害');
});

// =====================================================================================================================
// sargonShip · max_buff_stack_cnt / base_atk
// =====================================================================================================================

const SA = zjBb('sargonShip');

test('sargonShip · max_buff_stack_cnt/base_atk：叠层不再封顶 25（娜仁图亚共享档一并放开）', () => {
  const cap = SA.max_buff_stack_cnt, perAtk = SA.base_atk;
  const baseCap = BONDS.sargonShip.bb.max_buff_stack_cnt;
  assert.ok(cap > baseCap && perAtk > 0, `zj 去上限：${baseCap} → ${cap}，base_atk = ${perAtk}`);
  const starts = 30;   // 超过官方的 25 层上限
  const mk = (modeId) => {
    const h = makeBattle({
      modeId,
      units: [{ chessId: 'zj_sa_a', row: 10, col: 5 }],
      defs: { chess: { zj_sa_a: op('zj_sa_a', ['sargonShip']) } },
      bonds: { sargonShip: { count: SA.power_bond_char_cnt, active: true, tier: 2, layers: 0 } },
      seed: 31,
    });
    h.run(0.05);
    return { h, u: h.unit('zj_sa_a') };
  };
  /** 开一次技（只走 skillStart 这一拍：盟约在那一刻叠层，不需要真的跑技能时长）。 */
  const startSkill = (h, u) => { h.b.emit('skillStart', { unit: u, skill: u.skill }); };
  const zj = mk(ZJ);
  for (let i = 0; i < starts; i++) startSkill(zj.h, zj.u);
  const stacks = zj.u.buffs.filter((b) => b.key === 'bond:sargon').length;
  assert.equal(stacks, starts, `炸惊：${starts} 次开技 = ${starts} 层（上限 ${cap}）`);
  assert.ok(close(zj.u.s.atk, 500 * (1 + perAtk * starts), 1e-6), `每层 +${perAtk} 攻击力 ⇒ ${zj.u.s.atk}`);
  const off = mk(OFFICIAL);
  for (let i = 0; i < starts; i++) startSkill(off.h, off.u);
  assert.equal(off.u.buffs.filter((b) => b.key === 'bond:sargon').length, baseCap, `官方局：仍封顶 ${baseCap} 层`);
});

// =====================================================================================================================
// 官方局零变化的总闸：新键在这四档里一个都不存在
// =====================================================================================================================

test('官方局 · 所有新键都不存在 ⇒ 一条新数值都读不到（num() 全 0）', () => {
  for (const id of ['swiftShip', 'steadShip', 'raidShip', 'visiShip', 'egirShip', 'siracusaShip', 'kazimierzShip',
    'lateranoShip', 'kjeragShip', 'sargonShip']) {
    const official = zjBondRecord(BONDS[id], null);
    const merged = zjBondRecord(BONDS[id], BONDS[id].zj).bb;
    for (const k of Object.keys(BONDS[id].zj.bb || {})) {
      if (!(k in (BONDS[id].bb || {}))) {
        assert.equal(official.bb?.[k], undefined, `${id}.${k} 不该出现在官方视图里`);
        assert.notEqual(merged?.[k], undefined, `${id}.${k} 在炸惊视图里必须合并进来`);
      }
    }
  }
});
