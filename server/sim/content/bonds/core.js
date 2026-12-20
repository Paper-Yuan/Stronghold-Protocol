// server/sim/content/bonds/core.js — the 8 core bonds (核心盟约, research 02 §3.1–3.8), battle side + prep side.
//
//   炎 yanShip           members ATK +(base_atk + atk_per_stack·L); 6: one “炎佑” (its template ATK / max HP + 30 %
//                        of the 炎 ATK / max HP sums at battle start — PRTS "增加…（最终加算）"); 9: two 炎佑, ATK ×atk,
//                        damage taken ×(1 − damage_resistance)
//   (every bond "+X%" ATK / max HP here is 直接乘算 — S.directMods, additive with the other percentages, PRTS 盟约记录)
//   萨尔贡 sargonShip    member skill start → every member on the field gets an independent stack (ASPD +base_attack_speed
//                        for base_time + time_per_stack·L s, ≤ max_buff_stack_cnt); 6: each stack also ATK +base_atk
//                        (additive, one 直接乘算 buff); 6 + band_narant: instead lends the caster's equipment (tier ≤
//                        filter_item_level) to the 8 surrounding operators (items.js lendItemEffects)
//   维多利亚 victoriaShip members carrying equipment deal ×(base_damage_scale + damage_scale_per_stack·L);
//                        6: ATK +atk_normal_equip per item (+atk_golden_equip more per golden item; 直接乘算);
//                        prep: every `layer` layers → `count` item(s) from `pool` (bond_layer_added_reward_equip)
//   谢拉格 kjeragShip    members deal ×base_damage_scale, vs cold / frozen enemies ×(base_ex_damage_scale +
//                        ex_damage_scale_per_stack·L) instead; 6: cold wind (devices.js kjeragColdWind)
//   拉特兰 lateranoShip  member ammo skills start with floor(ammo × (1 + base_ammo_percent + ammo_percent_per_stack·L));
//                        6: every ammo used by a member → all members ATK +atk_per_consume (≤ max_atk_for_consume)
//   阿戈尔 egirShip      members max HP +(base_max_hp + max_hp_per_stack·L) (直接乘算); battle start devour (see devour():
//                        the marker's gained base ATK is a 最终加算, `atkFinal`, not scaled by its ATK +%);
//                        5: max_free_respawn_cnt free redeploys, one per member on its first knock-out — the devour's
//                        knock-outs, and 联防 members who entered already down, by board position once every devour
//                        is over (egirReviveScan), later ones at once
//   叙拉古 siracusaShip  every member deployment: ASPD +(base + per·L) for (base_duration + per·L) s; 6: 隐匿 for the same
//                        time, and while hidden / end_duration s after, every 普通伤害 hit (siracusaRolls) procs (PRD,
//                        nominal `prob`) base_damage + damage_per_stack·L true damage + fear `fear` s
//   卡西米尔 kazimierzShip every deployment of one of the player's operators (initial ones included): members ATK
//                        +atk_when_born, total ≤ base_max_atk_when_born + max_atk_when_born_per_stack·L; 6: blocking
//                        members pulse damage_atk_scale×ATK true damage + stun around them every damage_interval s,
//                        non-blocking members' NORMAL damage carries source-less true ADDITION damage
//
// Numbers: data/bonds.json buffs (support.buffParams by bbStr.key); 炎佑's 30 % is parsed from the effect text.
// Tiers: a bond's upper tier is reached when count ≥ the blackboard threshold (power_bond_char_cnt / ex_bond_char_cnt)
// or the bond's tier index says so. Members = support.isMember (own bonds, 变形同构体, 调和 enjoying core bonds).
// Live layers: effects that read L at a moment (stack duration, ammo, deploy buffs, proc damage, cold multiplier) read
// the live value; standing buffs (炎 ATK, 维多利亚, 阿戈尔 HP, 卡西米尔 cap) are refreshed one tick after a `bondLayersChanged` notification.
// Two players in one field: everything is per player (own members, own deployments); the 谢拉格 wind and 炎佑 act on
// every enemy of the field (debuffs on shared enemies help both, research 06 §8.6).
// Hook priorities: 拉特兰 skillStart −10 (after kits' own ammo changes), 阿戈尔 death 11 (5-tier revive, before 不屈's
// death 10; every `fatal` saver runs before any death hook), bondLayersChanged −100 (after the layer write).
//
// 炸惊（`data/bonds.json` 的 `zj` 覆盖块，shared/zjBonds.js 只在炸惊视图里把它合并进顶层的 `bb` / `env_gbuff_new`）：
// 下面的分支都按「键存在才生效」写，官方 / 湮灭 / 超限读不到这些键 ⇒ `num()` 全 0 ⇒ 不注册 buff、不挂定时器，逐位不变。
//   萨尔贡 `max_buff_stack_cnt`（9999）  叠层上限取 main 与 bb 的较大者 —— 娜仁图亚共享档一并放开
//   谢拉格 `[storm].damage_value/_per_stack`  每阵寒风 2000+50×L 无来源真伤（devices.js 的寒风只收「每层伤害」，故在
//                                      本文件按同一节奏结一次；`time_per_stack = 0` 由数据经 devices.js 生效）
//   拉特兰 `zj_damage_up/_per_stack`      成员对敌人伤害 ×(1+0.6+0.002×L)（不属于 6 人档）
//   阿戈尔 `zj_devour_cur_atk`            吞噬继承【当前攻击力】；`zj_devour_knockout` 没被吞死的【阿戈尔】视为被击倒并
//                                      再部署；`zj_hp_to_atk_ratio/_tier` 6 名档成员 `atkFinal += 0.3×maxHp`
//   叙拉古 `zj_hide_atk_pct/_per_stack`   6 名档隐匿中 / 脱离隐匿 10 s 内攻击力 +（50%+0.1%×L），每 0.25 s 重算
//   卡西米尔 `atk_when_born_per_stack`     每次部署的加成随层数涨；`double_deploy` 6 名档每次部署计 2 次

import * as S from '../support/index.js';
import { spawnYanyou } from '../tokens.js';
import { kjeragColdWind } from '../devices.js';
import * as items from '../items.js';
import { FORCED_EXIT } from '../../constants.js';
import { damageAttackType, isHpLoss } from '../../attack.js';
import { msg } from '../../../../shared/i18n.js';
import { bbCap } from '../../../../shared/plugins/officialBounds.js';
import { textFinite } from '../../../../shared/plugins/textNumber.js';
import * as reg from './regulation.js';

const num = S.num;

/** Injection point for tests (lendItemEffects stub); null ⇒ items.js export. */
export const deps = { lendItemEffects: null };

const BUFF_KEYS = Object.freeze({
  yanShip: 'act1autochess_bond_eff_yan',
  sargonShip: 'act1autochess_bond_eff_sargon',
  victoriaShip: 'act1autochess_bond_eff_victoria',
  kjeragShip: 'act1autochess_bond_eff_kjerag',
  lateranoShip: 'act1autochess_bond_eff_laterano',
  egirShip: 'act1autochess_bond_eff_egir',
  siracusaShip: 'act2autochess_bond_eff_siracusa',
  kazimierzShip: 'act2autochess_bond_eff_kazimierz',
});
const SARGON_SHARE_KEY = 'act2autochess_bond_eff_sargon[share]';
/**
 * 业主 2026-10-31（超限 V2）：萨尔贡「攻击力叠层上限」取消后，用来数攻击力层数的标记 buff 的上限。
 * 9999 与炸惊 `zj` 块对叠层上限用的是同一个数（`data/bonds.json` → `sargonShip.zj.bb.max_buff_stack_cnt`）。
 */
const SARGON_ATK_STACK_CAP = 9999;
const VICTORIA_REWARD_KEY = 'bond_layer_added_reward_equip';
const VICTORIA_COUNTER = 'bond:victoria:hammers';

/** Bond effect blackboard `{ ...bb, ...bbStr }` of a core bond (null when the data record is missing). */
export function bondBb(bondId, key = BUFF_KEYS[bondId]) {
  return S.buffParams(S.bondRecord(bondId), key);
}

/** Has player `pid` reached the tier of `bondId` that needs `cnt` members? (active + count / tier index) */
export function reached(battle, pid, bondId, cnt) {
  const st = S.bondState(battle, pid, bondId);
  if (!st || !st.active) return false;
  const need = num(cnt, 0);
  // On another version's build (S.isVersionData) a threshold the record lacks is a tier that data does not have: not
  // reached. 上半's 炎 has no 9-member tier (no ex_bond_char_cnt); counting it as reached gave 6 炎 the 9-member tier's
  // 2 炎佑. The default data never gets here (every core bond's main buff carries power_bond_char_cnt and 炎's
  // ex_bond_char_cnt is 9); a plugin content set built on it keeps the old rule, reached.
  if (!(need > 0)) return !S.isVersionData();
  if (num(st.count, 0) >= need) return true;
  const th = S.bondRecord(bondId)?.thresholds;
  const idx = Array.isArray(th) ? th.indexOf(need) : -1;
  return idx >= 0 && S.bondTier(battle, pid, bondId) >= idx + 1;
}

/** "总和的30%" → 0.3 (炎佑 stat share, text only). A percent, not a count: finite, not forced to 64. */
export function yanyouShare() {
  const text = String(S.bondRecord('yanShip')?.effectDesc ?? S.bondRecord('yanShip')?.desc ?? '');
  const raw = textFinite(text, /总和的\s*(\d+(?:\.\d+)?)\s*%/, NaN);
  const v = Number(raw) / 100;
  return v > 0 && v <= 10 ? v : 0.3;
}

const PRD = new Map();
/**
 * Pseudo-random-distribution constant C for a nominal probability p: attempt n since the last proc succeeds with
 * min(1, C·n), and the long-run proc rate equals p (3 % → C ≈ 0.00139, research 02 §3.7).
 */
export function prdConstant(p) {
  if (!(p > 0)) return 0;
  if (p >= 1) return 1;
  if (PRD.has(p)) return PRD.get(p);
  const rate = (c) => {
    let exp = 0, notYet = 1;
    const nMax = Math.ceil(1 / c) + 1;
    for (let n = 1; n <= nMax && notYet > 0; n++) {
      const pn = Math.min(1, n * c);
      exp += n * notYet * pn;
      notYet *= 1 - pn;
    }
    return exp > 0 ? 1 / exp : 1;
  };
  let lo = 0, hi = p;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (rate(mid) < p) lo = mid; else hi = mid;
  }
  const c = (lo + hi) / 2;
  PRD.set(p, c);
  return c;
}

// =====================================================================================================================
// per-battle plumbing

/** Shared per-battle state: layer refreshers, one hit / damaged / skillStart dispatch per battle. */
function core(battle) {
  return S.battleStore(battle, 'bonds:core', () => ({
    refreshers: new Map(), // `${pid}|${bondId}` → [fn]
    pending: new Set(),
    hitFns: new Map(),     // source unit → [fn(ctx)]
    dmgFns: new Map(),     // source unit → [fn(ctx)]
    hooked: new Set(),
  }));
}

function onLayers(battle, pid, bondId, fn) {
  const st = core(battle);
  const k = `${pid}|${bondId}`;
  if (!st.refreshers.has(k)) st.refreshers.set(k, []);
  st.refreshers.get(k).push(fn);
  if (st.hooked.has('bondLayersChanged')) return;
  st.hooked.add('bondLayersChanged');
  const refresh = (c) => {
    const key = `${c.playerId}|${c.bondId}`;
    const list = st.refreshers.get(key);
    if (!list || st.pending.has(key)) return;
    st.pending.add(key);
    // Coalesce changes to the same bond before refreshing its standing effects.
    battle.after(0, () => { st.pending.delete(key); for (const f of list) f(); });
  };
  battle.on('bondLayersChanged', refresh, { priority: -100 });
}

function onUnitHit(battle, unit, fn) {
  const st = core(battle);
  if (!st.hitFns.has(unit)) st.hitFns.set(unit, []);
  st.hitFns.get(unit).push(fn);
  if (st.hooked.has('hit')) return;
  st.hooked.add('hit');
  battle.on('hit', (c) => {
    const list = c.source ? st.hitFns.get(c.source) : undefined;
    if (list) for (let i = 0; i < list.length; i++) list[i](c);
  });
}

function onUnitDamaged(battle, unit, fn) {
  const st = core(battle);
  if (!st.dmgFns.has(unit)) st.dmgFns.set(unit, []);
  st.dmgFns.get(unit).push(fn);
  if (st.hooked.has('damaged')) return;
  st.hooked.add('damaged');
  battle.on('damaged', (c) => {
    const list = c.source ? st.dmgFns.get(c.source) : undefined;
    if (list) for (let i = 0; i < list.length; i++) list[i](c);
  });
}

const isEnemyTarget = (t) => !!t && t.side === 'enemy' && t.alive;
const ownTag = (dmg, tag) => !!dmg && Array.isArray(dmg.tags) && dmg.tags.includes(tag);

// =====================================================================================================================
// 炎

function installYan(battle, pid, bb, members) {
  const L = () => S.bondLayers(battle, pid, 'yanShip');
  // 业主 2026-10-19：「炎加个生命区间」—— 超限局额外给生命值（幅度不高）。
  // 基础 +15%，每层 +0.2%（30 层 = +21%）。
  // 业主 2026-10-31（超限 V2）复核：「炎每层 +0.2% 生命值」= 就是这一行，数值不变，只补注释。
  const YAN_HP_BASE = 0.15;
  const YAN_HP_PER_STACK = 0.002;
  const apply = () => {
    const inf = !!(battle.flags && battle.flags.overlimit);
    const mods = S.directMods({
      atk: num(bb.base_atk) + num(bb.atk_per_stack) * L(),
      ...(inf ? { hp: YAN_HP_BASE + YAN_HP_PER_STACK * L() } : {}),
    });
    for (const u of members) S.passiveBuff(battle, u, 'bond:yan', mods);
  };
  apply();
  onLayers(battle, pid, 'yanShip', apply);
  if (!reached(battle, pid, 'yanShip', bb.power_bond_char_cnt)) return;
  const ex = reached(battle, pid, 'yanShip', bb.ex_bond_char_cnt);
  battle.on('battleStart', () => {
    // PRTS: the sums count real 炎 operators only (调和 operators' stats are not collected unless they are 炎 too)
    let atk = 0, hp = 0;
    for (const u of S.playerOps(battle, pid, { fieldOnly: true })) {
      if (!S.unitBonds(u).includes('yanShip')) continue;
      atk += num(u.s.atk, 0);
      hp += num(u.s.maxHp, 0);
    }
    if (!(hp > 0)) return;
    const share = yanyouShare();
    const out = spawnYanyou(battle, pid, {
      atk: atk * share, hp: hp * share, count: ex ? 2 : 1,
      atkMul: ex ? num(bb.atk, 1) : 1,
      dmgTakenMul: ex ? Math.max(0, 1 - num(bb.damage_resistance, 0)) : 1,
    });
    for (const y of out) y.mem.bondYan = true;
  }, { once: true });
}

// =====================================================================================================================
// 萨尔贡

function installSargon(battle, pid, bb, members) {
  const memberSet = new Set(members);
  const ps = S.player(battle, pid);
  let share = S.buffParams(S.bondRecord('sargonShip'), SARGON_SHARE_KEY);
  // A band can swap the effect back to bondeffect_sargon. The share blackboard lives on that effect record when the
  // bond record was copied from another effect. Default data already has the key on the bond, so this stays unread.
  if (!share && S.isVersionData()) share = S.buffParams(S.effectRecord(S.bondRecord('sargonShip')?.effectId), SARGON_SHARE_KEY);
  const band = ps?.bandId ?? null;
  const narant = !!(share && band && share.valid_in_band === band);
  const main = narant ? share : bb;
  const six = reached(battle, pid, 'sargonShip', num(main.power_bond_char_cnt, 6));
  // 业主 2026-10-19：娜仁图亚下原本「每层 +12% 攻击力」被整段关掉（invalid_in_band），
  // 只剩「借装备」，实测攻击力只有普通萨尔贡的 1/4（900 vs 3600）。
  // 现在娜仁图亚保留借装备，同时按**一半**的层数收益给攻击力（每层 +6%，25 层 = +150%）。
  const NARANT_ATK_SCALE = 0.5;
  // 用 main（娜仁图亚时是 share）的 invalid_in_band 判定：
  // 普通 bb 标了 invalid_in_band: band_narant（娜仁图亚下无效），而 share 没有这个字段。
  // 第二期上半保留原版见者有份：借装备与攻速照常，不叠加攻击力。
  const version = battle.data?.raw?.config?.version ?? S.gameData().config?.version;
  const shareOnly = narant && version?.id === 'act2autochess@V2_1';
  const atkStacks = six && !shareOnly && !(main.invalid_in_band && main.invalid_in_band === band);
  // 业主 2026-10-31（超限 V2）：「萨尔贡去掉 6 人档提升攻击力的上限」——那个上限就是叠层上限
  // `max_buff_stack_cnt = 25`（每层 +12% 攻击 ⇒ +300%）。业主口径（2026-10-31 补答）：**只放开攻击侧**，
  // 攻速保持 +300 封顶（叠层上限仍然 25）。所以这里不改 `maxStacks`，而是给「数攻击力层数」单开一条**没有
  // maxStacks 的标记 buff**：超限局里它每个技能次数都 +1（`bond:sargon:atk-stack`），攻击力按它的条数算；
  // 普通 / 湮灭 / 炸惊不装这条标记，攻击力条数 = 攻速叠层条数（≤ 25），逐位等于改动前。
  const INF_OL = !!(battle.flags && battle.flags.overlimit);
  // 炸惊（`sargonShip.zj.bb.max_buff_stack_cnt = 9999`）：「去上限——攻速叠加不再封顶（娜仁图亚共享档一并放开）」。
  // 取 `main` 与本条的 `bb` 的**较大者**：普通 / 湮灭 / 超限的 `bb` 与 `main` 是同一份（25），所以结果逐位不变；
  // 娜仁图亚档的 `main` 是 share（没有 zj 覆盖）而 `bb` 有 —— 只读 main 那条路径会漏掉这 9999。
  const maxStacks = Math.max(1, Math.floor(Math.max(num(main.max_buff_stack_cnt, 25), num(bb.max_buff_stack_cnt, 25))));
  const perAtk = num(bb.base_atk, 0);
  // 业主 2026-10-19：「萨转攻 溢出100层加5%」——
  // 攻速叠到 max_buff_stack_cnt（25 层）就封顶了，盟约层数继续涨却没用。
  // 现在盟约层数每超过 100 的整数倍，全体【萨尔贡】额外 +5% 攻击。
  const OVERFLOW_STEP = 100;
  const OVERFLOW_ATK = 0.05;
  const overflowAtk = () => {
    if (!(battle.flags && battle.flags.overlimit)) return 0;   // 只在超限局
    return Math.floor(S.bondLayers(battle, pid, 'sargonShip') / OVERFLOW_STEP) * OVERFLOW_ATK;
  };
  const syncAtk = (u) => {
    if (!atkStacks) return;
    let n = 0;
    // 超限：攻击力层数 = 无上限的标记（攻速仍是 25 层）；其它模式：= 攻速叠层条数（同一个 25 层上限）
    const key = INF_OL ? 'bond:sargon:atk-stack' : 'bond:sargon';
    for (const b of u.buffs) if (b.key === key) n++;
    const over = overflowAtk();
    const scale = narant ? NARANT_ATK_SCALE : 1;
    if ((n > 0 || over > 0) && u.alive) {
      battle.addBuff(u, { key: 'bond:sargon:atk', mods: S.directMods({ atk: perAtk * n * scale + over }) });
    } else battle.removeBuff(u, 'bond:sargon:atk');
  };
  battle.on('skillStart', ({ unit }) => {
    if (!memberSet.has(unit)) return;
    const L = S.bondLayers(battle, pid, 'sargonShip');
    const dur = num(main.base_time, 0) + num(main.time_per_stack, 0) * L;
    if (dur > 0) {
      for (const m of members) {
        if (!S.onField(m)) continue;
        battle.addBuff(m, {
          key: 'bond:sargon', duration: dur, refresh: 'independent', maxStacks,
          mods: { aspd: num(main.base_attack_speed, 0) },
          onExpire: ({ unit: u }) => syncAtk(u), onRemove: ({ unit: u }) => syncAtk(u),
        });
        if (INF_OL && atkStacks) {
          // 只用来数攻击力层数：`maxStacks` 放到 9999（引擎的 `makeBuff` 缺省是 1 —— 不写就永远只剩一条，
          // 这也是「+300% 上限」在超限局消失的唯一开关）
          battle.addBuff(m, {
            key: 'bond:sargon:atk-stack', duration: dur, refresh: 'independent', maxStacks: SARGON_ATK_STACK_CAP,
            onExpire: ({ unit: u }) => syncAtk(u), onRemove: ({ unit: u }) => syncAtk(u),
          });
        }
        syncAtk(m);
      }
    }
    if (narant && six) lendAround(battle, unit, share, S.bondLayers(battle, pid, 'sargonShip'));
  });
}

function lendAround(battle, from, share, L) {
  if (!S.itemsOf(from).length) return;
  const lend = typeof deps.lendItemEffects === 'function' ? deps.lendItemEffects
    : typeof items.lendItemEffects === 'function' ? items.lendItemEffects : null;
  if (!lend) return;
  const duration = num(share.base_power_time, 0) + num(share.power_time_per_stack, 0) * L;
  if (!(duration > 0)) return;
  const maxTier = num(share.filter_item_level, 5);
  let n = 0;
  for (const a of S.alliesAround(battle, from, S.N8)) {
    if (!S.isOp(a)) continue;
    lend(battle, from, a, { maxTier, duration });
    n++;
  }
  if (n) S.fxOn(battle, 'bondShare', from, 'bond:sargonShip', 'narant', { n, duration });
}

// =====================================================================================================================
// 维多利亚

function installVictoria(battle, pid, bb, members) {
  // 业主 2026-10-19：锤子 30 件（750 层）之后没人能带 —— 溢出层数转成伤害。
  // 6 人激活后，每超出 750 层 50 层，base_damage_scale +1%。
  const HAMMER_CAP_LAYERS = 25 * 30;   // 每 25 层 1 件，30 件 = 750 层
  const OVERFLOW_STEP = 50;            // 每 50 层
  const OVERFLOW_BONUS = 0.01;         // +1% 伤害
  // 业主 2026-10-31（超限 V2）：维多利亚每层 +0.2% 生命值（与炎同口径；炎是 15% 基础 + 0.2%/层）。
  const VICTORIA_HP_PER_LAYER = 0.002;
  const overflowMul = (layers) => {
    if (!(battle.flags && battle.flags.overlimit)) return 0;   // 只在超限局
    const over = Math.max(0, layers - HAMMER_CAP_LAYERS);
    return Math.floor(over / OVERFLOW_STEP) * OVERFLOW_BONUS;
  };
  const apply = () => {
    const layers = S.bondLayers(battle, pid, 'victoriaShip');
    const mul = num(bb.base_damage_scale, 1) + num(bb.damage_scale_per_stack, 0) * layers + overflowMul(layers);
    for (const u of members) {
      if (S.itemsOf(u).length >= 1) S.passiveBuff(battle, u, 'bond:victoria', { dmgDealtMul: mul });
    }
  };
  apply();
  onLayers(battle, pid, 'victoriaShip', apply);
  // 业主 2026-10-31（超限 V2）：「维多利亚加每层 +0.2% 生命值」。本条此前没有任何 hp 通道（apply() 只发
  // dmgDealtMul，且要求携带装备 ≥ 1 件），所以这里单开一条，**不**走「携带装备」那道门（3 人档起，全员）。
  // 只在超限局：普通 / 湮灭 / 炸惊不发这条 buff，血量与改动前逐位相同。
  const applyHp = () => {
    if (!(battle.flags && battle.flags.overlimit)) return;
    const hp = VICTORIA_HP_PER_LAYER * S.bondLayers(battle, pid, 'victoriaShip');
    for (const u of members) S.passiveBuff(battle, u, 'bond:victoria:hp', S.directMods({ hp }));
  };
  applyHp();
  onLayers(battle, pid, 'victoriaShip', applyHp);
  if (!reached(battle, pid, 'victoriaShip', bb.power_bond_char_cnt)) return;
  const normal = num(bb.atk_normal_equip, 0), golden = normal + num(bb.atk_golden_equip, 0);
  for (const u of members) {
    const ids = S.itemsOf(u);
    if (!ids.length) continue;
    let add = num(bb.power_atk, 0);
    if (bb.power_atk == null) for (const id of ids) add += S.isGoldenId(id) ? golden : normal;
    if (add > 0) S.passiveBuff(battle, u, 'bond:victoria:atk', S.directMods({ atk: add }));
  }
}

// =====================================================================================================================
// 谢拉格

/**
 * 业主 2026-10-31（超限 V2）：「谢拉格 6 人档冰冻时间锁 20 秒；寒风每层、每次命中额外 400 真伤」。
 * 两个数只在 `flags.overlimit` 下用（普通 / 湮灭 / 炸惊：冻结仍由引擎按寒冷时长算、寒风 0 伤害，一帧不变）。
 */
const KJERAG_FREEZE_LOCK = 20;            // 秒：超限局「寒风造成的冻结」的名义时长上限
const KJERAG_WIND_TRUE_PER_LAYER = 400;   // 每层真伤：每阵风对每个存活敌人的伤害 = 400 × 谢拉格层数

function installKjerag(battle, pid, bb, members) {
  const base = num(bb.base_damage_scale, 1);
  for (const u of members) S.passiveBuff(battle, u, 'bond:kjerag', { dmgDealtMul: base });
  const ex = num(bb.base_ex_damage_scale, base), per = num(bb.ex_damage_scale_per_stack, 0);
  const onHit = (c) => {
    const t = c.target;
    if (!isEnemyTarget(t) || !c.dmg) return;
    const f = t.s.flags;
    if (!f.cold && !f.freeze) return;
    const target = ex + per * S.bondLayers(battle, pid, 'kjeragShip');
    if (base > 0 && target > 0) c.dmg.mul *= target / base;
  };
  for (const u of members) onUnitHit(battle, u, onHit);
  if (!reached(battle, pid, 'kjeragShip', bb.power_bond_char_cnt)) return;
  // 业主 2026-10-31（超限 V2）：「谢拉格 6 人档冰冻时间锁 20 秒；寒风每层、每次命中额外 400 真伤」。
  //
  // 冻结时长：引擎里由「两段寒冷的较大值」决定（battle/status.js freezeFor），盟约侧没有参数能限它，所以在
  // beforeStatus 里把**无来源的敌方冻结**夹到 20 s。范围刻意收窄：side === 'enemy' 且 source == null —— 寒风的
  // 寒冷就是 `source: null`（devices.js startColdWind），冻结继承它，因此这只命中「寒风造成的冻结」。
  // 寒冷时长**不改**：阵风间隔 25 s，若把寒冷也压到 20 s，下一次阵风时目标已不寒冷、永远不会冻结（炸惊 zj 块
  // 正是这么写的，但炸惊走的是另一套判定）。
  //
  // 真伤：「每阵风 × 每层 × 每个存活敌人」400 点（`damagePerLayer`，见 devices.js kjeragColdWind）。无来源真伤，
  // 不吃「造成伤害提升」、也不进任何玩家的伤害统计（与【圣堂殉爆】同一口径）。
  const inf = !!(battle.flags && battle.flags.overlimit);
  if (inf) {
    battle.on('beforeStatus', (c) => {
      if (!c || c.status !== 'freeze' || c.source != null) return;
      if (!c.target || c.target.side !== 'enemy') return;
      if (c.duration > KJERAG_FREEZE_LOCK) c.duration = KJERAG_FREEZE_LOCK;
    });
  }
  kjeragColdWind(battle, pid, bb, { damagePerLayer: inf ? KJERAG_WIND_TRUE_PER_LAYER : 0 });
  // 炸惊（`kjeragShip.zj.bb`）：「每 25 秒吹过一阵寒风使敌人寒冷 20 秒，并造成
  // `bond_eff_kjerag[storm].damage_value + damage_value_per_stack×层数` 点真实伤害」。
  // 寒冷本身由 devices.js 的 kjeragColdWind 照常施加（`time_per_stack = 0` ⇒ 固定 base_time，数据里已写好）；
  // 但它的伤害口子只收「每层伤害」（`damagePerLayer`，超限的 400×L），表达不了这条平值 + 斜率，所以这里按**同一节奏**
  // 自己结一次真伤：第一阵风在 t = interval，之后每 interval 一次（与 devices.js startColdWind 的 firstDelay 同一条）。
  // 无来源真伤（与超限那条、拉特兰【圣堂殉爆】同一口径：不吃「造成伤害提升」、不进任何玩家的伤害统计）。
  // 官方 / 湮灭 / 超限：没有这两个键 ⇒ storm = stormPer = 0 ⇒ 不注册定时器。
  if (!inf) {
    const stormBase = num(bb['bond_eff_kjerag[storm].damage_value'], 0);
    const stormPer = num(bb['bond_eff_kjerag[storm].damage_value_per_stack'], 0);
    const gust = num(bb['bond_eff_kjerag[storm].interval'], 0);
    if (gust > 0 && (stormBase > 0 || stormPer !== 0)) {
      const strike = () => {
        if (battle.finished) return;
        const amount = stormBase + stormPer * S.bondLayers(battle, pid, 'kjeragShip');
        if (!(amount > 0)) return;
        let n = 0;
        for (const e of battle.enemies) {
          if (!e.alive || e.hidden || e.side !== 'enemy') continue;
          battle.dealDamage({ source: null, target: e, amount, type: 'true', canDodge: false, tags: ['bond:kjerag:wind'] });
          n++;
        }
        if (n) battle.fx?.('aoe', { x: 0, y: 0, scale: 1 });
      };
      battle.after(gust, () => { strike(); battle.every(gust, strike); });
    }
  }
}

// =====================================================================================================================
// 拉特兰

function installLaterano(battle, pid, bb, members) {
  const memberSet = new Set(members);
  // 业主 2026-10-19：弹药加成在 600 层封顶（约 10 倍弹药）—— 避免单次技能发数上千
  // 导致技能永久不结束与黄色弹药格 UI 渲染崩溃。溢出层数在 6 人效果里转穿透与攻血。
  const infAmmo = !!(battle.flags && battle.flags.overlimit);
  battle.on('skillStart', ({ unit, skill }) => {
    if (!memberSet.has(unit) || !skill || skill.kind !== 'ammo' || !(skill.ammoLeft > 0)) return;
    // 层数每次实时读（原版行为）；超限时 600 层封顶
    const rawLayers = S.bondLayers(battle, pid, 'lateranoShip');
    const cappedLayers = infAmmo ? Math.min(600, rawLayers) : rawLayers;
    const mul = 1 + num(bb.base_ammo_percent, 0) + num(bb.ammo_percent_per_stack, 0) * cappedLayers;
    const n = Math.floor(skill.ammoLeft * mul + 1e-9);
    if (Number.isFinite(n) && n > skill.ammoLeft) skill.ammoLeft = n;
  }, { priority: -10 });
  // 炸惊（`lateranoShip.zj.bb`）：「【拉特兰】干员对敌人造成的伤害提升 `zj_damage_up + zj_damage_up_per_stack×层数`」
  // —— 独立的一条，**不属于 6 人档**（文案单起一行，`effectDesc` 的 {1} 参数就取这两个键）。写成 `dmgDealtMul`
  // （乘法叠层，units.js `_recalc` 的 `d.mul`），成员对敌人的每次伤害都乘它。
  // 官方记录没有这两个键 ⇒ `dmgUp = 0` 且 `upPer = 0` ⇒ 不注册 buff 与刷新器。
  const dmgUp = num(bb.zj_damage_up, 0), upPer = num(bb.zj_damage_up_per_stack, 0);
  if (dmgUp !== 0 || upPer !== 0) {
    const applyUp = () => {
      const mul = 1 + dmgUp + upPer * S.bondLayers(battle, pid, 'lateranoShip');
      for (const u of members) S.passiveBuff(battle, u, 'bond:laterano:zj-dmg', { dmgDealtMul: Math.max(0, mul) });
    };
    applyUp();
    onLayers(battle, pid, 'lateranoShip', applyUp);
  }
  if (!reached(battle, pid, 'lateranoShip', bb.power_bond_char_cnt)) return;
  // 业主 2026-10-19：每发收益 4% → 8%，并实装【圣堂殉爆】
  // （文本：每累计消耗 100 发弹药，对全场敌人造成全队拉特兰攻击力总和 20% 的真实伤害）。
  // 只在超限局翻倍（普通模式保持原值）
  const inf = !!(battle.flags && battle.flags.overlimit);
  // 业主 2026-10-19：600 层之后弹药不再涨，溢出层数转为穿透与攻血
  // （每超出 100 层：无视防御 +0.4%、生命 +1%、攻击 +1%）。
  if (inf) {
    const infLayers = S.bondLayers(battle, pid, 'lateranoShip');
    const over = Math.max(0, infLayers - 600);
    const steps = Math.floor(over / 100);
    if (steps > 0) {
      for (const m of members) {
        // defIgnorePct 不是 directMods 的参数，作为第二个参数直接并进 mods
        S.passiveBuff(battle, m, 'bond:laterano:overflow',
          S.directMods({ hp: 0.01 * steps, atk: 0.01 * steps }, { defIgnorePct: 0.004 * steps }));
      }
    }
  }
  // 上限：普通模式 200%（数据层 max_atk_for_consume=2）；业主 2026-10-31（超限 V2）「去掉消耗子弹数提升的攻击力的上限」
  // ⇒ 超限局无上限（每发 +8% 一直叠）。弹药本身的 600 层封顶**保持**（上面 cappedLayers，业主原话「锁 600」）。
  // [ASSUMED] 【圣堂殉爆】按「全体当前攻击力总和 × 20%」结算，ATK 无上限后它会二次放大（本轮按业主原话一起放开）。
  const per = num(bb.atk_per_consume, 0) * (inf ? 2 : 1);
  const cap = inf ? Infinity : num(bb.max_atk_for_consume, Infinity);
  if (!(per > 0)) return;
  const BLAST_EVERY = 100;      // 累计消耗 100 发触发一次
  const BLAST_SCALE = 0.2;      // 全队攻击力总和的 20%
  const st = { used: 0, bonus: 0, blastAt: BLAST_EVERY };
  battle.on('ammoUsed', ({ unit }) => {
    if (!memberSet.has(unit)) return;
    st.used++;
    if (st.bonus < cap) {
      st.bonus = Math.min(cap, st.used * per);
      for (const m of members) S.passiveBuff(battle, m, 'bond:laterano:ammo', S.directMods({ atk: st.bonus }));
    }
    // 【圣堂殉爆】：全队拉特兰攻击力总和 × 20% 真实伤害，打全场敌人（只在超限局）
    if (inf && st.used >= st.blastAt) {
      st.blastAt += BLAST_EVERY;
      let totalAtk = 0;
      for (const m of members) if (m.alive) totalAtk += m.s.atk;
      const dmg = totalAtk * BLAST_SCALE;
      if (dmg > 0) {
        for (const e of battle.enemies) {
          if (!e.alive || e.side !== 'enemy') continue;
          try { battle.dealDamage(null, e, { amount: dmg, type: 'true', isAttack: false }); } catch { /* ignore */ }
        }
        battle.fx?.('blast', { x: 0, y: 0, scale: 1 });
      }
    }
  });
}

// =====================================================================================================================
// 阿戈尔

// "更靠左和靠上": left first (on the player's own board: mirrored players count from the field's right), then top first —
// row 0 is the BOTTOM row (DESIGN §3), so the top of the board is the highest row index. The order is a board position,
// independent of the members' directions (only "身前" follows each member's `dir`). The devour marks in this order (PRTS
// "从最先部署（更靠左和靠上的）的【阿戈尔】干员开始"; the battle's initial deployment order, Battle.start).
const boardCol = (u) => (u.player && u.player.mirror ? -u.tileC : u.tileC);
const egirOrder = (a, b) => boardCol(a) - boardCol(b) || b.tileR - a.tileR || a.id - b.id;

// 5-tier revives of the battle-start devour's knock-outs: the player's scan 「检测左下到右上哪些鱼睡着了给他复活」 (a
// community report the owner relayed on 2026-10-07, DESIGN §25.22.5) — on the player's own board as the player sees it:
// row 0 is the bottom of the screen (render/projection.js: nearest the camera), col 0 its left; a mirrored player from its
// own left, the field's right, as egirOrder. [ASSUMED] the columns from the left, bottom first inside a column (the
// act-2 positional orders — the deployment and egirOrder — go column by column from the left). The other reading, the
// rows from the bottom with left first inside a row (act 1's deployment order), is
// `a.tileR - b.tileR || boardCol(a) - boardCol(b) || a.id - b.id`; test/content/bonds_core.test.js '阿戈尔 5 (community
// report, 2026-10-07) step 3: …' pins this one (its layout leaves a different member down under each reading).
const egirReviveScan = (a, b) => boardCol(a) - boardCol(b) || a.tileR - b.tileR || a.id - b.id;

/**
 * The battle-start devour window, shared by every player's 阿戈尔 on the field: `passes` = devour passes still to run
 * (one per player with the bond active, counted at install), `depth` > 0 while one resolves, `flush` = the 5-tier
 * players' revive batches, run once the last pass is over.
 */
function egirStart(battle) {
  return S.battleStore(battle, 'bonds:egir:start', () => ({ passes: 0, depth: 0, flush: [] }));
}

/**
 * 湮灭模拟（difficulty: 'ANNIHILATION'）的阿戈尔加强①：把 `amount` 加到**基础面板**攻击力上（`unit.base.atk`，
 * 不是乘区）；随后让 `s` 重算（`markDirty` + 读取 `u.s`，与 units.js 的惰性 stats 同一手法）。
 */
function addBaseAtk(u, amount) {
  if (!u || !u.base || !(amount > 0)) return;
  u.base.atk = Math.max(0, num(u.base.atk, 0) + amount);
  if (typeof u.markDirty === 'function') u.markDirty();
  void u.s;
}

/**
 * 联防: an operator forced out at the deployment (carry.down, Battle.start, before battleStart) still stands on its
 * deploy position for the devour (PRTS 盟约记录 最先部署). The forced exit is not a 'killed' knock-out. When the 5-tier
 * revive is reached, installEgir's scan treats this carried-down state as the member's first knock-out of this battle.
 */
function egirDownAtStart(battle, u) {
  return S.isOp(u) && !u.alive && u.removeReason === FORCED_EXIT && !!u.carry && u.carry.down === true
    && battle.isDown(u);
}

/**
 * Battle-start devour (research 02 §3.6 algorithm): members in order (further left on the player's own board — the
 * Final Assault right side is mirrored, so its board-left is the field's right — then higher on the board first) mark
 * the operator on the tile in front of them (one step along each member's own direction `dir`), and through marked
 * members the tiles in front of
 * those (chain); never themselves, a unit already marked by them or a unit that marked them. The marker gains the base
 * ATK and block count of everything it marked — the ATK as a 最终加算 (`atkFinal`, PRTS 盟约记录 "该付与来源获得所有标记单位
 * 的基础攻击力（最终加算）和阻挡数"): added after its percentages, so its skill's ATK +% does not scale it (it was `atkFlat`
 * until 0.1.3: 1000 base ATK, +100 %, +2000 devoured gave 6000 instead of 4000; GitHub #165 point 2, PR #176, the owner's
 * decision of 2026-10-06, DESIGN §24.7). Then each mark makes its target lose damage_value HP as a
 * 物理流失 (PRTS 盟约记录: "造成5000点物理流失", 修正 "【吞噬】的物理流失来源为被付与目标自身；单位被【吞噬】击杀时，击杀来源始终为
 * 对应标记的付与来源"; PRTS 作战机制: a 物理流失 "会受到目标当前防御力…影响而相应衰减") — less the target's DEF as a physical hit
 * (its own source: no DEF ignore), then battle.loseHp: no shields, dodge or damage multipliers (DEF-free until 0.1.1); the
 * kill is credited to the marker — in marking order. One 物理流失 per mark ("每个标记令目标受到一次5000点物理流失"): a member
 * in a chain loses one to every 阿戈尔 behind it (DESIGN §25.22.5: an elite 斯卡蒂 behind two of them, 7513 HP at 60
 * layers, loses 2 × 4751). A target knocked out during the pass has its remaining marks cancelled, also when it is back at
 * once (不屈's 立刻重新部署, 埃芒加德 / M3茧甲; the 5-tier revive waits for the last pass, installEgir): PRTS 盟约记录 "目标首次被
 * 击倒后解除自身被付与但还未触发的【吞噬】效果". Only the target's state cancels a mark: a marker knocked out by an earlier
 * mark still resolves its own, credited to it (PRTS names only the target; "击杀来源始终为对应标记的付与来源") — GitHub #165
 * point 3, PR #176, the owner's decision of 2026-10-06; until 0.1.3 a marker off the field gave no further mark.
 * Not modelled: the 流失's own source (PRTS: the target itself) — the hooks see the marker as the source, as for the
 * credit (an open question, DESIGN §24.7).
 * 联防: the operators down since the end of their own combat (forced out by Battle.start) mark, are marked and resolve
 * their marks like standing ones, but the devour resolves nothing on them (below; per players' reports, owner's
 * decision 2026-10-04). A reached 5-tier revive may still bring a down member back after every pass (installEgir).
 * Whose operator stands in front does not matter (PRTS "依次吞噬身前一格干员", no own-side limit; the owner's decision of
 * 2026-10-05 after GitHub #140 comment 4): on a shared field (联防, boss) a teammate's operator — standing, or entering
 * 联防 down — is marked like an own one, gives the same base ATK / block count, and the chain goes on through it when it
 * is an 阿戈尔 (S.isMember: its own bonds). Its knock-out is its owner's (their bonds' revives, 不屈 …), credited to the
 * marker as usual. Each devoured operator adds its tier to 阿戈尔 once (IN_BATTLE gain, disabled in 联防 / boss fields).
 * Tokens / devices / empty tiles are never devoured.
 */
function devour(battle, pid, bb, members) {
  // 联防: an operator down at the end of its own combat (carryState.down — Battle.start forced it out right before
  // battleStart, FORCED_EXIT) takes part in the devour as if it stood on its tile: it marks in its turn, it is "the unit
  // in front" of another (the chain goes on through it when it is a member), its base ATK / block count for its marker
  // and its own marks resolve (their 物理流失 lands, credited to it as usual); only the marks ON it resolve nothing — the
  // forced exit is not a knock-out, so the devour itself never revives it. Per players' reports (community report #3,
  // GitHub #33 item 3), owner's decision 2026-10-04; until 0.1.2 the forced exit came first and the chain broke.
  // The 5-tier scan after the last pass (installEgir) is separate: a down member spends this battle's first knock-out there.
  const downAtStart = (u) => egirDownAtStart(battle, u);
  // Historical text says bottom then left; [ASSUMED] season one's unspecified order follows its deployment.
  const order = members.filter((u) => S.onField(u) || downAtStart(u)).sort(S.isVersionData()
    ? (a, b) => a.tileR - b.tileR || boardCol(a) - boardCol(b) || a.id - b.id : egirOrder);
  // the operator in front, whoever owns it (until 0.1.3 only the player's own): a living one, else one lying there since
  // the 联防 start (carry.down, forced out) — a teammate's included
  const opAtTile = (r, c) => {
    const a = S.allyAt(battle, r, c);
    if (a) return S.isOp(a) && a.alive ? a : null;
    const d = battle.downOn(r, c);
    return d && downAtStart(d) ? d : null;
  };
  const markedBy = new Map(); // marker → [targets]
  const marks = [];
  for (const m of order) {
    const trench = S.itemsOf(m).map((id) => S.buffParams(S.itemRecord(id), 'act1autochess_equip_acarm078_global_buff')).find(Boolean);
    const targets = (u) => S.itemsOf(u).some((id) => S.buffParams(S.itemRecord(id), 'act1autochess_equip_acarm078_global_buff'))
      ? S.N4.map(([dr, dc]) => opAtTile(u.tileR + dr, u.tileC + dc)).filter(Boolean) : [opAtTile(...S.frontTile(u))].filter(Boolean);
    const mine = [];
    const seen = new Set([m]);
    const queue = [m];
    for (let guard = 0; queue.length && guard < 64; guard++) {
      const x = queue.shift();
      for (const t of targets(x)) {
        if (seen.has(t)) continue;
        if ((markedBy.get(t) ?? []).includes(m)) continue;
        seen.add(t);
        mine.push(t);
        // through a marked 阿戈尔 (for the player's own operators: exactly its members; a teammate's by its own bonds)
        if (S.isMember(battle, t, 'egirShip')) queue.push(t);
      }
    }
    markedBy.set(m, mine);
    if (!mine.length) continue;
    let atk = 0, block = 0;
    // 炸惊（`egirShip.zj.bb.zj_devour_cur_atk`）：「吞噬获得的攻击力由【基础攻击力】改为【当前攻击力】」——
    // 当前值取 `t.s.atk`（含被吞噬者自己的攻击力加成、层数 buff …；`base.atk` 是它不含加成的面板）。
    // `atkFinal` 本身仍是最终加算（PRTS「最终加算」没被这条改），只是被加的那个数换了口径。
    // 官方 / 湮灭 / 超限没有这个键 ⇒ 仍读 `t.base.atk`，逐位等于改动前。
    const curAtk = num(bb.zj_devour_cur_atk, 0) > 0;
    for (const t of mine) {
      atk += curAtk ? num(t.s?.atk, num(t.base.atk, 0)) : num(t.base.atk, 0);
      block += num(t.base.blockCnt, 0);
      marks.push([m, t]);
    }
    const mods = {};
    if (trench && S.itemsOf(m).some((id) => id.replace(/_[ab]$/, '') === trench.equip_chess_id)) {
      // [ASSUMED] "等量生命值" uses the victims' base max HP, matching the devour's base ATK/block inheritance.
      mods.hpFlat = mine.reduce((n, t) => n + num(t.base.maxHp), 0);
    }
    if (atk > 0) mods.atkFinal = atk; // 最终加算 (units.js _recalc)
    if (block > 0) mods.blockCnt = block;
    if (Object.keys(mods).length) S.passiveBuff(battle, m, 'bond:egir:devour', mods);
  }
  const amount = num(bb.damage_value, 0);
  const layered = new Set();
  // a target knocked out during the pass = off the field, or in another deployment than when the marks were placed (items
  // deploymentOf: 不屈 and the 复活 of 埃芒加德 / M3茧甲 redeploy it at once; the 5-tier revive did until 0.2.0) — a
  // revived member was standing again when its pending marks used to knock it out a second time and spend every revive
  // at t = 0 (GitHub #33)
  const dep = new Map();
  for (const [, t] of marks) if (!dep.has(t)) dep.set(t, items.deploymentOf(t));
  const knocked = (t) => !t.alive || items.deploymentOf(t) !== dep.get(t);
  for (const [m, t] of marks) {
    // every mark resolves whatever became of its marker — knocked out by an earlier mark (and revived or not), or down
    // since its own combat (downAtStart); a mark on a unit knocked out during the pass, or lying down since the 联防
    // start, resolves nothing (`knocked`: it is off the field)
    if (knocked(t)) continue;
    S.fxOn(battle, 'devour', t, 'bond:egirShip', 'devour', { from: m.id });
    // The maintainer's 2026-10-11 联防 carry decision: reconstruct marks/attributes, but do not apply a second
    // opening HP loss (or trigger deaths/revives) to an operator restored from the previous field. Battle.start
    // applies its exact HP ratio and SP after the opening hooks. Fresh units and all other battle kinds still pay.
    const restored = battle.kind === 'unite' && Number.isFinite(t.carry?.hpPct) && t.carry.hpPct > 0;
  // PRTS: devour is physical HP loss sourced by its victim; the mark's owner receives the kill credit.
    if (amount > 0 && !restored) battle.dealHPLose({ source: t, credit: m, target: t, amount, type: 'phys', tags: ['bond:egir:devour'] });
    // 炸惊（`egirShip.zj.bb.zj_devour_knockout`）：「若被『吞噬』的干员未被击倒且为【阿戈尔】干员，则视为被击倒且再部署」。
    // 走 `battle.kill`（发 `kill` / `death`，与真击倒同一条，所以 不屈 / 复活 / 5 名档名额都按「击倒」算）再 `redeploy`。
    // [ASSUMED] 这条「视为被击倒」花掉该成员的 5 名档首次复活名额（它不是真击倒，但引擎与文案都没有第二个「击倒数」）；
    // 因为紧跟一次免费再部署，成员若真被复活扫到也已经是站着的（installEgir 的 flush 只救躺着的）。
    // 官方 / 湮灭 / 超限没有这个键 ⇒ 不执行，逐位等于改动前。
    if (num(bb.zj_devour_knockout, 0) > 0 && t.alive && S.isMember(battle, t, 'egirShip')) {
      battle.kill(t, m);
      if (!t.alive && !t.removed) battle.redeploy(t, { free: true });
    }
    if (!layered.has(t)) {
      layered.add(t);
      S.gainLayers(battle, { playerId: pid, bonds: 'egirShip', n: S.tierOf(t), source: m, reason: 'bond' });
    }
  }
}

/**
 * 业主 2026-10-31（超限 V2）：「阿戈尔吞噬仍继承基础攻击，但额外每层 +0.25% 基础攻击力」。
 * 超限专属（`flags.overlimit`）；普通 / 湮灭 / 炸惊不读它。写成 `atkFinal`（最终加算）的理由见 installEgir 的 apply()。
 */
const EGIR_BASE_ATK_PER_LAYER = 0.0025;

function installEgir(battle, pid, bb, members, opts = {}) {
  // HP (every tier): a match-long buff put on the members when the battle is built, so each one is deployed with it
  // (Battle._deploy: full HP of the raised max HP) and the battle-start devour finds it — the community report's step 1,
  // 「第一步给所有鱼加盟约的血量」 (DESIGN §25.22.5: an elite 深巡, 2904 HP and DEF 655, loses 5000 − 655 = 4345 to a mark and
  // stands from 15 layers on, 2904 × 1.50 = 4356). The layers the devour adds raise it one tick later (onLayers; the HP
  // ratio is kept).
  const apply = () => {
    // 业主 2026-10-19：「阿戈尔就改 0.8%」—— 每层额外 +0.8% 攻击力（30 层 = +24%）。
    // **只在超限局生效**（flags.overlimit）：普通模式的金样本必须保持原样。
    const inf = !!(battle.flags && battle.flags.overlimit);
    const atkPerStack = inf ? 0.008 : 0;
    const L = S.bondLayers(battle, pid, 'egirShip');
    const mods = S.directMods({ atk: atkPerStack * L, hp: num(bb.base_max_hp, 0) + num(bb.max_hp_per_stack, 0) * L });
    // 炸惊（`egirShip.zj.bb`）：<在场 `zj_hp_to_atk_tier`（数据 3）档，即 6 名不同【阿戈尔】干员>
    // 「成员获得等同于其生命值 `zj_hp_to_atk_ratio` 的攻击力（最终加算，不受攻击力加成影响）」。
    // `atkFinal` 正好是「最终加算、不被攻击力百分比放大」（units.js `_recalc`），生命值取 `u.s.maxHp` 的**当前值**
    // （含上面刚发的 HP 加成），所以放在同一次 apply 里、每条成员的 HP buff 之后算。层数变时由 onLayers 重算。
    // 官方 / 湮灭 / 超限没有这两个键 ⇒ ratio = 0，不发这条 buff。
    const hpAtk = num(bb.zj_hp_to_atk_ratio, 0);
    const hpAtkTier = num(bb.zj_hp_to_atk_tier, 0);
    const hpAtkOn = hpAtk > 0 && (hpAtkTier <= 0 || S.bondTier(battle, pid, 'egirShip') >= hpAtkTier);
    for (const u of members) {
      S.passiveBuff(battle, u, 'bond:egir', mods);
      if (hpAtkOn) S.passiveBuff(battle, u, 'bond:egir:hp-atk', { atkFinal: hpAtk * num(u.s?.maxHp, 0) });
      // 业主 2026-10-31（超限 V2）：「吞噬仍继承基础攻击，但额外每层 +0.25% 基础攻击力」。
      // 读法（定稿）：**基础面板**的百分比，写成 `atkFinal`（最终加算）—— 先按层数乘出绝对值，再在计算末段加，
      // 所以它不会被自身的攻击力百分比放大，也不会反过来改变吞噬继承的 `base.atk`（吞噬读的是基础面板）。
      // 每层刷新一次（onLayers），与 devour 叠层同一时机。
      if (!inf) continue;
      const add = EGIR_BASE_ATK_PER_LAYER * L * num(u.base?.atk, 0);
      if (add > 0) S.passiveBuff(battle, u, 'bond:egir:layer-atk', { atkFinal: add });
    }
  };
  apply();
  onLayers(battle, pid, 'egirShip', apply);
  // 5: "前3名【阿戈尔】干员首次被击倒时立刻复活" — 3 slots (bonds.json max_free_respawn_cnt), one per member at most, on its first
  // knock-out ('killed') of the battle; a member never knocked out takes none (GitHub #105, #140 "没被吃的阿戈尔干员也会占用
  // 复活名额"; the owner's decision of 2026-10-05). Which knock-outs take them — a community report the owner relayed on
  // 2026-10-07 (DESIGN §25.22.5): 「第一步给所有鱼加盟约的血量，第二步是开始一个个大鱼吃小鱼，第三步是检测左下到右上哪些鱼睡着了
  // 给他复活」. The members the battle-start devour knocks out wait until every player's devour pass on the field is over
  // (`egirStart`); then those still down are revived by board position (egirReviveScan) while slots last, and the others
  // stay down, their first knock-out spent. A knock-out later in the fight takes a slot left, at once, in time order.
  // Until 0.2.0 the devour's knock-outs took the slots in knock-out order (DESIGN §24.3), so the food knocked out first
  // — often the end of a chain, marked by every 阿戈尔 behind it — took them while a member further left stayed down.
  // Within the window a knock-out is otherwise like any other: 被击倒 triggers fire (克莱门莎, 幽灵鲨 …) and 不屈 rolls
  // (priority 10); a member it redeploys is awake at the scan and takes no slot [ASSUMED: the scan takes the members
  // still down, 「哪些鱼睡着了」]. However many members mark one, its pending marks are cancelled once it is knocked out
  // (devour), so a multi-devoured member spends one slot at most. Its own saver acts first: a kit or item saver that
  // prevents the knock-out is a `fatal` hook (斯卡蒂's DRE-Y −50, kit savers 10 … −60, 坚固维式重锤 PRIO_REVIVE −100), so the
  // unit is never knocked out and no slot is used; a 复活 (M3茧甲 13, 埃芒加德 12 — items reviveNow, a knock-out and a free
  // redeploy since 0.2.0) answers the knock-out before this hook and marks it `revivedBy`: that knock-out is not the
  // member's first either — the slot waits for its first unanswered knock-out (the owner's decision of 2026-10-05: an
  // operator's own revive uses no slot; [ASSUMED] for 埃芒加德, a band, as for M3茧甲, the item revive the owner named).
  // An operator entering 联防 down (FORCED_EXIT) is not a 'killed' knock-out, so 不屈 and kit death hooks stay quiet.
  // When this tier is reached, the flush below counts that carried-down state as the member's first knock-out of THIS
  // battle and revives it on the same scan as the devour's knock-outs (BV1auHq67Eoi 21:25–21:40). A 调和 member counts
  // like any other. Each battle (normal, 联防, boss) counts its own — the text does not carry the count across battles.
  // PRTS: the knocked-out unit's next deployment has 0 redeploy time and 0
  // cost, i.e. it IS knocked out (被击倒 triggers fire) and redeploys where it lies (the engine's rest tile,
  // Battle._layBody: the tile it was knocked out on — a raid-relocated member comes back where it fell —, or its own home
  // when it fell on another board piece's home; PRTS 卫戍协议/帮助 §作战阶段 单位部署) with full HP, SP reset and `deploy`
  // effects (卡西米尔 / 叙拉古). Death priority 11: before 不屈 (10), whose redeploy "also consumes a 复活 charge" — for a
  // knock-out in the fight the slot is always the one used. Until 0.1.3 the slots were fixed at battle start for the
  // first 3 members by position (§23.20); until 0.1.2 the first 3 knocked out took them but a revived member's pending
  // marks could knock it out again (GitHub #33, fixed in devour since).
  // egir_2 keeps the HP buff and the devour, and replaces the free redeploy with a bench switch (opts.respawn false).
  const max = opts.respawn === false ? 0
    : (reached(battle, pid, 'egirShip', bb.power_bond_char_cnt) ? Math.max(0, Math.floor(num(bb.max_free_respawn_cnt, 0))) : 0);
  // ---- 湮灭模拟（difficulty: 'ANNIHILATION'）：阿戈尔盟约加强（来源 modref/mods/egir-buff/battle/main.mjs）----
  // 开关：房间级 `annMods.egirBuff`（全关 = 官方行为）。战斗侧**只在 `flags.annMods` 存在且该键为 true 时**生效
  // （engine-core 只在至少开了一个开关时才下发 `flags.annMods`，所以这里不假设它存在）。
  // 这个 mod 只补两件官方没有的事，其余（HP 公式、吞噬、层数、复活名额与复活本身）全部是上面这些官方代码；
  // 因为挂在 installEgir **内部**，两者天然共享同一份 members / 复活点 / 层数口径（不需要外挂监听器，也不会双发）。
  //   ① <战斗开始时> 所有【阿戈尔】干员获得「当前层数 × `ann_atk_per_layer`（默认 0.5）」的**基础面板攻击力**
  //      （写 `unit.base.atk`，不是乘区；100 层 = +50 点）。层数在官方 devour 之后读，所以含本场吞噬叠加的那部分。
  //   ② 5 名档「首次被击倒立刻复活」的那名干员额外 +`ann_revive_aspd`（默认 50）攻速 —— 直接加在 revive() 里，
  //      所以只有**真的被复活**的那名拿到（名额用完 / 自己站起来的不给），与官方同一判据。
  // 数值来自 `bonds.json` 的 `egirShip.ann.bb`（与炸惊 `zj` 块同一套覆盖块语义，shared/zjBonds.js），缺省用 mod 的数值。
  const annMods = battle.flags && battle.flags.annMods ? battle.flags.annMods : null;
  const annEgir = S.isAnnihilationBattle(battle) && !!(annMods && annMods.egirBuff === true);
  const annBb = (annEgir && (S.bondRecord('egirShip')?.ann?.bb || null)) || {};
  const annAtkPerLayer = num(annBb.ann_atk_per_layer, 0.5);
  const annReviveAspd = num(annBb.ann_revive_aspd, 50);
  const start = egirStart(battle);
  start.passes++;
  battle.on('battleStart', () => {
    start.depth++;
    try {
      devour(battle, pid, bb, members);
    } finally {
      start.depth--;
      if (--start.passes <= 0) for (const flush of start.flush.splice(0)) flush();
    }
    // ①（注册在官方那个 battleStart **之后**，所以读到的层数已含本场吞噬）：只发一次，战斗中后续叠层不追溯。
    if (!annEgir || !(annAtkPerLayer > 0)) return;
    const L = S.bondLayers(battle, pid, 'egirShip');
    const amount = annAtkPerLayer * L;
    if (!(amount > 0)) return;
    for (const u of members) addBaseAtk(u, amount);
  }, { once: true });
  if (!(max > 0)) return;
  const memberOps = new Set(members.filter(S.isOp));
  const knockedOut = new Set(); // members whose first knock-out of this battle has happened
  const batch = []; // members knocked out by a battle-start devour, revived (or not) once every pass is over
  let revives = 0;
  const revive = (u) => {
    if (!battle.redeploy(u, { free: true })) return;
    revives++;
    // 超限推演强化（业主 2026-10-19）：复活后额外 +50 攻速
    if (battle.flags && battle.flags.overlimit) {
      battle.addBuff(u, { key: 'bond:egir:revive-aspd', duration: Infinity, persist: true, mods: { aspd: 50 } });
    } else if (annEgir && annReviveAspd > 0) {
      // ② 湮灭模拟：5 名档「首次被击倒立刻复活」的那名干员额外 +N 攻速（只有真的被这里复活的那名拿到）。
      battle.addBuff(u, { key: 'bond:egir:revive-aspd', duration: Infinity, persist: true, mods: { aspd: annReviveAspd } });
    }
    S.fxOn(battle, 'revive', u, 'bond:egirShip', 'respawn', { n: revives });
  };
  start.flush.push(() => {
    // 协防 start: a member already down (carry.down, forced out before battleStart) joins the same positional scan
    // as the devour's knock-outs. Marking it knocked-out first spends its one slot even when none is left for it.
    // [ASSUMED] the carried-down state is this battle's first knock-out (the footage's already-down members revive).
    // redeploy leaves removeReason as the exit that put them down (the same as a 'killed' revive).
    for (const u of members) {
      if (!memberOps.has(u) || knockedOut.has(u) || !egirDownAtStart(battle, u)) continue;
      knockedOut.add(u);
      batch.push(u);
    }
    for (const u of batch.splice(0).filter((x) => !x.alive && !x.removed).sort(egirReviveScan)) {
      if (revives >= max) break;
      revive(u);
    }
  });
  battle.on('death', (c) => {
    const u = c.unit;
    if (c.reason !== 'killed' || c.revivedBy || !memberOps.has(u) || knockedOut.has(u)) return;
    knockedOut.add(u);
    if (start.depth > 0) { batch.push(u); return; }
    if (revives >= max || u.alive || u.removed) return;
    revive(u);
  }, { priority: 11 });
}

// =====================================================================================================================
// 叙拉古

/**
 * Does a member's damage instance try the tier-6 proc? PRTS 盟约记录 叙拉古: "※仅在造成普通伤害时尝试造成来源为干员自身的
 * 真实附加伤害和恐惧", "每次造成普通伤害时尝试触发" — 普通伤害 is the attack type NORMAL (PRTS 伤害分类: the default type,
 * group damage included unless it is 溅射), not "a normal attack" (community report 「叙拉古盟约真伤概率数值没有正确递增
 * 成长」, GitHub #79: it rolled on normal attacks only). So skill hits roll — 德克萨斯 剑雨, 缄默德克萨斯's bursts and
 * sword rain, 阿罗玛 S1 / S2, 忍冬 S1 / S2, 伺夜 S3 — and so do 荒芜拉普兰德's S3 drone attacks (PRTS 备注 "不属于普通攻击/
 * 技能直接伤害": neither an attack nor skill damage, still 普通伤害). Not: 溅射 (`isSplash`); 持续伤害 (tags dot / periodic:
 * 荒芜拉普兰德's S3 pulse, PRTS 备注 "持续法术伤害"; 缄默德克萨斯 S1, "伤害分类为法术持续伤害"); 附加伤害 (tag `addition`:
 * 拉普兰德's module, 忍冬's 追凶 — PRTS "法术附加伤害"; item procs and the bonds' riders, own proc included [ASSUMED: 附加,
 * PRTS gives no class]); element damage; 无来源 damage (坚守's thorns); 流失.
 */
function siracusaRolls(dmg) {
  if (!dmg || dmg.isSplash || dmg.sourceless || dmg.type === 'element' || dmg.type === 'elemental') return false;
  const tags = dmg.tags;
  if (!Array.isArray(tags)) return true;
  for (let i = 0; i < tags.length; i++) {
    const t = tags[i];
    if (t === 'dot' || t === 'periodic' || t === 'addition' || t === 'item' || t === 'hpLoss') return false;
    if (typeof t === 'string' && t.startsWith('bond:')) return false;
  }
  return true;
}

/**
 * 业主 2026-10-31（超限 V2）：叙拉古的两条新数值（超限专属）。
 *  · `SIRA_CUR_HP_SHARE`：真伤里补的那一份「目标当前生命值的 0.2%」。
 *  · `SIRA_ATK_PER_LAYER`：3 人档起的「每层 +0.1% 攻击力」。
 * 普通 / 湮灭 / 炸惊都不读这两个常量。
 */
const SIRA_CUR_HP_SHARE = 0.002;
const SIRA_ATK_PER_LAYER = 0.001;
/** 炸惊 叙拉古「隐匿中 / 脱离隐匿 N 秒内 攻击力+X%」的重算间隔（秒）：匿踪起止不在事件里，只能每拍看一次。 */
const SIRA_HIDE_POLL = 0.25;

function installSiracusa(battle, pid, bb, members) {
  const memberSet = new Set(members);
  const six = reached(battle, pid, 'siracusaShip', bb.power_bond_char_cnt);
  const end = num(bb.end_duration, 0);
  // 业主 2026-10-31（超限 V2）：「3 人档补 0.1%/层攻击力」。超限专属；3 人档（本条 activeCount）起就发，
  // 6 人档同样生效（层数越高越强，与 6 人档的真伤是两个独立通道）。普通 / 湮灭 / 炸惊：不发这条 buff。
  if (battle.flags && battle.flags.overlimit) {
    const applyAtk = () => {
      const atk = SIRA_ATK_PER_LAYER * S.bondLayers(battle, pid, 'siracusaShip');
      for (const u of members) S.passiveBuff(battle, u, 'bond:siracusa:atk', S.directMods({ atk }));
    };
    applyAtk();
    onLayers(battle, pid, 'siracusaShip', applyAtk);
  }
  battle.on('deploy', ({ unit }) => {
    if (!memberSet.has(unit)) return;
    const L = S.bondLayers(battle, pid, 'siracusaShip');
    const dur = num(bb.base_duration, 0) + num(bb.duration_per_stack, 0) * L;
    if (!(dur > 0)) return;
    battle.addBuff(unit, { key: 'bond:siracusa', duration: dur, mods: { aspd: num(bb.base_attack_speed, 0) + num(bb.attack_speed_per_stack, 0) * L } });
    if (!six) return;
    unit.mem.siraStealthEnd = Infinity;
    const off = ({ unit: u }) => { u.mem.siraStealthEnd = battle.time; };
    battle.addBuff(unit, { key: 'bond:siracusa:stealth', duration: dur, flags: { stealth: true }, status: 'stealth', onExpire: off, onRemove: off });
  });
  if (!six) return;
  // 炸惊（`siracusaShip.zj.bb`）：6 人档「【叙拉古】干员隐匿状态下和脱离隐匿 `end_duration` 秒内攻击力增加
  // `zj_hide_atk_pct + zj_hide_atk_per_stack×层数`（受层数影响）」。
  // 时间窗就用这条盟约自己记的那个：`unit.mem.siraStealthEnd`（部署时置 Infinity，隐匿 buff 结束时写 `battle.time`，
  // 见上面的 `off`），宽限是 `end_duration`。每 SIRA_HIDE_POLL 秒重算一次并 `passiveBuff`（同 key 替换 ⇒ 幂等）——
  // 不用固定时长的 buff：隐匿可能在两次部署之间就结束了（出手 / 撤退 / 换位），那样会多给。层数每拍现读。
  // [ASSUMED] 加成落在**面板攻击力**上（0.25 s 一拍刷新）；文案说的「攻击力增加」按面板读，而不是伤害乘区。
  // 官方 / 湮灭 / 超限没有这两个键 ⇒ 不注册定时器，逐位不变。
  const hideAtk = num(bb.zj_hide_atk_pct, 0), hidePer = num(bb.zj_hide_atk_per_stack, 0);
  if (hideAtk !== 0 || hidePer !== 0) {
    const key = 'bond:siracusa:hide-atk';
    const tickHide = () => {
      const pct = hideAtk + hidePer * S.bondLayers(battle, pid, 'siracusaShip');
      for (const u of members) {
        const on = u.alive && (u.s.flags.stealth || battle.time <= num(u.mem.siraStealthEnd, -Infinity) + end + 1e-9);
        if (on && pct !== 0) S.passiveBuff(battle, u, key, S.directMods({ atk: pct }));
        else battle.removeBuff(u, key);
      }
    };
    tickHide();
    battle.every(SIRA_HIDE_POLL, tickHide);
  }
  // 业主 2026-10-31（超限 V2）：真伤触发基础概率 3% → **10%**（普通模式保持数据里的 3%）。
  const probMul = battle.flags && battle.flags.overlimit ? (0.1 / Math.max(1e-9, num(bb.prob, 0.03))) : 1;
  const c = prdConstant(num(bb.prob, 0) * probMul);
  if (!(c > 0)) return;
  const st = { n: 0 };
  const onDmg = (ctx) => {
    const u = ctx.source, t = ctx.target, dmg = ctx.dmg;
    if (!isEnemyTarget(t) || !siracusaRolls(dmg)) return;
    const hidden = u.s.flags.stealth || battle.time <= num(u.mem.siraStealthEnd, -Infinity) + end + 1e-9;
    if (!hidden) return;
    st.n++;
    if (!(battle.rng() < Math.min(1, c * st.n))) return;
    st.n = 0;
    // 业主 2026-10-31（超限 V2）：真伤 = (5000 + 50×层数) + **目标当前生命值的 0.2%**；
    // 精英/首领仍按 250 万封顶（那是上一轮业主自己定的上限，本轮没改）。普通 / 湮灭 / 炸惊：只有 (5000 + 50×层数)。
    // [ASSUMED] 「补 0.2% 当前生命值」读作**替换**上一轮的「0.5% 目标最大生命」（业主给的是最终数值；
    // 若本意是两者叠加，把 SIRA_CUR_HP_SHARE 之外的旧项加回来即可 —— 见报告）。
    const infSira = !!(battle.flags && battle.flags.overlimit);
    const base = num(bb.base_damage, 0) + num(bb.damage_per_stack, 0) * S.bondLayers(battle, pid, 'siracusaShip');
    let amount = base;
    if (infSira) {
      const curHp = Math.max(0, num(t.hp, 0));
      const isElite = t.isBoss || (t.def && t.def.rank && t.def.rank !== 'NORMAL');
      amount = base + curHp * SIRA_CUR_HP_SHARE;   // +0.2% 当前生命值
      if (isElite) amount = Math.min(amount, 2_500_000);   // 精英/首领至多 250 万
    }
    S.fxOn(battle, 'bondProc', t, 'bond:siracusaShip', 'assassin', { from: u.id, amount });
    if (amount > 0) battle.dealDamage(u, t, { amount, type: 'true', canDodge: false, tags: ['bond:siracusa'] });
    if (t.alive && num(bb.fear, 0) > 0) {
      const feared = battle.applyStatus(t, 'fear', { duration: num(bb.fear, 0), source: u });
      // 超限：目标免疫控制 → 改为【血迹清算】追加等额真实伤害
      if (infSira && feared === false && amount > 0) {
        battle.dealDamage(u, t, { amount, type: 'true', canDodge: false, tags: ['bond:siracusa:blood'] });
      }
    }
  };
  for (const u of members) onUnitDamaged(battle, u, onDmg);
}

// =====================================================================================================================
// 卡西米尔

function installKazimierz(battle, pid, bb, members) {
  const st = { deploys: 0 };
  // 业主 2026-10-31（超限 V2）：「卡西米尔攻击力乘区全翻倍」。这里没有「×乘区」这种东西 —— 攻击力是
  // `min(上限, 部署次数 × 每次部署加成)` 的一条直接乘算 atkPct，两块（每次部署 `atk_when_born` 0.2 与上限
  // `base_max_atk_when_born 0.5 + 0.01×L`）**都 ×2**：只翻「每次部署」在 L < 470 时上限先咬住、等于没改；
  // 只翻上限则在 L > 470 时没变化。业主原话里的「突袭相关乘区」= 另一条盟约【突袭】的再部署乘区
  // （bonds/addon/battle.js raidMods，`1 + 0.25 + 0.01L`），同一轮一并 ×2（见该处注释）。
  // 普通 / 湮灭 / 炸惊：KAZ_ATK_SCALE = 1，逐位等于改动前。
  const KAZ_ATK_SCALE = battle.flags && battle.flags.overlimit ? 2 : 1;
  // 炸惊（`kazimierzShip.zj.bb`）：
  //   · `atk_when_born_per_stack`：每次部署的加成本身随层数涨（文案「每次部署的加成也随层数提升，每层+0.5%」）——
  //     即「每次部署 +（atk_when_born + per_stack×L）」而不是固定 atk_when_born。层数读实时值，所以已经部署过的次数
  //     也一起吃新层数（与文案「随层数提升」同口径，`deploys` 只数次数）。
  //   · `double_deploy`：<在场 6 名不同【卡西米尔】干员>「每次部署计为 N 次部署」（数据 1 ⇒ 计 2 次）。
  // 官方 / 湮灭 / 超限没有这两个键 ⇒ perStack = 0、double = 1 ⇒ 逐位等于改动前。
  const perStack = num(bb.atk_when_born_per_stack, 0);
  // 「每次部署计为 2 次部署」挂在 6 人档所以要求那一档已达成；官方 0 ⇒ 恒为 1。
  const deployStep = num(bb.double_deploy, 0) > 0 && reached(battle, pid, 'kazimierzShip', bb.power_bond_char_cnt) ? 2 : 1;
  const apply = () => {
    const L = S.bondLayers(battle, pid, 'kazimierzShip');
    const cap = (num(bb.base_max_atk_when_born, 0) + num(bb.max_atk_when_born_per_stack, 0) * L) * KAZ_ATK_SCALE;
    const each = (num(bb.atk_when_born, 0) + perStack * L) * KAZ_ATK_SCALE;
    const bonus = Math.max(0, Math.min(cap, st.deploys * each));
    if (!(bonus > 0)) return;
    for (const u of members) S.passiveBuff(battle, u, 'bond:kazimierz', S.directMods({ atk: bonus }));
  };
  battle.on('deploy', ({ unit }) => {
    if (!S.isOp(unit) || unit.ownerId !== pid) return;
    st.deploys += deployStep;
    apply();
  });
  onLayers(battle, pid, 'kazimierzShip', apply);
  if (!reached(battle, pid, 'kazimierzShip', bb.power_bond_char_cnt)) return;
  const iv = num(bb.damage_interval, 0), radius = num(bb.range_radius, 0), scale = num(bb.damage_atk_scale, 0), stun = num(bb.stun, 0);
  if (iv > 0 && scale > 0) {
    battle.every(iv, () => {
      for (const m of members) {
        if (!S.onField(m) || !m.blocking || !m.blocking.length) continue;
        const hits = battle.foesInRadius(m.x, m.y, radius);
        if (!hits.length) continue;
        const amount = scale * m.s.atk;
        for (const e of hits) {
          if (!e.alive) continue;
          battle.dealDamage({ source: m, target: e, amount, type: 'true', attackType: 'NORMAL',
            applyWay: 'NONE', dodgeMode: 'ignore', isSplash: true, tags: ['bond:kazimierz'] });
          if (e.alive && stun > 0) battle.applyStatus(e, 'stun', { duration: stun, source: m });
        }
        S.fxOn(battle, 'aoe', m, 'bond:kazimierzShip', 'pulse', { radius, dmgType: 'true', n: hits.length });
      }
    });
  }
  const pure = num(bb.pure_atk_scale, 0);
  if (!(pure > 0)) return;
  const onDmg = (ctx) => {
    const u = ctx.source, t = ctx.target, dmg = ctx.dmg;
    if (!dmg || isHpLoss(dmg) || damageAttackType(dmg) !== 'NORMAL' || dmg.type === 'element'
      || !isEnemyTarget(t) || ownTag(dmg, 'bond:kazimierz')) return;
    if (u.blocking && u.blocking.length) return;
    // [ASSUMED] Retain the legacy damaged-listener timing; PRTS settles class/source, not this relative phase.
    battle.dealDamage({ source: null, credit: u, target: t, amount: pure * u.s.atk, type: 'true',
      attackType: 'ADDITION', applyWay: 'NONE', calculation: 'precomputed', dodgeMode: 'ignore',
      origin: dmg, tags: ['bond:kazimierz'] });
  };
  for (const u of members) onUnitDamaged(battle, u, onDmg);
}

// =====================================================================================================================
// entry points

const INSTALLERS = Object.freeze({
  yanShip: installYan,
  sargonShip: installSargon,
  victoriaShip: installVictoria,
  kjeragShip: installKjerag,
  lateranoShip: installLaterano,
  egirShip: installEgir,
  siracusaShip: installSiracusa,
  kazimierzShip: installKazimierz,
});

export function install(battle) {
  if (!battle || !Array.isArray(battle.players)) return;
  const version = S.isVersionData();
  for (const p of battle.players) {
    const pid = p.playerId;
    if (!p.bonds || typeof p.bonds !== 'object') continue;
    for (const [bondId, fn] of Object.entries(INSTALLERS)) {
      if (!S.bondActive(battle, pid, bondId)) continue;
      const members = S.bondMembers(battle, pid, bondId);
      if (!members.length) continue;
      if (version) {
        // the player's record: a 规程 strategy's 指令 may replace the effect (auto_chess_effect_replace →
        // input.bondEffectOverrides, bandCommands.js; support playerBondRecord swaps effectId and buffs)
        const bondRec = S.playerBondRecord(battle, pid, bondId);
        const effectId = bondRec?.effectId ?? null;
        if (reg.installEffect(battle, pid, bondId, effectId, members)) continue;
        // The bond record wins when it still carries the 盟约 key (上半 炎 has no ex_bond_char_cnt). A band
        // swap only changes effectId, so the copied season buffs lack that key and the effect record is used.
        const legacyKey = BUFF_KEYS[bondId];
        const effectRec = S.effectRecord(effectId);
        const onBond = legacyKey ? S.buffParams(bondRec, legacyKey) : null;
        let swapped = onBond || (legacyKey ? S.buffParams(effectRec, legacyKey) : null);
        if (swapped) {
          // bondeffect_yan keeps 炎佑's counts on a second buff. The main buff is only the ATK ratio.
          if (bondId === 'yanShip' && !(num(swapped.power_bond_char_cnt) > 0)) {
            const spawn = S.buffParams(onBond ? bondRec : effectRec, 'act1autochess_bond_eff_yan[spawn]');
            if (spawn) swapped = { ...swapped, ...spawn };
          }
          fn(battle, pid, swapped, members);
          continue;
        }
      }
      const bb = p.input?.bondEffectOverrides ? S.buffParams(S.playerBondRecord(battle, pid, bondId), BUFF_KEYS[bondId]) : bondBb(bondId);
      if (!bb) continue;
      fn(battle, pid, bb, members);
    }
  }
  if (version) reg.installExtra(battle);
}

/**
 * 维多利亚 hammer milestones: every `layer` layers pay `count` item(s) of `pool` once (counter = milestones paid).
 * A bond effect, so it pays only while 维多利亚 is active (official tip "叠加的盟约…只有在盟约被激活时才会发挥作用");
 * milestones crossed while it was inactive ("无需激活" sources such as 烛煌) are paid as soon as it lights up — the
 * onActiveBonds hook of the recompute that activated it, e.g. placing the third member in prep (the maintainer's report
 * of the official game, 2026-10-15; research 02 §3.3 / §8 Q7: the payout counts layers added while inactive) — and
 * the hooks below catch up anything a capped nested dispatch skipped; same rule as 远见 / 奇迹 (addon/meta.js).
 */
export function payHammers(ctx) {
  if (!ctx.bondActive('victoriaShip')) return 0;
  const p = S.buffParams(ctx.data?.bonds?.victoriaShip ?? S.bondRecord('victoriaShip'), VICTORIA_REWARD_KEY);
  const step = Math.floor(num(p?.layer, 0));
  if (!p || !(step > 0)) return 0;
  // 业主 2026-10-19：锤子至多 30 件（750 层）—— 后期没人带得下，
  // 超出的层数改走 installVictoria 的「每 50 层 +1% 伤害」，不再发锤。
  const HAMMER_CAP = 30;
  const due = Math.min(HAMMER_CAP, Math.floor(ctx.layers('victoriaShip') / step));
  // [ASSUMED] DESIGN §32.5: each milestone pays at most the official `count` cap. Official count is 1.
  const count = Math.min(bbCap('count'), Math.max(0, Math.floor(num(p.count, 1))));
  let granted = 0;
  // re-read the counter every milestone: grantItem dispatches onGain, which re-enters this function (nested payments
  // must not be paid twice by the outer loop)
  for (let guard = 0; guard < 100; guard++) {
    const paid = ctx.counter(VICTORIA_COUNTER);
    if (paid >= due) break;
    ctx.setCounter(VICTORIA_COUNTER, paid + 1);
    for (let i = 0; i < count; i++) {
      const id = ctx.rollItem({ pool: p.pool });
      // onPrepEnd: grantItem stows this and does not merge until the next prep start, so a second copy does not
      // take an equipped hammer off for the fight (effectsMeta _deferItemMerge). [ASSUMED] every item that hook grants.
      if (id && ctx.grantItem(id, { source: 'bond:victoriaShip' })) granted++;
    }
  }
  if (granted && typeof ctx.toast === 'function') ctx.toast(msg('【维多利亚】获得{n}件维式重锤', { n: granted }), 'info');
  return granted;
}

/**
 * Hooks on which owed hammers are (caught up and) paid; onLayers only for 维多利亚's own gains; onActiveBonds when the
 * active set changes (the bond lighting up — payHammers reads the counter, so the hammer of a milestone comes once
 * however often the bond goes off and on again).
 */
const HAMMER_HOOKS = Object.freeze(['onLayers', 'onActiveBonds', 'onRoundStart', 'onPrepStart', 'onPrepEnd', 'onBuy', 'onGain', 'onSold', 'onMerge']);

export function registerMeta(registry) {
  const prev = typeof registry.get === 'function' ? registry.get('bond:victoriaShip') : null;
  const handler = { ...(prev || {}) };
  for (const hook of HAMMER_HOOKS) {
    const before = prev && typeof prev[hook] === 'function' ? prev[hook] : null;
    handler[hook] = function hammers(ctx, ev) {
      if (before) before.call(this, ctx, ev);
      if (hook === 'onLayers' && !(ev && ev.bondId === 'victoriaShip')) return;
      payHammers(ctx);
    };
  }
  registry.bond('victoriaShip', handler);
  // 谢拉格不融冰 uses the same reward buff, only on the effect that carries it (kjerag_2). payKjeragIce no-ops without
  // that key, so a 盟约 谢拉格 and a swap back to bondeffect_kjerag pay nothing.
  const prevIce = typeof registry.get === 'function' ? registry.get('bond:kjeragShip') : null;
  const ice = { ...(prevIce || {}) };
  for (const hook of HAMMER_HOOKS) {
    const before = prevIce && typeof prevIce[hook] === 'function' ? prevIce[hook] : null;
    ice[hook] = function kjeragIce(ctx, ev) {
      if (before) before.call(this, ctx, ev);
      if (hook === 'onLayers' && !(ev && ev.bondId === 'kjeragShip')) return;
      reg.payKjeragIce(ctx);
    };
  }
  registry.bond('kjeragShip', ice);
}

reg.bindLegacy({
  yan: installYan,
  sargon: installSargon,
  kjerag: installKjerag,
  siracusa: installSiracusa,
  kazimierz: installKazimierz,
  egir: installEgir,
  victoria: installVictoria,
});
