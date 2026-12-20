import { DUEL_GRAVE_REASONS as GRAVE, DUEL_COUNTER_CAPS, DUEL_RULES } from '../../../../shared/duel-rules.js';
import { ERR } from '../../../../shared/constants.js';
import { boardOrder } from '../../board.js';
import { OK, fail } from '../common.js';
import { chessIsDiy, itemForbidsDiy } from '../../../../shared/itemRules.js';

export const MOVE_OPS = new Set(['equipFrom', 'transferEquip', 'attachMaterial', 'detachMaterial', 'replaceHost', 'shortenFreeze']);

export class DuelEquipment {
  _clearGrowth(piece) {
    this.round?.spellBuffs?.delete(piece.uid);
    this.round?.pactShields?.delete(piece);
    this.round?.support?.shields.delete(piece);
    const s = this.round?.support;
    s?.copied.delete(piece.uid);
    s?.armed.delete(piece.uid);
    s?.personalShield.delete(piece.uid);
    s?.start.delete(piece.uid);
    s?.replaced.delete(piece.uid);
    s?.normal.delete(piece.uid);
    s?.late.delete(piece.uid);
    s?.transfer.delete(piece.uid);
    this.round?.specialUids?.delete(piece.uid);
    delete piece.personalCounters;
    delete piece.personalBonuses;
  }

  duelSnapshot(piece) {
    const buffs = { ...this.round?.spellBuffs?.get(piece.uid) };
    const shields = [];
    if (this.round.support?.shields.has(piece)) shields.push({ key: 'iceArmor', ratio: 0.25, dur: 10 });
    if (this.round?.pactShields?.has(piece)) shields.push({ key: 'yanPact', ratio: 0.15 });
    for (const [key, count] of Object.entries(piece.personalCounters || {})) {
      const passive = this._duelEffectsOf(piece).find((ef) => ef.limit?.passive
        && ef.op.kind === 'addPersonalCounter' && ef.op.key === key && this._duelRegistered(ef));
      const op = { ...piece.personalBonuses?.[key], ...passive?.op };
      for (const stat of ['atkPct', 'defPct', 'hpPct', 'artsPct', 'aspd', 'aspdPct']) {
        if (op[stat]) buffs[stat] = (buffs[stat] || 0) + count * op[stat];
      }
      if (op.shieldRatio) shields.push({ key, ratio: count * op.shieldRatio, dur: op.dur });
    }
    const operators = this.operatorSnapshot(piece, buffs, shields);
    const gear = this.gearSnapshot(piece, buffs, shields);
    return { buffs, shields, ...(operators.length ? { operators } : {}), ...(gear.length ? { gear } : {}) };
  }

  _hosts() {
    return boardOrder(this.board).map(({ piece }) => piece).filter((p) => p.kind === 'chess');
  }

  _movementView() {
    const r = this.round;
    const hosts = this._hosts().filter((p) => p.materials?.length);
    if (!hosts.length && !r.materialAdds && !r.deckEquipUsed && !r.effectBounceNames?.size) return {};
    return {
      materialAdds: r.materialAdds, deckEquipUsed: r.deckEquipUsed,
      effectBounceNames: [...r.effectBounceNames],
      materials: hosts.map((p) => ({ hostUid: p.uid, cards: p.materials.map(({ id, kind }) => ({ id, kind })) })),
    };
  }

  _takeCopies(p) {
    const base = this.gd.baseIdOf(p.id);
    p.poolCopies = this.poolOf(base).take(base, 1, { overdraw: true });
  }

  _restoreStock(item) {
    const pool = this.m.itemPool;
    const missing = pool.need(item.id) - pool.left(item.id);
    if (missing > 0) pool.owe(item.id, missing);
  }

  _fits(host, id, op) {
    const rec = this.gd.item(id);
    if (rec?.itemType !== 'EQUIP' || rec.kind?.startsWith('consume_on_equip')) return false;
    if (itemForbidsDiy(rec) && chessIsDiy(this.gd.chess(host.id))) return false;
    if (rec.requiresBondId && !this._duelBondsOf(host).includes(rec.requiresBondId)) return false;
    if (op.field && !this._duelBondsOf(host).includes(op.field)) return false;
    const policy = this._slotPolicy();
    return policy.accepts(host.items, rec)
      && (!policy.occupies(rec) || policy.slotsUsed(host.items) < policy.slotCap(this.gd.equipSlots(host.id)));
  }

  _wear(host, item) {
    this._attach(host, item);
    this.stats.itemsEquipped++;
    this.m.dispatchItem(this, item, host, 'onEquip', { item, target: host, golden: !!this.gd.item(item.id).isGolden, consumed: false });
    return true;
  }

  _releaseMaterials(host, reason) {
    if (host.duelCrew) {
      this._graveEntry(host.duelCrew, reason);
      delete host.duelCrew;
    }
    const cards = host.materials?.splice(0) || [];
    for (const p of cards) this._graveEntry(p, reason);
  }

  _detachPlan(piece, msg, n) {
    const host = this._hosts().find((p) => p.uid === (msg?.hostUid ?? piece.uid));
    const cards = host?.materials;
    if (!cards || cards.length < n) return null;
    const indices = msg?.materialIndices ?? Array.from({ length: n }, (_, i) => i);
    if (!Array.isArray(indices) || indices.length !== n || new Set(indices).size !== n
      || !indices.every((i) => Number.isInteger(i) && i >= 0 && i < cards.length)) return null;
    return () => {
      const removed = indices.map((i) => cards[i]);
      for (const i of [...indices].sort((x, y) => y - x)) cards.splice(i, 1);
      for (const p of removed) {
        this.round.support.detached.set(p.uid, host);
        this._graveEntry(p, GRAVE.DETACH);
      }
      this.gearEvent('detach', removed, host);
      return true;
    };
  }

  // Resolve references before payment. Only the returned operation moves a card.
  _movement(ef, piece, msg) {
    const { op, cost } = ef;
    if (op.kind === 'shortenFreeze') {
      const idx = msg?.freezeIdx ?? msg?.targetZoneIdx;
      const ref = this._ice().find((x, i) => (idx == null || i === idx) && (!msg?.targetUid || x.uid === msg.targetUid)
        && x.unlockRound > this.m.round + 1);
      return ref && (() => {
        ref.unlockRound = Math.max(this.m.round + 1, ref.unlockRound - (op.n ?? 1));
        return true;
      });
    }
    if (op.kind === 'detachMaterial') return cost?.detach ? null : this._detachPlan(piece, msg, op.n ?? 1);
    const equip = op.kind === 'equipFrom' || op.kind === 'transferEquip';
    const transfer = op.kind === 'transferEquip';
    const replace = op.kind === 'replaceHost';
    const from = transfer ? 'board' : op.fromSacrifice ? 'grave' : op.from ?? msg?.targetZone ?? 'hand';
    if (!transfer && !['deck', 'grave', 'hand'].includes(from)) return null;
    if (msg?.targetZone && msg.targetZone !== from) return null;
    if (equip && from === 'deck' && (this.round.blockDeckEquip || (op.restrictDeckEquipThisRound && this.round.deckEquipUsed))) return null;
    const target = equip ? msg?.targetUid ?? msg?.hostUid : msg?.hostUid ?? piece.uid;
    const hosts = this._hosts().filter((p) => (!msg || target === p.uid)
      && (!op.hostField || this._duelBondsOf(p).includes(op.hostField))
      && !(cost?.sacrifice && msg?.sacrificeUids?.includes(p.uid))
      && !(cost?.bounce && (msg?.bounceUid ?? piece.uid) === p.uid));
    const sources = [];
    const uid = equip ? msg?.equipUid : msg?.materialUid ?? msg?.sourceUid ?? msg?.targetUid;
    if (transfer || op.fromSacrifice) {
      for (const owner of this._hosts()) {
        if (op.fromSacrifice && (msg ? !msg.sacrificeUids?.includes(owner.uid) : owner.uid === piece.uid)) continue;
        if (transfer && cost?.sacrifice && msg?.sacrificeUids?.includes(owner.uid)) continue;
        for (const p of owner.items) if (uid == null || uid === p.uid) sources.push({ p, owner });
      }
    } else if (from === 'hand') {
      for (const p of this.hand) {
        if (!p || (uid != null && uid !== p.uid) || (cost?.discard && msg?.discardUids?.includes(p.uid))) continue;
        if (p.uid === piece.uid && p.kind === 'item') continue;
        sources.push({ p });
      }
    } else {
      const rows = from === 'deck' ? this.deck : this.graveEntries();
      const idx = from === 'deck' ? msg?.deckIdx : msg?.graveIdx ?? msg?.targetZoneIdx;
      rows.forEach((row, i) => {
        if (idx != null && i !== idx) return;
        if (from === 'grave' && (row.revived || (piece.zone === 'grave' && i === piece.zoneIdx))) return;
        const id = from === 'deck' ? row : row.id;
        if (uid != null && row.uid !== uid) return;
        sources.push({ p: { id, kind: this.gd.chess(id) ? 'chess' : 'item' }, rows, row, i });
      });
    }
    for (const host of hosts) {
      for (const { p, owner, rows, row, i } of sources) {
        if (owner === host || p.fromRevive || (op.cardId && p.id !== op.cardId)) continue;
        if (equip) {
          if (p.kind !== 'item' || !this._fits(host, p.id, op)) continue;
        } else {
          if (p.kind !== 'chess' || p.items?.length || (op.field && !this._duelBondsOf(p).includes(op.field))) continue;
          if (op.maxTier && this.gd.tierOf(p.id) > op.maxTier) continue;
          if (this.round.materialAdds >= DUEL_RULES.materialTurnAddCap || (host.materials?.length || 0) >= DUEL_RULES.materialCap) continue;
          if (replace) {
            const [r, c] = this.find(host.uid).key.split(',').map(Number);
            if (host.fromRevive || !this._legal(p, r, c) || !this.duelSpecialAllowed(p.id, from, ef.lock ?? op.lock)) continue;
          }
        }
        return () => {
          let card = p;
          if (op.fromSacrifice) {
            const grave = this.graveEntries();
            const index = grave.findIndex((x) => x.uid === p.uid && x.reason === GRAVE.SACRIFICE);
            if (index < 0) return false;
            grave.splice(index, 1);
          } else if (rows) {
            const index = from === 'grave' ? rows.indexOf(row) : i;
            if (index < 0 || rows[index] !== row) return false;
            rows.splice(index, 1);
            card = this.newPiece(p.kind, p.id);
            if (Number.isInteger(row.uid)) card.uid = row.uid;
          } else this._detach(this.find(p.uid));
          if (equip) {
            if (rows || op.fromSacrifice) this._restoreStock(card);
            if (from === 'deck') this.round.deckEquipUsed = true;
            if (transfer) {
              this.round.support.transfer.set(owner.uid, card.id);
              this.supportEvent('victoriaShip', 'gear');
            }
            this._wear(host, card);
            if (transfer) this.gearEvent('transfer', card, host);
            return true;
          }
          this.round.materialAdds++;
          this._clearGrowth(card);
          if (!replace) {
            this.returnCopies(card);
            (host.materials ??= []).push(card);
          } else {
            const loc = this.find(host.uid);
            this.removeTokensOf(host.uid);
            this.returnCopies(host);
            this._clearGrowth(host);
            if (rows) this._takeCopies(card);
            card.materials = [host, ...(host.materials || [])];
            delete host.materials;
            this.board.set(loc.key, card);
            this.round.support.replaced.add(card.uid);
            this.supportEvent('egirShip', 'replace', card.uid);
            this.equipToGrave(host);
            this.grantTokensFor(card);
            this.recordDuelSpecial(card.id, from);
            this.triggerDuelEffects('onSpecialSummon', { piece: card });
          }
          return true;
        };
      }
    }
    return null;
  }

  _distinctBoardEquipment() {
    return new Set(this._hosts().flatMap((p) => (p.items || []).map((item) => item.id))).size;
  }

  _yanRoom() {
    return Math.max(0, Math.min(DUEL_COUNTER_CAPS.yan - this._defenseYan(), DUEL_RULES.yanTurnCap - this.round.yanGainThisRound));
  }

  _placeYan(piece, count) {
    const add = Math.min(this._yanRoom(), count);
    if (!add) return;
    const counters = piece.personalCounters ??= {};
    counters.yan = (counters.yan ?? 0) + add;
    this.round.yanGainThisRound += add;
  }

  _yanPayments(n) {
    const cards = this._defenseCards().filter((p) => p.personalCounters?.yan > 0);
    const choices = [];
    for (const [i, p] of cards.entries()) {
      if (n === 1) choices.push([p]);
      else for (const q of cards.slice(i)) if (q !== p || p.personalCounters.yan >= 2) choices.push([p, q]);
    }
    return choices;
  }

  _yanPayment(n, msg) {
    const choices = this._yanPayments(n);
    if (msg.yanUids == null) return choices.length === 1 ? choices[0] : null;
    return choices.find((cards) => cards.length === msg.yanUids.length
      && cards.every((p, i) => p.uid === msg.yanUids[i]));
  }

  _yanChoices(n) {
    return this._yanPayments(n).map((cards) => cards.map(({ uid, id, kind }) => ({ uid, id, kind })));
  }

  _yanHosts(piece) {
    if (!piece || piece.kind !== 'chess' || piece.duelFrozen || piece.fromRevive || this.round.yanReplaced
      || this.round.materialAdds >= DUEL_RULES.materialTurnAddCap || !this._duelBondsOf(piece).includes('yanShip')
      || this.round.noSpecialUids?.has(piece.uid) || !this.duelSpecialAllowed(piece.id, 'hand')) return [];
    return this._hosts().filter((host) => {
      const diff = this.gd.tierOf(piece.id) - this.gd.tierOf(host.id);
      if (host.id === piece.id || host.fromRevive || host.materials?.length || !this._duelBondsOf(host).includes('yanShip')
        || diff < 0 || diff > 1 || diff > this._defenseYan()) return false;
      const [r, c] = this.find(host.uid).key.split(',').map(Number);
      if (!this._legal(piece, r, c)) return false;
      const next = { ...piece, items: [] };
      for (const item of host.items ?? []) {
        if (!this._fits(next, item.id, {})) return false;
        next.items.push(item);
      }
      return true;
    });
  }

  _yanReplace(loc, msg) {
    if (loc?.area !== 'hand') return fail(ERR.BAD_TARGET);
    const card = loc.piece;
    const host = this._yanHosts(card).find((p) => p.uid === msg.targetUid);
    if (!host) return fail(ERR.BAD_TARGET);
    const cost = this.gd.tierOf(card.id) - this.gd.tierOf(host.id);
    const run = this._movement({ op: { kind: 'replaceHost', from: 'hand' } }, card, { hostUid: host.uid, sourceUid: card.uid });
    if (!run) return fail(ERR.BAD_TARGET);
    const paid = cost ? this._yanPayment(cost, msg) : [];
    if (!paid) return fail(ERR.BAD_TARGET);
    for (const p of paid) p.personalCounters.yan--;
    this.round.yanReplaced = true;
    card.items = host.items ?? [];
    host.items = [];
    run();
    this.gearEvent('replace', null, card);
    if (this.duelField?.id === 'duelx:spell_yanShip_7') this._placeYan(this.duelField, 1);
    if (this.duelContinuous.some((p) => p.id === 'duelx:spell_yanShip_3')) this.round.pactShields.add(card);
    this.recompute();
    this.dirty();
    return OK;
  }

  _defenseYan() {
    return this._defenseCards().reduce((sum, p) => sum + (p.personalCounters?.yan ?? 0), 0);
  }

  _equipmentPayment(payment, msg) {
    const pool = payment.from === 'hand' ? this.hand.map((item) => ({ item }))
      : this._hosts().flatMap((host) => (host.items ?? []).map((item) => ({ host, item })));
    const legal = pool.filter(({ item }) => item?.kind === 'item' && this.gd.item(item.id)?.itemType === 'EQUIP');
    const ids = msg?.discardUids ?? (msg?.equipUid != null ? [msg.equipUid] : null);
    const selected = ids ? ids.map((id) => legal.find(({ item }) => item.uid === id)) : legal.slice(0, payment.n);
    return selected.length === payment.n && selected.every(Boolean) && new Set(selected).size === payment.n ? selected : null;
  }
}
