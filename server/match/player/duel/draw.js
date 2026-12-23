import { isDuelRoom } from '../../../../shared/duelxMode.js';
import { DUEL_RULES, duelDrawCount } from '../../../../shared/duel-rules.js';
import { ERR } from '../../../../shared/constants.js';
import { OK, fail } from '../common.js';

export class DuelDraw {
  // ---- M1b: 抽牌 (GDD §2.1–§2.6 / M1-PLAN §3) ------------------------------------------------------------------------

  /**
   * ROUND_START's own draw (GDD §2.3): `startRound` calls this AFTER the income (`isDuelRoom`-gated, round.js), and
   * nothing else does. R1 draws the opening 4, every later round 1; the paid 额外抽 happens later in PREP and only
   * through `extraDraw()`.
   *
   * The per-round counters are rebuilt here rather than in `startRound`'s literal: an official match's `ps.round` keeps
   * exactly the keys it always had (M1-PLAN §6 状态放哪).
   * @param {number} r the round (1-based)
   * @returns {number} the cards actually drawn
   */
  startDuelRound(r) {
    if (!isDuelRoom(this.m)) return 0;
    this.round.support = {
      used: new Set(), events: new Map(), names: new Set(), thawed: new Set(), shields: new Set(),
      silenced: new Set(), copied: new Map(), moved: new Set(), destroyed: new Set(), blocked: new Set(), magic: new Set(), late: new Set(),
      transfer: new Map(), away: new Map(), selected: new Set(), picks: 0,
      armed: new Map(), personalShield: new Map(), detached: new Map(), secondKnight: new Set(),
      replaced: new Set(), sent: new Set(), knightHand: new Set(), digHand: new Set(),
      start: new Set(this._hosts().filter((p) => this._hosts().some((x) => x !== p && this._duelCardBonds(x.id).includes('yanShip'))).map((p) => p.uid)),
      spells: new Set(), normal: new Set(), notes: [], sand: 0, banners: new Set(),
    };
    this.round.pactShields = new Set();
    this.round.yanReplaced = false;
    this.round.duelRetired = false;
    this.round.trapFired = new Set();
    this.round.specialUids = new Set();
    this.round.returnedUids = new Set();
    this.round.draws = 0;
    this.round.extraDraws = 0;
    this.round.shuffles = 0;
    // M1c: 通常召唤记账按回合清零（R1 起每回合 1 次；placement._moveChessToBoard 只在真正落场时 +1）
    this.round.summons = 0;
    // M1d-B: the per-turn effect ledger, keyed `${cardUid}:${effectId}` (M1-PLAN §6「额度按 (cardUid, turn|game)」)
    this.round.duelUsed = {};
    this.duelNameUsed.turn.clear();
    // M2a: 本回合蓄势的战斗侧魔陷（buffAtk / trapLeak）—— PREP 发动、回合结束作废（round.js battleInput 下发）
    this.round.duelCombat = { buffs: [], traps: [] };
    // M5#13: 被动触发的流水（onRoundStart / onSold / onToGrave），客户端据此播报轻提示
    this.round.duelLog = [];
    Object.assign(this.round, {
      duelSpecialSummons: [], duelLocks: [], extraNormalGranted: false, extraNormalPermit: null,
      normalSummonFieldsThisRound: new Set(), sacrificedForSummonFields: new Set(),
      activatedFieldsThisRound: Object.create(null),
      activatedOperators: new Set(), thawedFields: new Set(), spellBuffs: new Map(), summonDiscount: null,
      graveActivatedOperators: new Set(), thawDurations: new Map(),
      yanGainThisRound: 0, ammoGainThisRound: 0, ammoSpentThisRound: 0,
      excavatedNames: new Set(), excavations: [],
      effectBounceNames: new Set(), materialAdds: 0, deckEquipUsed: false,
    });
    this.duelCounters.ammo = Math.min(this.duelCounters.ammo, DUEL_RULES.ammoCarryCap);
    this.duelCounters.alchemy = [];
    this.duelFrozen = { entries: this._ice() };
    const drawn = this.drawDeck(duelDrawCount(r));
    // 冻结手牌的跨回合收益在抽牌之后兑现（bonus：funds / draw / freeDeploy）
    this.thawDuelFrozenHand();
    if (this.duelRewards.delete('receipt')) this.addFunds(2, { reason: 'duelTrap' });
    const rotation = this.duelRewards.get('rotation');
    this.round.rotation = rotation && this.deck.length ? rotation : null;
    const loan = this.duelRewards.get('loan');
    if (loan && this.exile.includes(loan)) {
      this.exile.splice(this.exile.indexOf(loan), 1);
      this._gainDrawnCard(loan.id, false);
    }
    if (this.duelRewards.has('empty') && !this.boardTokenCount() && !this.round.support.notes.length) this.addFunds(2, { reason: 'duelx' });
    this.duelRewards.clear();
    // 回合开始的元组在抽牌之后跑（GDD §2.3：收入 → 抽牌 → 效果）
    this.triggerDuelEffects('onRoundStart');
    return drawn;
  }

  /**
   * Draw `n` cards from the 牌库顶 (index 0). Per card: `shift()` the id off the deck — the DECK itself takes no pool
   * copy (K1: 牌库是虚拟 id 列表), the GAIN does (`acquireChess` / `acquireItem`), which is what keeps the pool equation
   * `left + Σheld == cap` true — then gain it (hand, or the 临时整备区 queue when the hand is full, §2.4).
   *
   * An empty deck is refilled from the grave first (§2.6: 牌库空 + 墓地非空 ⇒ 全部洗回牌库再抽). Deck AND grave empty ⇒
   * the loop stops: the round draws what is left and nothing happens — no LP loss, no defeat (原版判负条件只有 LP 归零).
   *
   * @param {number} [n] how many cards to draw
   * @returns {number} how many were actually drawn (0 on an exhausted deck + grave)
   */
  drawDeck(n = 1) {
    if (!isDuelRoom(this.m)) return 0;
    if (!Array.isArray(this.deck)) return 0;
    if (!Number.isInteger(this.round.draws)) this.round.draws = 0;
    const want = Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
    let drawn = 0;
    for (let i = 0; i < want; i++) {
      if (!this.deck.length && !this.reshuffleFromGrave()) break;
      const id = this.deck.shift();
      if (typeof id !== 'string' || !id) continue;
      this._gainDrawnCard(id);
      this.round.draws += 1;
      drawn += 1;
    }
    if (drawn) this.dirty();
    return drawn;
  }

  /**
   * 抽 1 张 (the paid 额外抽 and every content effect read this).
   * @returns {boolean} true when a card was drawn
   */
  drawOne() {
    return this.drawDeck(1) > 0;
  }

  /**
   * One drawn card becomes the player's — the same acquisition a buy / grant makes, so every rule downstream (merge,
   * stow order, onGain, `poolCopies`) is the engine's, not a second copy of it:
   *   干员  → `acquireChess`: takes the copies (`overdraw:true`, so an exhausted pool still yields the card — K1's
   *           "抽牌也不会因池空失败"), merges 3 同名 (GDD §1.5 keeps 融合 in this mode), stows hand→temp.
   *   魔陷/装备 → `acquireItem`: a 魔陷 record is `mergeable:false` (M1a's generation contract), an 装备 merges by
   *           `itemMergeCount` like the official mode. `displayed: true` is the engine's existing "this card is already
   *           in the player's hands, the shop's stock must not swallow it" flag — 决斗模拟 has no shop, and the deck's
   *           own L6/L8 caps (3 魔陷 / 2 装备 per name) are what limit the supply, with the debt entry repaying when the
   *           piece leaves.
   * @param {string} id a deck id
   */
  _gainDrawnCard(id, fromDeck = true) {
    if (this.gd.chess(id)) {
      const x = this.acquireChess(id, { source: 'draw' });
      if (fromDeck && x && this.round.support && !this.round.support.firstGain) this.round.support.firstGain = x.uid;
      return x;
    }
    return this.acquireItem(id, { source: 'draw', displayed: true });
  }

  /**
   * 抽空 → 重洗墓地 (§2.6): every grave entry's id goes back into the deck, shuffled with this seat's own stream
   * (`duel:reshuffle:<playerId>:<n>`, a monotonic counter — never `rngShop`). The grave is emptied: its `counts` are
   * derived from `entries`, so they empty with it and are never a second truth (§4.3).
   *
   * No quota is rebuilt and no pool copy moves: a grave entry holds none (K1), so a reshuffled card takes its copies
   * again only when it is drawn.
   * @returns {boolean} true when the deck now holds at least one card
   */
  reshuffleFromGrave() {
    if (!isDuelRoom(this.m)) return false;
    const entries = this.grave && Array.isArray(this.grave.entries) ? this.grave.entries : null;
    if (!entries || !entries.length) return false;
    const ids = entries.map((e) => (e && typeof e.id === 'string' ? e.id : null)).filter(Boolean);
    entries.length = 0;
    if (!ids.length) return false;
    if (!Array.isArray(this.deck)) this.deck = [];
    const seq = (Number.isFinite(this.deckSeq) ? this.deckSeq : 0) + 1;
    this.deckSeq = seq;
    this.deck.push(...this.deckRng('reshuffle', seq).shuffle(ids));
    this.deckReshuffles = (Number.isFinite(this.deckReshuffles) ? this.deckReshuffles : 0) + 1;
    return this.deck.length > 0;
  }

  /**
   * 额外抽牌 (GDD §2.2 / J1, 旋钮 K11/K12): 5 资金, +1 card, at most once per round. Settled in PREP (the second batch of
   * a round's draw — the free one already happened at ROUND_START, §2.3).
   *
   * Order of the checks is the design's: 额度 → 资金 → 位移. A second extra draw in the same round answers RATE and pays
   * NOTHING (A8); a paid draw that finds neither a deck nor a grave entry (E29) refunds the 5 资金 and draws nothing —
   * the player is never charged for a card that does not exist.
   * @returns {{ ok: true } | { error: string, detail?: string }}
   */
  extraDraw() {
    // A protocol ADD (M1-PLAN §1): an official client never sends `g.extraDraw`, and an official room would only ever see
    // it from a modified client — BAD_MSG is what this server answers an intent it does not implement there.
    if (!isDuelRoom(this.m)) return fail(ERR.BAD_MSG);
    const g = this._gate(); if (g) return g;
    if (!Number.isInteger(this.round.extraDraws)) this.round.extraDraws = 0;
    if (this.round.extraDraws >= DUEL_RULES.extraDrawPerRound) return fail(ERR.RATE);
    const price = DUEL_RULES.extraDrawCost;
    if (this.funds < price) return fail(ERR.NO_FUNDS);
    if (price > 0) this.spend(price);
    const drawn = this.drawDeck(1);
    if (!drawn) {
      // E29: 付费了但没有牌 —— 退还 5 资金（连带把 spend() 记的账一起抹掉，见 GDD §2.6 / 边缘 E29）
      if (price > 0) {
        this.funds += price;
        this.stats.gold -= price;
        this.round.spent -= price;
        this.dirty();
      }
      return fail(ERR.BAD_TARGET, '牌库与墓地均为空');
    }
    this.round.extraDraws += 1;
    this._afterSpend(price, 'extraDraw');
    return OK;
  }

  /** 只读快照：被冻结的手牌（uid + 兑现项）与锁在牌库顶的 id。 */
  duelFrozenView() {
    const entries = this._ice().map(({ piece, ...entry }) => entry);
    return {
      entries,
      hand: entries.filter((x) => x.source === 'hand').map(({ uid, bonus }) => ({ uid, bonus })),
      deckTop: entries.filter((x) => x.source === 'deck').map((x) => x.id),
    };
  }

  _ice() {
    return this.duelFrozen?.entries ?? [];
  }

  _freezeTarget(piece, msg, cost) {
    return this.hand.find((p) => p && p.kind !== 'token' && !(piece.kind === 'item' && piece.uid === p.uid)
      && (!msg?.targetUid || msg.targetUid === p.uid) && !(cost?.discard && msg?.discardUids?.includes(p.uid)));
  }

  _freeze(p, source, rounds, bonus) {
    this.duelFrozen.entries.push({
      id: p.id, uid: p.uid, kind: p.kind, piece: p, source, bonus: bonus ?? null,
      frozenAtRound: this.m.round, unlockRound: this.m.round + rounds, actualRounds: 0,
    });
    this.dirty();
  }

  freezeHandCard(uid, bonus = null, rounds = 1) {
    if (!isDuelRoom(this.m) || this._ice().length >= DUEL_RULES.freezeCap || !Number.isInteger(rounds) || rounds < 1) return false;
    const loc = this.find(uid);
    if (loc?.area !== 'hand' || loc.piece.kind === 'token') return false;
    if (bonus != null && !['freeDeploy', 'funds', 'draw'].includes(bonus)) return false;
    this._detach(loc);
    this.returnCopies(loc.piece);
    if (loc.piece.kind === 'item') this.releaseItemStock(loc.piece);
    this._freeze(loc.piece, 'hand', rounds, bonus);
    this.recompute();
    return true;
  }

  freezeDeckTop(n = 1, rounds = 1, bonus = null) {
    if (!isDuelRoom(this.m) || !Number.isInteger(n) || n < 1 || !Number.isInteger(rounds) || rounds < 1) return 0;
    const count = Math.min(n, this.deck.length);
    if (count + this._ice().length > DUEL_RULES.freezeCap) return 0;
    for (const id of this.deck.splice(0, count)) {
      this._freeze(this.newPiece(this.gd.chess(id) ? 'chess' : 'item', id), 'deck', rounds, bonus);
    }
    return count;
  }

  thawDuelFrozenHand() {
    if (!isDuelRoom(this.m)) return 0;
    const due = [];
    for (const ref of this._ice()) {
      ref.actualRounds = this.m.round - ref.frozenAtRound;
      if (ref.unlockRound <= this.m.round) due.push(ref);
    }
    this.duelFrozen.entries = this._ice().filter((x) => x.unlockRound > this.m.round);
    for (const ref of due) {
      const p = ref.piece;
      for (const field of this._duelBondsOf(p)) this.round.thawedFields.add(field);
      for (const key of ['all', ...this._duelBondsOf(p)]) {
        const durations = this.round.thawDurations;
        durations.set(key, Math.max(durations.get(key) ?? 0, ref.actualRounds));
      }
      if (p.kind === 'chess') this._takeCopies(p);
      else this._restoreStock(p);
      p.duelFrozen = false;
      p.actualRounds = ref.actualRounds;
      p.thawRound = this.m.round;
      if (ref.cash) this.addFunds(1, { reason: 'duelx' });
      if (ref.bonus === 'kjera' && ref.actualRounds >= 2) this.round.support.kjera = true;
      if (ref.bonus === 'harold') p.haroldRound = this.m.round;
      this.gearEvent('thaw');
      this.supportThaw(p);
      if (ref.bonus === 'freeDeploy' && p.kind === 'chess') p.duelFreeDeploy = true;
      this.triggerDuelEffects('onThaw', { piece: p });
      if (!this.find(p.uid)) this.stow(p, { allowTemp: true });
      if (ref.bonus === 'funds') this.addFunds(2, { reason: 'duelx-freeze' });
      if (ref.bonus === 'draw') this.drawOne();
    }
    if (due.length) { this.dirty(); this.recompute(); }
    return due.length;
  }
}
