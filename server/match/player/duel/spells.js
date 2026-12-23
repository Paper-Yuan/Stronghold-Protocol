import { isDuelRoom } from '../../../../shared/duelxMode.js';
import { DUEL_GRAVE_REASONS as GRAVE, DUEL_COUNTER_CAPS, DUEL_RULES } from '../../../../shared/duel-rules.js';
import { ERR } from '../../../../shared/constants.js';
import { boardOrder, freeSlot, parseDir } from '../../board.js';
import { OK, fail } from '../common.js';
import { MOVE_OPS } from './equipment.js';

const FIELD_MOVES = new Set(['summonHand', 'recover', 'freezeSelected', 'snapshotBuff', 'handBottom']);

/** M2-Core: 炼金槽单元上限（本回合）。 */
const DUEL_ALCHEMY_CAP = 6;

export class DuelSpells {
  duelLedgerView() {
    const r = this.round;
    const permit = r.extraNormalPermit;
    const excavations = [...this.m.players.values()].flatMap((p) =>
      (p.round?.excavations || []).map((cards) => ({ playerId: p.playerId, cards: [...cards] })));
    // Preserve the original empty-round frame until a ledger has something to report.
    if (!permit && !r.duelSpecialSummons?.length && !r.duelLocks?.length && !r.yanGainThisRound
      && !r.ammoGainThisRound && !r.ammoSpentThisRound && !this.duelExcavatedRounds.size && !excavations.length) return this._movementView();
    return {
      ...this._movementView(),
      duelSpecialSummons: (r.duelSpecialSummons || []).map((p) => ({ ...p, bonds: [...p.bonds] })),
      duelLocks: (r.duelLocks || []).map((l) => ({ ...l, fields: [...l.fields] })),
      extraNormalGranted: !!r.extraNormalGranted,
      extraNormalPermit: permit ? { ...permit, allowedFields: permit.allowedFields?.slice() ?? null } : null,
      yanGainThisRound: r.yanGainThisRound ?? 0, ammoGainThisRound: r.ammoGainThisRound ?? 0,
      ammoSpentThisRound: r.ammoSpentThisRound ?? 0,
      excavatedNames: [...(r.excavatedNames || [])], excavatedRounds: [...this.duelExcavatedRounds],
      excavations,
    };
  }

  _counterWhy(key, counters = this.duelCounters, round = this.round) {
    if (counters[key] >= DUEL_COUNTER_CAPS[key]) return '指示物已达上限';
    return round[key + 'GainThisRound'] >= DUEL_RULES[key + 'TurnCap'] ? '本回合产量已达上限' : null;
  }

  _gainCounter(key, add, counters, round) {
    const gain = key + 'GainThisRound';
    const actual = Math.min(add, DUEL_RULES[key + 'TurnCap'] - round[gain], DUEL_COUNTER_CAPS[key] - counters[key]);
    round[gain] += actual;
    counters[key] += actual;
  }

  // ---- M2-Core: 整备新原语（指示物 / 跨回合冻结 / 堆墓与 onToGrave / 炼金 / 召龙登记） -----------------------------

  /** 只读快照：炎层 / 子弹 / 本回合炼金槽（官方房没有这份状态，`priv.duel` 也不存在）。 */
  duelCountersView() {
    const c = this.duelCounters || { yan: 0, ammo: 0, alchemy: [] };
    return { yan: c.yan || 0, ammo: c.ammo || 0, alchemy: Array.isArray(c.alchemy) ? [...c.alchemy] : [] };
  }

  duelCounter(key) {
    return this.duelCounters && Number.isInteger(this.duelCounters[key]) ? this.duelCounters[key] : 0;
  }

  /** 炎层 / 子弹 +n（非负整数），返回新值。 */
  addDuelCounter(key, n) {
    if (!isDuelRoom(this.m) || !this.duelCounters) return 0;
    if (key !== 'yan' && key !== 'ammo') return 0;
    const add = Math.max(0, Math.trunc(Number.isFinite(n) ? n : 0));
    this._gainCounter(key, add, this.duelCounters, this.round);
    this.dirty();
    return this.duelCounters[key];
  }

  /** 炎层 / 子弹 −n；不够则整笔失败（不扣一半）。 */
  spendDuelCounter(key, n) {
    if (!isDuelRoom(this.m) || !this.duelCounters) return false;
    if (key !== 'yan' && key !== 'ammo') return false;
    const need = Math.max(0, Math.trunc(Number.isFinite(n) ? n : 0));
    if (this.duelCounter(key) < need) return false;
    this.duelCounters[key] -= need;
    if (key === 'ammo') this.round.ammoSpentThisRound += need;
    this.dirty();
    return true;
  }

  alchemyUnits() {
    return this.duelCounters && Array.isArray(this.duelCounters.alchemy) ? [...this.duelCounters.alchemy] : [];
  }

  /** 向本回合炼金槽放入 1 枚单元（上限 DUEL_ALCHEMY_CAP）。 */
  addAlchemyUnit(unit) {
    if (!isDuelRoom(this.m) || !this.duelCounters) return false;
    if (typeof unit !== 'string' || !unit) return false;
    if (!Array.isArray(this.duelCounters.alchemy)) this.duelCounters.alchemy = [];
    if (this.duelCounters.alchemy.length >= DUEL_ALCHEMY_CAP) return false;
    this.duelCounters.alchemy.push(unit);
    this.dirty();
    return true;
  }

  /** 结算炼金槽：够 `minUnits` 枚就取走前 N 枚并返回它们，否则 null（槽不动）。 */
  transmuteAlchemy(minUnits = 3) {
    if (!isDuelRoom(this.m) || !this.duelCounters) return null;
    const need = Math.max(1, Math.trunc(Number.isFinite(minUnits) ? minUnits : 3));
    const slot = Array.isArray(this.duelCounters.alchemy) ? this.duelCounters.alchemy : [];
    if (slot.length < need) return null;
    const out = slot.slice(0, need);
    this.duelCounters.alchemy = slot.slice(need);
    this.dirty();
    return out;
  }

  // ---- M1d-B: 五元组解释器 (PLAN-OVERLAY §16.4 / GDD §5) -----------------------------------------------------------

  _duelZoneSource(zone, zoneIdx) {
    if (!Number.isInteger(zoneIdx) || zoneIdx < 0 || zoneIdx > 500) return null;
    const rows = zone === 'grave' ? this.graveEntries() : zone === 'exile' ? this.exileEntries() : null;
    const entry = rows?.[zoneIdx];
    if (!entry || entry.revived) return null;
    const uid = entry.uid ?? `${zone}:${zoneIdx}:${entry.id}`;
    return { area: zone, piece: { id: entry.id, kind: entry.kind, uid, zone, zoneIdx } };
  }

  _duelActivatable(ef, piece, area) {
    if (!ef) return false;
    if (piece.duelBanner ? ef.op.key !== 'flagReturn' : ef.op.key === 'flagReturn') return false;
    const isItem = piece.kind === 'item';
    // deploySelf is the legacy hand-to-board operation.
    const defaultArea = isItem || ef.op.kind === 'deploySelf' ? 'hand' : 'board';
    if (ef.regions ? !ef.regions.includes(area) : area !== defaultArea) return false;
    if (ef.limit?.passive && ['operatorCard', 'addPersonalCounter'].includes(ef.op.kind)) return false;
    if (ef.phase === 'prep') return ef.trigger === 'onActivate';
    if (!isItem || ef.phase !== 'combat') return false;
    if (ef.trigger === 'onActivate' || ef.trigger === 'onLeak') return true;
    return area === 'hand' && this.gd.item(piece.id)?.itemType === 'TRAP'
      && ['onBeforeLeak', 'onBeforeLethalDamage', 'onExitWarning'].includes(ef.trigger);
  }

  /**
   * Read every authored tuple, retaining support for single-effect item records.
   * @param {any} piece
   * @returns {ReadonlyArray<any>}
   */
  _duelEffectsOf(piece) {
    if (!piece || typeof piece.id !== 'string') return [];
    if (piece.kind === 'chess') {
      const rec = this.gd.chess(piece.id);
      return rec && Array.isArray(rec.effects) ? rec.effects : [];
    }
    if (piece.kind === 'item') {
      const rec = this.gd.item(piece.id);
      if (Array.isArray(rec?.effects)) return rec.effects;
      return rec && rec.effect && typeof rec.effect === 'object' ? [rec.effect] : [];
    }
    return [];
  }

  /**
   * K5 gate (M1-PLAN §3 M1d): a tuple runs only when THIS room's registry holds `effect:<id>`. The lobby hands a duel room
   * its own registry (server/duelx/index.js duelRegistryFor), so an official match — which keeps the process-wide
   * singleton — can never execute a play-set effect even if a record carried one.
   * @param {any} ef
   * @returns {boolean}
   */
  _duelRegistered(ef) {
    const reg = this.m && this.m.registry;
    if (!ef || !reg || typeof reg.get !== 'function') return false;
    const handler = reg.get(`effect:${ef.id}`);
    return !!(handler && handler.duelxEffect && handler.duelxEffect.id === ef.id);
  }

  /** Own 干员 in a deterministic order: board reading order, then the hand by slot, then the temp window. */
  _duelOwnChess() {
    const out = [];
    for (const { piece } of boardOrder(this.board)) if (piece && piece.kind === 'chess') out.push(piece);
    for (const p of this.hand) if (p && p.kind === 'chess') out.push(p);
    for (const p of this.temp) if (p && p.kind === 'chess') out.push(p);
    return out;
  }

  _cardMatches(id, filter = {}, self = null) {
    if (!id) return false;
    const chess = this.gd.chess(id);
    const rec = chess || this.gd.item(id);
    if (!rec || (filter.excludeSameName && id === self)) return false;
    if (filter.field && !rec.bonds?.includes(filter.field)) return false;
    if (filter.cardType && (chess ? 'chess' : rec.itemType) !== filter.cardType) return false;
    if (filter.maxTier && rec.tier > filter.maxTier) return false;
    if (filter.unused && this.round.activatedOperators.has(id)) return false;
    if (filter.nativeAlchemist && !['char_4232_hbound', 'char_1039_thorn2'].includes(rec.charId)) return false;
    return true;
  }

  _discountApplies(ef, piece, msg, field) {
    const op = ef.op;
    const eligible = (id) => !!id && this._duelCardBonds(id).includes(field);
    if (op.kind === 'deploySelf') return eligible(piece.id);
    if (op.kind === 'revive') return eligible(this._duelGraveMatch(op.field, msg?.graveIdx, null,
      { lock: ef.lock, maxTier: op.maxTier })?.entry.id);
    if (op.kind === 'excavate' && op.to === 'board') return msg?.pickIndices?.some((i) => eligible(this.deck[i]));
    if (op.kind === 'summonHand' || op.steps?.some((s) => s.op?.kind === 'summonHand')) {
      if (op.kind === 'sequence') {
        if (msg?.optional === false || !msg?.sourceUid) return false;
        const step = op.steps.find((s) => s.op?.kind === 'summonHand');
        if (!this._summonHandPlan({ ...ef, op: step.op }, msg)) return false;
      }
      if (!msg) return this.hand.some((p) => p?.kind === 'chess' && eligible(p.id) && this._cardMatches(p.id, op));
      const loc = this.find(msg.sourceUid ?? msg.targetUid);
      return loc?.area === 'hand' && loc.piece.kind === 'chess' && eligible(loc.piece.id);
    }
    return false;
  }

  /** The bonds (deck fields) of a piece, read off its record. */
  _duelBondsOf(piece) {
    if (!piece || typeof piece.id !== 'string') return [];
    const rec = piece.kind === 'item' ? this.gd.item(piece.id) : this.gd.chess(piece.id);
    const copied = this.round.support?.copied.get(piece.uid);
    return copied ? [...new Set([...(rec?.bonds ?? []), copied])] : rec?.bonds ?? [];
  }

  /** The bonds of a deck id (a chess or a 魔陷), for the search's field filter. */
  _duelCardBonds(id) {
    const rec = this.gd.chess(id) || this.gd.item(id);
    return rec && Array.isArray(rec.bonds) ? rec.bonds : [];
  }

  /** How many of this player's pieces list `field` (optionally: only the deployed ones). */
  _duelCountField(field, { boardOnly = false } = {}) {
    const onBoard = boardOnly ? new Set([...this.board.values()]) : null;
    let n = 0;
    for (const p of this._duelOwnChess()) {
      if (onBoard && !onBoard.has(p)) continue;
      if (this._duelBondsOf(p).includes(field)) n += 1;
    }
    return n;
  }

  /** Instance is the compatibility default. A group replaces the effect id within the selected scope. */
  _duelLimitKey(piece, ef) {
    const owner = ef.limit?.scope === 'cardName' ? piece.id : piece.uid;
    return `${owner}:${ef.limit?.sharedGroup || ef.id}`;
  }

  /** Resolve the budget independently for each player and period. */
  _duelUsed(piece, ef) {
    if (!ef || !ef.limit || ef.limit.passive) return 0;
    const key = this._duelLimitKey(piece, ef);
    if (ef.limit.scope === 'cardName') return this.duelNameUsed[ef.limit.per].get(key) || 0;
    if (ef.limit.per === 'game') return Number(this.counters[`duelx:used:${key}`] || 0);
    const used = this.round && this.round.duelUsed;
    return used && Number.isInteger(used[key]) ? used[key] : 0;
  }

  /** Reserve before resolving nested triggers, undo a failed passive operation. */
  _duelBook(piece, ef, delta = 1) {
    if (!ef || !ef.limit || ef.limit.passive) return;
    const key = this._duelLimitKey(piece, ef);
    const n = this._duelUsed(piece, ef) + delta;
    if (ef.limit.scope === 'cardName') {
      const ledger = this.duelNameUsed[ef.limit.per];
      if (n) ledger.set(key, n);
      else ledger.delete(key);
    } else if (ef.limit.per === 'game') this.counters[`duelx:used:${key}`] = n;
    else {
      if (!this.round.duelUsed || typeof this.round.duelUsed !== 'object') this.round.duelUsed = {};
      this.round.duelUsed[key] = n;
    }
  }

  _recordDuelActivation(piece, ef) {
    if (ef.limit?.passive || (piece.kind !== 'chess' && this.gd.item(piece.id)?.itemType !== 'SPELL')) return;
    if (piece.kind === 'item') {
      this.round.support.spells.add(piece.id);
      if (ef.op?.kind === 'normalSpell') this.round.support.magic.add(piece.id);
      if (this.gd.item(piece.id)?.spellType === 'FIELD') this.round.support.fieldPlayed = true;
    }
    if (piece.kind === 'chess') this.round.activatedOperators.add(piece.id);
    if (piece.kind === 'chess' && (piece.zone === 'grave' || ef.trigger === 'onSelfToGrave')) {
      const ids = this.round.graveActivatedOperators;
      const fresh = !ids.has(piece.id);
      ids.add(piece.id);
      if (fresh && this._duelCardBonds(piece.id).includes('kazimierzShip')
        && [...ids].filter((id) => this._duelCardBonds(id).includes('kazimierzShip')).length === 2) {
        for (const h of this._hosts()) this.round.support.secondKnight.add(h.uid);
      }
    }
    const counts = this.round.activatedFieldsThisRound;
    for (const field of new Set(this._duelBondsOf(piece))) counts[field] = (counts[field] ?? 0) + 1;
  }

  duelPrepSnapshot() {
    const names = this.round.excavatedNames ?? new Set();
    return {
      yan: this.duelCounter('yan'),
      distinctBoardEquipment: this._distinctBoardEquipment(),
      distinctGraveKazimierz: this._distinctGrave({ field: 'kazimierzShip', kind: 'chess' }),
      distinctExcavated: names.size,
      distinctExcavatedSargon: [...names].filter((id) => this._duelCardBonds(id).includes('sargonShip')).length,
      ammoSpentThisRound: this.round.ammoSpentThisRound ?? 0,
      distinctBoardLethania: new Set(this._hosts().filter((p) => this._duelBondsOf(p).includes('lethaniaShip')).map((p) => p.id)).size,
    };
  }

  /** Evaluate all conditions against the current prep state. */
  _duelConditionWhy(ef, piece, counters = this.duelCounters) {
    const cond = ef && ef.condition;
    if (!cond) return null;
    const bonds = this._duelBondsOf(piece);
    if (cond.distinct && this._distinctGrave(cond.distinct) < cond.distinct.n) return '条件未满足';
    const thaw = cond.thawedThisRound;
    if (typeof thaw === 'string' && !this.round.thawedFields.has(thaw)) return '条件未满足';
    if (thaw?.minActualRounds && (this.round.thawDurations.get(thaw.field ?? 'all') ?? 0) < thaw.minActualRounds) return '条件未满足';
    const used = cond.distinctActivated;
    const names = used?.zone === 'grave' ? this.round.graveActivatedOperators : this.round.activatedOperators;
    if (used && [...names].filter((id) => this._duelCardBonds(id).includes(used.field)).length < used.n) return '条件未满足';
    if (cond.distinctBoardEquipment && this._distinctBoardEquipment() < cond.distinctBoardEquipment) return '条件未满足';
    if (cond.normalSummonedThisRound && !this.round.normalSummonFieldsThisRound.has(cond.normalSummonedThisRound)) return '条件未满足';
    const active = cond.activatedFieldsThisRound;
    if (active && (this.round.activatedFieldsThisRound[active.field] ?? 0) < active.n) return '条件未满足';
    if (cond.fieldIs && !bonds.includes(cond.fieldIs)) return '条件未满足';
    if (cond.fieldAtLeast && this._duelCountField(cond.fieldAtLeast.field) < cond.fieldAtLeast.n) return '条件未满足';
    if (cond.boardFieldAtLeast && this._duelCountField(cond.boardFieldAtLeast.field, { boardOnly: true }) < cond.boardFieldAtLeast.n) return '条件未满足';
    if (cond.tierAtLeast && !(this.gd.tierOf(piece.id) >= cond.tierAtLeast)) return '条件未满足';
    if (cond.equipped !== undefined && (((piece.items || []).length > 0) !== cond.equipped)) return '条件未满足';
    if (cond.graveChessField && !this._duelGraveMatch(cond.graveChessField)) return '条件未满足';
    // M2-Core: 整备指示物 / 炼金槽
    if (cond.counterAtLeast && counters[cond.counterAtLeast.key] < cond.counterAtLeast.n) return '条件未满足';
    if (cond.alchemyAtLeast != null && this.alchemyUnits().length < cond.alchemyAtLeast) return '条件未满足';
    return null;
  }

  _duelCanReveal(reveal, piece) {
    if (!reveal) return true;
    const { n, field, kind } = typeof reveal === 'number' ? { n: reveal } : reveal;
    let count = 0;
    for (const p of this.hand) {
      if (!p || p.uid === piece.uid || (field && !this._duelBondsOf(p).includes(field))) continue;
      if (kind && kind.toLowerCase() !== p.kind && !(p.kind === 'item' && this.gd.item(p.id)?.itemType === kind.toUpperCase())) continue;
      if (++count >= n) return true;
    }
    return false;
  }

  /** The cost half, AFFORDABILITY ONLY — nothing is paid here (PLAN §16.4: cost is spent last). */
  _duelCostWhy(ef, piece, msg) {
    const cost = (ef && ef.cost) || {};
    if (cost.sendEquip && !this._equipmentPayment(cost.sendEquip, msg)) return '没有合法的目标或位置';
    if (cost.graveCost && !this._gravePayment(cost.graveCost, msg, piece)) return '墓地没有符合条件的卡牌';
    if (cost.funds > 0 && this.funds < cost.funds) return '资金不足';
    if (cost.banishSelf && piece.zone !== 'grave') return '该效果暂不支持';
    if (cost.returnSelfDeckBottom && !piece.zone) return '该效果暂不支持';
    if (cost.detach && !this._detachPlan(piece, msg, cost.detach)) return '共生素材不足';
    if (cost.bounce) {
      const uid = msg?.bounceUid ?? piece.uid;
      const p = this._hosts().find((h) => h.uid === uid);
      if (!p || p.fromRevive || freeSlot(this.hand) < 0 || msg?.sacrificeUids?.includes(uid)
        || ['bounceHand', 'bounceDeck'].includes(ef.op.kind) && (ef.op.target === 'self' || msg?.targetUid === uid)) return '无法弹回手牌';
    }
    if (!this._duelCanReveal(cost.reveal, piece)) return '可展示的手牌不足';
    if (cost.sacrifice > 0) {
      // 供奉联动：献祭场上干员（不能献祭发动者自己）
      if (msg == null) {
        let n = 0;
        for (const p of this.board.values()) if (p && p.kind === 'chess' && p.uid !== piece.uid && this._cardMatches(p.id, cost.filter)) n += 1;
        if (n < cost.sacrifice) return '场上可献祭的干员不足';
      } else {
        const uids = Array.isArray(msg.sacrificeUids) ? msg.sacrificeUids : null;
        if (!uids || uids.length !== cost.sacrifice || new Set(uids).size !== uids.length) return '请选择要献祭的场上干员';
        for (const uid of uids) {
          if (uid === piece.uid) return '请选择要献祭的场上干员';
          const loc = this.find(uid);
          if (!loc || loc.area !== 'board' || !loc.piece || loc.piece.kind !== 'chess' || !this._cardMatches(loc.piece.id, cost.filter)) return '请选择要献祭的场上干员';
        }
      }
    }
    // M2-Core: 消耗整备指示物（炎层 / 子弹）
    if (cost.counter && cost.counter.n > 0) {
      const available = ef.op?.key === 'yearEnd' ? this._defenseYan() : this.duelCounter(cost.counter.key);
      if (available < cost.counter.n) return '指示物不足';
    }
    if (cost.discard > 0) {
      // the client's view (msg === null) only needs to know a discard is POSSIBLE: enough other, unfrozen cards in hand
      if (msg == null) {
        let spare = 0;
        for (const p of this.hand) if (p && p.uid !== piece.uid && p.duelFrozen !== true && this._cardMatches(p.id, cost.filter)) spare += 1;
        return spare >= cost.discard ? null : '手牌不足以弃置';
      }
      const uids = Array.isArray(msg.discardUids) ? msg.discardUids : null;
      if (!uids || uids.length !== cost.discard || new Set(uids).size !== uids.length) return '请选择要弃置的手牌';
      for (const uid of uids) {
        if (this._ice().some((x) => x.uid === uid)) return '该手牌已冻结';
        const loc = this.find(uid);
        if (!loc || loc.area !== 'hand' || uid === (msg && msg.uid)) return '请选择要弃置的手牌';
        // M2-Core 跨回合冻结：被冻结的手牌不能被弃置
        if (loc.piece && loc.piece.duelFrozen === true) return '该手牌已冻结';
        if (!this._cardMatches(loc.piece.id, cost.filter)) return '请选择要弃置的手牌';
      }
    }
    return null;
  }

  /**
   * The op half, FEASIBILITY ONLY: everything that would make the op fail after the cost was paid (PLAN §16.4 step 7).
   * With `msg === null` (a view) the checks that need a player choice are skipped.
   */
  _duelOpWhy(ef, piece, msg) {
    if (ef?.op?.kind === 'placeSpell' && this.gd.item(piece.id)?.spellType === 'FIELD') return null;
    if (ef?.op?.kind === 'setTrap' || ef?.op?.kind === 'placeSpell') {
      if (ef.op.key === 'sargonShip_continuous' && !this._hosts().some((p) => this._duelBondsOf(p).includes('sargonShip'))) return '条件未满足';
      if (ef.op.key === 'yanPact' && !this._yanRoom()) return '指示物已达上限';
      if (this.duelTraps.length + this.duelContinuous.length >= 5) return '魔法与陷阱区已满';
      if (this.round.support.blocked.has(piece.id)) return '条件未满足';
      if (ef.op.key === 'decoy' && !this.round.effectBounceNames.size) return '本回合没有因效果回手的干员';
      return null;
    }
    const op = (ef && ef.op) || {};
    const lock = ef.lock ?? op.lock;
    if (lock?.scope === 'fullRound' && this.round.duelSpecialSummons.some((p) => !this._matchesLock(p, lock))) {
      return '本回合特殊召唤记录不符合限制';
    }
    if (op.kind === 'sequence' || op.kind === 'optional' || op.kind === 'if') {
      return this._duelSteps(ef, piece, msg, false);
    }
    if (op.kind === 'addPersonalCounter') {
      if (piece.zone || this.find(piece.uid)?.area !== 'board' || piece.kind !== 'chess') return '必须在场上';
      if ((piece.personalCounters?.[op.key] ?? 0) >= op.cap) return '指示物已达上限';
      if (ef.cost?.bounce && (msg?.bounceUid ?? piece.uid) === piece.uid) return '必须在场上';
      return null;
    }
    if (FIELD_MOVES.has(op.kind)) return this._fieldMove(ef, piece, msg) ? null : '没有合法的目标或位置';
    if (op.kind === 'boostZone' && op.nativeAlchemist) {
      return this._hosts().some((p) => (!msg || msg.targetUid === p.uid) && this._cardMatches(p.id, op)) ? null : '请选择目标';
    }
    if (['boostZone', 'exitZone', 'trapLethal', 'discountSummon'].includes(op.kind)) return null;
    if (MOVE_OPS.has(op.kind)) return this._movement(ef, piece, msg) ? null : '没有合法的移动目标';
    if (piece.zone && op.kind === 'summon') return '该效果暂不支持';
    const bottom = !!ef.cost?.returnSelfDeckBottom;
    const leaving = piece.zone === 'grave' && (bottom || ef.cost?.banishSelf) ? piece.zoneIdx : null;
    if ((op.kind === 'bounceHand' || op.kind === 'bounceDeck') && msg
      && ((ef.cost?.sacrifice && msg.sacrificeUids?.includes(msg.targetUid))
        || (ef.cost?.discard && msg.discardUids?.includes(msg.targetUid)))) return '请选择目标';
    switch (op.kind) {
      case 'funds':
        return null;
      case 'draw':
        if (ef.cost?.graveCost?.action === 'recycle') return null;
        return this.deckSize() + this.graveEntries().length + Number(bottom) - Number(leaving != null) >= 1
          ? null : '牌库与墓地均为空';
      case 'search': {
        if (this.offers.length > 0) return '已有待选奖励';
        if (op.allMatches && msg?.deckIdx != null) return this._cardMatches(this.deck[msg.deckIdx], op, piece.id) ? null : '请选择符合条件的卡牌';
        for (const id of this.deck) if (this._cardMatches(id, op, piece.id)) return null;
        if (bottom && this._duelBondsOf(piece).includes(op.field)) return null;
        return '牌库中无该字段卡牌';
      }
      case 'deploySelf': {
        if (piece.zone) {
          if (piece.zone !== 'grave' || piece.kind !== 'chess' || !ef.regions?.includes('grave')
            || bottom || ef.cost?.banishSelf) return '该效果暂不支持';
          if (!this.duelSpecialAllowed(piece.id, 'grave', lock)) return '特殊召唤受限';
          const tile = msg ?? this._firstDuelTile(piece);
          if (!tile) return '请选择合法的上场位置';
          return this._duelOpWhy({ ...ef, op: { kind: 'revive' } }, piece, { ...tile, graveIdx: piece.zoneIdx });
        }
        if (this.round.noSpecialUids?.has(piece.uid) || !this.duelSpecialAllowed(piece.id, 'hand', lock)) return '特殊召唤受限';
        const loc = this.find(piece.uid);
        if (!loc || loc.area !== 'hand') return '只能从手牌登场';
        // 供奉献祭会腾出格子：按 projected 判满场（仍不放行「已超上限且献祭也不够」的局面）
        const sacrifice = ef && ef.cost && Number.isInteger(ef.cost.sacrifice) ? ef.cost.sacrifice : 0;
        if (this.deployCount - sacrifice >= this.deployCap) return '场上已满';
        if (!msg && !sacrifice && !this._firstDuelTile(piece)) return '请选择合法的上场位置';
        if (msg && !this._duelDeployTileOk(msg)) return '请选择合法的上场位置';
        if (msg && !this._legal(piece, msg.row, msg.col)) return '请选择合法的上场位置';
        return null;
      }
      case 'summon': {
        const loc = this.find(piece.uid);
        if (!loc || loc.area !== 'board') return '召唤者必须在场上';
        if (!this.canSummonToken()) return '场上召唤物已达上限';
        if (msg && Number.isInteger(msg.row) && Number.isInteger(msg.col)) {
          const probe = { kind: 'token', id: op.tokenId, ownerUid: piece.uid, count: 1 };
          if (!this._duelTileNamed(msg) || !this._legal(probe, msg.row, msg.col)) return '请选择合法的召唤位置';
        } else if (freeSlot(this.hand) < 0) return '手牌已满';
        return null;
      }
      case 'bounceHand': {
        const uid = op.target === 'self' ? piece.uid : msg?.targetUid;
        if (msg && uid == null) return '请选择目标';
        const fields = op.fields ?? (op.field ? [op.field] : []);
        const eligible = this._hosts().some((p) => (uid == null || uid === p.uid)
          && (!op.excludeSelf || p.uid !== piece.uid)
          && (!fields.length || fields.some((field) => this._duelBondsOf(p).includes(field))));
        if (eligible) return null;
        return msg || op.target === 'self' ? '请选择目标' : '场上没有可弹回的干员';
      }
      case 'bounceDeck': {
        if (!msg && piece.zone) return this._duelOwnChess().some((p) => this.find(p.uid)?.area !== 'temp') ? null : '请选择目标';
        const uid = msg && Number.isInteger(msg.targetUid) ? msg.targetUid : piece.uid;
        const loc = this.find(uid);
        if (!loc || loc.area === 'equipped' || !loc.piece || loc.piece.kind !== 'chess') return '请选择目标';
        return null;
      }
      case 'buffAtk':
      case 'trapLeak':
        // 蓄势型：PREP 只登记，战斗侧（sim/content/duelx.js）消费 —— 不需要目标
        return null;
      // ---- M2-Core 整备原语：都以自身/牌库/槽位为对象，不需要玩家指定目标 ----
      case 'addCounter':
        return this._counterWhy(op.key);
      case 'freezeCard':
        if (this._ice().length + (op.scope === 'deckTop' ? Math.min(op.n ?? 1, this.deckSize()) : 1) > DUEL_RULES.freezeCap) return '冻结区已满';
        if (op.scope === 'hand' && !this._freezeTarget(piece, msg, ef.cost)) return '没有可冻结的手牌';
        if (op.scope === 'deckTop' && !this.deckSize()) return '牌库为空';
        return null;
      case 'mill':
        return bottom || this.deckSize() >= 1 ? null : '牌库为空';
      case 'addAlchemy':
        return this.alchemyUnits().length < 6 ? null : '炼金槽已满';
      case 'transmuteAlchemy': {
        const need = Number.isInteger(op.minUnits) && op.minUnits > 0 ? op.minUnits : 3;
        return this.alchemyUnits().length >= need ? null : '炼金槽不足';
      }
      case 'summonDragon':
        return null;
      case 'grantExtraNormal':
      case 'extraSummon':
        return this.round.extraNormalGranted ? '本回合已获得追加通常召唤' : null;
      case 'excavate':
      case 'reorderTop':
      case 'sendDeckToGrave':
        return this._deckChoiceWhy(op, piece, msg, lock);
      case 'revive': {
        if (!this.canReviveChess()) return '苏生已达上限';
        if (this.deployCount >= this.deployCap) return '场上已满';
        const hit = this._duelGraveMatch(op.field || null, msg && msg.graveIdx, leaving, { lock, maxTier: op.maxTier });
        if (!hit) return '墓地里没有可苏生的干员';
        if (msg && (!this._duelTileNamed(msg) || !this._legal({ kind: 'chess', id: hit.entry.id }, msg.row, msg.col))) return '请选择合法的上场位置';
        return null;
      }
      default:
        return '该效果暂不支持';
    }
  }

  // The same traversal handles affordability and settlement. Re-evaluate guards after each preceding step.
  _duelSteps(ef, piece, msg, apply) {
    const steps = ef.op.kind === 'sequence' ? ef.op.steps : [ef.op];
    // Project paid and produced counters without touching the player's balances or the per-turn caps.
    const counters = apply ? this.duelCounters : { ...this.duelCounters };
    const round = apply ? this.round : { ...this.round };
    const payment = ef.cost?.counter;
    if (!apply && payment) counters[payment.key] -= payment.n;
    let searchPending = false;
    for (const step of steps) {
      const wrapped = !step.kind || step.kind === 'optional' || step.kind === 'if';
      const op = wrapped ? step.op : step;
      const optional = step.kind === 'optional' || step.optional === true;
      const condition = step.if ?? step.condition;
      if (optional && msg?.optional === false) continue;
      if (condition && this._duelConditionWhy({ condition }, piece, counters)) continue;
      if (optional && op.kind === 'summonHand' && !msg?.sourceUid) continue;
      const part = { ...ef, op };
      let why;
      if (op.kind === 'addCounter') why = this._counterWhy(op.key, counters, round);
      else if (op.kind === 'search' && searchPending) why = '已有待选奖励';
      else why = this._duelOpWhy(part, piece, msg);
      if (why) {
        if (optional) continue;
        return why;
      }
      if (apply) {
        if (!this._duelApplyOp(part, piece, msg) && !optional) return '效果未能结算';
      } else if (op.kind === 'addCounter') this._gainCounter(op.key, op.n, counters, round);
      else if (op.kind === 'search') searchPending = true;
    }
    return null;
  }

  /**
   * The read-only verdict a client and the activation both use: `{ ok, why }`. Checked in the design's order —
   * registration, phase, condition, limit, cost affordability, op feasibility (PLAN §16.4 steps 2–7).
   * @returns {{ ok: boolean, why: string|null, selected?: any }}
   */
  _duelCheck(ef, piece, msg, area) {
    if (!ef || !piece) return { ok: false, why: '条件未满足' };
    if (!this._duelActivatable(ef, piece, area)) return { ok: false, why: '该效果暂不支持' };
    if (!this._duelRegistered(ef)) return { ok: false, why: '效果未注册' };
    const condWhy = this._duelConditionWhy(ef, piece);
    if (condWhy) return { ok: false, why: condWhy };
    if (ef.limit && this._duelUsed(piece, ef) >= ef.limit.n) {
      return { ok: false, why: ef.limit.per === 'game' ? '本局已发动' : '本回合已发动' };
    }
    if (ef.costOptions) {
      let refusal = { ok: false, why: '请选择效果分支' };
      for (const option of this._paymentOptions(ef, msg)) {
        const check = this._duelCheck(option, piece, msg, area);
        if (check.ok) return check;
        refusal = check;
      }
      return refusal;
    }
    if (ef.op.kind === 'choose') {
      const branches = ef.op.branches;
      const indices = msg == null ? branches.keys() : [msg.branchIndex];
      let refusal = { ok: false, why: '请选择效果分支' };
      for (const index of indices) {
        if (!Number.isInteger(index) || index < 0 || index >= branches.length) return refusal;
        const selected = { ...ef, ...branches[index] };
        const check = this._duelCheck(selected, piece, msg, area);
        if (check.ok) return check;
        refusal = check;
      }
      return refusal;
    }
    const discount = this.round.summonDiscount;
    if (discount && this._discountApplies(ef, piece, msg, discount.field)) {
      ef = { ...ef, discounted: true, cost: { ...ef.cost, funds: Math.max(0, (ef.cost?.funds ?? 0) - discount.n) } };
    }
    const costWhy = this._duelCostWhy(ef, piece, msg);
    if (costWhy) return { ok: false, why: costWhy };
    const opWhy = this._duelOpWhy(ef, piece, msg);
    if (opWhy) return { ok: false, why: opWhy };
    return { ok: true, why: null, selected: ef };
  }

  /** Pay a passed cost. Only ever called after `_duelCheck` returned ok. */
  _duelPayCost(ef, piece, msg) {
    const cost = (ef && ef.cost) || {};
    if (cost.sendEquip) {
      const selected = this._equipmentPayment(cost.sendEquip, msg);
      for (const { host, item } of selected) {
        if (host) host.items.splice(host.items.indexOf(item), 1);
        else this._detach(this.find(item.uid));
      }
      for (const { item } of selected) this.toGrave(item, GRAVE.COST);
    }
    if (cost.graveCost) {
      const rows = this.graveEntries();
      // Paying earlier grave rows shifts the source index. Keep the exact card, even among duplicates.
      const selfRow = piece.zone === 'grave' && ef.op.kind === 'deploySelf' ? rows[piece.zoneIdx] : null;
      for (const entry of this._gravePayment(cost.graveCost, msg, piece)) {
        rows.splice(rows.indexOf(entry), 1);
        if (cost.graveCost.action === 'banish') this._exileEntry(entry, GRAVE.COST);
        else this.deck.push(entry.id);
      }
      if (selfRow) piece.zoneIdx = rows.indexOf(selfRow);
    }
    if (ef.op?.key === 'yearEnd' && cost.counter) {
      for (const p of this._yanPayment(cost.counter.n, msg)) p.personalCounters.yan--;
    } else if (cost.counter && cost.counter.n > 0) this.spendDuelCounter(cost.counter.key, cost.counter.n);
    if (piece.kind === 'chess' && cost.counter?.key === 'yan' && cost.counter.n >= 3) this.gearEvent('paid', true, piece);
    if (cost.funds > 0) { this.spend(cost.funds); this._afterSpend(cost.funds, 'duelx'); }
    if (cost.detach) this._detachPlan(piece, msg, cost.detach)();
    if (cost.bounce) this.bounceHand(msg.bounceUid ?? piece.uid, 'cost');
    if (cost.sacrifice > 0 && msg && Array.isArray(msg.sacrificeUids)) {
      // 走 toGrave：清召唤物、随身装备送墓、份数回池、苏生体进除外、并触发己方 onToGrave
      for (const uid of msg.sacrificeUids) {
        const loc = this.find(uid);
        if (!loc || loc.area !== 'board') continue;
        this._detach(loc);
        this.toGrave(loc.piece, GRAVE.SACRIFICE);
      }
    }
    if (cost.discard > 0) {
      for (const uid of msg.discardUids) {
        const loc = this.find(uid);
        if (!loc) continue;
        this._detach(loc);
        this.toGrave(loc.piece, GRAVE.COST);
      }
    }
  }

  /** Run one op. Every branch is the engine's own primitive, so no rule is re-implemented here. */
  _duelApplyOp(ef, piece, msg) {
    if (ef.op.kind === 'placeSpell') {
      if (this.gd.item(piece.id)?.spellType === 'FIELD') {
        const old = this.duelField;
        this.duelField = piece;
        if (old) {
          this._clearGrowth(old);
          this.toGrave(old, GRAVE.EFFECT, { detail: 'fieldReplace' });
        }
      } else {
        this.duelContinuous.push(piece);
        if (ef.op.key === 'yanPact') this._placeYan(piece, 2);
      }
      return true;
    }
    if (ef.op.kind === 'setTrap') {
      this.round.support.trapSet = true;
      this.duelTraps.push({ piece, ef, revealed: false });
      return true;
    }
    const op = (ef && ef.op) || {};
    if (op.kind === 'sequence' || op.kind === 'optional' || op.kind === 'if') {
      return this._duelSteps(ef, piece, msg, true) === null;
    }
    if (FIELD_MOVES.has(op.kind)) return this._fieldMove(ef, piece, msg)?.() ?? false;
    if (op.kind === 'discountSummon') {
      this.round.summonDiscount = { field: op.field, n: op.n };
      return true;
    }
    if (MOVE_OPS.has(op.kind)) return this._movement(ef, piece, msg)?.() ?? false;
    switch (op.kind) {
      case 'addPersonalCounter': {
        if (this._duelOpWhy(ef, piece, msg)) return false;
        const counts = piece.personalCounters ??= Object.create(null);
        counts[op.key] = Math.min(op.cap, (counts[op.key] ?? 0) + op.n);
        (piece.personalBonuses ??= Object.create(null))[op.key] = { ...op };
        return true;
      }
      case 'trapLethal':
      case 'boostZone':
      case 'exitZone': {
        const slot = this._duelCombatSlot();
        const key = op.kind === 'boostZone' ? 'zoneBoosts' : op.kind === 'exitZone' ? 'exitZones' : 'lethalTraps';
        const list = slot[key] ??= [];
        list.push({ ...op, ...(op.nativeAlchemist ? { targetUid: msg.targetUid } : {}), id: ef.id, entityId: piece.uid, setOrder: list.length });
        return true;
      }
      case 'funds':
        this.addFunds(Number.isInteger(op.n) ? op.n : 0, { reason: 'duelx' });
        return true;
      case 'draw':
        return this.drawDeck(Math.max(1, Number.isInteger(op.n) ? op.n : 1)) > 0;
      case 'search':
        return this._duelOpSearch(op, piece, msg);
      case 'deploySelf': {
        if (piece.zone === 'grave') return this._duelOpRevive(op, { ...msg, graveIdx: piece.zoneIdx }, ef.lock);
        const loc = this.find(piece.uid);
        if (!loc || loc.area !== 'hand') return false;
        const res = this._moveChessToBoard(loc, msg.row, msg.col, parseDir(msg.dir) || 'RIGHT', { countSummon: false });
        return !!(res && res.ok);
      }
      case 'summon':
        return this._duelOpSummon(op, piece, msg);
      case 'bounceHand': {
        const res = this.bounceHand(op.target === 'self' ? piece.uid : msg.targetUid);
        return !!(res && res.ok);
      }
      case 'bounceDeck': {
        const uid = Number.isInteger(msg && msg.targetUid) ? msg.targetUid : piece.uid;
        const res = this.bounceDeck(uid);
        return !!(res && res.ok);
      }
      case 'buffAtk': {
        this._duelCombatSlot().buffs.push({ id: ef.id, field: typeof op.field === 'string' ? op.field : null, pct: Number.isFinite(op.pct) ? op.pct : 0.25 });
        return true;
      }
      case 'trapLeak': {
        this._duelCombatSlot().traps.push({
          id: ef.id, dmg: Number.isFinite(op.dmg) ? op.dmg : 0,
          ...(Number.isFinite(op.slowPct) ? { slowPct: op.slowPct } : {}),
          ...(Number.isFinite(op.dur) ? { dur: op.dur } : {}),
          ...(op.stunDur ? { stunDur: op.stunDur } : {}),
          ...(op.scale ? { scale: { ...op.scale } } : {}),
          ...(op.minGraveKazimierz ? { minGraveKazimierz: op.minGraveKazimierz } : {}),
        });
        return true;
      }
      case 'revive':
        return this._duelOpRevive(op, msg, ef.lock ?? op.lock);
      // ---- M2-Core 整备原语 ----
      case 'addCounter': {
        const n = Number.isInteger(op.n) && op.n > 0 ? op.n : 1;
        if (this._counterWhy(op.key)) return false;
        this.addDuelCounter(op.key, n);
        return true;
      }
      case 'freezeCard': {
        if (op.scope === 'deckTop') return this.freezeDeckTop(op.n ?? 1, op.rounds, op.bonus) > 0;
        const target = this._freezeTarget(piece, msg, ef.cost);
        return !!target && this.freezeHandCard(target.uid, op.bonus, op.rounds);
      }
      case 'mill':
        return this.millDeck(Number.isInteger(op.n) && op.n > 0 ? op.n : 1) > 0;
      case 'addAlchemy':
        return this.addAlchemyUnit(op.unit);
      case 'transmuteAlchemy': {
        const units = this.transmuteAlchemy(Number.isInteger(op.minUnits) ? op.minUnits : 3);
        if (!units) return false;
        // 结算结果进本回合的战斗蓄势（sim/content/duelx.js 在 battleStart 静态兑现）
        const slot = this._duelCombatSlot();
        if (!Array.isArray(slot.alchemies)) slot.alchemies = [];
        slot.alchemies.push({ id: ef.id, count: units.length, units: units.slice() });
        return true;
      }
      case 'summonDragon': {
        // 炎：把大龙登记到本回合的战斗蓄势里（战斗上阵在 sim 侧接；此处只登记）
        const slot = this._duelCombatSlot();
        if (!Array.isArray(slot.dragons)) slot.dragons = [];
        slot.dragons.push({ id: ef.id, dragonId: op.dragonId, atkScale: Number.isFinite(op.atkScale) ? op.atkScale : 1 });
        return true;
      }
      case 'grantExtraNormal':
      case 'extraSummon':
        if (this.round.extraNormalGranted) return false;
        this.round.extraNormalGranted = true;
        this.round.extraNormalPermit = {
          sourceCardId: piece.id, allowedFields: op.allowedFields ? [...op.allowedFields] : null,
          maxTier: op.maxTier ?? null, remaining: 1,
        };
        return true;
      case 'excavate':
      case 'reorderTop':
      case 'sendDeckToGrave':
        return this._resolveDeckChoice(op, piece, msg);
      default:
        return false;
    }
  }

  // The wire already carries branchIndex. An explicit choice never falls back to another payment.
  _paymentOptions(ef, msg) {
    if (!ef.costOptions) return [ef];
    const options = msg?.branchIndex == null ? ef.costOptions : [ef.costOptions[msg.branchIndex]];
    return options.filter(Boolean).map((choice) => ({
      ...ef, costOptions: undefined, cost: { ...ef.cost, ...choice },
    }));
  }

  activateDuelEffect(msg) {
    if (!isDuelRoom(this.m)) return fail(ERR.BAD_MSG);
    const g = this._gate(); if (g) return g;
    if (!msg || typeof msg.effectId !== 'string') return fail(ERR.BAD_TARGET);
    if (msg.effectId.startsWith('duelx.fx_')) return this.resolveSupport(msg);
    if (this.round.support?.discard || this.round.support?.bottom) return fail(ERR.BAD_TARGET);
    if (msg.effectId === 'duelx.rotation_reward' && this.round.rotation != null
      && msg.uid === this.round.rotation && msg.zone == null && msg.zoneIdx == null) {
      const why = this._deckChoiceWhy({ kind: 'reorderTop', n: 3 }, null, msg);
      if (why || !Array.isArray(msg.order)) return fail(ERR.BAD_TARGET, why);
      const cards = this.deck.splice(0, msg.order.length);
      this.deck.unshift(...msg.order.map((i) => cards[i]));
      delete this.round.rotation;
      this.drawOne();
      this.dirty();
      return OK;
    }
    const zoned = msg.zone !== undefined || msg.zoneIdx !== undefined;
    if (zoned ? msg.uid !== undefined : !Number.isInteger(msg.uid)) return fail(ERR.BAD_TARGET);
    // A prep rule, independent of card activations and sacrifice costs.
    if (msg.effectId === 'duelx.retire') {
      const target = !zoned && this.find(msg.uid);
      if (!target || target.area !== 'board' || target.piece.kind !== 'chess') return fail(ERR.BAD_TARGET);
      if (this.round.duelRetired) return fail(ERR.RATE);
      this.round.duelRetired = true;
      this._detach(target);
      this.toGrave(target.piece, GRAVE.RETIRE);
      this.recompute();
      this.dirty();
      return OK;
    }
    const banner = !zoned && this.duelContinuous.find((v) => v.duelBanner && v.uid === msg.uid);
    const loc = zoned ? this._duelZoneSource(msg.zone, msg.zoneIdx) : banner ? { piece: banner, area: 'board' } : this.find(msg.uid);
    if (msg.effectId === 'duelx.yan_replace') return this._yanReplace(loc, msg);
    if (!loc || (!zoned && loc.area !== 'hand' && loc.area !== 'board')) return fail(ERR.BAD_TARGET);
    const piece = loc.piece;
    if (!piece || piece.kind === 'token') return fail(ERR.BAD_TARGET);
    let ef = this._duelEffectsOf(piece).find((x) => x && x.id === msg.effectId);
    if (!this._duelActivatable(ef, piece, loc.area)) return fail(ERR.BAD_TARGET);
    if (!this._duelRegistered(ef)) return fail(ERR.BAD_TARGET, '效果未注册');
    if (ef.op.kind === 'operatorCard') return this.castOperator(loc, ef, msg);
    if (ef.op.kind === 'normalSpell') return this._castNormal(loc, ef, msg);
    const check = this._duelCheck(ef, piece, msg, loc.area);
    if (!check.ok) {
      if (check.why === '资金不足') return fail(ERR.NO_FUNDS, check.why);
      if (check.why === '本回合已发动' || check.why === '本局已发动') return fail(ERR.RATE, check.why);
      return fail(ERR.BAD_TARGET, check.why || undefined);
    }
    ef = check.selected ?? ef;
    if (ef.op.key === 'yearEnd' && !this._yanPayment(2, msg)) return fail(ERR.BAD_TARGET);
    // Reserve the group before paying costs that can themselves trigger a grave effect.
    const fieldMove = FIELD_MOVES.has(ef.op.kind);
    const move = fieldMove ? this._fieldMove(ef, piece, msg) : MOVE_OPS.has(ef.op.kind) ? this._movement(ef, piece, msg) : null;
    if ((fieldMove || MOVE_OPS.has(ef.op.kind)) && !move) return fail(ERR.BAD_TARGET);
    this._duelBook(piece, ef);
    let action = msg;
    if (piece.zone && (ef.cost?.banishSelf || ef.cost?.returnSelfDeckBottom)) {
      const rows = piece.zone === 'grave' ? this.graveEntries() : this.exileEntries();
      rows.splice(piece.zoneIdx, 1);
      if (ef.cost.banishSelf) this._exileEntry(piece, GRAVE.COST);
      else this.deck.push(piece.id);
      if (piece.zone === 'grave' && ef.op.kind === 'revive' && msg.graveIdx > piece.zoneIdx) {
        action = { ...msg, graveIdx: msg.graveIdx - 1 };
      }
    } else if (!piece.zone && piece.kind === 'item') {
      this._detach(loc);
      if (!['setTrap', 'placeSpell'].includes(ef.op.kind)) this.toGrave(piece, GRAVE.EFFECT, { detail: 'activate' });
    }
    this._duelPayCost(ef, piece, msg);
    const firstSummon = this.round.duelSpecialSummons.length;
    const applied = move ? move() : this._duelApplyOp(ef, piece, action);
    if (applied) {
      if (ef.op.kind === 'setTrap') this.supportEvent('lateranoShip', 'trap', true, true);
      if (!piece.zone && this.gd.item(piece.id)?.itemType === 'SPELL' && ef.op.kind !== 'placeSpell') this.supportEvent('lateranoShip', 'normal');
      if (ef.discounted && this.round.duelSpecialSummons.length > firstSummon) this.round.summonDiscount = null;
      this._installDuelLock(ef);
      this._recordDuelActivation(piece, ef);
      if (ef.cost?.sacrifice) {
        // Attribute the payment to the actual summoned cards, not the tribute or the spell's own field.
        const fields = new Set(this.round.duelSpecialSummons.slice(firstSummon).flatMap((s) => s.bonds));
        for (const field of fields) this.round.sacrificedForSummonFields.add(field);
        if (fields.size) for (const row of this.graveEntries()) {
          if (row.reason === GRAVE.SACRIFICE && msg.sacrificeUids.includes(row.uid)) row.sacrificedForSummonFields = [...fields];
        }
      }
    }
    this.recompute();
    this.dirty();
    return applied ? OK : fail(ERR.BAD_TARGET, '效果未能结算');
  }

  /** Only expose the public source selector, never the internal grave instance key. */
  duelEffectsView() {
    if (this.round.support?.discard || this.round.support?.bottom) return [];
    const out = [];
    if (this.round.rotation != null && this.deck.length) out.push({
      uid: this.round.rotation, id: 'duelx.rotation_reward', phase: 'prep', trigger: 'onActivate',
      op: { kind: 'reorderTop', n: 3, drawFirst: true }, candidates: this.deckTop(3), usable: true,
    });
    const sources = this.duelContinuous.filter((x) => x.duelBanner).map((piece) => ({ piece, area: 'board' }));
    for (const { piece } of boardOrder(this.board)) sources.push({ piece, area: 'board' });
    for (const piece of this.hand) if (piece) sources.push({ piece, area: 'hand' });
    for (const area of ['grave', 'exile']) {
      const rows = area === 'grave' ? this.graveEntries() : this.exileEntries();
      for (let i = 0; i < rows.length && i <= 500; i++) {
        const source = this._duelZoneSource(area, i);
        if (source) sources.push(source);
      }
    }
    for (const source of sources) {
      const p = source.piece;
      if (source.area === 'hand') {
        const hosts = this._yanHosts(p);
        const targets = hosts.map((host) => host.uid);
        const paidTargets = hosts.filter((host) => this.gd.tierOf(host.id) < this.gd.tierOf(p.id)).map((host) => host.uid);
        if (targets.length) out.push({ uid: p.uid, id: 'duelx.yan_replace', phase: 'prep', trigger: 'onActivate',
          op: { kind: 'yanReplace', targets, paidTargets }, yanChoices: paidTargets.length ? this._yanChoices(1) : [], usable: true });
      }
      for (const ef of this._duelEffectsOf(p)) {
        if (!this._duelActivatable(ef, p, source.area) || !this._duelRegistered(ef)) continue;
        if (ef.op.kind === 'operatorCard') {
          const normalChoices = this.operatorPlans(p, ef).map((x) => x.view);
          const why = this._duelUsed(p, ef) >= ef.limit.n ? '本回合已发动' : this.funds < ef.cost?.funds ? '资金不足' : '条件未满足';
          const selector = p.zone ? { zone: p.zone, zoneIdx: p.zoneIdx } : { uid: p.uid };
          out.push({ ...ef, ...selector, normalChoices, usable: !!normalChoices.length, why: normalChoices.length ? null : why });
          continue;
        }
        if (ef.op.kind === 'normalSpell') {
          const normalChoices = this._normalPlans(p, ef).map((x) => x.view);
          const why = this._duelUsed(p, ef) ? (ef.limit.per === 'game' ? '本局已发动' : '本回合已发动') : this.funds < ef.cost?.funds ? '资金不足' : '没有合法目标';
          out.push({ ...ef, uid: p.uid, normalChoices, usable: !!normalChoices.length, why: normalChoices.length ? null : why });
          continue;
        }
        const check = this._duelCheck(ef, p, null, source.area);
        out.push({
          ...(p.zone ? { zone: p.zone, zoneIdx: p.zoneIdx } : { uid: p.uid }),
          id: ef.id, phase: ef.phase, trigger: ef.trigger, cost: ef.cost || null,
          condition: ef.condition || null, op: ef.op || null, limit: ef.limit || null,
          ...(ef.costOptions ? { costOptions: ef.costOptions } : {}),
          ...(ef.lock ? { lock: ef.lock } : {}),
          ...this._duelChoices(ef.op, p),
          ...(ef.op.key === 'yearEnd' ? { yanChoices: this._yanChoices(2) } : {}),
          usable: !!check.ok, why: check.why,
        });
      }
    }
    return out;
  }
}
