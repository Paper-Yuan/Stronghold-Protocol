import { isDuelRoom } from '../../../../shared/duelxMode.js';
import { DUEL_GRAVE_REASONS as GRAVE } from '../../../../shared/duel-rules.js';
import { MOVE_OPS } from './equipment.js';

/** M5#13: 被动触发流水保留的条数。 */
const DUEL_LOG_CAP = 20;

export class DuelTraps {
  // Only counters attached to a card in play pay defense trap costs.
  _defenseCards() {
    return [...(this.duelField ? [this.duelField] : []), ...this.duelContinuous,
      ...this._hosts().flatMap((p) => [p, ...(p.items ?? [])]), ...this.duelTraps.map((t) => t.piece)];
  }

  /** 记一条被动触发流水（最多保留最近 DUEL_LOG_CAP 条；没有 round 的极端调用点直接跳过）。 */
  _logDuelTrigger(piece, ef) {
    const r = this.round;
    if (!r || !piece || !ef) return;
    if (!Array.isArray(r.duelLog)) r.duelLog = [];
    r.duelLog.push({ seq: r.duelLog.length + 1, cardId: piece.id, id: ef.id, trigger: ef.trigger, op: ef.op });
    if (r.duelLog.length > DUEL_LOG_CAP) r.duelLog.splice(0, r.duelLog.length - DUEL_LOG_CAP);
  }

  /** This round's armed combat tuples (`{ buffs, traps }`), created on demand (startDuelRound resets it). */
  _duelCombatSlot() {
    const r = this.round;
    if (!r.duelCombat || typeof r.duelCombat !== 'object') r.duelCombat = { buffs: [], traps: [] };
    if (!Array.isArray(r.duelCombat.buffs)) r.duelCombat.buffs = [];
    if (!Array.isArray(r.duelCombat.traps)) r.duelCombat.traps = [];
    return r.duelCombat;
  }

  // Triggered choices use zone order and then board reading order. Never replace an explicit illegal choice.
  _triggerChoice(ef, piece, input) {
    const { op, cost } = ef;
    const msg = { ...input };
    const payment = cost?.graveCost;
    if (payment && msg.graveIdx == null && msg.pickIndices == null) {
      const names = new Set();
      const indices = [];
      this.graveEntries().forEach((row, i) => {
        if (row.revived || row.uid === piece.uid || names.has(row.id) || !this._cardMatches(row.id, payment, piece.id)) return;
        names.add(row.id);
        indices.push(i);
      });
      const n = payment.n ?? (payment.action === 'recycle' ? 2 : 1);
      if (n === 1) msg.graveIdx = indices[0];
      else msg.pickIndices = indices.slice(0, n);
    }
    if (op.kind === 'sendDeckToGrave') msg.deckIdx ??= this._duelChoices(op, piece).candidates[0]?.deckIdx;
    if (op.kind === 'reorderTop') msg.order ??= this.deckTop(op.n).map((_, i) => i);
    if (op.kind === 'excavate' && !msg.pickIndices) {
      const cards = this.deckTop(op.n);
      const count = Math.min(cards.length, op.pick);
      msg.pickIndices = [];
      const tiles = [];
      for (const [i, id] of cards.entries()) {
        if (!this._cardMatches(id, op)) continue;
        if (op.to === 'board') {
          if (!this.gd.chess(id) || !this.duelSpecialAllowed(id, 'deck', ef.lock ?? op.lock)) continue;
          const tile = msg.tiles?.[tiles.length] ?? this._firstDuelTile({ kind: 'chess', id }, tiles);
          if (!tile) continue;
          tiles.push(tile);
        }
        msg.pickIndices.push(i);
        if (msg.pickIndices.length === count) break;
      }
      if (tiles.length) msg.tiles ??= tiles;
    }
    if (msg.targetUid == null && ['bounceHand', 'snapshotBuff', 'boostZone', 'handBottom'].includes(op.kind)) {
      const pool = op.kind === 'handBottom' ? this.hand : this._hosts();
      const target = pool.find((p) => p && !this._duelOpWhy(ef, piece, { ...msg, targetUid: p.uid }));
      if (target) msg.targetUid = target.uid;
    }
    if (MOVE_OPS.has(op.kind) && msg.hostUid == null && msg.targetUid == null) {
      const host = this._hosts().find((p) => this._movement(ef, piece, { ...msg, hostUid: p.uid }));
      if (host) msg.hostUid = host.uid;
    }
    if (op.kind === 'search') {
      msg.deckIdx ??= this.deck.findIndex((id) => this._cardMatches(id, op, piece.id));
      if (!this._cardMatches(this.deck[msg.deckIdx], op, piece.id)) return null;
    }
    if (op.kind === 'summonHand') {
      for (const p of this.hand) {
        const uid = msg.sourceUid ?? msg.targetUid;
        if (p?.kind !== 'chess' || (uid != null && p.uid !== uid)) continue;
        const candidate = { ...msg, sourceUid: p.uid };
        if (msg.row == null && msg.col == null) Object.assign(candidate, this._firstDuelTile(p));
        if (this._duelTileNamed(candidate) && this._summonHandPlan(ef, candidate)) return candidate;
      }
      return null;
    }
    if (op.kind === 'revive') {
      for (const [graveIdx, row] of this.graveEntries().entries()) {
        if (row.kind !== 'chess' || row.revived || (msg.graveIdx != null && msg.graveIdx !== graveIdx)) continue;
        const tile = msg.row == null && msg.col == null ? this._firstDuelTile(row) : msg;
        const candidate = { ...msg, ...tile, graveIdx };
        if (!this._duelOpWhy(ef, piece, candidate)) return candidate;
      }
      return null;
    }
    if (op.kind === 'deploySelf') {
      if (msg.row == null && msg.col == null) Object.assign(msg, this._firstDuelTile(piece));
      if (!this._duelTileNamed(msg)) return null;
    }
    return msg;
  }

  // Only the landing piece receives a summon event. Thaw observers run in board then hand order.
  triggerDuelEffects(trigger, { piece = null, graveReason = null, bounceReason = null, thawed = piece, msg = null } = {}) {
    if (!isDuelRoom(this.m)) return 0;
    const graveEvent = trigger === 'onToGrave' || trigger === 'onSelfToGrave';
    if (trigger === 'onSelfToGrave' && (!piece || piece.fromRevive || !graveReason)) return 0;
    const landing = trigger === 'onNormalSummon' || trigger === 'onSpecialSummon';
    if (landing && (piece?.kind !== 'chess' || this.find(piece.uid)?.area !== 'board')) return 0;
    let ran = 0;
    if (piece?.kind === 'chess' && ['onNormalSummon', 'onSpecialSummon'].includes(trigger)) this.round.support?.names.add(piece.id);
    if (landing) this.round.support.silenced.delete(piece.uid);
    if (landing && piece && this.round.support.gainSpeed === piece.uid) this.gearBoost(piece, 'aspd', 17);
    if (trigger === 'onNormalSummon' && piece) this.round.support.normal.add(piece.uid);
    if (trigger === 'onSpecialSummon' && piece) this.round.specialUids.add(piece.uid);
    const sources = piece ? [piece] : this._duelOwnChess();
    if (trigger === 'onThaw' && piece) sources.push(...this._duelOwnChess().filter((p) => p !== piece));
    for (const source of sources) {
      if (!source) continue;
      for (let ef of this._duelEffectsOf(source)) {
        let p = source;
        if (!ef || ef.trigger !== trigger || ef.phase !== 'prep') continue;
        if (trigger === 'onSelfToGrave' && ef.op.kind === 'deploySelf') {
          const idx = this.graveEntries().findIndex((row) => row.uid === p.uid && !row.revived);
          if (idx < 0) continue;
          p = { ...p, zone: 'grave', zoneIdx: idx };
        }
        if (!this._duelRegistered(ef)) continue;
        if (ef.regions) {
          const area = trigger === 'onSelfToGrave' ? 'grave' : trigger === 'onThaw' && p === thawed ? 'exile' : this.find(p.uid)?.area;
          if (!ef.regions.includes(area)) continue;
        }
        if (this._duelConditionWhy(ef, p)) continue;
        if (ef.limit && this._duelUsed(p, ef) >= ef.limit.n) continue;
        if (trigger === 'onSelfToHand' && [ef.condition?.bounceReason, ef.op.bounceReason].some((v) => v && v !== bounceReason)) continue;
        if (ef.limit?.passive && ef.op.kind === 'addPersonalCounter') continue;
        const auto = landing || trigger === 'onSelfToGrave' || trigger === 'onThaw';
        const thawEquip = trigger === 'onThaw' && ef.op.kind === 'equipFrom';
        if (trigger === 'onThaw' && p !== thawed && !thawEquip && !ef.regions) continue;
        if (trigger === 'onThaw' && ef.op.thawField && !this._duelBondsOf(thawed).includes(ef.op.thawField)) continue;
        let choice = null;
        if (auto && !thawEquip) {
          if (ef.op.kind === 'search') ef = { ...ef, op: { ...ef.op, allMatches: true } };
          choice = this._triggerChoice(ef, p, msg);
          if (!choice) continue;
          ef = this._paymentOptions(ef, choice).find((option) => !this._duelCostWhy(option, p, choice)
            && !this._duelOpWhy(option, p, choice));
          if (!ef) continue;
        }
        if (graveEvent) {
          const filters = [ef.condition?.graveReason, ef.op?.graveReason];
          if (filters.some((r) => r && r !== 'any' && r !== graveReason)) continue;
          if (!auto && (['bounceHand', 'deploySelf', 'revive'].includes(ef.op.kind) || this._duelOpWhy(ef, p, null))) continue;
        }
        const cost = ef.cost || {};
        if (cost.detach || cost.bounce) continue;
        if (!auto && MOVE_OPS.has(ef.op.kind) && !thawEquip) continue;
        const thawTarget = thawEquip && this._hosts().find((host) => (p === thawed || host === p) && this._fits(host, thawed.id, ef.op));
        if (thawEquip && (!thawTarget || this.find(thawed.uid))) continue;
        if (!auto && (ef.costOptions || cost.sendEquip || cost.graveCost)) continue;
        if (cost.banishSelf || cost.returnSelfDeckBottom || !this._duelCanReveal(cost.reveal, p)) continue;
        if (!auto && ['excavate', 'reorderTop', 'sendDeckToGrave'].includes(ef.op.kind)) continue;
        if (!auto && !graveEvent && (ef.lock || ef.op.lock || ['sequence', 'optional', 'if', 'choose', 'addPersonalCounter', 'addCounter', 'extraSummon', 'grantExtraNormal'].includes(ef.op.kind))
          && this._duelOpWhy(ef, p, null)) continue;
        if ((cost.discard || 0) > 0 || (cost.sacrifice || 0) > 0) continue; // a trigger has no player to choose them
        const counter = cost.counter && cost.counter.n > 0 ? cost.counter : null;
        if (counter && this.duelCounter(counter.key) < counter.n) continue;
        if (cost.funds > 0 && this.funds < cost.funds) continue;
        this._duelBook(p, ef);
        this._duelPayCost(ef, p, choice);
        if (!(thawEquip ? this._wear(thawTarget, thawed) : this._duelApplyOp(ef, p, choice))) {
          this._duelBook(p, ef, -1);
          if (counter) {
            this.duelCounters[counter.key] += counter.n;
            if (counter.key === 'ammo') this.round.ammoSpentThisRound -= counter.n;
          }
          if (cost.funds > 0) this.addFunds(cost.funds, { reason: 'duelx-refund' });
          continue;
        }
        this._installDuelLock(ef);
        this._recordDuelActivation(p, ef);
        this._logDuelTrigger(p, ef);
        ran += 1;
      }
    }
    if (ran && !graveEvent) { this.recompute(); this.dirty(); }
    return ran;
  }

  /**
   * Pay the cost and resolve an activation from a live uid or a private zone entry.
   *
   * Order: room → phase → ownership & registration → condition → limit → cost affordability → op feasibility → commit.
   * Nothing is spent before every refusal has had its turn, so a refused activation leaves the state untouched.
   * @param {{ uid?: number, zone?: 'grave'|'exile', zoneIdx?: number, effectId: string, discardUids?: number[], targetUid?: number, graveIdx?: number, row?: number, col?: number, dir?: string }} msg
   * @returns {{ ok: true } | { error: string, detail?: string }}
   */
  settleDuelTraps(fires) {
    if (!isDuelRoom(this.m)) return;
    for (const uid of fires) {
      const trap = this.duelTraps.find((t) => t.piece.uid === uid);
      if (!trap || this.round.trapFired.has(trap.piece.id)) continue;
      const { piece, ef } = trap;
      this.round.trapFired.add(piece.id);
      this._logDuelTrigger(piece, ef);
      if (['receipt', 'rotation'].includes(ef.op.key)) this.duelRewards.set(ef.op.key, uid);
      if (ef.op.continuous) trap.revealed = true;
      else {
        this.duelTraps.splice(this.duelTraps.indexOf(trap), 1);
        this.toGrave(piece, GRAVE.EFFECT, { detail: 'activate' });
      }
      this.dirty();
    }
  }
}
