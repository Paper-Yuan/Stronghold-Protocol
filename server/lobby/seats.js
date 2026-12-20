import { resetAiTakeover } from '../aiTakeover.js';
import { randomBytes } from 'node:crypto';
import { isSoloRoomMode } from '../../shared/infiniteMode.js';
import { ERR, MAX_SPECTATORS, ROOM_CODE_LEN, ROOM_SEAT_CAPS } from '../../shared/constants.js';
import { ZHAJING_DIFFICULTY } from '../../shared/zhajing-constants.js';
import { sendSession } from '../net.js';
import { BOT_NAMES, OK, fail, detachRoom } from './rooms.js';

/** @typedef {import('../lobby.js').Room} Room */
/** @typedef {import('./rooms.js').Seat} Seat */

export class LobbySeats {
  join(session, { code, testAck }) {
    const norm = String(code).trim().toUpperCase();
    const room = norm.length === ROOM_CODE_LEN ? this.rooms.get(norm) : undefined;
    if (!room) return fail(ERR.ROOM_NOT_FOUND);
    if (room.test && testAck !== true) return fail(ERR.TEST_CONFIRM);
    const cur = this.roomOf(session);
    // idempotent for members; a spectator of this room goes on below: it may take a free player seat (header)
    if (cur === room && !room.spectatorOf(session.playerId)) { this.sendState(room, session); return OK; }
    if (cur && cur.match) return fail(ERR.ROOM_STARTED, 'leave your running match first');
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (isSoloRoomMode(room.mode)) return fail(ERR.ROOM_FULL, 'solo room');
    const idx = room.freeSeat();
    if (idx < 0) return fail(ERR.ROOM_FULL);
    // a human takes a player seat: the version vote is void (header "Official versions") — before the seat is taken, so
    // its toast reaches the members who saw the vote (a spectator sitting down too), never a joiner who did not
    if (room.versionVote) this.voidVersionVote(room, 'members');
    if (cur) this.removeMember(cur, session.playerId);
    room.seats[idx] = this.humanSeat(idx, session, room);
    session.roomCode = room.code;
    session.notice = null;
    session.pendingResult = null;
    if (!room.hostId) room.hostId = session.playerId;
    this.broadcastState(room);
    return OK;
  }

  leave(session) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    this.removeMember(room, session.playerId);
    return OK;
  }

  /**
   * room.spectate: one of a co-op room's spectator seats (room.maxSpectators: SP_MAX_SPECTATORS, default MAX_SPECTATORS), in its lobby or during its match (header). In a
   * running match the match registers the spectator and resends what it may see (Match.addSpectator).
   */
  spectate(session, { code, testAck }) {
    const norm = String(code).trim().toUpperCase();
    const room = norm.length === ROOM_CODE_LEN ? this.rooms.get(norm) : undefined;
    if (!room) return fail(ERR.ROOM_NOT_FOUND);
    if (room.test && testAck !== true) return fail(ERR.TEST_CONFIRM);
    const cur = this.roomOf(session);
    if (cur === room) {
      if (!room.spectatorOf(session.playerId)) return this.becomeSpectator(room, session);
      this.sendState(room, session);
      return OK;
    }
    if (cur && cur.match) return fail(ERR.ROOM_STARTED, 'leave your running match first');
    // A player who left this room's running match keeps a departed seat until it ends (roomOf no longer finds the
    // room). Joining as a spectator too would be both: Match refuses to watch a player, roomOf drops the session's
    // room, and every retry would push another entry until the spectator seats are full.
    if (room.seatOf(session.playerId) || room.spectatorOf(session.playerId)) return fail(ERR.ROOM_STARTED, 'you left this match');
    if (isSoloRoomMode(room.mode)) return fail(ERR.ROOM_FULL, 'solo room');
    if (room.spectators.length >= (room.maxSpectators ?? MAX_SPECTATORS)) return fail(ERR.ROOM_FULL, 'no free spectator seat');
    if (cur) this.removeMember(cur, session.playerId);
    room.spectators.push({ playerId: session.playerId, name: session.name, connected: session.connected });
    session.roomCode = room.code;
    session.notice = null;
    session.pendingResult = null;
    this.broadcastState(room);
    if (room.match) this.callMatch(room, 'addSpectator', session.playerId);
    return OK;
  }

  /** Change roles before a match without leaving the room or discarding the session's loadout. */
  becomeSpectator(room, session) {
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (room.mode === 'solo') return fail(ERR.ROOM_FULL, 'solo room');
    if (room.spectators.length >= (room.maxSpectators ?? MAX_SPECTATORS)) return fail(ERR.ROOM_FULL, 'no free spectator seat');
    const seat = room.seatOf(session.playerId);
    if (!seat || seat.left || seat.isBot) return fail(ERR.NOT_IN_ROOM);
    // A disconnected seat is not a successor: the room would have nobody online who can start or vote.
    if (!room.activeHumans().some((s) => s.playerId !== session.playerId && s.connected)) return fail(ERR.NOT_READY, 'at least one player must remain seated');
    this.clearGrace(session.playerId);
    this.dropReplay(room, session.playerId);
    room.seats[seat.seat] = null;
    room.spectators.push({
      playerId: session.playerId, name: session.name, connected: session.connected,
      // Keep the content report so settingsCs still stamps a needsContent room's cs while they watch.
      content: seat.content ?? null, contentGen: seat.contentGen || 0,
    });
    session.notice = null;
    session.pendingResult = null;
    // Freeing a player seat invalidates the version vote, including when its host stays as a spectator.
    if (room.versionVote) this.voidVersionVote(room, 'members');
    if (room.hostId === session.playerId) this.migrateHost(room);
    this.broadcastState(room);
    return OK;
  }

  /** room.removeSpectator (host, any time): the spectator gets room.closed {kicked} and its seat is freed. */
  removeSpectator(session, { playerId }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (!room.spectatorOf(playerId)) return fail(ERR.BAD_TARGET, 'not a spectator of this room');
    const target = this.registry.byId(playerId);
    const wasHere = !!target && target.roomCode === room.code;
    const replay = this.replayFor(room, playerId);
    this.removeMember(room, playerId);
    if (wasHere) {
      // like room.kick: now, or on the next resume (with the result replay, as after the grace timeout)
      if (target.connected) sendSession(target, { t: 'room.closed', reason: 'kicked' });
      else { target.notice = 'kicked'; target.pendingResult = replay; }
    }
    return OK;
  }

  ready(session, { ready }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    if (room.match) return fail(ERR.ROOM_STARTED);
    this.dropReplay(room, session.playerId);
    const seat = room.seatOf(session.playerId);
    // a room with gameplay plugins: ready once the page has loaded and checked its content (header "Gameplay plugins")
    if (ready && room.needsContent && seat.content !== 'ready') return fail(ERR.CONTENT_NOT_READY);
    if (seat.ready !== ready) {
      seat.ready = ready;
      this.broadcastState(room);
    }
    return OK;
  }

  /**
   * 炸惊模拟 · 卡池预选 (`room.bans`, the reference build's banPicker): EVERY human seat sets THEIR OWN bans — the bonds this
   * player's own shop pool must not offer — so unlike `setAnnMods` this is not a host right. Stored per seat (and on the
   * session), read back as `room.state.seats[].bans` and, in the match, as `m.private.bans`; it takes effect from the NEXT
   * match (the match snapshots the seat's list at construction, exactly like the loadout and the room's annMods).
   * Accepted only in a ZHAJING room before the match — the quotas come from `config.bans[difficulty]` (炸惊 3 core / 4 addon),
   * a bond must exist and sit in the right column, and the server normalises duplicates + order.
   * @param {import('../net.js').Session} session
   * @param {{ mode?: string, core?: string[], addon?: string[] }} msg
   */
  setBans(session, { mode, core, addon } = {}) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (mode !== 'zhajing' || room.difficulty !== ZHAJING_DIFFICULTY) return fail(ERR.BAD_TARGET, 'bans are a ZHAJING option');
    const data = this.dataFor(room);
    const bonds = data.bonds && typeof data.bonds === 'object' ? data.bonds : {};
    const cfg = (data.config && data.config.bans && data.config.bans[ZHAJING_DIFFICULTY]) || {};
    const cap = { core: Number.isInteger(cfg.core) ? cfg.core : 3, addon: Number.isInteger(cfg.addon) ? cfg.addon : 4 };
    const pick = (list, wantCore, limit, name) => {
      const out = new Set();
      for (const id of Array.isArray(list) ? list : []) {
        const rec = bonds[id];
        if (!rec) return { error: fail(ERR.BAD_MSG, `unknown bond in ${name}`) };
        if ((rec.isCore === true) !== wantCore) return { error: fail(ERR.BAD_MSG, `bond ${id} is in the wrong column`) };
        out.add(id);
      }
      if (out.size > limit) return { error: fail(ERR.BAD_MSG, `at most ${limit} bonds in ${name}`) };
      // the canonical order: data order (identifier, then id) — the same one gd.bondIds uses
      return { ids: [...out].sort((a, b) => ((Number(bonds[a].identifier) || 99) - (Number(bonds[b].identifier) || 99)) || (a < b ? -1 : 1)) };
    };
    const c = pick(core, true, cap.core, 'core');
    if (c.error) return c.error;
    const a = pick(addon, false, cap.addon, 'addon');
    if (a.error) return a.error;
    const bans = Object.freeze({ zhajing: Object.freeze({ core: Object.freeze(c.ids), addon: Object.freeze(a.ids) }) });
    session.bans = bans;
    const seat = room.seatOf(session.playerId);
    if (seat) seat.bans = bans;
    this.broadcastState(room);
    return OK;
  }

  /**
   * 房间人数 (room.setSeats; the owner's decision 2026-10-31): the host changes the room's seat capacity before the match.
   * Only 4 / 8 / 12 (the protocol refuses anything else; this re-checks). While the room holds nobody but the host any
   * value is taken (a lone host may go back down); as soon as another doctor is seated only a raise is accepted, and
   * never below the seats already taken — a doctor or an AI teammate would otherwise lose its seat.
   *
   * The new capacity resizes `room.seats` (keeping every seat index) and is published as `room.state.maxSeats` only
   * above MAX_SEATS. A default 4-seat room never takes this branch's state key, so its room.state is untouched.
   *
   * Errors: NOT_IN_ROOM, SPECTATOR (a spectator holds no seat and the host check would answer NOT_HOST anyway — kept
   * explicit), NOT_HOST, ROOM_STARTED (a started room refuses it), BAD_TARGET (a value outside 4/8/12, a lower capacity
   * while others are seated, or a target smaller than the seats already taken).
   * @param {import('../net.js').Session} session @param {{ maxSeats: 4|8|12 }} msg
   */
  setSeats(session, { maxSeats }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    // 房间人数 is a co-op room's setting; a solo room shows its single seat and never reaches this message
    if (isSoloRoomMode(room.mode)) return fail(ERR.BAD_TARGET, 'a solo room has one seat');
    if (!ROOM_SEAT_CAPS.includes(maxSeats)) return fail(ERR.BAD_TARGET, 'the capacity must be 4, 8 or 12');
    if (maxSeats === room.maxSeats) return OK;
    const occupied = room.seats.filter(Boolean);
    // 只有自己一人时允许任意改（升档、降档、跳档）；房里还有别的博士时只允许升档
    const alone = room.activeHumans().length <= 1;
    if (maxSeats < room.maxSeats && !alone) return fail(ERR.BAD_TARGET, 'lowering the capacity needs the other doctors to leave');
    // 当前人数 ≤ 目标，且每个已占座位都还在新容量里（AI 队友也算人数）
    if (occupied.length > maxSeats) return fail(ERR.BAD_TARGET, 'more doctors are seated than the target capacity');
    if (occupied.some((s) => s.seat >= maxSeats)) return fail(ERR.BAD_TARGET, 'a doctor sits above the target capacity');
    this.dropReplay(room, session.playerId);
    const next = room.seats.slice(0, maxSeats);
    while (next.length < maxSeats) next.push(null);
    room.seats = next;
    room.maxSeats = /** @type {4|8|12} */ (maxSeats);
    // like a difficulty change: the other doctors are no longer ready
    for (const s of room.seats) if (s && !s.isBot && s.playerId !== room.hostId) s.ready = false;
    this.broadcastState(room);
    this.log.info(`[lobby] ${room.code} room capacity → ${maxSeats}`);
    return OK;
  }

  /** 「AI 队友最后选择」 (GitHub #338): host-only, before the match, co-op rooms only (a solo room has no AI seat). */
  /** Host-only opt-in, fixed before play; inherited seat metrics never become personal rewards (§35.100). */
  setAiTakeover(session, { on }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    // 我方（PLAN §2.1 + 0.4.x 版本宿主）: a solo/infinite room has no teammate seat to hand over; a modded room's inherited
    // metrics would leak into personal rewards (§35.100). Another OFFICIAL version is fine now — the match runs in its own
    // version host (upstream's ai-takeover-version contract), so the version no longer refuses the switch.
    if (isSoloRoomMode(room.mode) || (on && room.modded)) return fail(ERR.BAD_TARGET);
    if (room.aiTakeoverEnabled !== on) {
      this.dropReplay(room, session.playerId);
      room.aiTakeoverEnabled = on;
      resetAiTakeover(room);
      for (const seat of room.seats) if (seat && !seat.isBot && seat.playerId !== room.hostId) seat.ready = false;
      this.broadcastState(room);
    }
    return OK;
  }

  setAiPicksLast(session, { on }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (isSoloRoomMode(room.mode)) return fail(ERR.BAD_TARGET, 'solo rooms have no AI teammates');
    this.dropReplay(room, session.playerId);
    if (room.aiPicksLast !== on) {
      room.aiPicksLast = on;
      for (const s of room.seats) if (s && !s.isBot && s.playerId !== room.hostId) s.ready = false;
      this.broadcastState(room);
    }
    return OK;
  }

  /**
   * 「不限时」 (DESIGN §35.23.10): host-only, before the match, a solo room of a version whose solo is timed. `on: false`
   * clears the flag and drops the room.state key. A co-op room or a version whose solo is already untimed is BAD_TARGET.
   */
  setSoloUnlimited(session, { on }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (!isSoloRoomMode(room.mode) || !this.versionSoloTimed(room.version)) return fail(ERR.BAD_TARGET, 'this version\'s solo is not timed');
    this.dropReplay(room, session.playerId);
    const next = on === true;
    if (room.soloUnlimited !== next) {
      room.soloUnlimited = next;
      this.broadcastState(room);
    }
    return OK;
  }

  addBot(session) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    this.dropReplay(room, session.playerId);
    if (isSoloRoomMode(room.mode)) return fail(ERR.ROOM_FULL, 'solo rooms cannot have AI teammates');
    const idx = room.freeSeat();
    if (idx < 0) return fail(ERR.ROOM_FULL);
    const used = new Set(room.seats.filter((s) => s && s.isBot).map((s) => s.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) || `AI·${idx + 1}`;
    let playerId;
    do playerId = 'ai_' + randomBytes(4).toString('hex'); while (room.seatOf(playerId));
    room.seats[idx] = { seat: idx, playerId, name, isBot: true, ready: true, connected: true, left: false };
    this.broadcastState(room);
    return OK;
  }

  removeBot(session, { seat }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    this.dropReplay(room, session.playerId);
    const target = room.seats[seat];
    if (!target || !target.isBot) return fail(ERR.BAD_TARGET, 'seat does not hold an AI');
    room.seats[seat] = null;
    this.broadcastState(room);
    return OK;
  }

  /** Host removes another human before the match (header: room.kick). */
  kick(session, { seat, playerId }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    this.dropReplay(room, session.playerId);
    const target = room.seats[seat];
    if (!target || target.left) return fail(ERR.BAD_TARGET, 'seat holds no player');
    if (target.playerId !== playerId) return fail(ERR.BAD_TARGET, 'seat changed hands'); // the confirmed player left meanwhile
    if (target.isBot) return fail(ERR.BAD_TARGET, 'seat holds an AI (room.removeBot)');
    if (target.playerId === session.playerId) return fail(ERR.BAD_TARGET, 'cannot kick yourself');
    const kicked = this.registry.byId(target.playerId);
    const wasHere = !!kicked && kicked.roomCode === room.code;
    const replay = this.replayFor(room, target.playerId);
    this.removeMember(room, target.playerId);
    if (wasHere) {
      if (kicked.connected) sendSession(kicked, { t: 'room.closed', reason: 'kicked' });
      else { kicked.notice = 'kicked'; kicked.pendingResult = replay; }
    }
    this.log.info(`[lobby] ${room.code} ${target.name} removed by the host`);
    return OK;
  }

  /**
   * A human seat for `session` in `room`. The card is checked with cardAllowed (header 名片干员): one neither the
   * cross-period roster nor the room's content has is left off the seat, never cleared from the session.
   * @param {number} idx @param {any} session @param {Room} room
   * @returns {Seat}
   */
  humanSeat(idx, session, room) {
    const card = session.card && this.cardAllowed(room, session.card) ? session.card : null;
    return {
      seat: idx, playerId: session.playerId, name: session.name, isBot: false, ready: false, connected: session.connected, left: false,
      loadout: session.loadout || null,
      ops: session.ops || null,
      notOwned: session.notOwned || null,
      diy: session.diy || null,
      // 干员皮肤 (docs/SKINS.md): the appearances this player wears, keyed by operator charId (PUBLIC: the match
      // publishes them to teammates)
      skins: session.skins || null,
      // 名片干员 (room.card): the operator on this player's seat card (PUBLIC: room.state seats[].card)
      card,
      // the content each was checked for (header "Gameplay plugins": filtered at the match start when it is another)
      loadoutCs: session.loadoutCs ?? null,
      notOwnedCs: session.notOwnedCs ?? null,
      diyCs: session.diyCs ?? null,
    };
  }

  /**
   * Remove a human from a room permanently (leave, grace timeout, expiry, switching rooms).
   * In LOBBY the seat is freed; during a match it is marked departed and match.onLeave is called.
   * @param {Room} room @param {string} playerId
   */
  removeMember(room, playerId) {
    const session = this.registry.byId(playerId);
    if (session && session.roomCode === room.code) detachRoom(session);
    this.clearGrace(playerId);
    this.dropReplay(room, playerId);
    if (this.freeSpectatorSeat(room, playerId)) return;
    const seat = room.seatOf(playerId);
    if (!seat || seat.isBot || seat.left || room.disposed) return;
    if (room.match) {
      seat.left = true;
      seat.connected = false;
      seat.ready = false;
      this.callMatch(room, 'onLeave', playerId);
    } else {
      room.seats[seat.seat] = null;
      // a player seat freed: the version vote is void (header "Official versions")
      if (room.versionVote) this.voidVersionVote(room, 'members');
    }
    if (room.disposed) return; // onLeave may have ended the match and emptied the room
    if (room.hostId === playerId) this.migrateHost(room);
    if (room.activeHumans().length === 0) this.disposeRoom(room, 'empty');
    else this.broadcastState(room);
  }

  /**
   * Free a spectator seat (removeMember): the match forgets the spectator; never a host change or a disposal — a
   * spectator neither holds the host nor keeps a room alive. @returns {boolean} true when it was a spectator seat
   */
  freeSpectatorSeat(room, playerId) {
    const i = room.spectators.findIndex((s) => s.playerId === playerId);
    if (i < 0) return false;
    room.spectators.splice(i, 1);
    if (room.disposed) return true;
    this.callMatch(room, 'removeSpectator', playerId);
    this.broadcastState(room);
    return true;
  }

  /** Lowest-seat connected human becomes host (else lowest-seat human, else null). */
  migrateHost(room) {
    const humans = room.activeHumans();
    const pick = humans.find((s) => s.connected) || humans[0] || null;
    const prev = room.hostId;
    room.hostId = pick ? pick.playerId : null;
    if (pick && prev !== pick.playerId) this.log.info(`[lobby] ${room.code} host → ${pick.name}`);
    // a host change voids the version vote (header "Official versions") — defensive: while a vote is open (no match) the
    // host only changes by leaving, kick or grace timeout, whose freed seat voided it already (removeMember)
    if (room.hostId !== prev && room.versionVote) this.voidVersionVote(room, 'members');
    // a running match follows the host change: its delegated bot rehearsals fall back to the server and later ones ask
    // the new host (DESIGN §14, Match.setHost)
    if (room.match && room.hostId !== prev) this.callMatch(room, 'setHost', room.hostId);
  }
}
