import { isDuelRoom } from '../../../../shared/duelxMode.js';
import { createRng, deriveSeed } from '../../../sim/rng.js';
import { buildDeckForSeat, validateDeck, DECK_TOP_PREVIEW } from '../../../duelx/deck.js';
import { DUEL_GRAVE_REASONS as GRAVE, DUEL_RULES } from '../../../../shared/duel-rules.js';
import { DUEL_MAX_DECK_FIELDS } from '../../../../shared/duel-constants.js';
import { ERR } from '../../../../shared/constants.js';
import { FIELD, tileKey } from '../../board.js';
import { MAX_OFFER_SLOTS, OK, fail } from '../common.js';

export class DuelDeck {
  _duelChoices(op, piece) {
    if (op.kind === 'excavate' || op.kind === 'reorderTop') return { candidates: this.deckTop(op.n) };
    if (op.kind === 'freezeSelected' && op.from === 'deck') {
      return { candidates: this.deck.flatMap((id, deckIdx) => this._cardMatches(id, op) ? [{ deckIdx, id }] : []) };
    }
    if (op.kind !== 'sendDeckToGrave') return {};
    const candidates = [];
    this.deck.forEach((id, deckIdx) => {
      const rec = this.gd.chess(id) || this.gd.item(id);
      if (!rec || (op.excludeSameName && id === piece.id) || (op.field && !rec.bonds?.includes(op.field))) return;
      if (op.cardType && !this._cardMatches(id, op)) return;
      if ((op.tier != null && rec.tier !== op.tier) || rec.tier < op.minTier || rec.tier > op.maxTier) return;
      candidates.push({ deckIdx, id });
    });
    return { candidates };
  }

  _deckChoiceWhy(op, piece, msg, lock) {
    const { candidates } = this._duelChoices(op, piece);
    if (!candidates.length) return '牌库中无符合条件的卡牌';
    if (op.kind === 'sendDeckToGrave') {
      return !msg || candidates.some((c) => c.deckIdx === msg.deckIdx) ? null : '请选择符合条件的卡牌';
    }
    const reorder = op.kind === 'reorderTop';
    const count = reorder ? candidates.length : Math.min(op.pick, candidates.length);
    const indices = reorder ? msg?.order : msg?.pickIndices;
    if (msg && (!Array.isArray(indices) || indices.length !== count || new Set(indices).size !== count
      || !indices.every((i) => Number.isInteger(i) && i >= 0 && i < candidates.length))) return '请选择合法的牌序';
    if (reorder) return null;
    const matches = (id) => this._cardMatches(id, op);
    if (msg ? indices.some((i) => !matches(candidates[i])) : candidates.filter(matches).length < count) return '请选择符合条件的卡牌';
    if (op.to !== 'board') return null;
    if (this.deployCount + count > this.deployCap) return '场上已满';
    const allowed = (id) => matches(id) && this.gd.chess(id) && this.duelSpecialAllowed(id, 'deck', lock);
    if (!msg) {
      // Match eligible cards to distinct empty tiles, including overlapping deployment ranges.
      const occupied = new Map();
      const place = (id, seen) => {
        for (let row = FIELD.r0; row <= FIELD.r1; row++) {
          for (let col = FIELD.c0; col <= FIELD.c1; col++) {
            const k = tileKey(row, col);
            if (seen.has(k) || this.board.has(k) || !this._legal({ kind: 'chess', id }, row, col)) continue;
            seen.add(k);
            if (!occupied.has(k) || place(occupied.get(k), seen)) {
              occupied.set(k, id);
              return true;
            }
          }
        }
        return false;
      };
      for (const id of candidates) if (allowed(id) && place(id, new Set()) && occupied.size === count) return null;
      return '没有可特殊召唤的干员或位置';
    }
    const tiles = msg.tiles ?? [msg];
    if (!Array.isArray(tiles) || tiles.length !== count) return '请选择合法的上场位置';
    const used = new Set();
    for (let i = 0; i < count; i++) {
      const id = candidates[indices[i]];
      const t = tiles[i];
      if (!allowed(id)) return '特殊召唤受限';
      if (!this._duelTileNamed(t) || !this._legal({ kind: 'chess', id }, t.row, t.col)
        || used.has(tileKey(t.row, t.col))) return '请选择合法的上场位置';
      used.add(tileKey(t.row, t.col));
    }
    return null;
  }

  _resolveDeckChoice(op, piece, msg) {
    if (op.kind === 'sendDeckToGrave') {
      const [id] = this.deck.splice(msg.deckIdx, 1);
      this._duelMillSeq = (this._duelMillSeq || 0) + 1;
      this._graveEntry({ id, kind: this.gd.chess(id) ? 'chess' : 'item', uid: 'mill' + this._duelMillSeq }, GRAVE.EFFECT);
      this.deckSeq = (this.deckSeq || 0) + 1;
      this.deck = this.deckRng('sendDeckToGrave', this.deckSeq).shuffle(this.deck);
      return true;
    }
    const cards = this.deck.splice(0, op.n);
    if (op.kind === 'reorderTop') {
      this.deck.unshift(...msg.order.map((i) => cards[i]));
      return true;
    }
    this.round.excavations.push(cards);
    if (msg.pickIndices.length) this.supportEvent('sargonShip', 'dig');
    else this.gearEvent('empty');
    this.duelExcavatedRounds.add(this.m.round);
    for (const id of cards) this.round.excavatedNames.add(id);
    const chosen = new Set(msg.pickIndices);
    if (msg.pickIndices.some((i) => ['SPELL', 'EQUIP'].includes(this.gd.item(cards[i])?.itemType))) this.round.support.digMagic = true;
    if (msg.pickIndices.some((i) => this._duelCardBonds(cards[i]).includes('lethaniaShip'))) {
      for (const x of this.hand) if (x) this.round.support.digHand.add(x.uid);
    }
    const s = this.round.support;
    const rest = cards.filter((_, i) => !chosen.has(i));
    if (rest.length) s.deckBottom = true;
    if (rest.includes('p1:char_215_mantic') && !s.buried) s.buried = this.newPiece('chess', 'p1:char_215_mantic');
    s.picks += chosen.size;
    this.deck.push(...rest);
    const landed = [];
    msg.pickIndices.forEach((index, i) => {
      const id = cards[index];
      if (op.to === 'hand') {
        const gained = this._gainDrawnCard(id);
        if (gained) s.selected.add(gained.uid);
      }
      else {
        const t = msg.tiles?.[i] ?? msg;
        const base = this.gd.baseIdOf(id);
        const poolCopies = this.poolOf(base).take(base, 1, { overdraw: true });
        const p = this.newPiece('chess', id, { poolCopies });
        this.board.set(tileKey(t.row, t.col), p);
        this.grantTokensFor(p);
        this.recordDuelSpecial(id, 'deck');
        landed.push(p);
      }
    });
    // Finish the selected batch before a nested summon can claim a reserved tile.
    for (const piece of landed) this.triggerDuelEffects('onSpecialSummon', { piece });
    for (const player of this.m.players.values()) player.dirty();
    return true;
  }

  /**
   * The 牌库顶 preview: the first `n` ids of the deck (index 0 = 牌库顶), at most DECK_TOP_PREVIEW and never past the
   * deck. An empty array outside a duel room (no deck) — never null, so a view can map it.
   * @param {number} [n]
   * @returns {string[]}
   */
  deckTop(n = DECK_TOP_PREVIEW) {
    if (!Array.isArray(this.deck)) return [];
    const want = Math.max(0, Math.min(Number.isFinite(n) ? Math.trunc(n) : DECK_TOP_PREVIEW, this.deck.length));
    return this.deck.slice(0, want);
  }

  /**
   * How many cards the deck still holds (0 outside a duel room). Reads the list, not a counter: M1b draws with shift(),
   * so the length IS the deck size.
   * @returns {number}
   */
  deckSize() {
    return Array.isArray(this.deck) ? this.deck.length : 0;
  }

  /**
   * The deck's size when it was BUILT (constructed / accepted, `initDeck`) — the number that never moves again, unlike
   * `deckSize()` which a draw shrinks and `reshuffleFromGrave` grows back. The private view publishes both, so `total` is
   * 构筑张数 and `size` is 剩余张数 without either meaning two things.
   * @returns {number}
   */
  deckTotalSize() {
    if (!Array.isArray(this.deck)) return 0;
    return Number.isInteger(this.deckTotal) ? this.deckTotal : this.deck.length;
  }

  /**
   * A per-seat, per-purpose random stream: `createRng(deriveSeed(m.seed, 'duel:<purpose>:<playerId>:<n>'))` (M1-PLAN
   * §6 确定性四律 ②). The deck's own streams are NOT taken from `rngShop` / `rngMeta` — consuming a shared stream would
   * shift another feature's sequence for the same seed.
   * @param {string} purpose e.g. 'shuffle'
   * @param {number} [n] a monotonic counter per purpose
   * @returns {() => number} a mulberry32 stream (server/sim/rng.js)
   */
  deckRng(purpose, n = 0) {
    return createRng(deriveSeed(this.m.seed, `duel:${purpose}:${this.playerId}:${n}`));
  }

  /**
   * Install this seat's deck (called once from the constructor, in a duel room only).
   *
   * The seat may hand one over (`seat.deck` + `seat.deckFields`, the lobby's passthrough — nothing sets them yet, M1a has
   * no construction UI). It is used only when L1–L9 accept it; otherwise the deterministic auto build takes over and the
   * rejected code is kept on `this.deckRejected` for diagnostics — an illegal deck must never stop a match from starting.
   *
   * @param {string[]|null} [seatDeck]
   * @param {string[]|null} [seatFields]
   * @param {Record<string, any>} [data] the game data ({ chess, items }); omitted ⇒ this match's own data (`this.gd.raw`)
   * @returns {{ ok: boolean, code: string|null }}
   */
  initDeck(seatDeck = null, seatFields = null, data = null) {
    // The gate is repeated here on purpose: an official match must never grow a deck even if a future caller forgets the
    // room check (M1a: every branch is `isDuelRoom`-gated, the official private view stays byte-identical).
    if (!isDuelRoom(this.m)) return { ok: false, code: null };
    const src = data || (this.gd && this.gd.raw) || null;
    // Fields: 大盟约数量不限 (owner 2026-12-12) — the bound is the field table, and L2 owns the rule either way.
    const fields = Array.isArray(seatFields) && seatFields.length ? seatFields.slice(0, DUEL_MAX_DECK_FIELDS) : null;
    this.deckRejected = null;
    if (Array.isArray(seatDeck) && seatDeck.length) {
      const verdict = validateDeck(seatDeck, fields || [], src);
      if (verdict.ok) {
        this.deck = [...seatDeck];
        this.deckFields = Object.freeze([...(fields || [])]);
        // 构筑张数：抽牌只让 deckSize() 变小，这个数不再移动（m.private.duel.total）
        this.deckTotal = this.deck.length;
        return { ok: true, code: null };
      }
      this.deckRejected = verdict.code;
    }
    // The auto build's seed is per seat and stable: same match seed ⇒ same deck for that playerId (M1-PLAN §6).
    const built = buildDeckForSeat(deriveSeed(this.m.seed, `duel:deck:${this.playerId}:0`), fields, src);
    this.deck = built.deck;
    this.deckFields = Object.freeze([...built.fields]);
    this.deckTotal = this.deck.length;
    if (!built.ok) this.deckRejected = built.code;
    return { ok: built.ok, code: built.code };
  }

  /**
   * 洗切 (GDD §2.5 / J1「只保留洗切花销」): reshuffle the whole deck for 1 资金, at most once per round. `economy.refresh`
   * routes a duel room here (the same `g.refresh` intent, PLAN §7: 「同一条意图改为洗切牌库」).
   *
   * The shuffle uses the seat's own stream (`duel:shuffle:<playerId>:<n>`) — never `rngShop`, whose consumption would
   * shift the official features' sequence for the same seed. 张数不变; the 5-slot 牌库顶预览 follows automatically
   * (deckTop reads index 0..4).
   * @returns {{ ok: true } | { error: string, detail?: string }}
   */
  shuffleDeck() {
    if (!isDuelRoom(this.m)) return fail(ERR.BAD_MSG);
    if (!Number.isInteger(this.round.shuffles)) this.round.shuffles = 0;
    if (this.round.shuffles >= DUEL_RULES.shufflePerRound) return fail(ERR.RATE);
    if (!this.deckSize()) return fail(ERR.BAD_TARGET, '牌库为空');
    // The price is the room's own refresh price (PLAN §7 「复用 refreshPrice」), with the K table's 1 as the fallback for
    // a data set that declares none.
    const raw = Number(this.gd.refreshPrice);
    const price = Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : DUEL_RULES.shuffleCost;
    if (this.funds < price) return fail(ERR.NO_FUNDS);
    if (price > 0) this.spend(price);
    this.round.shuffles += 1;
    const seq = (Number.isFinite(this.deckSeq) ? this.deckSeq : 0) + 1;
    this.deckSeq = seq;
    this.deck = this.deckRng('shuffle', seq).shuffle(this.deck);
    this.stats.refreshes++;
    this.round.refreshes++;
    // No onRefresh here: that event carries the shop's new slots, and a duel room has no shop row to announce. onSpend
    // still reports the payment (the only thing an effect could legitimately answer).
    this._afterSpend(price, 'refresh');
    this.dirty();
    return OK;
  }

  /** 检索 (GDD §5.1): pick up to `n` DISTINCT deck ids of the field with this seat's own stream, and offer them 1-of. */
  _duelOpSearch(op, piece, msg) {
    if (op.allMatches && msg?.deckIdx != null) {
      const [id] = this.deck.splice(msg.deckIdx, 1);
      this._gainDrawnCard(id);
      this.deckSeq = (this.deckSeq ?? 0) + 1;
      this.deck = this.deckRng('searchPick', this.deckSeq).shuffle(this.deck);
      return true;
    }
    const candidates = this.deck.filter((id) => this._cardMatches(id, op, piece.id));
    if (!candidates.length) return false;
    const seq = (Number.isFinite(this.deckSeq) ? this.deckSeq : 0) + 1;
    this.deckSeq = seq;
    const shuffled = this.deckRng('search', seq).shuffle(candidates);
    // A direct deckIdx above can address every eligible card. The legacy reward picker only accepts indices 0..5.
    const want = op.allMatches && piece.kind === 'chess' ? MAX_OFFER_SLOTS
      : op.allMatches ? candidates.length : Math.min(Math.max(1, Number.isInteger(op.n) ? op.n : 1), shuffled.length);
    const picked = [];
    for (const id of shuffled) {
      if (picked.length >= want) break;
      if (!picked.includes(id)) picked.push(id);
    }
    // The deck keeps its cards until the pick (K1: 牌库是虚拟 id 列表) — `pickReward` removes the taken one.
    this.offers.push({
      tier: 1,
      source: 'duelx:search',
      duelxField: op.field,
      label: null,
      due: this.prepsEnded,
      slots: picked.map((id) => ({ kind: this.gd.chess(id) ? 'chess' : 'item', id, price: 0, sold: false })),
    });
    return true;
  }
}
