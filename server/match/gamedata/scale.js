import { ANNIHILATION_DIFFICULTY } from '../../../shared/annihilation-constants.js';
import { INFINITE_BOND_LAYER_CAP, OVERLIMIT_DIFFICULTY } from '../../../shared/infiniteMode.js';
import { numOr, posIntOr } from './roster.js';

/**
 * Multiplier of bloodPoint[difficulty] for the shared leader pool (DESIGN §20.10, §25.13.4), from config bossHpScale —
 * each key from the mode's entry first, then the global one; the defaults are the current rule:
 *   solo   `solo` (1: the table value — one player's share);
 *   co-op  `perPlayer` true (the owner's decision of 2026-10-06, adopting PR #209 by @qingjingshenghuo): `coop` (1) × the
 *          players alive when the fight starts — bots and AI 托管 seats count, eliminated and departed seats do not —
 *          at most `aliveFull` (4); a count left out means a full team;
 *          `perPlayer` false: the fixed pool of 0.1.x (「保持固定血量」, restorable with `solo` 0.25): `coop` whatever the
 *          count, × min(alive, aliveFull) / aliveFull with `aliveScaling`.
 * @param {object|null|undefined} modeScale config.modes[modeId].bossHpScale
 * @param {object|null|undefined} cfgScale config.bossHpScale
 * @param {boolean} isSolo
 * @param {number} [aliveCount] alive players at the Final Assault / Hidden Core start (co-op)
 * @returns {number}
 */
export function bossPoolShareOf(modeScale, cfgScale, isSolo, aliveCount) {
  const ms = modeScale && typeof modeScale === 'object' ? modeScale : {};
  const cs = cfgScale && typeof cfgScale === 'object' ? cfgScale : {};
  const pick = (k, d) => (Number.isFinite(ms[k]) && ms[k] > 0 ? ms[k] : Number.isFinite(cs[k]) && cs[k] > 0 ? cs[k] : d);
  const flag = (k, d) => (typeof ms[k] === 'boolean' ? ms[k] : typeof cs[k] === 'boolean' ? cs[k] : d);
  if (isSolo) return pick('solo', 1);
  const full = Math.max(1, Math.floor(pick('aliveFull', 4)));
  const n = Number(aliveCount);
  const alive = Number.isFinite(n) && n >= 1 ? Math.min(full, Math.floor(n)) : full;
  if (flag('perPlayer', true)) return pick('coop', 1) * alive;
  return pick('coop', 1) * (flag('aliveScaling', false) ? alive / full : 1);
}

/**
 * 无尽湮灭 (蚀流 6): how much every decision raises the escalation once the relic catalogue is exhausted — allies' ATK/HP
 * and the enemies' HP/ATK/DEF, per decision (server/match/relics.js applyEndlessEscalation). 0.2 = +20 %.
 */
export const ENDLESS_ESCALATION_STEP = 0.2;

/**
 * 蚀流 1–30: the enemy exponent ladder — attack 1.2^e, health 1.25^e (solo) / 1.3^e (alliance); index = round − 1.
 * R1–R30 read these tables unchanged, and every round past them continues the same "one step every two rounds" rule
 * through erosionTailExponent — 无尽湮灭 simply never leaves that tail. 独立模式's health ladder is the attack one.
 */
const EROSION_ATK_EXP = [1, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 16, 17, 17, 18, 18, 19, 19, 20, 20, 21];
const EROSION_HP_EXP_COOP = [1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 16, 17, 17, 18, 18, 19, 19, 20, 20, 21];
/**
 * The exponent past the table's end: continue from its last step (21), +1 every 2 rounds —
 * R31/32 = 22, R33/34 = 23, R35/36 = 24 … with no end (that tail is what 无尽湮灭 runs on).
 * @param {number} i index = round − 1
 * @returns {number}
 */
const erosionTailExponent = (i) => EROSION_ATK_EXP[EROSION_ATK_EXP.length - 1] + Math.floor((i - EROSION_ATK_EXP.length) / 2) + 1;

/**
 * 蚀流 `round`'s enemy exponent e: the tables above up to R30, erosionTailExponent after it.
 * @param {number} round
 * @param {boolean} [coop] the alliance ladder (1.3 health)
 * @returns {number}
 */
export const erosionExponent = (round, coop = false) => {
  const i = Math.max(0, Math.floor((Number(round) || 1) - 1));
  const table = coop ? EROSION_HP_EXP_COOP : EROSION_ATK_EXP;
  return i < table.length ? table[i] : erosionTailExponent(i);
};

/**
 * 超限对局在一份 config.modes 里跑的那个官方模式 id（同队型的绝境）。纯函数：GameData.abyssModeId 与
 * server/lobby.js startMatch（建 Match 之前就要定 modeId）读同一个答案。
 *
 * 盟约四期：`mode_single_abyss` / `mode_multi_abyss`（与 shared/constants.js modeIdFor 同一答案，零位移）。
 * 规程（act3）：单人没有 `mode_single_abyss`，绝境是 `mode_single_15..20` 六档（同 difficulty ABYSS）——
 * 取 sortId 最小者（规程等级15）[ASSUMED：六档只差盟约禁用与战场轮换，回合表 / 敌人数值同一份；
 * 超限要的是回合表与 leader 模板，取第一档即可]。同盟仍是 `mode_multi_abyss`。
 * 没有同队型的绝境官方模式时返回 null（调用方退回 modeIdFor 的旧答案，与改前一致）。
 * @param {any} modes config.modes
 * @param {boolean} solo
 * @returns {string | null}
 */
export function abyssModeIdOf(modes, solo) {
  if (!modes || typeof modes !== 'object') return null;
  const legacy = solo ? 'mode_single_abyss' : 'mode_multi_abyss';
  if (modes[legacy] && modes[legacy].difficulty === OVERLIMIT_DIFFICULTY) return legacy;
  const prefix = solo ? 'mode_single_' : 'mode_multi_';
  return Object.keys(modes)
    .filter((id) => id.startsWith(prefix) && modes[id] && modes[id].difficulty === OVERLIMIT_DIFFICULTY && id !== legacy)
    .sort((a, b) => (Number(modes[a].sortId) - Number(modes[b].sortId)) || (a < b ? -1 : 1))[0] || null;
}

export class Scale {
  /**
   * Leader HP pool multiplier — always 1 (no custom balance). Kept for callers written against the old tuning layer
   * (finalAssault.bossPoolHp); use `bossPoolHp` / `bossPoolShare` for the official pool.
   * @deprecated
   */
  bossHpMul(bossId) { // eslint-disable-line no-unused-vars
    return 1;
  }

  /**
   * Shared leader HP pool (DESIGN §20.10, §25.13.4): ONE pool for every boss field of the match (official tip "最终攻势中，
   * 所有人将一起对敌方领袖造成伤害"; the mirrored copies of a pair field share it — notice 5114 "两侧的敌方领袖共享生命值
   * （敌方领袖的总生命值不变）", which is about those copies). Size = bloodPoint[difficulty] × bossPoolShare: the table value
   * per player alive when the fight starts (the owner's decision of 2026-10-06, PR #209; it replaces the fixed pool of
   * 「保持固定血量」, which config bossHpScale restores — bossPoolShareOf); `aliveCount` omitted ⇒ a full team. Leaders are
   * never scaled by enemyScale ("领袖单位于服务器的生命值加成不受上述加成影响").
   * @param {string} bossId
   * @param {number} [aliveCount] alive players at the Final Assault / Hidden Core start (co-op)
   * @returns {number}
   */
  bossPoolHp(bossId, aliveCount, round) {
    const boss = this.boss(bossId);
    const scale = this.mode.bossHpScale;
    if (this.zhajing && scale) {
      // [ASSUMED] 炸惊固定基数替代血点，仍应用普通和隐藏倍率。旧配置沿用绝境血点。
      const base = scale.baseHp ?? boss?.bloodPoint?.ABYSS;
      if (Number.isFinite(base) && base > 0) {
        const hidden = this.mode.hiddenBossWeights?.[bossId] > 0;
        const mul = (scale.hpMul ?? 1) * (hidden ? this.mode.hiddenBossHpMul ?? 1 : 1);
        return Math.max(1, Math.round(base * mul * this.bossPoolShare(aliveCount)));
      }
    }
    const diff = this.difficulty;
    // 规程 lists the pool per mode (bloodByMode: 规程等级 1–20 share a difficulty, not a pool); 盟约 per difficulty
    let base = Number.isFinite(boss?.bloodByMode?.[this.modeId]) ? boss.bloodByMode[this.modeId] : null;
    if (base == null && boss && boss.bloodPoint && Number.isFinite(boss.bloodPoint[diff])) base = boss.bloodPoint[diff];
    if (base == null && boss && boss.bloodPoint) base = Object.values(boss.bloodPoint).find((v) => Number.isFinite(v)) ?? null;
    if (base == null) base = 500000;
    return Math.max(1, Math.round(base * this.bossPoolShare(aliveCount)));
  }

  /**
   * Multiplier of bloodPoint for the leader pool (see bossPoolHp; the rule and the config keys: bossPoolShareOf).
   * @param {number} [aliveCount]
   */
  bossPoolShare(aliveCount) {
    if (this.zhajing && !this.isSolo && this.mode.bossHpScale?.ladder?.noCap) {
      return Number.isFinite(aliveCount) ? Math.max(1, Math.floor(aliveCount)) : this.config.bossHpScale?.aliveFull ?? 4;
    }
    return bossPoolShareOf(this.mode.bossHpScale, this.config.bossHpScale, this.isSolo, aliveCount);
  }

  /**
   * The mode's own battle rules (config.modes[m].annihilation — 湮灭模拟), or null for every official mode:
   *   fog            { afterReal, rampReal, maxRatio, targets } — the toxic fog (server/sim/content/hazard.js): it rises
   *                  afterReal REAL seconds into a battle and its damage climbs for rampReal seconds up to maxRatio of a
   *                  unit's MAX HP per second; `targets` 'all' also poisons enemies, 'allies' (the default) only the
   *                  player's half
   *   terrainLethal  factor on every stage mechanic's numbers (devices.js; 5 = 致命级)
   *   chaosTargeting enemies pick their target at random instead of blocker → taunt → latest deployed
   * Defaults mirror the mode's data; `afterReal` is read from the data (the data worker's 60 s) and falls back to the
   * 30 s the fan build used before the block carried the number.
   */
  get annihilation() {
    const a = this.mode.annihilation && typeof this.mode.annihilation === 'object' ? this.mode.annihilation : null;
    if (!a) return null;
    const fog = a.fog && typeof a.fog === 'object' ? a.fog : null;
    const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d);
    return {
      fog: fog ? {
        afterReal: num(fog.afterReal, 30),
        rampReal: num(fog.rampReal, 20),
        maxRatio: Math.min(1, num(fog.maxRatio, 0.2)),
        targets: fog.targets === 'all' ? 'all' : 'allies',
      } : null,
      terrainLethal: num(a.terrainLethal, 1),
      chaosTargeting: a.chaosTargeting === true,
    };
  }

  /**
   * The battle flags a mode adds on top of its DP knobs (Battle opts.flags; the sim reads them, the client runs the same
   * spec), or null when the mode adds none. 湮灭模拟: the fog on every normal / 联防 map of rounds before the Final
   * Assault (the Final Assault's own round and the Hidden Core are exempt), the 致命级 stage mechanics and the enemies'
   * chaotic targeting — all in GAME seconds, so the client and the server agree whatever the battle speed.
   * 无尽湮灭: no fog anywhere — the endless run is already the pressure.
   * @param {'normal'|'unite'|'boss'|'hidden'} kind
   * @param {number} round the match round the field belongs to
   * `annihilation: true` is the mode marker `isAnnihilationBattle` accepts on the sim side — the room's modeId alone
   * would do too, but the explicit flag keeps the gate open for derived fields / specs that carry only the flags
   * (content/enemies/archetypes.js `times`: 次数怪 的次数不吃湮灭的敌方血量倍率).
   * @returns {{ annihilation: true, bondLayerUncapped?: true, terrainLethal?: number, chaosTargeting?: boolean, fog?: { at: number, ramp: number, ratio: number, targets?: 'all' } }|null}
   */
  annihilationFlags(kind, round) {
    const a = this.annihilation;
    if (!a) return null;
    /** @type {{ annihilation: true, bondLayerUncapped?: true, terrainLethal: number, chaosTargeting: boolean, fog?: { at: number, ramp: number, ratio: number, targets?: 'all' } }} */
    const out = { annihilation: true, terrainLethal: a.terrainLethal, chaosTargeting: a.chaosTargeting };
    if (this.unlimitedLayers) out.bondLayerUncapped = true;
    const fogOff = this.endless || kind === 'boss' || kind === 'hidden' || Number(round) >= this.bossRound;
    if (a.fog && !fogOff) {
      out.fog = {
        at: a.fog.afterReal * this.combatTimeScale,
        ramp: a.fog.rampReal * this.combatTimeScale,
        ratio: a.fog.maxRatio,
        ...(a.fog.targets === 'all' ? { targets: 'all' } : {}),
      };
    }
    // 湮灭专属 mod 的内容开关送进战场 (docs/ANNIHILATION-MODS.md §2.2b): the sim cannot see the room, so the battle flags
    // carry them (`battle.flags.annMods.egirBuff` …). Omitted when the room has no explicit key, so every official / 炸惊
    // field keeps exactly the flags object it has today. **显式 boolean 全带**（`true` 与 `false`）：默认开启的两条由
    // shared/annihilation-constants 的缺省表兜底，而「用户把默认开启的那条关掉」只有把 `false` 带进战场才生效
    // （sim 侧 `annModOn` 是「显式压缺省」）。
    const explicit = Object.fromEntries(Object.entries(this.annMods || {}).filter(([, v]) => typeof v === 'boolean'));
    if (Object.keys(explicit).length) out.annMods = Object.freeze(explicit);
    return out;
  }

  // ---- 炸惊模拟 (ZHAJING) ---------------------------------------------------------------------------
  //
  // Every getter below is null / empty unless `this.zhajing` (the mode flag, see the constructor). Nothing here is read
  // by an official mode, and no official mode's data carries the fields, so this block is inert for the vanilla four
  // difficulties (handoff/ZHAJING-SPLIT-PLAN-2026-10-28.md §2 — the same shape as `annihilation`).

  /**
   * 炸惊模拟 规则9: the mode's blanket ×ATK / ×DEF / ×max HP on every operator the player fields, folded into the
   * operator's 白值 (shared/zhajingBase.js; server/sim/battle/players.js applies it to `unit.base`, the client's 干员调配
   * screen shows the same numbers). null for every other mode.
   * @returns {{ hp: number, def: number, atk: number } | null}
   */
  get allyScale() {
    if (!this.zhajing) return null;
    const a = this.mode.allyScale;
    if (!a || typeof a !== 'object') return null;
    const hp = Math.max(0, numOr(a.hp, 1));
    const def = Math.max(0, numOr(a.def, 1));
    const atk = Math.max(0, numOr(a.atk, 1));
    if (hp === 1 && def === 1 && atk === 1) return null;
    return { hp, def, atk };
  }

  /**
   * The mode's own per-bond layer cap; null ⇒ the global BOND_LAYER_CAP of shared/constants.js (999).
   *   * 炸惊模拟 规则1: `config.modes[*].bondLayerCap` (9999);
   *   * 超限模拟: the shared INFINITE_BOND_LAYER_CAP (9999, 业主 2026-10-18) — same per-match mechanism, so an
   *     ordinary room running in the same process is never lifted with it.
   * Read by every layer writer of the match (prep PlayerState.addLayers, the settle of in-battle gains, 联防, the
   * client-result bound, the invariants and the bond views) and passed to a battle as `flags.bondLayerCap`
   * (combat.js / bossRounds.js; the browser's spec carries the same key in clientCombat._startMsg).
   * @returns {number | null}
   */
  get bondLayerCap() {
    if (this.zhajing) return posIntOr(this.mode.bondLayerCap, null);
    return this.overlimit ? INFINITE_BOND_LAYER_CAP : null;
  }

  /**
   * The 炸惊 block a battle needs (rides on `spec.flags`, exactly like `annihilationFlags`): the 白值 scale and the
   * mode's layer cap. null for every mode that is not ZHAJING — an official mode's flags object does not grow a key.
   * @returns {{ allyScale?: { hp: number, def: number, atk: number }, bondLayerCap?: number } | null}
   */
  zhajingFlags() {
    if (!this.zhajing) return null;
    const out = {};
    const as = this.allyScale;
    if (as) out.allyScale = as;
    const cap = this.bondLayerCap;
    if (cap) out.bondLayerCap = cap;
    return out;
  }

  /**
   * Per-round enemy effects from config.enemyScale. `supplyHpMul` is the share of HP from effects that
   * exclude hit-count 器物. Measured 规程 co-op rows also carry the additive ASPD (0 on 标准 / 险境 / 绝境) and
   * the common exclusion list.
   */
  baseEnemyScale(r) {
    // 超限模拟（界面上叫「绝境模拟」）的 R1–R15 用**绝境**的数值曲线（业主 2026-10-19）。
    // 它的 modeId 在真实超限房里已经是 mode_single_abyss / mode_multi_abyss（大厅传 difficulty: ABYSS），
    // 但工具 / 测试路径会拿 HARD 造超限局：HARD 的曲线是每 4 回合跳一档、R1 只有 ×0.8，
    // 打起来前 15 回合几乎不涨；绝境是 R1 ×1.2、几乎每回合都在涨，才配得上「超限」。
    // 只查**同队型**的绝境表（单人 mode_single_abyss / 同盟 mode_multi_abyss）：
    // 同盟不会拿到单人的数值，缺表时退回本模式自己的表（不凭空造表）。
    const table = this.overlimit ? (this.overlimitEnemyScale() || this.mode.enemyScale) : this.mode.enemyScale;
    const e = table && table[String(r)];
    if (!e || typeof e !== 'object') return { hpMul: 1, atkMul: 1, speedMul: 1 };
    const supply = numOr(e.supplyHp, 1);
    const aspdAdd = numOr(e.aspdAdd, 0);
    // 2026-12-18（业主：炸惊下「之前有的话打开」）：包内的 leader 攻/防与每回合出怪量原本由 gamedata 翻成
    // `bossAtkMul` / `bossDefMul` / `countMul`，本仓漏接，于是 data 里的 `bossDef: 9`、`countMul: 1.2` 一直是死键。
    // 只有炸惊的 enemyScale 行带这些键（官方四档的行没有 def/bossDef/countMul），所以官方数值一个字节都不动。
    const def = numOr(e.def, 1);
    const bossAtk = e.bossAtk != null && Number.isFinite(Number(e.bossAtk))
      ? Number(e.bossAtk)
      : (this.mode.bossHpScale && Number.isFinite(Number(this.mode.bossHpScale.atkMul)) ? Number(this.mode.bossHpScale.atkMul) : null);
    const bossDef = e.bossDef != null && Number.isFinite(Number(e.bossDef)) ? Number(e.bossDef) : null;
    const countMul = e.countMul != null && Number.isFinite(Number(e.countMul)) ? Math.max(0, Number(e.countMul)) : null;
    // 炸惊 `enemyResMul {add, cap}`（业主 2026-12-18 定口径：**加算**）：敌方基础法抗 +add，结果夹到 cap。
    // 包内代码认的是 `{mul, upTo}`，与包自己的配置形状不符（所以上游也没生效）；本仓按配置的 add/cap 实现。
    const rm = this.mode && this.mode.enemyResMul && typeof this.mode.enemyResMul === 'object' ? this.mode.enemyResMul : null;
    const resAdd = rm ? Math.max(0, numOr(rm.add, 0)) : 0;
    const resCap = rm && Number.isFinite(Number(rm.cap)) ? Number(rm.cap) : null;
    return {
      hpMul: Math.max(0.01, numOr(e.hp, 1)),
      atkMul: Math.max(0, numOr(e.atk, 1)),
      speedMul: Math.max(0.01, numOr(e.speed, 1)),
      ...(supply > 0 && supply !== 1 ? { supplyHpMul: supply } : {}),
      ...(aspdAdd !== 0 ? { aspdAdd } : {}),
      ...(typeof e.excludeEffect === 'string' ? { roundEnemyExcludeEffect: e.excludeEffect } : {}),
      ...(def !== 1 ? { defMul: Math.max(0, def) } : {}),
      ...(bossAtk != null ? { bossAtkMul: Math.max(0, bossAtk) } : {}),
      ...(bossDef != null ? { bossDefMul: Math.max(0, bossDef) } : {}),
      ...(countMul != null && countMul !== 1 ? { countMul } : {}),
      ...(resAdd > 0 ? { resAdd, ...(resCap != null ? { resCap } : {}) } : {}),
    };
  }

  /**
   * 超限对局在**本版本**里跑的那个官方模式 id（同队型的绝境）。
   *
   * 盟约四期：`mode_single_abyss` / `mode_multi_abyss`（与 shared/constants.js modeIdFor 同一答案，零位移）。
   * 规程（act3）：单人没有 `mode_single_abyss`，绝境是 `mode_single_15..20` 六档（同 difficulty ABYSS）——
   * 取 sortId 最小者（规程等级15）[ASSUMED：六档只差盟约禁用与战场轮换，回合表 / 敌人数值同一份；
   * 超限要的是回合表与 leader 模板，取第一档即可]。同盟仍是 `mode_multi_abyss`。
   * 版本里没有同队型的绝境官方模式时返回 null（调用方退回 modeIdFor 的旧答案，与改前一致）。
   * @returns {string | null}
   */
  get abyssModeId() { return abyssModeIdOf(this.config && this.config.modes, this.isSolo); }

  /**
   * 超限用的绝境曲线表：**同队型**的官方绝境模式（abyssModeId：盟约 = mode_single_abyss / mode_multi_abyss，
   * 规程 = mode_single_15 / mode_multi_abyss）。缺表（数据裁剪 / 老版本）返回 null，调用方退回本模式自己的 enemyScale。
   * @returns {Record<string, object> | null}
   */
  overlimitEnemyScale() {
    const id = this.abyssModeId;
    const rec = id ? this.config.modes[id] : null;
    const table = rec && rec.enemyScale;
    return table && typeof table === 'object' ? table : null;
  }

  /** Enemy multipliers of round r = the official table (baseEnemyScale; no custom multiplier), except 湮灭模拟. */
  enemyScale(r) {
    // 湮灭模拟/蚀流: attack 1.2^e, health 1.25^e (solo) / 1.3^e (alliance), ×1.2 from 蚀流 3 (the tier's +20 % rule).
    // The mode's static enemyScale table stops at R20 and would flatten out past it, so the exponent ladder replaces the
    // table outright — erosionExponent is the R1–R30 table plus its endless tail (one step every two rounds). Speed keeps
    // the base mode's "×1.15 from R3". A mode that is not ANNIHILATION never enters this branch.
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY) {
      const atkE = erosionExponent(r);
      const hpE = erosionExponent(r, !this.isSolo);
      const boost = this.erosion >= 3 ? 1.2 : 1;
      return {
        hpMul: Math.pow(this.isSolo ? 1.25 : 1.3, hpE) * boost,
        atkMul: Math.pow(1.2, atkE) * boost,
        speedMul: Number(r) >= 3 ? 1.15 : 1,
      };
    }
    const base = this.baseEnemyScale(r);
    // 业主 2026-10-21 曾提过「超限每回合 ×1.19 补血量」，但那是一条**不能接**的阶梯，已删除：
    // 接上开关后实测 hpMul = 3.5832 × 1.19^(r−1) —— R16 ×48.7、R20 ×97.6、R60 ×102,690，
    // 而同一份数据上 R16+ 真正在用的 enemyInfiniteScale 是 ×3.80 / ×4.80 / ×33.73
    // （docs/proposals/OVERLIMIT.md §1.5，本次修复的临时探针复测一致）。
    // R16+ 的敌人曲线由 infiniteWaves 自己乘 enemyInfiniteScale（普通波与 Boss 波都乘），
    // 所以这里返回官方表就是设计口径：表只到 R15，R16+ 即 ×1（Boss 随从 flags.enemyScale 也读这条）。
    return base;
  }

  /**
   * Bosses weights for the boss round / hidden round. 无尽湮灭: 全随机 — the data's own weights are ignored and every leader
   * the merged table can field is equally likely, because the run keeps drawing leaders for hundreds of rounds.
   */
  bossWeights(hidden = false) {
    if (this.endless) {
      const rounds = this.mode.rounds && typeof this.mode.rounds === 'object' ? this.mode.rounds : null;
      return (rounds ? Object.keys(this._allBossTemplates(rounds)) : []).filter((id) => this.boss(id)).map((id) => [id, 1]);
    }
    const w = hidden ? this.mode.hiddenBossWeights : this.mode.bossWeights;
    return w && typeof w === 'object' ? Object.entries(w).filter(([id, v]) => this.boss(id) && Number(v) > 0) : [];
  }
}
