// server/match/gamedata.js — typed, defaulted view of data/*.json for the match engine.
//
// Every lookup is an own-property lookup (ids come from client intents) that never throws and returns null for
// unknown ids. Tunables come from data/config.json with the documented defaults (research 00-INDEX §2–§8) when a
// key is missing, so a partial data set (tests, data being regenerated) still yields a working match.
//
// No custom balance (DESIGN §14 corrections, research 08 §6): enemy numbers are the official ones — the PRTS
// per-round enemyScale table of data/config.json, the leader pool = bloodPoint per player alive at the fight's start
// (bossPoolShareOf). data/tuning.json only overrides result titles:
//   titles[titleId]                                                { stat?, rule? } merged over config.titles
// (the former enemyHpMul / enemyAtkMul / enemySpeedMul / bossHpMul / flyPlaceholders knobs were removed; a tuning file
// that still carries them is ignored).

import { getConfig, getMode } from '../data.js';
import { ANNIHILATION_DIFFICULTY, EROSION_MAX, ANN_MOD_DEFAULT_ON, annModOn } from '../../shared/annihilation-constants.js';
import { isDuelMode } from '../../shared/duel-constants.js';
import { ANN_CONTENT_NAMES, ANN_RULE_NAMES } from '../../shared/protocol.js';
import { isZhajingDifficulty, isZhajingMode } from '../../shared/zhajing-constants.js';
import { isShopItem } from '../sim/simdata.js';
import { zjBondView, zjEquipCombos, overlayBondView } from '../../shared/zjBonds.js';
import { mergeData } from '../../shared/plugins/dataUtils.js';
import { numOr, Roster } from './gamedata/roster.js';
import { Economy } from './gamedata/economy.js';
import { Rounds } from './gamedata/rounds.js';
import { Scale } from './gamedata/scale.js';
import { Bans } from './gamedata/bans.js';
export { AVATAR_WIN_STREAK, AVATAR_BOSS_DAMAGE, COMBAT_TIME_SCALE } from './gamedata/rounds.js';
export { DEFAULTS } from './gamedata/economy.js';
export { bossPoolShareOf, ENDLESS_ESCALATION_STEP, erosionExponent, abyssModeIdOf } from './gamedata/scale.js';
export { itemKey } from './gamedata/roster.js';

/**
 * 湮灭模拟里**默认开启**的两条内容 mod（业主 2026-10-29）：名单与「显式压缺省」的判据都在
 * `shared/annihilation-constants.js`（整备侧 / 战斗侧 / 客户端共用的唯一来源），这里只做转发，避免第二真源。
 */

export { ANN_MOD_DEFAULT_ON, annModOn };

/** 官方可见棋的判据（`visibleChess` 的官方分支与 `annihilationRoster` 共用一份，别再抄第二遍）。 */
export const isOfficialVisibleChess = (c) => !!c && !c.isGolden && !c.isDiy && !c.isHidden && c.grantOnly !== true
  && Number.isInteger(c.tier) && c.visible === true && c.zhajing !== true;

/**
 * 属于**内容 mod 开关**的 `annOnly` 盟约：数据里就是 rhodesShip / kazdelShip 两条（名字同时是 `ANN_CONTENT_NAMES` 的成员，
 * 所以「盟约 id = 开关名」是数据给的，不是这里写死的）。
 * @param {Record<string, any>} bonds 合并后的盟约视图（`annOnly` 记录在场）
 * @returns {string[]}
 */
export function annModBonds(bonds) {
  const all = bonds && typeof bonds === 'object' ? bonds : {};
  return Object.keys(all).filter((id) => all[id] && all[id].annOnly === true && ANN_CONTENT_NAMES.includes(id));
}

/**
 * 湮灭模拟的「干员调配」名册 / 卡池：官方可见棋，加上**内容 mod 自带的干员**，去掉**只由已关闭的 mod 带进来**的那些。
 * 判据只有数据：
 *   · 官方可见棋始终保留，关闭内容时只失去相应的额外盟约边。
 *   · mod 自带的干员（`chess[id].annihilation === true`，docs/research/20 的 13 名）：官方池永远看不见它们
 *     （`visible: false`），只有一条 `annBonds` 边还开着才进名册。
 * 两条 mod 缺省开 ⇒ 默认名册 = 官方 112 + 13 个干员位 = 125（26 条记录 = 13 名 × 两形，精英 `_b` 形被 `!isGolden` 挡掉）。
 * `server/lobby.js` 的 `room.loadout { mode: 'annihilation' }`
 * 校验与 `GameData.visibleChess` 都走这里，两条口径不会漂。
 * @param {Record<string, any>} chess data/chess.json
 * @param {Record<string, any>} bonds 合并后的盟约视图
 * @param {Record<string, boolean> | null | undefined} [annMods] the room's explicit switches
 * @returns {string[]} sorted chess ids
 */
export function annihilationRoster(chess, bonds, annMods) {
  const modBonds = annModBonds(bonds);
  const on = new Set(modBonds.filter((id) => annModOn(annMods, id)));
  const all = chess && typeof chess === 'object' ? chess : {};
  return Object.keys(all).filter((id) => {
    const c = all[id];
    if (!c) return false;
    const brought = Array.isArray(c.annBonds) ? c.annBonds.filter((b) => modBonds.includes(b)) : [];
    if (c.annihilation === true) {
      if (c.isGolden || c.isDiy || c.isHidden || c.grantOnly === true || !Number.isInteger(c.tier)) return false;
      return brought.some((b) => on.has(b));
    }
    return isOfficialVisibleChess(c);
  }).sort();
}

/**
 * 一件装备是不是属于某个**已关闭**的湮灭内容 mod：它的 `giveBondId` / `requiresBondId` 指向 `annOnly` 盟约，而那条盟约的
 * 开关是关的。四件奖励装备及其金形均按所属盟约过滤。
 * @param {any} item data/items.json 的一条记录
 * @param {Record<string, any>} bonds 合并后的盟约视图
 * @param {Record<string, boolean> | null | undefined} [annMods] the room's explicit switches
 * @returns {boolean}
 */
export function itemAnnModOff(item, bonds, annMods) {
  if (!item || typeof item !== 'object') return false;
  const modBonds = annModBonds(bonds);
  for (const key of ['giveBondId', 'requiresBondId']) {
    const id = item[key];
    if (typeof id === 'string' && modBonds.includes(id) && !annModOn(annMods, id)) return true;
  }
  return false;
}

export class GameData {
  /**
   * @param {Readonly<Record<string, any>>} data server/data.js getData() (may be partial)
   * @param {string} modeId e.g. 'mode_multi_hard'
   * @param {{ erosion?: number, modeAdapter?: import('../modes/contract.js').ModeAdapter }} [opts] 湮灭模拟's 蚀流 tier (Match passes the room's picked level)
   */
  constructor(data, modeId, opts = {}) {
    this.raw = data && typeof data === 'object' ? data : {};
    this.config = getConfig(this.raw) || {};
    this.modeId = modeId;
    /**
     * 超限模拟（solo_infinite / coop_infinite）：R1–R15 的敌人数值改用同队型的绝境表，Boss 轮自带倒计时。
     * Match 构造时按 `this.isInfinite` 传入（Match.js），其它任何直接 new GameData 的调用（工具 / 测试 / 普通对局）
     * 缺省仍是 false —— 超限口径不会漏进普通模式。
     *
     * 以前这里是 `this.overlimit = false` 且**全仓没有第二处赋值**：下面 bossLevelTime / baseEnemyScale 两处
     * `this.overlimit` 分支从没跑过（docs/proposals/OVERLIMIT.md §2 F1），于是超限 Boss 轮 deadline=0。
     */
    this.overlimit = !!(opts && typeof opts === 'object' && opts.overlimit === true);
    this.mode = getMode(modeId, this.raw) || {};
    /**
     * 湮灭模拟's 蚀流 tier (1..EROSION_MAX; 6 = 无尽湮灭, shared/annihilation-constants.js). Only the ANNIHILATION modes
     * read it: every other mode stays at 1 whatever the caller passes, so a stray `erosion` can never switch an official
     * mode onto an erosion path. Anything that is not an integer in 1..EROSION_MAX — missing, 0, 7, '3', NaN, a null
     * `opts` — is silently 1: the chain Room.erosion → Match opts.erosion → here drops a bad value without throwing
     * (report 湮灭模拟 §2.4 / §6 坑 B; Match.js already clamps, this is the second line of defence).
     */
    const erosion = opts && typeof opts === 'object' ? opts.erosion : undefined;
    this.erosion = this.mode.difficulty === ANNIHILATION_DIFFICULTY && Number.isInteger(erosion) && erosion >= 1 && erosion <= EROSION_MAX ? erosion : 1;
    /**
     * 湮灭专属 mod 的房间级开关 (docs/ANNIHILATION-MODS.md §2.3.3): `{ shopBias?, prepLoadout?, morphPairing?, unequip?,
     * egirBuff?, commsPriority?, rhodesShip?, kazdelShip? }`, booleans, `true` = on, `false` = 显式关掉一条缺省开的 mod.
     * A ROOM setting, never part of the content set (it does not enter `cs`). Read only in an ANNIHILATION room — every
     * other mode ignores it, so a stray value can never switch an official or 炸惊 match onto a mod path (the same rule
     * `erosion` follows above). 玩家没写过的名字这里**不出现**：缺省由 `annModOn` / `annMod` 算（两条内容 mod 缺省开）。
     * `comms` is normalised to `commsPriority`; unknown names are dropped (the protocol refuses them already — this is the
     * second line of defence for matches built directly in tests).
     * @type {Readonly<Record<string, boolean>>}
     */
    const annModsIn = opts && typeof opts === 'object' && opts.annMods && typeof opts.annMods === 'object' ? opts.annMods : null;
    const annMods = {};
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY && annModsIn) {
      for (const [k, v] of Object.entries(annModsIn)) {
        const name = k === 'comms' ? 'commsPriority' : k;
        // `true` 与 `false` 都留下：显式 `false` 是「关掉一条默认开启的 mod」（ANN_MOD_DEFAULT_ON）唯一的表达方式，
        // 丢掉它就等于没法关。没写过的名字仍然什么都不存（缺省在 annModOn / annMod 里算）。
        if (typeof v === 'boolean' && (ANN_RULE_NAMES.includes(name) || ANN_CONTENT_NAMES.includes(name))) annMods[name] = v;
      }
    }
    this.annMods = Object.freeze(annMods);
    /**
     * The mode's own `annRules` (config.modes[*].annRules): a data-side way to ship a mode with some of the four rule
     * switches already on. Absent everywhere today (the owner's decision is a room setting), read here so the precedence
     * has its slot: official default → mode.annRules → room annMods → plugin content rules (strongest).
     */
    this._annRules = this.mode.annihilation && this.mode.annRules && typeof this.mode.annRules === 'object' ? this.mode.annRules : {};
    /** The room's content rules (the plugin content set's `rules`; Match passes `this.rules`) — STRONGEST in rulesOf. */
    this._contentRules = opts && typeof opts === 'object' && opts.contentRules && typeof opts.contentRules === 'object' ? opts.contentRules : null;
    // Mode-level globals inherit field by field; the vanilla mode never changes its config object.
    const overrides = Object.fromEntries(Object.keys(this.config).filter(k => k !== 'modes' && Object.hasOwn(this.mode, k)).map(k => [k, this.mode[k]]));
    if (Object.keys(overrides).length) this.config = mergeData(this.config, overrides);
    this.economy = this.config.economy && typeof this.config.economy === 'object' ? this.config.economy : {};
    const chess = this.raw.chess && typeof this.raw.chess === 'object' ? this.raw.chess : {};
    this._chess = chess;
    this._items = this.raw.items && typeof this.raw.items === 'object' ? this.raw.items : {};
    // Fixed operator gifts are unlimited outputs, but every produced normal/advanced item still occupies 1/2 copies
    // (card-pool experiment BV1eLXXBqEgF, maintainer-confirmed 2026-10-11). Random subset gifts are not exempt.
    this._fixedGiftItems = new Set(Object.values(this.raw.garrisons || {})
      .filter(g => g.effectKey === 'SERVER_GAIN_EQUIP').map(g => g.bbStr?.chess).filter(id => this._items[id]));
    /**
     * 炸惊模拟 (拓展玩法模式 ZHAJING, handoff/ZHAJING-SPLIT-PLAN-2026-10-28.md §2): ONE mode flag, every hook on top of it.
     * It is `difficulty === 'ZHAJING'` (or a zhajing mode id), never a separate data set: the zhajing records sit in
     * data/*.json carrying `zhajing: true` / `zjOnly: true` / a `zj` block and every collector in this class filters
     * them out again for every other mode, so the official four difficulties (solo and 同盟) read exactly what they read
     * before the records existed. The constants live in shared/zhajing-constants.js (never in DIFFICULTIES: that list
     * draws the four official difficulty cards).
     */
    this.zhajing = isZhajingMode(this.modeId) || isZhajingDifficulty(this.mode.difficulty);
    const zhajing = this.zhajing;
    // DUEL keeps the raw card fields for deck construction, with no active covenant rules.
    const duel = isDuelMode(modeId);
    this._bonds = !duel && this.raw.bonds && typeof this.raw.bonds === 'object' ? this.raw.bonds : {};
    /**
     * 炸惊模拟的盟约覆盖层 (shared/zjBonds.js)：`data/bonds.json` 里带 `zj` 块的盟约，在炸惊下换成合并后的记录
     * （阈值、数值袋、buff、文案…都可能是炸惊专用）。只换 `this._bonds`，`this.raw.bonds` 保持原样，所以其它模式
     * 以及任何直接读原始数据的地方都不受影响。战斗模拟侧另有一份注入（sim 的 `battle.zj`），两边走同一个合并函数。
     */
    // 装备组合表要先从带 `zj` 块的原始记录里取，合并之后 `zj` 就被丢掉了（bondsMeta 的 pieceBonds 用它）
    this.zjCombos = zhajing ? zjEquipCombos(this._bonds) : null;
    // 炸惊：合并覆盖块；其它难度：只把 `zj` 键剥掉（记录逐字节等于改动前，也不会把覆盖块漏给客户端）
    this._bonds = zjBondView(this._bonds, { merge: zhajing });
    // 湮灭模拟 (the eight mods of 2026-10-28, docs/ANNIHILATION-MODS.md): the `ann` overlay merges ONLY in an
    // annihilation mode; every other mode (the official four, training, 炸惊) gets the block stripped and the two
    // `annOnly` bonds (rhodesShip / kazdelShip) dropped, so its bond list stays byte-identical — the same rule the `zj`
    // layer above follows (shared/zjBonds.js overlayBondView, devtools/check-mode-isolation.mjs).
    this._bonds = overlayBondView(this._bonds, 'ann', { merge: this.annihilation !== null });
    // 超限模拟 (solo_infinite / coop_infinite, 业主 2026-10-31): the `inf` overlay merges ONLY while `this.overlimit` is
    // on — a bond's text then gains its 超限专属 lines (原版原文一字不改，只追加)；every other mode strips the block and
    // keeps the record byte-identical (the same rule the `zj` / `ann` layers above follow). Text only: the numbers live in
    // the battle side (server/sim/content/bonds/core.js 的具名常量), so no 模式 can pick up an accidental value from here.
    this._bonds = overlayBondView(this._bonds, 'inf', { merge: this.overlimit });
    /** 湮灭模拟：这条实例的模式判定（官方四档 / 炸惊 / 训练一律 false） */
    const annMode = this.annihilation !== null;
    /**
     * 湮灭模拟里被房间开关**关掉**的 `annOnly` 盟约（两条内容 mod 缺省开，所以默认是空集）。关掉的那条从 `bondIds` /
     * `bond()` 里消失，于是「两条 mod 都关」的湮灭局在盟约视图上与官方基线逐字节一致（docs「全关 = 官方行为」）。
     * `this._bonds` 本身保持完整：`annihilationRoster` / `itemAnnModOff` 要靠它认出「哪些边是 mod 带进来的」。
     * @type {Set<string>}
     */
    this._annModsOff = new Set(annMode ? annModBonds(this._bonds).filter((id) => !annModOn(this.annMods, id)) : []);
    /**
     * visible, shop-eligible base (normal) chess ids. 炸惊模拟 uses its own roster instead: the `zhajing: true` records
     * generated from the roster, which carry `visible: false` so every other mode's filter keeps excluding them.
     * 湮灭模拟：两条内容 mod 带进来的棋跟着房间开关（`annihilationRoster`，与 lobby 的 room.loadout 校验同一份口径）——
     * 两条 mod 缺省开，所以默认名册 = 官方 112 条 + mod 自带的 13 条基础形 = 125；关掉一条才减。
     */
    this.visibleChess = (annMode ? annihilationRoster(chess, this._bonds, this.annMods) : Object.keys(chess).filter((id) => {
      const c = chess[id];
      // 重岳 / 白铁 (chess_zj_chyue_*, chess_zj_ironmn_*) come only from a strategy's grant (「祀」,
      // `grant(..., { requirePool: false })`), never from the pool, a refresh or the shop. The reference build excludes
      // `grantOnly` here and 炸惊模拟's roster carries those four records, so this clause is what keeps them out of the
      // ZHAJING shop (found by devtools/check-mode-isolation.mjs: the roster was 99 instead of 97).
      if (!c || c.isGolden || c.isDiy || c.isHidden || c.grantOnly === true || !Number.isInteger(c.tier)) return false;
      return zhajing ? c.zhajing === true : (c.visible === true && c.zhajing !== true);
    })).sort();
    /**
     * Shop item ids by tier (sim/simdata.js isShopItem: normal EQUIP, not hidden, not effect-only — the special
     * 维式重锤 and 突变细胞 are never sold). Every shop-item draw uses it: the shop item slot (pool.js), the 道具补给 /
     * 机密商店 cards (choices.js) and the shop-eligible item pools (Match.rollItemId). A pool's `also` list
     * (pool_equip_kathe: 突变细胞, #631) is appended there and is not in this table, so the shop slot still never sells it.
     */
    this.shopItemsByTier = {};
    for (const [id, it] of Object.entries(this._items)) {
      if (!isShopItem(it)) continue;
      // 炸惊专属装备（S.E.E.S 袖章、谜の假面… `zjOnly: true`）不出现在普通 / 终极的商店与装备池
      if (it.zjOnly === true && !zhajing) continue;
      // 湮灭专属装备（`annOnly: true`，两条新盟约「每 100 层发一件」的奖励装）不出现在任何非湮灭局；
      // 与 zjOnly 对称。**这一条同时是官方 golden 的护栏**：它们一旦漏进官方池，`tools/golden.mjs` 的
      // EQUIPS 游标就会整体错位（2026-10-29 实测 42+8+20 个场景位移）。
      if (it.annOnly === true && !annMode) continue;
      // 湮灭模拟：mod 自带的装备（`giveBondId` / `requiresBondId` 指向该 mod 的新盟约）跟着房间开关 —— 关掉就不进
      // 商店 / 装备池，与名册同一条口径（缺省开，显式 false 才关）。
      if (annMode && itemAnnModOff(it, this._bonds, this.annMods)) continue;
      (this.shopItemsByTier[it.tier] ||= []).push(id);
    }
    for (const k of Object.keys(this.shopItemsByTier)) this.shopItemsByTier[k].sort();
    this.bondIds = Object.keys(this._bonds).filter((id) => !this._annModsOff.has(id))
      .sort((a, b) => (numOr(this._bonds[a].identifier, 99) - numOr(this._bonds[b].identifier, 99)) || (a < b ? -1 : 1));
    this.modeInactiveBonds = new Set(!duel && Array.isArray(this.mode.inactiveBondIds) ? this.mode.inactiveBondIds : []);
    /** bandBondIds memo */
    this._bandBonds = new Map();
    this.inactiveEnemies = new Set(Array.isArray(this.mode.inactiveEnemyKeys) ? this.mode.inactiveEnemyKeys : []);
    /** data/tuning.json (titles only, see the header) */
    this.tuning = this.raw.tuning && typeof this.raw.tuning === 'object' ? this.raw.tuning : {};
    /** standIn memo: chess id → composed 补位 record | null */
    this._standIns = new Map();
    /** 炸惊模拟 硬价格表 memo: zj chess id → 最终价 (lazy, see zjChessPrice) */
    this._zjPrices = null;
    // The host supplies an adapter per match. Official games keep exactly the same instance shape.
    opts?.modeAdapter?.matchHooks?.onGameData?.(this);
  }
}

// Copy descriptors, not values: getters require the live GameData instance.
for (const part of [Roster, Rounds, Economy, Scale, Bans]) {
  for (const key of Object.getOwnPropertyNames(part.prototype)) {
    if (key === 'constructor') continue;
    if (Object.hasOwn(GameData.prototype, key)) throw new Error('Duplicate GameData member: ' + key);
    Object.defineProperty(GameData.prototype, key, Object.getOwnPropertyDescriptor(part.prototype, key));
  }
}
