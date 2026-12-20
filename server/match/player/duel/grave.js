import { isDuelRoom } from '../../../../shared/duelxMode.js';
import { DUEL_GRAVE_REASONS as GRAVE } from '../../../../shared/duel-rules.js';
import { ERR } from '../../../../shared/constants.js';
import { freeSlot } from '../../board.js';
import { OK, fail } from '../common.js';

/** M2-Core: `onToGrave` 的递归深度上限（堆墓 → 触发 → 再堆墓 不会滚雪球）。 */
const DUEL_GRAVE_DEPTH = 4;

const graveReasons = new Set(Object.values(GRAVE));
function graveReasonOf(reason) {
  if (reason === 'bounceOverflow') return GRAVE.OVERFLOW;
  return graveReasons.has(reason) ? reason : GRAVE.EFFECT;
}

export class DuelGrave {
  // ---- M1b: 墓地 (GDD §4.3) ------------------------------------------------------------------------------------------

  /**
   * 送墓 (§4.1 / §3.8 表): the card leaves wherever it was and becomes an entry of the 墓地区. The pool's copies go back
   * BEFORE the entry is written (K1: 墓地不持有份数), so the grave never breaks `left + Σheld == cap`.
   *
   * Callers: `resolveTemp` (爆牌, §2.4 — the M1b delivery) and, from M1c on, 卖出 / cost 送墓 / 装备随属主离场. A 装备 on a
   * carrier that goes to the grave follows it into the grave (§6.4 / K28: 「装备离场改送墓」, `isDuelRoom`-gated).
   *
   * A token is not a card (GDD §4.2): it has no 墓地 and this returns false.
   * @param {any} piece a player's piece (chess / item)
   * @param {string} [reason] canonical reason or legacy display label
   * @param {{ detail?: string }} [opts] optional display detail for a grave entry
   * @returns {boolean} true when an entry was written
   */
  toGrave(piece, reason = GRAVE.EFFECT, opts = {}) {
    if (reason === GRAVE.SACRIFICE && piece?.kind === 'chess' && this.round.support) this.round.support.tribute = true;
    if (!isDuelRoom(this.m)) return false;
    if (!piece || typeof piece !== 'object') return false;
    if (!this.grave || !Array.isArray(this.grave.entries)) this.grave = { entries: [] };
    if (piece.kind === 'chess') {
      this._clearGrowth(piece);
      this.removeTokensOf(piece.uid);
      // 装备随属主送墓（§6.4 / K28）：共用的辅助，bounceDeck 等离场路径也走它。
      this._releaseMaterials(piece, reason === GRAVE.DETACH ? GRAVE.EFFECT : graveReasonOf(reason));
      this.equipToGrave(piece, reason);
      this.returnCopies(piece);
      // 苏生离场即除外（M1-PLAN §8 L118 / GDD §4.4）：本体不进墓地。份数照常回池，装备照常进墓。
      if (piece.fromRevive === true) {
        this._exileEntry(piece, reason);
        return true;
      }
      this._graveEntry(piece, reason, opts);
      return true;
    }
    if (piece.kind === 'item') {
      this.releaseItemStock(piece);
      this._graveEntry(piece, reason, opts);
      return true;
    }
    return false;
  }

  /** Append one 墓地记录 (GDD §4.3: id + metadata only — no piece, no copies, no tile, no clock; `round` is `m.round`). */
  _graveEntry(piece, reason, { detail = null, selfOnly = false } = {}) {
    const graveReason = graveReasonOf(reason);
    // Existing bounce rows have a more specific reason consumed by the zone view.
    const legacy = reason === 'bounceOverflow' || reason === 'bounceDeck';
    const rec = piece.kind === 'chess' ? this.gd.chess(piece.id) : this.gd.item(piece.id);
    this.grave.entries.push({
      id: piece.id,
      uid: piece.uid,
      kind: piece.kind === 'chess' ? 'chess' : 'item',
      tier: rec && Number.isInteger(rec.tier) ? rec.tier : null,
      round: this.m.round,
      reason: legacy ? reason : graveReason,
      ...(legacy ? { graveReason } : {}),
      ...(detail ? { detail } : {}),
      revived: 0,
    });
    if (graveReason === GRAVE.EFFECT) this.round?.support?.sent.add(piece.uid);
    if (graveReason === GRAVE.EFFECT && piece.kind === 'chess' && this._duelBondsOf(piece).includes('kazimierzShip')) {
      for (const x of this.hand) if (x) this.round?.support?.knightHand.add(x.uid);
      this.supportEvent('kazimierzShip', 'mill');
    }
    this.fireToGrave(piece, graveReason, selfOnly);
  }

  /**
   * The 墓地 rows (append order — §4.3 「按进场顺序追加，仅追加不排序」).
   * @returns {Array<{ id: string, kind: string, tier: number|null, round: number, reason: string, revived: number }>}
   */
  graveEntries() {
    return this.grave && Array.isArray(this.grave.entries) ? this.grave.entries : [];
  }

  /**
   * `counts` (baseId → n) DERIVED from the entries — never stored, so it cannot drift (§4.3: 「counts 由 entries 派生，
   * 不当第二份真相」). Effects from M1d read this instead of walking the list.
   * @returns {Record<string, number>}
   */
  graveCounts() {
    const out = {};
    for (const e of this.graveEntries()) {
      if (!e || typeof e.id !== 'string') continue;
      out[e.id] = (out[e.id] || 0) + 1;
    }
    return out;
  }

  /**
   * The private view's `duel.grave` (GDD §4.3 contract 4: 墓地是私有的, `m.private` only). The rows are copied so a view
   * never hands out the live entry objects.
   * @returns {{ count: number, entries: any[], counts: Record<string, number> }}
   */
  graveView() {
    const entries = this.graveEntries();
    return {
      count: entries.length,
      entries: entries.map((e) => ({
        id: e.id, kind: e.kind, tier: e.tier == null ? null : e.tier, round: e.round,
        reason: e.reason, revived: e.revived ? 1 : 0,
        ...(e.detail ? { detail: e.detail } : {}),
        ...(e.graveReason ? { graveReason: e.graveReason } : {}),
      })),
      counts: this.graveCounts(),
    };
  }

  /**
   * 装备随属主离场 → 逐一送墓 (§6.4 / K28: 「装备离场改送墓」). Shared by every exit path (`toGrave`, `bounceDeck`) so the
   * carrier's items can never take two different routes. Each item gives its shared stock back before its entry is
   * written (K1), exactly like a 装备 of its own.
   * @param {any} piece the carrier (its `items` are emptied)
   * @param {string} [reason] recorded on each item's grave entry
   * @returns {number} how many items were sent to the grave
   */
  equipToGrave(piece, reason = GRAVE.EFFECT) {
    if (!isDuelRoom(this.m) || !piece || typeof piece !== 'object') return 0;
    if (reason === GRAVE.SACRIFICE) this.gearEvent('sacrifice', true, piece);
    const items = Array.isArray(piece.items) ? piece.items : [];
    let n = 0;
    for (const it of items) {
      if (!it || it.kind !== 'item') continue;
      this.releaseItemStock(it);
      // Attached items have their own self triggers. Keep the carrier's single observer event.
      this._graveEntry(it, reason, { selfOnly: true });
      n++;
    }
    piece.items = [];
    return n;
  }

  /**
   * 离场二途 ①：弹回手牌 (M1-PLAN §3 M1c / GDD §4.4). Only a 干员 standing on the board; a token answers BAD_TARGET (a
   * summon returns to its stack through `g.move` instead).
   *
   * 苏生体先除外：`fromRevive` 的干员被弹回时同样「离场即除外」(§4.4)，不进手牌 —— 它走 `toGrave`，装备进墓、份数回池、
   * 本体进 `exile`。普通干员连装备回手；手牌满 (J5 裁决) 就直接 `toGrave('bounceOverflow')` 连装备入墓，**不溢出到临时
   * 整备区**（临时区是爆牌窗口，不是离场区）。
   * @param {string} uid the piece's uid
   * @returns {{ ok: true } | { error: string, detail?: string }}
   */
  bounceHand(uid, bounceReason = 'effect') {
    if (!isDuelRoom(this.m)) return fail(ERR.BAD_MSG);
    const loc = this.find(uid);
    if (!loc || loc.area !== 'board' || !loc.piece || loc.piece.kind !== 'chess') return fail(ERR.BAD_TARGET);
    const piece = loc.piece;
    this._detach(loc);
    // 苏生体：走 toGrave 的统一离场路径（removeTokensOf + equipToGrave + returnCopies + 除外记录）
    if (piece.fromRevive === true) {
      this.toGrave(piece, 'bounce');
      this.recompute();
      this.dirty();
      return OK;
    }
    this._clearGrowth(piece);
    this.removeTokensOf(piece.uid);
    if (freeSlot(this.hand) >= 0) {
      this.stow(piece, { allowTemp: false });
      this._releaseMaterials(piece, GRAVE.EFFECT);
      if (bounceReason === 'effect') {
        this.round.effectBounceNames.add(piece.id);
        this.supportEvent('siracusaShip', 'bounce');
        this.round.returnedUids.add(piece.uid);
        this.gearEvent('bounce', true, piece);
      }
      this.triggerDuelEffects('onSelfToHand', { piece, bounceReason });
    } else this.toGrave(piece, 'bounceOverflow');
    this.recompute();
    this.dirty();
    return OK;
  }

  /**
   * 离场二途 ②：弹回牌库 (M1-PLAN §3 M1c). From the hand, the temp window or the board; the id goes back under the deck
   * and the deck is shuffled with this seat's own stream (`duel:bounce:<playerId>:<n>`, never `rngShop`). The pool's
   * copies return first (K1: 牌库不持有份数), the carrier's 装备 go to the grave (§6.4).
   *
   * 苏生体同样「离场即除外」：`toGrave` 写 `exile`，id 不回牌库。
   * @param {string} uid the piece's uid
   * @returns {{ ok: true } | { error: string, detail?: string }}
   */
  bounceDeck(uid) {
    if (!isDuelRoom(this.m)) return fail(ERR.BAD_MSG);
    const loc = this.find(uid);
    if (!loc || loc.area === 'equipped' || !loc.piece || loc.piece.kind !== 'chess') return fail(ERR.BAD_TARGET);
    const piece = loc.piece;
    this._detach(loc);
    if (piece.fromRevive === true) {
      this.toGrave(piece, 'bounceDeck');
      this.recompute();
      this.dirty();
      return OK;
    }
    this._clearGrowth(piece);
    this.removeTokensOf(piece.uid);
    this._releaseMaterials(piece, GRAVE.EFFECT);
    this.equipToGrave(piece, 'bounceDeck');
    this.returnCopies(piece);
    if (!Array.isArray(this.deck)) this.deck = [];
    this.deck.push(piece.id);
    const seq = (Number.isFinite(this.deckSeq) ? this.deckSeq : 0) + 1;
    this.deckSeq = seq;
    this.deck = this.deckRng('bounce', seq).shuffle(this.deck);
    this.recompute();
    this.dirty();
    return OK;
  }

  /**
   * The 除外区 rows (append order, ids + metadata only — `piece` and its copies stay out, K1).
   * @returns {Array<{ id: string, kind: string, tier: number|null, round: number, reason: string }>}
   */
  exileEntries() {
    return Array.isArray(this.exile) ? this.exile : [];
  }

  /** Append one 除外记录 (same metadata shape as a grave row, minus `revived` — nothing revives twice). */
  _exileEntry(piece, reason) {
    if (!Array.isArray(this.exile)) this.exile = [];
    const rec = piece.kind === 'item' ? this.gd.item(piece.id) : this.gd.chess(piece.id);
    this.exile.push({
      id: piece.id,
      uid: piece.uid,
      kind: piece.kind,
      tier: rec && Number.isInteger(rec.tier) ? rec.tier : null,
      round: this.m.round,
      reason: typeof reason === 'string' ? reason : String(reason == null ? '' : reason),
    });
  }

  /**
   * The private view's `duel.exile` (M1-PLAN §3 M1c): a copied snapshot, so a view never hands out the live rows.
   * @returns {{ count: number, entries: Array<{ id: string, kind: string, tier: number|null, round: number, reason: string }> }}
   */
  exileView() {
    const entries = this.exileEntries();
    return {
      count: entries.length,
      entries: entries.map((e) => ({
        id: e.id, kind: e.kind, tier: e.tier == null ? null : e.tier, round: e.round, reason: e.reason,
      })),
    };
  }

  /**
   * 堆墓 (M2-Core): the top `n` deck ids go straight to the grave — no hand, no pool copies (K1: neither the deck nor the
   * grave holds a copy, so `left + Σheld == cap` stays true). Each row fires `onToGrave`.
   */
  millDeck(n = 1) {
    if (!isDuelRoom(this.m) || !Array.isArray(this.deck)) return 0;
    const want = Math.max(0, Math.trunc(Number.isFinite(n) ? n : 0));
    let milled = 0;
    for (let i = 0; i < want; i++) {
      if (!this.deck.length) break;
      const id = this.deck.shift();
      if (typeof id !== 'string' || !id) continue;
      if (!this.grave || !Array.isArray(this.grave.entries)) this.grave = { entries: [] };
      // Virtual deck cards have no piece uid. Distinguish separate mills for instance limits.
      this._duelMillSeq = (this._duelMillSeq || 0) + 1;
      const card = { id, kind: this.gd.chess(id) ? 'chess' : 'item', uid: `mill${this._duelMillSeq}` };
      this._graveEntry(card, GRAVE.EFFECT, { detail: 'mill' });
      milled += 1;
    }
    if (milled) { this.dirty(); this.recompute(); }
    return milled;
  }

  /**
   * `onToGrave` (M2-Core): after a card really reached this player's grave, every own 干员 carrying an `onToGrave` prep
   * tuple runs it — depth-guarded (`DUEL_GRAVE_DEPTH`) so a tuple that mills again cannot loop.
   * @returns {number} how many tuples ran
   */
  fireToGrave(card, reason = GRAVE.EFFECT, selfOnly = false) {
    if (!isDuelRoom(this.m) || !card) return 0;
    if (!Number.isInteger(this._duelGraveDepth)) this._duelGraveDepth = 0;
    if (this._duelGraveDepth >= DUEL_GRAVE_DEPTH) return 0;
    this._duelGraveDepth += 1;
    try {
      // Observers first in board/hand/temp order, then this card in authored order.
      const graveReason = graveReasonOf(reason);
      const ran = selfOnly ? 0 : this.triggerDuelEffects('onToGrave', { graveReason });
      return ran + this.triggerDuelEffects('onSelfToGrave', { piece: card, graveReason });
    } finally {
      this._duelGraveDepth -= 1;
    }
  }

  // Use graveIdx + targetZoneIdx for a pair when pickIndices is reserved for excavation.
  _gravePayment(filter, msg, piece) {
    const rows = this.graveEntries();
    const n = filter.n ?? (filter.action === 'recycle' ? 2 : 1);
    const valid = (row) => row && !row.revived && (piece?.uid == null || row.uid !== piece.uid) && this._cardMatches(row.id, filter, piece?.id);
    if (!msg) return new Set(rows.filter(valid).map((r) => r.id)).size >= n ? [] : null;
    const ids = n === 1 ? [msg.graveIdx ?? msg.targetZoneIdx]
      : msg.graveIdx != null ? [msg.graveIdx, msg.targetZoneIdx] : msg.pickIndices;
    if (!Array.isArray(ids) || ids.length !== n || !ids.every(Number.isInteger)) return null;
    const selected = ids.map((i) => rows[i]);
    return selected.every(valid) && new Set(selected.map((r) => r.id)).size === n ? selected : null;
  }

  /**
   * The first grave row a `revive` may take: a 干员 row that is not yet revived and belongs to `field` (or any 干员 row when
   * `field` is null). An explicit `graveIdx` selects that row.
   * @returns {{ idx: number, entry: any } | null}
   */
  _duelGraveMatch(field = null, graveIdx = null, excluded = null, summon = null) {
    const rows = this.graveEntries();
    const hits = [];
    for (let i = 0; i < rows.length; i++) {
      const e = rows[i];
      if (i === excluded || !e || e.kind !== 'chess' || e.revived) continue;
      if (field && !this._duelCardBonds(e.id).includes(field)) continue;
      if (summon && !this.duelSpecialAllowed(e.id, 'grave', summon.lock)) continue;
      if (summon?.maxTier && this.gd.tierOf(e.id) > summon.maxTier) continue;
      hits.push({ idx: i, entry: e });
    }
    if (Number.isInteger(graveIdx)) return hits.find((h) => h.idx === graveIdx) || null;
    return hits[0] || null;
  }

  _distinctGrave({ field, kind }) {
    const ids = new Set();
    for (const row of this.graveEntries()) {
      if (row.revived || (field && !this._duelCardBonds(row.id).includes(field))) continue;
      if (kind && (kind === 'operator' ? 'chess' : kind) !== row.kind && this.gd.item(row.id)?.itemType !== kind) continue;
      ids.add(row.id);
    }
    return ids.size;
  }
}
