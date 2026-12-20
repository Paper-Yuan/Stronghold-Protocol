// server/match/player/economy.js — PlayerState methods: the economy — funds, spending (onSpend), prep-side bond layer
// gains (clamped by layerGainRoom), the shop (onPrice prices, copy-weighted rolls from the shared pool plus the player's
// own 自选 stock — player/diy.js —, freeze) and its intents: g.buy, g.refresh, g.freeze, g.levelUp, g.sell.
// Installed on PlayerState.prototype by server/match/PlayerState.js (a method container: never instantiated; `this` is
// the player state).

import { ERR, PHASE, layerGainRoom } from '../../../shared/constants.js';
import { ruleOption } from '../../../shared/plugins/rules.js';
import { freeSlot } from '../board.js';
import { computeBonds } from '../bondsMeta.js';
import { OK, fail } from './common.js';
import { syncCommand } from '../bandCommands.js';
import { isDuelRoom } from '../../../shared/duelxMode.js';
import { JIBIAN_CASH_ITEMS, JIBIAN_COUNTER_KEYS, jizhongyidianTarget } from '../../sim/content/jibian.js';

export class PlayerEconomy {
  addFunds(n, { reason = '' } = {}) {
    if (!Number.isFinite(n) || n === 0) return 0;
    const v = Math.trunc(n);
    const before = this.funds;
    this.funds = Math.max(0, this.funds + v);
    if (v > 0) this.stats.fundsGained += v;
    this.dirty();
    return this.funds - before;
  }

  spend(n) {
    const v = Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
    if (v > this.funds) return false;
    this.funds -= v;
    this.stats.gold += v;
    this.round.spent += v;
    this.dirty();
    return true;
  }

  /** onSpend, dispatched once a payment's action is complete (buy / refresh / levelUp / reward / effect). */
  _afterSpend(amount, reason) {
    syncCommand(this);
    if (!(amount > 0)) return;
    this.m.dispatch(this, 'onSpend', { amount, reason, total: this.stats.gold });
  }

  /**
   * Bond layer gain (prep-side). `requireActive` = "使已激活的【X】层数+N". Returns layers added: at most the room left
   * under the bond's cap — BOND_LAYER_CAP (999, shared/constants.js) unless the mode configures its own (`gd.bondLayerCap`,
   * 炸惊模拟 规则1: 9999) — a gain at the cap adds 0 and dispatches nothing.
   */
  addLayers(bondId, n, { requireActive = false, reason = '' } = {}) {
    // 炸惊模拟 惊变「集中一点」(jibian_jizhongyidian)：窗口期内，**所有**叠层都改投到「已激活盟约中层数最高的那个」。
    // 卡面：「接下来的三个回合，你所有的叠层效果都只会给到你已激活盟约中层数最高的盟约。」
    // 改投后目标按已激活处理（选中它本来就是因为它已激活），窗口/目标的判定在 sim 侧的
    // `jizhongyidianTarget` 里（那份是纯函数，测试直接调）。
    // [ASSUMED] 只覆盖**整备期**的叠层：战斗内的加层（reason 'garrison'）走 server/sim/battle/economy.js 与结算
    //   （match/match/settle.js → common.js），两处都不在本切片的所有权里，留给后续切片。
    const redirect = jizhongyidianTarget({
      round: this.m && this.m.round,
      until: this.counters && this.counters[JIBIAN_COUNTER_KEYS.jizhongyidian],
      bondId,
      ids: Object.keys(this.bonds || {}),
      isActive: (id) => !!(this.bonds && this.bonds[id] && this.bonds[id].active),
      layersOf: (id) => (this.layers ? this.layers[id] : 0),
    });
    if (redirect) { bondId = redirect; requireActive = true; }
    if (!this.gd.bond(bondId) || (this.gd.regulationLayers && this.gd.bond(bondId).noStack) || !Number.isFinite(n) || n <= 0) return 0;
    if (requireActive && !(this.bonds[bondId] && this.bonds[bondId].active)) return 0;
    const before = this.layers[bondId] || 0;
    // 炸惊模拟 规则1: the mode's own per-bond cap (null in every other mode, where `layerGainRoom` keeps the official 999)
    const cap = this.gd.bondLayerCap;
    // 无尽湮灭: 盟约叠层无层限制 — no cap, the gain is taken whole (annihilation only; every official mode keeps the cap)
    const add = this.gd && this.gd.annihilation && this.gd.unlimitedLayers ? Math.floor(n)
      : cap ? Math.max(0, Math.min(Math.floor(n), cap - before)) : layerGainRoom(before, Math.floor(n));
    if (add <= 0) return 0;
    this.layers[bondId] = before + add;
    this.recompute();
    // A live prep gain, not a view delta: reconnects and combat-result backfill must not replay the cue.
    if ([PHASE.ROUND_START, PHASE.SP_DRAFT, PHASE.PREP].includes(this.m.phase)) {
      this.m.sendTo(this.playerId, { t: 'm.layer', playerId: this.playerId, bondId, add });
    }
    this.m.dispatch(this, 'onLayers', { bondId, from: before, to: before + add, reason });
    return add;
  }

  /** Effective price of a shop slot after onPrice modifiers (never negative). */
  priceOf(slot) {
    if (!slot) return 0;
    const ev = { slot, kind: slot.kind, id: slot.id, price: slot.basePrice };
    this.m.dispatch(this, 'onPrice', ev, { quiet: true });
    const p = Number(ev.price);
    return Number.isFinite(p) ? Math.max(0, Math.round(p)) : slot.basePrice;
  }

  _rollChessSlot() {
    // the slotted 自选 pieces join the draw once the 调度中心 reaches their slot's level (player/diy.js diyRollEntries)
    // 炸惊模拟 · 卡池预选: this player's OWN bans remove a chess from THEIR draw once every one of its bonds is banned (the
    // same rule the official `drawDisabledBonds` applies at match level). No bans ⇒ the options object is byte-identical to
    // the ordinary roll, so every other mode and every player who never opened the panel draws exactly what they drew.
    const ban = this.chessBanFilter();
    // 队内共用 / 队间独立 (TWELVE_PLAYER_MODE §2): a room above MAX_SEATS draws from this player's TEAM pool
    // (Match.poolFor); a 4-seat room gets `this.m.pool` back, so the roll is byte-identical.
    const id = this.m.poolFor(this).roll(this.m.rngShop, {
      maxTier: this.shop.level,
      extra: this.diyRollEntries(),
      ...(ban ? { filter: ban } : null),
    });
    return id ? { kind: 'chess', id, basePrice: this.gd.chessPrice(id), frozen: false, sold: false } : null;
  }

  _rollItemSlot() {
    // startRound rolls the shop before recompute, so the cached this.bonds can be one round behind.
    // bondBias therefore calls computeBonds at the roll (no rng). The official rule passes null and
    // does not call it, so the shop's rng stays today's two draws.
    let bias = null;
    // GameData.rulesOf: official default → mode.annRules → room annMods → plugin content rules (strongest)
    if (this.gd.rulesOf('shopBias') === 'bondBias') {
      const bonds = computeBonds(this.gd, this);
      bias = new Set();
      for (const [id, st] of Object.entries(bonds)) if (st && st.active) bias.add(id);
    }
    const id = this.m.pool.rollItem(this.m.rngShop, this.shop.level, this.m.itemPool, bias);
    return id ? { kind: 'item', id, basePrice: this.gd.itemPrice(id), frozen: false, sold: false } : null;
  }

  /**
   * 炸惊模拟 · 卡池预选: the set of bond ids this player banned from their own pool, or null when they banned nothing
   * (every other mode included, where `this.bans` is null).
   * @returns {Set<string> | null}
   */
  banSet() {
    const zj = this.bans && this.bans.zhajing;
    if (!zj) return null;
    const set = new Set([...(zj.core || []), ...(zj.addon || [])]);
    return set.size ? set : null;
  }

  /**
   * Does this player's 卡池预选 remove chess `id` from their own draw? The rule is the official one (`pool.js
   * drawDisabledBonds`): a chess whose bonds are ALL banned never appears; a chess with any live bond still does.
   * @param {string} id
   * @returns {boolean}
   */
  chessBannedByPreselect(id) {
    const set = this.banSet();
    if (!set) return false;
    const c = this.gd.chess(id);
    const bonds = c && Array.isArray(c.bonds) ? c.bonds : [];
    return bonds.length > 0 && bonds.every((b) => set.has(b));
  }

  /**
   * 炸惊模拟 · 卡池预选: the same rule as a `filter` for a shared-pool chess roll (`{ filter }` of pool.roll / a
   * choices.json pool), or **null** when this player banned nothing — every caller then passes no filter at all, so an
   * unbanned player's draw (and every other mode's) stays byte-identical to before the panel existed.
   * Used by every chess draw of this player: the shop's chess slots (economy.js _rollChessSlot), the 特殊刷新
   * (acquire.js pushRewardOffer), the 按盟约 special refresh (choices.js) and the 奖池 / ctx.rollChess
   * (spDraft.js rollPool, effectsMeta.js). The 装备 slot is NOT filtered: bans name 盟约, and the item pool is another
   * dimension.
   * @returns {((id: string) => boolean) | null}
   */
  chessBanFilter() {
    const set = this.banSet();
    if (!set) return null;
    const gd = this.gd;
    return (id) => {
      const c = gd.chess(id);
      const bonds = c && Array.isArray(c.bonds) ? c.bonds : [];
      return !(bonds.length > 0 && bonds.every((b) => set.has(b)));
    };
  }

  /**
   * Reroll the shop. keepFrozen → frozen unsold slots survive (round start); otherwise everything is rerolled
   * (manual refresh). Slot counts follow the current level.
   *
   * skipBondRefresh → do not spend a queued `shop.bondRefresh` job and do not mark this roll special.
   * [ASSUMED] A 指挥 refresh (`skill_refresh_shop_high_tier` / `skill_refresh_shop_bond_char` /
   * `skill_refresh_shop_board_char`) passes this. No official source says whether that refresh counts as the
   * next garrison `SERVER_GAIN_SPECIAL_REFRESH_BOND_CHAR` roll. The row the player sees is the command's own
   * picks, so spending the charge on it and marking that row special cannot be right. `refreshSeq` still
   * advances, because the row is new. 佩佩's `specialRefreshCharges` is a different counter and is not read
   * here (`markSpecialRefresh` runs only from that band's own manual-refresh hook).
   */
  rollShop({ keepFrozen = false, skipBondRefresh = false } = {}) {
    // 决斗模拟：卡组/抽牌取代了商店（业主 2026-12-12 裁决；PLAN §7「跳过 rollShop」）—— 不 roll 任何一格、不消费
    // `rngShop`，私有帧里 `shop.slots` 恒为空数组（牌库顶改由 `priv.duel.top` 下发，见 player/views.js）。
    // 官方房照旧往下走，一个字节都不变。
    if (isDuelRoom(this.m)) {
      this.shop.slots = [];
      this.shop.layout = { chess: 0, item: 0 };
      this.dirty();
      return;
    }
    if (this._consumeTestShop()) return;
    const { chess: nChess, item: nItem } = this.gd.shopSlots(this.shop.level);
    const old = this.shop.slots;
    const layout = this.shop.layout || { chess: old.length, item: 0 };
    const oldChess = old.slice(0, layout.chess);
    const oldItems = old.slice(layout.chess);
    const keep = (s, kind) => (keepFrozen && s && s.kind === kind && !s.sold && s.frozen ? { ...s } : null);
    // frozen slots keep their position; sold / empty / unfrozen positions are rerolled
    const slots = [];
    const fresh = new Set();
    for (let i = 0; i < nChess; i++) {
      const kept = keep(oldChess[i], 'chess');
      if (kept) slots.push(kept);
      else { slots.push(this._rollChessSlot()); fresh.add(i); }
    }
    for (let i = 0; i < nItem; i++) slots.push(keep(oldItems[i], 'item') ?? this._rollItemSlot());
    this.shop.slots = slots;
    this.shop.layout = { chess: nChess, item: nItem };
    const special = skipBondRefresh ? false : this._applyBondRefresh(fresh, nChess);
    for (const s of slots) if (s) s.frozen = this.shop.frozen;
    // Every real roll is a new shop row: the client's slots panel plays its refresh animation only when
    // this sequence changes (C# AutoChessStylizedShopSlotsPanel.Render). `specialRefresh` is this roll's
    // one-shot marker; the charge it spends is the bondRefresh queue (`_applyBondRefresh`), never 佩佩's
    // separate armed count (`specialRefreshCharges`, spent by its own manual refresh in markSpecialRefresh).
    // skipBondRefresh forces the marker off, including a true left by the previous roll.
    // [ASSUMED: a fully frozen row is kept unchanged at the round start but the sequence still advances, so the
    // client replays the refresh clip on an unchanged row; "increment only when the row changed" is the
    // alternative and neither has an official source.]
    this.shop.refreshSeq = (Number(this.shop.refreshSeq) || 0) + 1;
    this.shop.specialRefresh = !!special;
    this.dirty();
  }

  /**
   * One special-refresh charge (规程 SERVER_GAIN_SPECIAL_REFRESH_BOND_CHAR): the next roll shows `count` chess of that
   * bond. The charge is consumed even when the filtered roll comes back empty. A queued test shop returns before this
   * (rollShop), so it does not spend a charge. `rollShop({ skipBondRefresh: true })` does not call this either
   * (a 指挥 refresh [ASSUMED]: the shown row is the command's picks). Frozen kept slots are not replaced.
   * @returns {boolean} true when a charge was consumed (this roll is a special refresh)
   */
  _applyBondRefresh(fresh, nChess) {
    const jobs = this.shop.bondRefresh;
    if (!Array.isArray(jobs) || !jobs.length) return false;
    const job = jobs.shift();
    if (!jobs.length) delete this.shop.bondRefresh;
    if (!job || typeof job.bond !== 'string' || !(job.count > 0)) return false;
    const need = Math.floor(job.count);
    const hasBond = (s) => {
      if (!s || s.kind !== 'chess' || !s.id) return false;
      const rec = this.gd.chess(s.id);
      return !!(rec && Array.isArray(rec.bonds) && rec.bonds.includes(job.bond));
    };
    let found = 0;
    for (let i = 0; i < nChess; i++) if (hasBond(this.shop.slots[i])) found++;
    if (found >= need) return true;
    for (let i = nChess - 1; i >= 0 && found < need; i--) {
      if (!fresh.has(i)) continue;
      const cur = this.shop.slots[i];
      if (cur && cur.frozen) continue;
      if (hasBond(cur)) continue;
      const id = this.m.pool.roll(this.m.rngShop, {
        maxTier: this.shop.level,
        filter: (cid) => {
          const rec = this.gd.chess(cid);
          return !!(rec && Array.isArray(rec.bonds) && rec.bonds.includes(job.bond));
        },
        extra: this.diyRollEntries(),
      });
      if (!id) continue;
      this.shop.slots[i] = { kind: 'chess', id, basePrice: this.gd.chessPrice(id), frozen: false, sold: false };
      found++;
    }
    return true;
  }

  /**
   * A test match's queued next shop (g.test shop) replaces this roll once and draws no rng. Queued layouts are validated by the command; level upgrades stay blocked until the roll consumes the queue.
   * The defensive fallback handles only corrupted internal state.
   * [ASSUMED] The queue replaces frozen slots too. Absent on a normal match, so this returns false immediately.
   * @returns {boolean} true when the queue was applied
   */
  _consumeTestShop() {
    const queued = this._testShopNext;
    if (this.m.test !== true || !queued) return false;
    this._testShopNext = null;
    const { chess: nChess, item: nItem } = this.gd.shopSlots(this.shop.level);
    const ok = Array.isArray(queued) && queued.length === nChess + nItem && queued.every((s, i) => {
      const kind = i < nChess ? 'chess' : 'item';
      return !!s && s.kind === kind && (kind === 'chess' ? !!this.gd.chess(s.id) : !!this.gd.item(s.id));
    });
    if (!ok) return false;
    const slots = queued.map((s) => ({
      kind: s.kind, id: s.id,
      basePrice: s.kind === 'chess' ? this.gd.chessPrice(s.id) : this.gd.itemPrice(s.id),
      frozen: false, sold: false,
    }));
    this.shop.slots = slots;
    this.shop.layout = { chess: nChess, item: nItem };
    for (const s of slots) if (s) s.frozen = this.shop.frozen;
    this.shop.refreshSeq = (Number(this.shop.refreshSeq) || 0) + 1;
    this.shop.specialRefresh = false;
    this.dirty();
    return true;
  }

  /**
   * The 调度中心's upgrade opens the new level's extra slots at once — EMPTY: no card is drawn into them (a `null` slot).
   * The next roll (a manual refresh or the round start) fills them with the other unfrozen slots; the cards already shown
   * stay where they are (chess slots keep their index, the item slot stays after them). Official: the footage of a 1→2
   * upgrade (bilibili BV1AXwuzdEys 1:39, GitHub #332 / PR #333 by @2321Robin) shows the new slot appear and stay empty, and
   * the texts only name the slots — the tutorial's 休整期 page 「升级后将出现更多的商品栏位」, PRTS 帮助 「增加刷新栏位」 —,
   * never a card that comes with them. 0.2.0 drew a card into each new slot instead (item 19 of the community report of
   * 2026-10-06, 「升级商店获得新的商店位时用新卡补上，而不是空着」, one uncorroborated remark; its follow-on, that the new card
   * follows the freeze toggle, was [ASSUMED]); until then the extra slots waited for the next roll as well.
   */
  _openLevelSlots() {
    const { chess: nChess, item: nItem } = this.gd.shopSlots(this.shop.level);
    const old = this.shop.slots;
    const layout = this.shop.layout || { chess: old.length, item: 0 };
    if (nChess <= layout.chess && nItem <= layout.item) return;
    const chess = old.slice(0, layout.chess);
    const items = old.slice(layout.chess);
    while (chess.length < nChess) chess.push(null); // loop-cap: shopSlots chess max 8
    while (items.length < nItem) items.push(null);
    this.shop.slots = [...chess, ...items];
    this.shop.layout = { chess: chess.length, item: items.length };
  }

  /** Combat start: unfrozen slots are emptied (research 01 A1). */
  clearUnfrozenShop() {
    this.shop.slots = this.shop.slots.map((s) => (s && s.frozen && !s.sold ? s : null));
    this.dirty();
  }

  /**
   * g.buy {slot}. A full regular hand refuses every purchase, also one whose copy would complete a merge at once (PRTS
   * 卫戍协议/帮助 §手牌区 "当常规手牌区全满无空位时，玩家将无法执行使手牌溢出的操作" — "例如招募/购入等通常情况下会增加手牌的
   * 操作"; BWIKI 盟约 "当整备区达到上限后将无法进行涉及到整备区的操作（购买、撤回等）"; GitHub #82: the reporter's first-hand
   * check in the official game, "哪怕是已经有了两个相同干员情况"). Until 0.1.3 such a purchase was let through.
   */
  buy(slotIdx) {
    const g = this._gate(); if (g) return g;
    // 决斗模拟 (M1-PLAN §3/§7): 获取改为卡组抽牌，商店不再存在 — the same sentence the S4 client dock already reads
    // (`isDuelRoom` short-circuits its four actions). Gated first, so an official room's buy is untouched.
    if (isDuelRoom(this.m)) return fail(ERR.BAD_TARGET, '决斗模拟没有商店');
    if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= this.shop.slots.length) return fail(ERR.BAD_TARGET);
    const slot = this.shop.slots[slotIdx];
    if (!slot) return fail(ERR.BAD_TARGET);
    if (slot.sold) return fail(ERR.SOLD_OUT);
    const price = this.priceOf(slot);
    if (this.funds < price) return fail(ERR.NO_FUNDS);
    const handFull = this.equipHand ? this.handSlot(slot.kind) < 0 : freeSlot(this.hand) < 0;
    let piece;
    if (slot.kind === 'chess') {
      const rec = this.gd.chess(slot.id);
      // a DIY slot sells only as this player's own 自选 piece (a slotted slot's record carries `diyFor`)
      if (!rec || (rec.isDiy && !rec.diyFor) || this.m.chessExcluded(rec)) return fail(ERR.BAD_TARGET);
      // Already displayed operators stay purchasable after stock runs out (#498; 路标月报#2,
      // BV1eLXXBqEgF 2:50–2:57: nine owned + four shop offers => thirteen owned).
      // acquireChess records every copy, including the deficit; future rolls still exclude empty stock.
      if (handFull) return fail(ERR.HAND_FULL);
      this.spend(price);
      slot.sold = true;
      piece = this.acquireChess(slot.id, { source: 'buy' });
    } else {
      if (!this.gd.item(slot.id)) return fail(ERR.BAD_TARGET);
      // Already displayed equipment stays purchasable after stock runs out (#624, maintainer 2026-10-14).
      // acquireItem records the debt. Future rolls still exclude empty stock. SOLD_OUT is only this slot, already sold.
      if (handFull) return fail(ERR.HAND_FULL);
      this.spend(price);
      slot.sold = true;
      piece = this.acquireItem(slot.id, { source: 'buy', displayed: true });
    }
    this.stats.buys++;
    this.round.buys++;
    this.m.dispatch(this, 'onBuy', { piece, slot, price, kind: slot.kind });
    this._afterSpend(price, 'buy');
    this.recompute();
    return OK;
  }

  refresh() {
    const g = this._gate(); if (g) return g;
    // 决斗模拟 (GDD §2.5 / PLAN §7): 同一条 `g.refresh` 意图在决斗房改为**洗切牌库**（1 资金 / 每回合 1 次），不重抽任何
    // 商店格。官方房仍是下面的原路径，一个字节都不变。
    if (isDuelRoom(this.m)) return this.shuffleDeck();
    const free = this.shop.freeRefreshes > 0;
    const price = free ? 0 : this.gd.refreshPrice;
    if (!free && this.funds < price) return fail(ERR.NO_FUNDS);
    if (free) this.shop.freeRefreshes--;
    else this.spend(price);
    // A manual refresh cancels the freeze: the new cards are not frozen (official, the owner's play of 2026-10-14;
    // GitHub #584, DESIGN §32.14.7). A refresh that fails (funds, phase) returns above and leaves the freeze on.
    this.shop.frozen = false;
    this.rollShop({ keepFrozen: false });
    this.stats.refreshes++;
    this.round.refreshes++;
    this.m.dispatch(this, 'onRefresh', { slots: this.shop.slots, free, price });
    this._afterSpend(price, 'refresh');
    this.dirty();
    return OK;
  }

  freeze() {
    const g = this._gate(); if (g) return g;
    // 决斗模拟: 没有商店、没有冻结（GDD §2.5「没有冻结、没有钉牌」）—— refuse like a buy, gated first.
    if (isDuelRoom(this.m)) return fail(ERR.BAD_TARGET, '决斗模拟没有商店');
    this.shop.frozen = !this.shop.frozen;
    for (const s of this.shop.slots) if (s && !s.sold) s.frozen = this.shop.frozen;
    this.dirty();
    return OK;
  }

  levelUp() {
    if (this.m.test === true && this._testShopNext) return fail(ERR.WRONG_PHASE);
    const g = this._gate(); if (g) return g;
    // 决斗模拟: 卡组深度等级已取消（裁决 J1），升级位改为付费额外抽 `g.extraDraw`（GDD §2.2）—— 这一意图在决斗房拒。
    if (isDuelRoom(this.m)) return fail(ERR.BAD_TARGET, '决斗模拟没有卡组深度等级');
    if (this.shop.level >= this.gd.maxShopLevel) return fail(ERR.MAX_LEVEL);
    const price = Math.max(0, this.shop.upgradePrice);
    if (this.funds < price) return fail(ERR.NO_FUNDS);
    this.spend(price);
    this.shop.level++;
    this.shop.upgradePrice = this.gd.upgradeBase(this.shop.level) ?? 0;
    this._openLevelSlots();
    this.m.tickerFor('SHOP_LEVEL', [this.name, String(this.shop.level)], { playerId: this.playerId, param: String(this.shop.level) });
    this.m.dispatch(this, 'onLevelUp', { level: this.shop.level, price });
    // 炸惊模拟 规则4 (GameData.shopGift): reaching one of the mode's gift levels hands the player a free 变形同构体
    // (the 转职球, chess_item_6_09_e_a). Granted like any other item — hand when it fits, else the 临时整备区 queue,
    // and it merges into the elite copy when a second one arrives and the record allows it. `gd.shopGift` is null in
    // every other mode, so an official level-up does exactly what it did before.
    const gift = this.gd.shopGift;
    if (gift && gift.levels.includes(this.shop.level)) this.acquireItem(gift.itemId, { source: 'shopLevel' });
    this._afterSpend(price, 'levelUp');
    this.dirty();
    return OK;
  }

  sell(uid) {
    const g = this._gate(); if (g) return g;
    if (isDuelRoom(this.m)) return fail(ERR.BAD_TARGET, '决斗模拟禁止主动送墓');
    const loc = this.find(uid);
    if (!loc) return fail(ERR.BAD_TARGET);
    if (loc.piece.kind !== 'chess') {
      // 炸惊模拟的两张「可兑现」道具（板藤 / 高卢银行支票）：卖掉它 = 把计数器里的资金兑现。
      // 只有炸惊房、只有这两张、只有没装备上（在手上或临时整备区）时才放行；其余道具与召唤物照旧不可出售。
      const cashKey = loc.piece.kind === 'item' && this.gd.zhajing ? JIBIAN_CASH_ITEMS[loc.piece.id] : null;
      if (!cashKey) return fail(ERR.BAD_TARGET, loc.piece.kind === 'item' ? 'items cannot be sold' : 'tokens cannot be sold');
      if (loc.area !== 'hand' && loc.area !== 'temp') return fail(ERR.BAD_TARGET, 'unequip it before cashing it in');
      const piece = loc.piece;
      const payout = Math.max(0, Math.trunc(Number(this.counters[cashKey]) || 0));
      if (loc.area === 'hand') this.hand[loc.idx] = null;
      else this.temp[loc.idx] = null;
      this.releaseItemStock(piece);
      this.counters[cashKey] = 0;
      const ev = { piece, gain: payout };
      this.m.dispatch(this, 'onSold', ev);
      const gain = Math.max(0, Math.trunc(Number(ev.gain) || 0));
      if (gain > 0) this.addFunds(gain, { reason: 'sell' });
      this.stats.sells++;
      this.round.sells++;
      this.checkItemMerges();
      this.recompute();
      this.dirty();
      return OK;
    }
    const piece = loc.piece;
    // Returned equipment can always wait in the overflow queue, even when all fifteen visible slots are occupied.
    this._detach(loc);
    this.removeTokensOf(piece.uid);
    for (const it of piece.items || []) this.stow(it, { allowTemp: true });
    piece.items = [];
    this.returnCopies(piece);
    const ev = { piece, gain: this.sellPriceOf(piece) };
    this.m.dispatch(this, 'onSold', ev);
    const gain = Number.isFinite(ev.gain) ? Math.max(0, Math.trunc(ev.gain)) : 1;
    if (gain > 0) this.addFunds(gain, { reason: 'sell' });
    this.stats.sells++;
    this.round.sells++;
    this.checkItemMerges();
    this.recompute();
    return OK;
  }
}
