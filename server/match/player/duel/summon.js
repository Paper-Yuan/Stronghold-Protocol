import { isDuelRoom } from '../../../../shared/duelxMode.js';
import { DUEL_GRAVE_REASONS as GRAVE, DUEL_RULES, normalSummonLimit as summonLimitOf } from '../../../../shared/duel-rules.js';
import { FIELD, inField, parseDir, tileKey } from '../../board.js';

export class DuelSummon {
  _specialRecord(id, source) {
    return { id, bonds: [...this._duelCardBonds(id)], tier: this.gd.tierOf(id), source };
  }

  _matchesLock(p, lock) {
    if (lock.minTier != null && p.tier < lock.minTier) return true;
    if (lock.source && p.source !== lock.source) return true;
    return !lock.fields?.length || lock.fields.some((f) => p.bonds.includes(f));
  }

  duelSpecialAllowed(id, source, pending = null) {
    if (this.gd.tierOf(id) >= this.round.support?.banTier) return false;
    const p = this._specialRecord(id, source);
    return (this.round.duelLocks || []).every((l) => this._matchesLock(p, l))
      && (pending?.scope !== 'fullRound' || this._matchesLock(p, pending));
  }

  recordDuelSpecial(id, source) {
    this.round.duelSpecialSummons.push(this._specialRecord(id, source));
  }

  _installDuelLock(ef) {
    const lock = ef.lock ?? ef.op.lock;
    if (lock) this.round.duelLocks.push({
      scope: lock.scope, fields: [...(lock.fields || [])], minTier: lock.minTier ?? null, source: lock.source ?? null,
    });
  }

  /**
   * 通常召唤次数上限 of round `r` (GDD §3.2 / K17: once per round from R1). No 曲线上限 — J2
   * explicitly rejects `min(8, 1+R)`. (M1c consumes it; the number lives here because it is a deck-side rule.)
   *
   * M1c delegates to `shared/duel-rules.js normalSummonLimit` — one copy for the server's gate and the client's counter.
   * @param {number} r the round (1-based)
   * @returns {number}
   */
  normalSummonLimit(r) {
    return summonLimitOf(r);
  }

  /**
   * 本回合通常召唤上限 = 基础额度 + 至多一次追加许可。与
   * `priv.duel.summon.limit` 都读这一条，所以视图与判定不会各说一套。
   * @param {number} r the round (1-based)
   * @returns {number}
   */
  effectiveSummonLimit(r) {
    const base = this.normalSummonLimit(r);
    return base + Number(!!this.round?.extraNormalGranted);
  }

  // ---- M1c: 召唤额度、投影上限与离场二途 (M1-PLAN §3 M1c / GDD §3.3 / §4.4 / §6.4) ---------------------------------

  /**
   * 同场召唤物**投影**数 (GDD §3.3 / A11): counted from the board on every call — a stored counter would drift from the
   * tiles it is supposed to describe (the same reason `boardReviveCount` projects instead of counting).
   * @returns {number}
   */
  boardTokenCount() {
    let n = 0;
    for (const p of this.board.values()) if (p && p.kind === 'token') n++;
    return n;
  }

  /**
   * May this player summon one more 召唤物? `tokenCap` (3) applies to a duel room only; an official match answers true so
   * the same helper can be called from shared code without a second branch.
   * @returns {boolean}
   */
  canSummonToken() {
    if (!isDuelRoom(this.m)) return true;
    return this.boardTokenCount() + Number(!!this.round.support?.chorusTile) + (this.round.support?.notes.length ?? 0) < DUEL_RULES.tokenCap;
  }

  /** 同场苏生单位**投影**数 (GDD §4.4): the 干员 whose `fromRevive` flag is set, counted on the board every call. */
  boardReviveCount() {
    let n = 0;
    for (const p of this.board.values()) if (p && p.kind === 'chess' && p.fromRevive === true) n++;
    return n;
  }

  /**
   * May this player revive one more 苏生单位? 决斗房 only (`reviveCap` = 2, GDD §4.4); an official match has no 苏生 at
   * all, so it answers false.
   * @returns {boolean}
   */
  canReviveChess() {
    if (!isDuelRoom(this.m)) return false;
    return this.boardReviveCount() < DUEL_RULES.reviveCap;
  }

  _summonHandPlan(ef, msg) {
    const { op, cost } = ef;
    const uid = msg?.sourceUid ?? msg?.targetUid;
    const paid = cost?.sacrifice ? this._hosts().filter((p) => this._cardMatches(p.id, cost.filter)
      && (!msg || msg.sacrificeUids?.includes(p.uid))) : [];
    const bounced = op.tierRelation === 'bounced' && msg ? this.find(msg.targetUid)?.piece : null;
    for (const p of this.hand) {
      if (!p || p.kind !== 'chess' || (msg && p.uid !== uid) || !this._cardMatches(p.id, op)) continue;
      if (this.round.noSpecialUids?.has(p.uid) || !this.duelSpecialAllowed(p.id, 'hand', ef.lock ?? op.lock)) continue;
      const tier = this.gd.tierOf(p.id);
      if (op.tierRelation === 'bounced') {
        if (!bounced || bounced.id === p.id || tier > this.gd.tierOf(bounced.id)) continue;
      } else if (op.tierRelation && !paid.some((q) => op.tierRelation === 'next'
        ? tier === this.gd.tierOf(q.id) + 1 : tier <= this.gd.tierOf(q.id) + 1)) continue;
      if (this.deployCount - Number(paid.length > 0) >= this.deployCap) continue;
      if (msg) {
        const occ = this.board.get(tileKey(msg.row, msg.col));
        if (!Number.isInteger(msg.row) || !Number.isInteger(msg.col) || !inField(msg.row, msg.col)
          || (occ && !paid.includes(occ)) || !this._legal(p, msg.row, msg.col)) continue;
      } else {
        let fits = false;
        for (let r = FIELD.r0; !fits && r <= FIELD.r1; r++) for (let c = FIELD.c0; c <= FIELD.c1; c++) {
          const occ = this.board.get(tileKey(r, c));
          if ((!occ || paid.includes(occ)) && this._legal(p, r, c)) { fits = true; break; }
        }
        if (!fits) continue;
      }
      return () => !!this._moveChessToBoard(this.find(p.uid), msg.row, msg.col, parseDir(msg.dir) || 'RIGHT', { countSummon: false }).ok;
    }
    return null;
  }

  // Keep references to selected rows across self-banish costs, which can shift every subsequent index.
  _fieldMove(ef, piece, msg) {
    const op = ef.op;
    if (op.kind === 'summonHand') return this._summonHandPlan(ef, msg);
    if (op.kind === 'snapshotBuff') {
      const host = this._hosts().find((p) => (!msg || p.uid === msg.targetUid) && this._cardMatches(p.id, op));
      return host && (() => {
        const buffs = this.round.spellBuffs.get(host.uid) ?? {};
        buffs[op.stat] = (buffs[op.stat] ?? 0) + op.pct;
        this.round.spellBuffs.set(host.uid, buffs);
        return true;
      });
    }
    if (op.kind === 'handBottom') {
      const card = this.hand.find((p) => p && p.uid !== piece.uid && p.kind !== 'token' && !p.items?.length
        && (!msg || p.uid === (msg.targetUid ?? msg.sourceUid)));
      return card && (() => {
        this._detach(this.find(card.uid));
        if (card.kind === 'chess') this.returnCopies(card);
        else this.releaseItemStock(card);
        this.deck.push(card.id);
        return this.drawDeck(1) > 0;
      });
    }
    if (op.kind === 'freezeSelected') {
      if (this._ice().length >= DUEL_RULES.freezeCap) return null;
      const deck = op.from === 'deck';
      const rows = deck ? this.deck : this.exileEntries();
      const index = deck ? msg?.deckIdx : msg?.targetZoneIdx;
      const projected = !deck && ef.cost?.banishSelf ? [...rows, piece] : rows;
      const i = projected.findIndex((r, idx) => (index == null || index === idx) && this._cardMatches(deck ? r : r.id, op));
      if (i < 0) return null;
      return () => {
        const [row] = rows.splice(i, 1);
        const id = deck ? row : row.id;
        const card = this.newPiece(this.gd.chess(id) ? 'chess' : 'item', id);
        if (!deck && Number.isInteger(row.uid)) card.uid = row.uid;
        this._freeze(card, op.from, op.rounds, null);
        return true;
      };
    }
    const zones = op.from === 'exile' ? ['exile'] : op.allowExile ? ['grave', 'exile'] : ['grave'];
    for (const zone of zones) {
      if (msg?.targetZone && msg.targetZone !== zone) continue;
      const rows = zone === 'grave' ? this.graveEntries() : this.exileEntries();
      const index = msg?.targetZoneIdx ?? msg?.graveIdx;
      const row = rows.find((r, i) => (index == null || index === i) && !r.revived
        && !(piece.zone === zone && piece.zoneIdx === i) && this._cardMatches(r.id, op, piece.id)
        && (!op.sacrificedFor || r.sacrificedForSummonFields?.includes(op.sacrificedFor)));
      if (!row) continue;
      return () => {
        rows.splice(rows.indexOf(row), 1);
        if (op.to === 'grave') this._graveEntry(row, GRAVE.EFFECT);
        else if (op.to === 'deck') {
          this.deck.push(row.id);
          this.deckSeq = (this.deckSeq ?? 0) + 1;
          this.deck = this.deckRng('recover', this.deckSeq).shuffle(this.deck);
        } else if (op.to === 'bottom') this.deck.push(row.id);
        else if (op.to === 'top') this.deck.unshift(row.id);
        else this._gainDrawnCard(row.id, false);
        return true;
      };
    }
    return null;
  }

  /**
   * 落场格可行：空着，或正被本次献祭的干员占着（代价先付，`_detach` 之后就空出来了）。
   */
  _duelDeployTileOk(msg) {
    if (!msg || !Number.isInteger(msg.row) || !Number.isInteger(msg.col)) return false;
    if (!inField(msg.row, msg.col)) return false;
    const key = tileKey(msg.row, msg.col);
    if (!this.board.has(key)) return true;
    const occ = this.board.get(key);
    const sacs = Array.isArray(msg.sacrificeUids) ? msg.sacrificeUids : [];
    return !!(occ && sacs.includes(occ.uid));
  }

  /** A tile the caller named must be inside the field and empty. */
  _duelTileNamed(msg) {
    return !!(msg && Number.isInteger(msg.row) && Number.isInteger(msg.col) && inField(msg.row, msg.col) && !this.board.has(tileKey(msg.row, msg.col)));
  }

  /** 召唤物 (GDD §3.3): a token owned by the activating operator; onto a named tile when it is legal, else into the hand. */
  _duelOpSummon(op, piece, msg) {
    if (!this.canSummonToken()) return false;
    const tok = this.newPiece('token', op.tokenId, { count: 1, ownerUid: piece.uid, dir: parseDir(msg && msg.dir) || piece.dir || 'RIGHT' });
    if (msg && this._duelTileNamed(msg)) {
      this.board.set(tileKey(msg.row, msg.col), tok);
      this.recompute();
      return true;
    }
    if (!this.stow(tok, { allowTemp: false })) return false;
    this.recompute();
    return true;
  }

  /** 苏生 (GDD §4.4): the grave row is marked `revived`, the body returns at `hpRatio` HP flagged `fromRevive`. */
  _duelOpRevive(op, msg, lock = null) {
    const hit = this._duelGraveMatch(op.field || null, msg && msg.graveIdx, null, { lock, maxTier: op.maxTier });
    if (!hit) return false;
    hit.entry.revived = 1;
    const base = this.gd.baseIdOf(hit.entry.id);
    const taken = this.poolOf(base).take(base, 1, { overdraw: true });
    const piece = this.newPiece('chess', hit.entry.id, { poolCopies: taken });
    piece.fromRevive = true;
    piece.reviveHpRatio = typeof op.hpRatio === 'number' ? op.hpRatio : DUEL_RULES.reviveHpRatio;
    this.board.set(tileKey(msg.row, msg.col), piece);
    this.grantTokensFor(piece);
    this.recordDuelSpecial(piece.id, 'grave');
    this.triggerDuelEffects('onSpecialSummon', { piece });
    this.recompute();
    return true;
  }

  _firstDuelTile(piece, reserved = []) {
    for (let row = FIELD.r0; row <= FIELD.r1; row++) {
      for (let col = FIELD.c0; col <= FIELD.c1; col++) {
        if (reserved.some((tile) => tile.row === row && tile.col === col)) continue;
        if (!this.board.has(tileKey(row, col)) && this._legal(piece, row, col)) return { row, col };
      }
    }
    return null;
  }
}
