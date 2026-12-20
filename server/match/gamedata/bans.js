import { ANNIHILATION_DIFFICULTY, annModOn } from '../../../shared/annihilation-constants.js';
import { isDuelMode, duelBandAllowed } from '../../../shared/duel-constants.js';
import { RULE_SWITCHES } from '../../../shared/plugins/rules.js';
import { diyBringLimitsOf } from '../../../shared/diyBring.js';
import { numOr } from './roster.js';
import { DEFAULTS } from './economy.js';

export class Bans {
  // ---- 湮灭专属 mod（docs/ANNIHILATION-MODS.md §2.2）------------------------------------------------

  /**
   * One of the four RULE switches as THIS room reads it (docs/ANNIHILATION-MODS.md §2.2a). Precedence, lowest first:
   *   ① the official default — `RULE_SWITCHES[name].options[0]`;
   *   ② the mode's `annRules` (data-side; absent today);
   *   ③ the room's `annMods` (`true` = take `options[1]`);
   *   ④ the plugin content set's `rules[name]` — STRONGEST, so a content plugin keeps overriding whatever the room chose
   *      (the priority every existing plugin already relies on).
   * Only an ANNIHILATION match has ②/③. This switch is about the PAIRING a 变形同构体 grants (and, for the 'plus'
   * option, its slot); 炸惊模拟's third equip slot (`morphEquipSlot`) is deliberately NOT expressed here — the slot
   * arithmetic reads `morphEquipSlot` explicitly (player/items.js, invariants.js, bot.js `slotFree`), so a 炸惊 room keeps
   * the official pairing (every worn item's `giveBondId` still counts). For every mode this returns exactly what
   * `ruleOption(contentRules, name)` returned before, so the official four difficulties are byte-identical.
   * @param {'shopBias'|'prepLoadout'|'morphPairing'|'unequip'} name
   * @returns {string} one of that switch's `options`
   */
  rulesOf(name) {
    const spec = Object.prototype.hasOwnProperty.call(RULE_SWITCHES, name) ? RULE_SWITCHES[name] : null;
    const fallback = spec ? spec.options[0] : null;
    if (!spec) return fallback;
    let value = fallback;
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY) {
      const fromMode = this._annRules && this._annRules[name];
      if (typeof fromMode === 'string' && spec.options.includes(fromMode)) value = fromMode;
      if (this.annMods[name] === true) value = spec.options[1];
    }
    // 炸惊模拟 规则7 的第三格**不由 rulesOf 表达**: the slot arithmetic (`morphEquipSlot`) is read explicitly by
    // player/items.js `_slotPolicy` / invariants.js / bot.js `slotFree`, and it must NOT leak into this switch — the
    // `plus` option also changes which bonds a 变形同构体 pairing GRANTS (leftmost only), while 炸惊 keeps the official
    // pairing (every other item's giveBondId still counts). Decoupling the two is the lead's decision of 2026-11-03:
    // rulesOf answers only what annRules / annMods / the content set declare, so 炸惊's prep view and the battle spec
    // (`_morphBattleOpt`) both stay on the official pairing.
    // ④ the plugin content set wins — a declared option is validated by the plugin loader; an unrecognised one falls back.
    const fromContent = this._contentRules && this._contentRules[name];
    if (typeof fromContent === 'string' && spec.options.includes(fromContent)) return fromContent;
    return value;
  }

  /**
   * One of the four CONTENT mods (`egirBuff` / `commsPriority` / `rhodesShip` / `kazdelShip`) — booleans that are NOT
   * `RULE_SWITCHES` members, so reading them through `rulesOf` would always answer the official default and the mod would
   * be silently dead (docs/ANNIHILATION-MODS.md §2.2a: 「用 rulesOf 读永远是空（静默 bug）」).
   * 缺省：`ANN_MOD_DEFAULT_ON` 的两条（罗德岛 / 卡兹戴尔新盟约）**开**，其余关；房间的显式值（`true` / `false`）压过缺省，
   * 所以 `{ kazdelShip: false }` 能真的把它关掉（`normalizeAnnMods` 会把 `false` 留下来，见 server/lobby.js）。
   * @param {'egirBuff'|'commsPriority'|'rhodesShip'|'kazdelShip'|'comms'} name
   * @returns {boolean}
   */
  annMod(name) {
    if (this.mode.difficulty !== ANNIHILATION_DIFFICULTY) return false;
    return annModOn(this.annMods, name);
  }
  /** 规程 noStack bonds have no hidden layer balance; covenant keeps its recorded rules. */
  get regulationLayers() { return this.config.version?.family === 'regulation'; }

  get regulationBondDraw() { return this.config.version?.rules?.bondDraw === 'regulation'; }

  /** Per-tier 选择自编 caps, or null when this data has no CUSTOM_CHECK step and limit map. */
  get diyBringLimits() { return diyBringLimitsOf(this.config); }

  /** Official seconds of 选择自编 (enterSteps CUSTOM_CHECK `time`; 30 on 规程). */
  customCheckSeconds() {
    const steps = this.config?.timers?.enterSteps;
    const step = Array.isArray(steps) ? steps.find((s) => s && s.step === 'CUSTOM_CHECK') : null;
    const t = step && Number(step.time);
    return Number.isFinite(t) && t > 0 ? t : 30;
  }

  /**
   * Regulation: core bonds decide when present; otherwise all add-ons must be grey to exclude the operator.
   * Official multiplayer recording BV1hmWL6fEmQ (00:13 / 01:20): 初雪 is banned with 谢拉格 grey and 协防 lit.
   * Multiple cores retain the operator while any core is lit. Covenant keeps its original joint every-bond rule.
   */
  bondsExclude(rec, off) {
    const bonds = Array.isArray(rec?.bonds) ? rec.bonds : [];
    if (!this.regulationBondDraw) return bonds.length > 0 && bonds.every(b => off.has(b));
    const core = bonds.filter(b => this.bond(b)?.isCore);
    const relevant = core.length ? core : bonds;
    return relevant.length > 0 && relevant.every(b => off.has(b));
  }

  /**
   * Bond bans of a difficulty. 无尽湮灭 bans nothing (所有盟约干员不禁用); the 蚀流 tiers derive the counts from the mode's
   * own eligible pool instead of the fixed 5/7 of config.bans:
   *   蚀流 1–4  core / addon = ceil(total / 3), never below 5
   *   蚀流 5    core / addon = ceil(total / 2), no floor — the largest pressure the ladder knows
   * "core" is the whole core catalogue, "addon" every add-on bond except 绝技 (suntShip); pool.js drawDisabledBonds
   * samples from the same eligible pool, so the fraction and the draw agree.
   */
  bans(difficulty) {
    if (this.endless) return { core: 0, addon: 0 };
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY) {
      const core = this.bondIds.filter((id) => { const bond = this.bond(id); return !!(bond && bond.isCore); }).length;
      const addon = this.bondIds.filter((id) => { const bond = this.bond(id); return !!(bond && !bond.isCore && id !== 'suntShip'); }).length;
      const divisor = this.erosion >= 5 ? 2 : 3;
      const count = (n) => Math.max(divisor === 3 ? 5 : 0, Math.ceil(n / divisor));
      return { core: count(core), addon: count(addon) };
    }
    const b = this.config.bans && this.config.bans[difficulty];
    const d = DEFAULTS.bans[difficulty] || { core: 0, addon: 0 };
    if (!b || typeof b !== 'object') return { ...d };
    return { core: Number.isInteger(b.core) && b.core >= 0 ? b.core : d.core, addon: Number.isInteger(b.addon) && b.addon >= 0 ? b.addon : d.addon };
  }
  get bandDraft() {
    const b = this.config.bandDraft && typeof this.config.bandDraft === 'object' ? this.config.bandDraft : {};
    return {
      skipsPerPlayer: Number.isInteger(b.skipsPerPlayer) && b.skipsPerPlayer >= 0 ? b.skipsPerPlayer : DEFAULTS.bandDraft.skipsPerPlayer,
      // a strategy this mode offers: the configured one, else the default band, else the mode's first (GitHub #1048:
      // 规程's data named 盟约's band_bldsk, which 规程 does not have)
      timeoutBandId: [b.timeoutBandId, this.defaultBandId].find((id) => typeof id === 'string' && this.bandAllowed(id)) ?? this.bandIds()[0] ?? this.defaultBandId,
    };
  }

  /** Band usable in this mode type. */
  bandAllowed(bandId) {
    const b = this.band(bandId);
    if (!b || (isDuelMode(this.modeId) && !duelBandAllowed(b))) return false;
    // 惊变专属策略（data/bands.json `zjOnly: true`，例如「祀」）：只在炸惊模拟里出现（其他难度完全看不到）
    if (b.zjOnly === true && !this.zhajing) return false;
    // 规程 turns a band off per mode (bands.json inactiveModeIds: 30 strategies are not offered in 极速模拟)
    if (Array.isArray(b.inactiveModeIds) && b.inactiveModeIds.includes(this.modeId)) return false;
    const list = Array.isArray(b.modeTypeList) ? b.modeTypeList : null;
    if (!list) return true;
    return list.includes(this.isSolo ? 'SINGLE' : 'MULTI');
  }

  bandIds() {
    const bands = this.raw.bands && typeof this.raw.bands === 'object' ? this.raw.bands : {};
    return Object.keys(bands).filter((id) => this.bandAllowed(id)).sort((a, b) => numOr(bands[a].sortId, 99) - numOr(bands[b].sortId, 99) || (a < b ? -1 : 1));
  }
}
