import { ANNIHILATION_DIFFICULTY } from '../../../shared/annihilation-constants.js';
import { isShopItem } from '../../sim/simdata.js';
import { MAX_OFFER_SLOTS } from '../player/common.js';
import { equipmentCapacity } from '../../../shared/itemRules.js';
import { numOr, posIntOr } from './roster.js';

export const DEFAULTS = Object.freeze({
  income: [0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 12, 12, 12, 12, 12],
  incomeCap: 12,
  chessPrice: { 1: 2, 2: 3, 3: 3, 4: 3, 5: 4, 6: 4 },
  sellPrice: 1,
  refreshPrice: 1,
  poolCopies: { 1: 12, 2: 14, 3: 18, 4: 16, 5: 8, 6: 5 },
  mergeCount: 3,
  goldenCopies: 3,
  itemMergeCount: 2,
  benchSize: 10,
  tempSize: 5,
  deployCap: 8,
  equipPerChess: 2,
  maxArtsPerRound: 2,
  rewardOffer: { count: 3, tierOffset: 1, maxTier: 6, price: 0 },
  upgradePrices: [5, 8, 11, 12, 13],
  maxShopLevel: 6,
  shopSlots: { 1: { chess: 3, item: 1 }, 2: { chess: 4, item: 1 }, 3: { chess: 4, item: 1 }, 4: { chess: 5, item: 1 }, 5: { chess: 5, item: 1 }, 6: { chess: 5, item: 1 } },
  defaultBandId: 'band_bldsk',
  defaultStartLp: 28,
  lpCapPerRound: 10,
  bossOvertimeAfter: 150,
  bossOvertimeDrainPerSec: 1,
  hiddenCore: { single: 350, multi: 1200, minTeamLpExclusive: 1, difficulties: ['NORMAL', 'HARD', 'ABYSS'] },
  dp: { init: 10, perSec: 1, max: 99 },
  unite: { maxHelpers: 2, templates: { 1: 'act1autochess_escaped_single', 2: 'act1autochess_escaped_multi' } },
  timers: { infoCheck: 25, bandDraft: 50, bandTurn: 30, battleCheck: 3, spFirst: 30, spTurn: 16 },
  bans: { FUNNY: { core: 0, addon: 1 }, NORMAL: { core: 3, addon: 4 }, HARD: { core: 3, addon: 4 }, ABYSS: { core: 3, addon: 4 }, ZHAJING: { core: 3, addon: 4 } },
  bandDraft: { skipsPerPlayer: 1, timeoutBandId: 'band_bldsk' },
  leftoverFundsKeptByBands: ['band_cannot'],
});

export class Economy {
  // ---- economy --------------------------------------------------------------------------------------

  income(round) {
    const arr = Array.isArray(this.economy.income) ? this.economy.income : DEFAULTS.income;
    const cap = numOr(this.economy.incomeCap, DEFAULTS.incomeCap);
    const v = arr[round];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
    return Math.max(0, Math.min(cap, 3 + round));
  }

  chessPrice(id) {
    const c = this.chess(id);
    // 炸惊模拟（玩家报「两块钱至简」）: 数据里 zhajing 记录的 SERVER_CHESS_PRICE 特质 bb.price 是**最终价**
    // （garrison_zj_39_a/_b desc「购买价格为1」），不是折扣 —— 硬价格表最高优先级返回。只收 zj 记录、只在炸惊局生效，
    // 所以官方模式的 至简 / 红豆 仍走下面的折扣口径（见 server/sim/content/garrisons/meta.js 的 onPrice）。
    if (this.zhajing) {
      const hard = this.zjChessPrice(id);
      if (Number.isFinite(hard)) return hard;
    }
    const override = this.mode.economy?.chessPrice?.[this.tierOf(id)]?.[c?.isGolden ? 'golden' : 'normal'];
    if (Number.isFinite(override) && override >= 0) return override;
    if (c && Number.isFinite(c.price) && c.price >= 0) return c.price;
    const tier = this.tierOf(id);
    const row = this.economy.chessPrice && this.economy.chessPrice[tier];
    const golden = c && c.isGolden;
    if (row && typeof row === 'object') return numOr(golden ? row.golden : row.normal, DEFAULTS.chessPrice[tier] ?? 3);
    return DEFAULTS.chessPrice[tier] ?? 3;
  }

  /**
   * 炸惊模拟: the hard price of a `zhajing` chess, from its own `SERVER_CHESS_PRICE` 特质 (`bb.price` read as the FINAL
   * price — the reference build's `_garrisonPrice`), or null when this mode / record has none.
   *
   * Why a table and not the discount: `data/garrisons.json` 的炸惊整备特质是从官方文案生成的（「购买价格为1」），
   * `bb.price` 因此是**结果**而不是差价；把它当折扣读会得到 3 − 1 = 2（至简「两块钱」的玩家报告）。
   * 表只在 `this.zhajing` 下建（惰性），键是 zj 记录 id，值是该记录的最终价 —— 官方模式的同名干员读不到它，
   * 官方的折扣口径（至简 3 − 2 = 1、红豆 2 − 1 = 1）一个字节都不变。
   * @param {string} id
   * @returns {number | null}
   */
  zjChessPrice(id) {
    if (!this.zhajing) return null;
    if (!this._zjPrices) {
      const m = new Map();
      for (const [cid, rec] of Object.entries(this._chess)) {
        if (!rec || rec.zhajing !== true || !Array.isArray(rec.garrisonIds)) continue;
        for (const gid of rec.garrisonIds) {
          const g = this.garrison(gid);
          const v = g && g.effectKey === 'SERVER_CHESS_PRICE' && g.bb ? g.bb.price : null;
          if (Number.isFinite(v) && v >= 0) { m.set(cid, v); break; }
        }
      }
      this._zjPrices = m;
    }
    return this._zjPrices.has(id) ? this._zjPrices.get(id) : null;
  }

  sellPrice(id) {
    const c = this.chess(id);
    const override = this.mode.economy?.chessSell?.[this.tierOf(id)]?.[c?.isGolden ? 'golden' : 'normal'];
    if (Number.isFinite(override) && override >= 0) return override;
    if (c && Number.isFinite(c.sellPrice) && c.sellPrice >= 0) return c.sellPrice;
    const tier = this.tierOf(id);
    const row = this.economy.chessSell && this.economy.chessSell[tier];
    if (row && typeof row === 'object') return numOr(c && c.isGolden ? row.golden : row.normal, DEFAULTS.sellPrice);
    return DEFAULTS.sellPrice;
  }

  itemPrice(id) {
    const it = this.item(id);
    return it && Number.isFinite(it.price) && it.price >= 0 ? it.price : 2;
  }

  get refreshPrice() { return Math.max(0, numOr(this.economy.refreshPrice, DEFAULTS.refreshPrice)); }
  get benchSize() { return posIntOr(this.economy.benchSize, DEFAULTS.benchSize); }
  get tempSize() { return posIntOr(this.economy.tempSize, DEFAULTS.tempSize); }
  get deployCap() { return posIntOr(this.economy.deployCap, DEFAULTS.deployCap); }
  /**
   * Equipment slots per operator. 无尽湮灭: 干员装备道具数量无限制 — Infinity, so items.js never takes an item off a
   * carrier to make room (player/items.js compares the used slots against policy.slotCap(this value)).
   */
  get equipPerChess() {
    if (this.endless) return Infinity;
    return posIntOr(this.economy.equipPerChess, DEFAULTS.equipPerChess);
  }
  /** 规程 / 装备册: per-form capacity (`equipSlotNum` on the record, else equipPerChess). */
  equipSlots(id) { return equipmentCapacity(this.chess(id), this.equipPerChess); }
  /**
   * 无尽湮灭: 盟约叠层无层限制 — the layer writers take the gain whole instead of clamping it through
   * shared/constants.js layerGainRoom (player/economy.js addLayers).
   */
  get unlimitedLayers() { return this.endless; }
  get maxArtsPerRound() { return posIntOr(this.economy.maxArtsPerRound, DEFAULTS.maxArtsPerRound); }
  get goldenCopies() { return posIntOr(this.economy.goldenCopies, DEFAULTS.goldenCopies); }
  get itemMergeCount() { return posIntOr(this.economy.itemMergeCount, DEFAULTS.itemMergeCount); }
  get leftoverKeptBands() {
    if (this.raw.config?.version) return Object.values(this.raw.bands || {})
      .filter(b => b.buffs?.some(buff => buff.key === 'coin_carry_over')).map(b => b.bandId);
    const ids = Array.isArray(this.economy.leftoverFundsKeptByBands) ? this.economy.leftoverFundsKeptByBands : DEFAULTS.leftoverFundsKeptByBands;
    const extra = Object.values(this.raw.bands || {}).filter(b => b.effectRef && ids.includes(b.effectRef)).map(b => b.bandId);
    return extra.length ? [...ids, ...extra] : ids;
  }
  /**
   * 炸惊模拟 规则10「资金永不清零」: the mode's carried funds survive the prep end. Data says it with
   * `mode.economy.leftoverFundsLost === false` (the reference pack's top-level `leftoverFundsKept: true`, moved into
   * the 0.3.3 economy block); every other mode has the key absent/true and keeps losing them, so an official /
   * 湮灭 / 超限 / 决斗 match stays byte-identical. Read by PlayerState.endPrep and the bots' reserve rules.
   * @returns {boolean}
   */
  get leftoverFundsKept() { return !!this.zhajing && !!this.economy && this.economy.leftoverFundsLost === false; }

  /**
   * 炸惊模拟 规则10「利息」: `{ capital, interest, max }` — `min(max, floor(funds / capital) × interest)`, paid at the
   * round start on top of that round's income (PlayerState.startRound). null when the mode sets none (every other
   * mode does not, and its income stays exactly what `income(r)` returned before).
   * @returns {{ capital: number, interest: number, max: number } | null}
   */
  get interest() {
    const r = this.economy && this.economy.interest;
    if (!r || typeof r !== 'object') return null;
    const capital = posIntOr(r.capital, 0), interest = posIntOr(r.interest, 0), max = posIntOr(r.max, 0);
    return capital > 0 && interest > 0 ? { capital, interest, max: max > 0 ? max : Number.POSITIVE_INFINITY } : null;
  }
  /**
   * 炸惊模拟 出怪量: the mode-level `enemyCountMul` (multi 1.2 / single 1). The reference package carried this getter and
   * its 2026-10-15 note calls it the pre-per-round mechanism; this build never read it, so a multi room fielded the same
   * number of enemies as a single one. It is folded into the wave count ONCE (waves.js applyJibianPlan), never per unit,
   * and only when it is > 1 — every official mode has `enemyCountMul` absent → Math.max(1, 1) = 1 → no change.
   * @returns {number}
   */
  get enemyCountMul() { return Math.max(1, numOr(this.mode && this.mode.enemyCountMul, 1)); }
  get defaultBandId() { return typeof this.economy.defaultBandId === 'string' ? this.economy.defaultBandId : DEFAULTS.defaultBandId; }
  get defaultStartLp() { return posIntOr(this.economy.defaultStartLp, DEFAULTS.defaultStartLp); }

  rewardOffer() {
    const r = this.economy.rewardOffer && typeof this.economy.rewardOffer === 'object' ? this.economy.rewardOffer : {};
    return {
      // (an offer shows at most MAX_OFFER_SLOTS: a larger count — a data plugin's — only rolled for slots nobody sees)
      count: Math.min(MAX_OFFER_SLOTS, posIntOr(r.count, DEFAULTS.rewardOffer.count)),
      tierOffset: Number.isInteger(r.tierOffset) ? r.tierOffset : DEFAULTS.rewardOffer.tierOffset,
      maxTier: posIntOr(r.maxTier, DEFAULTS.rewardOffer.maxTier),
      price: Math.max(0, numOr(r.price, 0)),
    };
  }

  /**
   * Copies of a base chess in the shared pool — and, for a DIY slot, of a slotted 自选 piece in its player's own stock
   * (player/diy.js buildDiyStock).
   */
  poolCopies(baseId) {
    const ov = this.economy.poolCopiesOverrides;
    const tier = this.tierOf(baseId);
    const pc = this.economy.poolCopies;
    const v = ov && Number.isInteger(ov[baseId]) && ov[baseId] >= 0 ? ov[baseId] : pc?.[tier];
    const base = Number.isInteger(v) && v >= 0 ? v : (DEFAULTS.poolCopies[tier] ?? 10);
    // Co-op doubles the single-player counts: the measured shared pool (shared by the whole team, independent of team
    // size) and each player's private 自选 stock alike — the maintainer's decision of 2026-10-15 (GitHub #650): with
    // the shared pool doubled and the 自选 stock not, a 自选 operator was diluted in the copy-weighted rolls.
    const multiplier = this.isSolo ? 1 : posIntOr(this.economy.coopPoolMultiplier, 1);
    return base * multiplier;
  }

  /** Normal equipment copies in the shared pool; effect-only items have no shop stock limit. */
  itemPoolCopies(id) {
    const base = this.baseIdOf(id), rec = this.item(base);
    if (!rec || !isShopItem(rec)) return null;
    // 特性专属产出装备无上限（缪缪变形同构体、耶拉谢拉格不融冰）：cap 为 null，left 恒为 Infinity ——
    // 它既不占库存、释放时也不归还（2026-10-16 ab33db70 的规则；r40a 早两天的 cap===3 期望已被它取代）。
    if (base === 'chess_item_6_09_e_a' || base === 'chess_item_5_02_e_a') return null;
    const count = this.economy.itemPoolCopiesOverrides?.[base] ?? this.economy.itemPoolCopies?.[rec.tier];
    return Number.isInteger(count) && count >= 0 ? count : null;
  }

  /** Whether a fixed trait gift may be produced beyond stock (including the advanced version of that item). */
  isUnlimitedGiftItem(id) { return this._fixedGiftItems.has(this.baseIdOf(id)); }

  /** Copies needed to merge (0 = never merges: golden chess). */
  mergeCount(id) {
    const c = this.chess(id);
    if (!c || c.isGolden) return 0;
    if (Number.isInteger(c.upgradeNum) && c.upgradeNum > 0) return c.upgradeNum;
    const ov = this.economy.mergeCountOverrides;
    if (ov && Number.isInteger(ov[id])) return ov[id];
    return posIntOr(this.economy.mergeCount, DEFAULTS.mergeCount);
  }

  /**
   * 炸惊模拟 规则4: `config.modes[*].shopGift { levels, itemId }` — the shop levels at which 调度中心 upgrade hands the
   * player a free 变形同构体 (the 转职球; `chess_item_6_09_e_a`). Read by player/economy.js levelUp() **after** the
   * `onLevelUp` dispatch, granted like any other item (so a second one merges into the elite copy when the item can
   * merge). null for every other mode, and for a block whose `levels` / `itemId` do not resolve — a malformed data entry
   * must not hand out a phantom gift nor throw inside a level-up.
   * @returns {{ levels: number[], itemId: string } | null}
   */
  get shopGift() {
    if (!this.zhajing) return null;
    const g = this.mode.shopGift;
    if (!g || typeof g !== 'object') return null;
    const levels = Array.isArray(g.levels) ? g.levels.filter((n) => Number.isInteger(n) && n > 0) : [];
    if (!levels.length || typeof g.itemId !== 'string' || !this.item(g.itemId)) return null;
    return { levels, itemId: g.itemId };
  }

  /**
   * 炸惊模拟 规则7: the 变形同构体 (the one EQUIP record with `canGiveBond`) gets a third slot of its own — it does not
   * take one of the two ordinary equip slots. `config.modes[*].morphEquipSlot` in this mode only; every other mode is
   * false, so their equip arithmetic stays the official one.
   *
   * This is ONLY the slot statement (the data fact). The pairing a 变形同构体 grants is a separate question and stays the
   * official one: 「携带者其它装备上写明的盟约也会一并生效」 (the item's own text) — every other worn item's `giveBondId`
   * still counts, in the prep view (bondsMeta.pieceBonds) and in the battle (`_morphBattleOpt`). That is why `rulesOf`
   * does NOT answer 'plus' for this mode: 'plus' couples the third slot to "only the leftmost item grants", which would
   * silently drop the second bond on both sides (lead's decision of 2026-11-03).
   *
   * Call sites therefore read the slot explicitly and combine it with the room's pairing switch:
   *   `const rule = gd.morphEquipSlot === true ? 'plus' : gd.rulesOf('morphPairing')`
   * (player/items.js `_slotPolicy`, invariants.js, bot.js `slotFree`) — one shape, three places, no drift.
   */
  get morphEquipSlot() { return this.zhajing && this.mode.morphEquipSlot === true; }

  upgradePrices() {
    const arr = Array.isArray(this.mode.upgradePrices) ? this.mode.upgradePrices : DEFAULTS.upgradePrices;
    return arr.map((v) => Math.max(0, numOr(v, 99)));
  }

  /** Base price to go from `level` to level+1 (null at max). */
  upgradeBase(level) {
    if (level >= this.maxShopLevel) return null;
    const arr = this.upgradePrices();
    return arr[level - 1] ?? 99;
  }

  shopSlots(level) {
    const s = this.mode.shopSlots && this.mode.shopSlots[String(level)];
    const d = DEFAULTS.shopSlots[level] || DEFAULTS.shopSlots[6];
    if (!s || typeof s !== 'object') return { ...d };
    const chess = Number.isInteger(s.chess) && s.chess >= 0 ? s.chess : d.chess;
    const item = Number.isInteger(s.item) && s.item >= 0 ? s.item : d.item;
    return { chess: Math.min(chess, 8), item: Math.min(item, 4) };
  }
  get dp() {
    const d = this.config.dp && typeof this.config.dp === 'object' ? this.config.dp : {};
    return { dpInit: numOr(d.init, 10), dpPerSec: numOr(d.perSec, 1), dpMax: numOr(d.max, 99) };
  }
  get unite() {
    const u = this.config.unite && typeof this.config.unite === 'object' ? this.config.unite : {};
    return {
      maxHelpers: posIntOr(u.maxHelpers, DEFAULTS.unite.maxHelpers),
      templates: u.templates && typeof u.templates === 'object' ? u.templates : DEFAULTS.unite.templates,
    };
  }
  /**
   * factions.generation with the mode's own overrides merged over it — every rule in server/match/waves.js reads this one
   * object (specialEnemyNum types among the involveRandom ones, maxLevelCnt round slots). A mode without an override hands
   * back factions.generation itself, so an official mode's generation is byte-identical to before.
   * 湮灭模拟: 4 enemy types and 20 round slots, 5 / 30 from 蚀流 5, and 无尽湮灭 fields every randomizable type.
   */
  get generation() {
    const base = this.factions && this.factions.generation && typeof this.factions.generation === 'object' ? this.factions.generation : {};
    const over = this.mode.generation && typeof this.mode.generation === 'object' ? this.mode.generation : null;
    if (this.mode.difficulty !== ANNIHILATION_DIFFICULTY) return over ? { ...base, ...over } : base;
    const g = over ? { ...base, ...over } : { ...base };
    if (this.endless) {
      // 无尽湮灭: 怪物种类增加至所有怪物种类 — every randomizable type, every round
      const types = this.factions && this.factions.types && typeof this.factions.types === 'object' ? this.factions.types : {};
      const all = Object.values(types).filter((t) => t && t.involveRandom).length;
      return { ...g, maxLevelCnt: 30, specialEnemyNum: Math.max(1, all) };
    }
    return { ...g, maxLevelCnt: this.erosion >= 5 ? 30 : 20, specialEnemyNum: this.erosion >= 5 ? 5 : 4 };
  }

  startLp(bandId) {
    const b = this.band(bandId);
    return b && Number.isInteger(b.totalHp) && b.totalHp > 0 ? b.totalHp : this.defaultStartLp;
  }
}
