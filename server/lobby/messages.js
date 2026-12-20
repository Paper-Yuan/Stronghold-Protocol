import { aiTakeover, reconcileAiTakeover, afterReconcile } from '../aiTakeover.js';
import { ERR } from '../../shared/constants.js';
import { isDuelRoom } from '../../shared/duelxMode.js';
import { encode, sendRaw, sendSession } from '../net.js';
import { CHAT_MAX, CHAT_CD_MS, CHAT_KEEP, OK, fail, duelStateFor, matchAnswer } from './rooms.js';

/** @typedef {import('../lobby.js').Room} Room */
/** @typedef {import('./rooms.js').Seat} Seat */

export class LobbyMessages {
  /**
   * Validated client message from an identified session. A room whose match runs in a match host handles its
   * messages one at a time, in order (serial; header "Gameplay plugins"): the answer is then a Promise (server/net.js
   * replies when it settles).
   * @param {import('../net.js').Session} session
   * @param {any} msg
   * @returns {{ ok: true } | { error: string, detail?: string } | Promise<{ ok: true } | { error: string, detail?: string }>}
   */
  onMessage(session, msg) {
    // Transport handshakes/leases belong to the live socket, independently of a plugin match's IPC queue.
    // In particular, an old queued enable must never opt a replacement socket into peer delivery.
    const room = this.queuedRoom(session);
    if (!room) return this.handleMessage(session, msg);
    // a queued room.contentReady speaks for the page that sent it: the seat and its generation now — a disconnect in
    // between bumps it, and the page that comes back checks the set again (contentReady)
    const ctx = msg && msg.t === 'room.contentReady' ? { from: this.seatGen(room, session.playerId) } : null;
    return this.serial(room, () => this.handleMessage(session, msg, ctx));
  }

  /** A seat (or spectator seat) of `room` and its content generation (header "Gameplay plugins"), or null. */
  seatGen(room, playerId) {
    const seat = room.seatOf(playerId) || room.spectatorOf(playerId);
    return seat ? { seat, gen: seat.contentGen || 0 } : null;
  }

  /**
   * The room of `session` when its messages go through the room's queue: its match runs in a match host
   * (MatchProxy `hosted`), or something of the room is still pending. Null for every vanilla room.
   * @param {import('../net.js').Session} session
   */
  queuedRoom(session) {
    const room = session.roomCode ? this.rooms.get(session.roomCode) : null;
    return room && !room.disposed && (room.queue.pending > 0 || room.match?.hosted === true) ? room : null;
  }

  /**
   * Run `fn` on the room's queue (header "Gameplay plugins"): at once when nothing of the room is pending — a synchronous
   * answer stays synchronous —, else after everything before it has settled. An answer that is a Promise keeps the room's
   * queue busy until it settles.
   * @template T
   * @param {Room} room @param {() => T} fn
   * @returns {T | Promise<Awaited<T>>}
   */
  serial(room, fn) {
    const q = room.queue;
    if (q.pending === 0) {
      const r = fn();
      if (!r || typeof /** @type {any} */ (r).then !== 'function') return r;
      q.pending++;
      const done = Promise.resolve(r).finally(() => { q.pending--; });
      q.tail = done.then(() => {}, () => {});
      return /** @type {any} */ (done);
    }
    q.pending++;
    const done = q.tail.then(() => fn()).finally(() => { q.pending--; });
    q.tail = done.then(() => {}, () => {});
    return /** @type {any} */ (done);
  }

  /** An event of the room (a disconnect, a resync, an expiry) on its queue: nothing waits for it; a failure is logged. */
  queueEvent(room, fn) {
    let r;
    try { r = this.serial(room, fn); } catch (e) { this.log.error(`[lobby] ${room.code} a room event failed`, e); return; }
    if (r && typeof r.then === 'function') r.then(null, (e) => this.log.error(`[lobby] ${room.code} a room event failed`, e));
  }

  /**
   * One message (onMessage), now. `ctx`: what onMessage noted when it queued the message (a contentReady's seat
   * generation), else null.
   * @param {import('../net.js').Session} session
   * @param {any} msg
   * @param {{ from?: { seat: Seat, gen: number } | null } | null} [ctx]
   */
  handleMessage(session, msg, ctx = null) {
    switch (msg.t) {
      case 'room.create': return this.create(session, msg);
      case 'room.join': return this.join(session, msg);
      case 'room.leave': return this.leave(session);
      case 'room.ready': return this.ready(session, msg);
      case 'room.setDifficulty': return this.setDifficulty(session, msg);
      // 超限模拟 as a room setting: without this case the client's toggle is validated by the protocol and silently
      // dropped (the same trap room.setErosion documented)
      case 'room.setInfinite': return this.setInfinite(session, msg);
      // 蚀流 (the 湮灭模拟 play set): without this case the client's tier click is silently dropped — the protocol
      // validates room.setErosion and nobody handles it (header "蚀流")
      case 'room.setErosion': return this.setErosion(session, msg);
      // 湮灭专属 mod 的房间级开关 (docs/ANNIHILATION-MODS.md §2.3.3): the in-room twin of room.create.annMods. A missing case
      // would let the protocol validate it and the server drop it SILENTLY — the very trap the two comment lines above name.
      case 'room.setAnnMods': return this.setAnnMods(session, msg);
      case 'room.setAiPicksLast': return this.setAiPicksLast(session, msg);
      case 'room.setSoloUnlimited': return this.setSoloUnlimited(session, msg);
      // 房间人数 (the owner's decision 2026-10-31): without this case the protocol would validate room.setSeats and the
      // server would drop the host's click silently — the same trap room.setInfinite / room.setErosion documented.
      case 'room.setSeats': return this.setSeats(session, msg);
      case 'room.setAiTakeover': return this.setAiTakeover(session, msg);
      case 'room.aiRequest':
      case 'room.aiVote': return aiTakeover(this, session, msg);
      case 'room.addBot': return this.addBot(session);
      case 'room.removeBot': return this.removeBot(session, msg);
      case 'room.kick': return this.kick(session, msg);
      case 'room.start': return this.start(session);
      case 'room.rerollSetup': return this.rerollSetup(session, msg);
      case 'room.cancelReroll': return this.rerollSetup(session, msg, true);
      case 'room.loadout': return this.loadout(session, msg);
      case 'room.bans': return this.setBans(session, msg);
      case 'room.setDeck': return this.setDeck(session, msg);
      case 'room.ownership': return this.ownership(session, msg);
      case 'room.diy': return this.diy(session, msg);
      case 'room.chat': return this.chat(session, msg);
      case 'room.chat.history': return this.chatHistory(session, msg);
      case 'room.skins': return this.skins(session, msg);
      case 'room.card': return this.card(session, msg);
      case 'room.spectate': return this.spectate(session, msg);
      case 'room.removeSpectator': return this.removeSpectator(session, msg);
      case 'room.setPlugins': return this.setPlugins(session, msg);
      case 'plugins.preview': return this.previewPlugins(session, msg);
      case 'room.setMode': return this.setMode(session, msg);
      case 'room.contentReady': return this.contentReady(session, msg, ctx);
      case 'room.consent': return this.consent(session,msg);
      case 'room.proposeVersion': return this.proposeVersion(session, msg);
      case 'room.versionVote': return this.versionVote(session, msg);
      case 'room.cancelVersionVote': return this.cancelVersionVote(session, msg);
      // A client that missed a state-delta frame asks for a full one (shared/stateDelta.js StateReceiver; server/net.js
      // throttles it like the other resend-heavy intents). This is the same heavy resync a repeated hello runs, so it
      // draws from the same per-session budget: the match resends its full state, or the lobby its room state.
      case 'state.resync': return this.resync(session, true) ?? { ok: true };

      default:
        if (typeof msg.t === 'string' && msg.t.startsWith('g.')) return this.routeGameNow(session, msg);
        return fail(ERR.BAD_MSG, `unhandled type ${String(msg.t).slice(0, 32)}`);
    }
  }

  /**
   * room.chat (房间与局内文字聊天): one line to the whole room — players and spectators, the sender included. The line
   * loses control characters, is trimmed, clipped to CHAT_MAX and refused when nothing is left; a session may speak at
   * most once per CHAT_CD_MS. The room keeps its tail in memory (CHAT_KEEP) for `room.chat.history`.
   */
  chat(session, msg) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    const now = this.now();
    if (Number.isFinite(session.lastChatAt) && now - session.lastChatAt < CHAT_CD_MS) return fail(ERR.RATE);
    const text = String(msg.text || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, CHAT_MAX);
    if (!text) return fail(ERR.BAD_MSG, 'empty after stripping');
    session.lastChatAt = now;
    const seat = room.seatOf(session.playerId);
    const isSpectator = !seat && !!room.spectatorOf(session.playerId);
    const payload = {
      id: ++room.chatSeq,
      code: room.code,
      playerId: session.playerId,
      name: session.name,
      seat: seat ? seat.seat : -1,
      isSpectator,
      text,
      at: now,
      // `time` is the field the draggable room chat reads (ui/roomChat.js `receive`); both are the same clock reading
      time: now,
    };
    room.chatLog.push(payload);
    if (room.chatLog.length > CHAT_KEEP) room.chatLog.splice(0, room.chatLog.length - CHAT_KEEP);
    this.broadcastRoom(room, { t: 'room.chat', ...payload });
    return OK;
  }

  /**
   * room.chat.history: the room's last lines, pushed to the requester only (a page that just entered the room). The
   * request itself is answered with { ok } by the caller; `code` must be the room the session is in.
   */
  chatHistory(session, msg) {
    const room = this.roomOf(session);
    if (!room || (msg.code && msg.code !== room.code)) return fail(ERR.NOT_IN_ROOM);
    sendSession(session, { t: 'room.chat.history', code: room.code, messages: room.chatLog.slice(-CHAT_KEEP) });
    return OK;
  }

  /** Match unicast; m.result frames are also kept for the replay. */
  matchSend(room, ctx, playerId, msg, encoded = null) {
    if (msg && msg.t === 'm.result') {
      const data = encoded ?? encode(msg);
      if (data != null) ctx.results.set(playerId, data);
    }
    return this.sendToPlayer(room, playerId, msg, encoded);
  }

  /** Match broadcast; the latest m.public and a broadcast m.result are also kept for the replay. */
  matchBroadcast(room, ctx, msg, encoded = null) {
    if (msg.t === 'm.public') afterReconcile(this, room, reconcileAiTakeover(this, room));
    const data = this.broadcastRoom(room, msg, encoded);
    if (data == null) return;
    if (msg.t === 'm.public') ctx.lastPublic = data;
    else if (msg.t === 'm.result') ctx.sharedResult = data;
  }

  /**
   * Route a 'g.*' intent or a 'b.*' report (server/net.js) to the running match — on the room's queue when its match runs
   * in a match host (header "Gameplay plugins").
   */
  routeGame(session, msg) {
    const room = this.queuedRoom(session);
    return room ? this.serial(room, () => this.routeGameNow(session, msg)) : this.routeGameNow(session, msg);
  }

  /** routeGame, now. */
  routeGameNow(session, msg) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (msg.t === 'g.test') {
      if (!this.testEnabled) return fail(ERR.TEST_DISABLED);
      if (room.test !== true) return fail(ERR.TEST_FORBIDDEN);
    }
    if (!room.match) return fail(ERR.WRONG_PHASE, 'no running match');
    if (msg.t === 'g.leave') {
      this.removeMember(room, session.playerId);
      return OK;
    }
    // a spectator only watches (header): nothing else of it ever reaches the match
    if (msg.t !== 'g.watch' && !(room.test && msg.t === 'g.test') && room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    let res;
    try {
      res = room.match.handle(session.playerId, msg);
      afterReconcile(this, room, reconcileAiTakeover(this, room));
    } catch (e) {
      this.log.error(`[lobby] ${room.code} match.handle(${msg.t}) threw`, e);
      return fail(ERR.INTERNAL);
    }
    if (res && typeof res.then === 'function') {
      // a match in a match host answers later (header "Gameplay plugins"): the reply waits for it
      if (room.match?.hosted === true) {
        return Promise.resolve(res).then((r) => matchAnswer(r), (e) => {
          this.log.error(`[lobby] ${room.code} match.handle(${msg.t}) rejected`, e);
          return fail(ERR.INTERNAL);
        });
      }
      // Contract violation (handle must be synchronous): never let the rejection go unhandled.
      this.log.error(`[lobby] ${room.code} match.handle(${msg.t}) returned a Promise; it must be synchronous`);
      Promise.resolve(res).catch((e) => this.log.error(`[lobby] ${room.code} match.handle(${msg.t}) rejected`, e));
      return OK;
    }
    return matchAnswer(res);
  }

  /** Call an optional match hook without letting it throw. onLeave falls back to onDisconnect. */
  callMatch(room, method, ...args) {
    const m = room.match;
    if (!m) return undefined;
    let fn = m[method];
    if (typeof fn !== 'function' && method === 'onLeave') fn = m.onDisconnect;
    if (typeof fn !== 'function') return undefined;
    try {
      return fn.apply(m, args);
    } catch (e) {
      this.log.error(`[lobby] ${room.code} match.${method} threw`, e);
      return undefined;
    }
  }

  broadcastState(room) {
    if (room.disposed) return;
    const rec = reconcileAiTakeover(this, room);
    // A version host answers the eligibility read later. Publish once that read has cancelled what it should.
    // An in-process match returns a boolean, so this send stays synchronous.
    if (rec && typeof rec.then === 'function') {
      rec.then(() => { if (!room.disposed) this.emitRoomState(room); }, (e) => {
        this.log.error(`[lobby] ${room.code} AI handover reconcile failed`, e);
        if (!room.disposed) this.emitRoomState(room);
      });
      return;
    }
    this.emitRoomState(room);
  }

  /** room.state after AI-handover votes have been reconciled. */
  emitRoomState(room) {
    if (room.disposed) return;
    if (this.trustedRuntime) {
      const state = room.toState(this.now()), prev = room.trustedPrevious;
      const event = (name,extra={}) => this.trustedRuntime.event(name,{room:state,...extra});
      if (!prev) event('roomCreated');
      const before = new Set((prev?.seats || []).filter(Boolean).map(s => s.playerId));
      const after = new Set(state.seats.filter(Boolean).map(s => s.playerId));
      for (const id of after) if (!before.has(id)) event('playerJoined',{playerId:id});
      for (const id of before) if (!after.has(id)) event('playerLeft',{playerId:id});
      if (state.inMatch && !prev?.inMatch) event('matchStarted');
      room.trustedPrevious = state;
    }
    if (isDuelRoom(room)) {
      const base = room.toState(this.now());
      const shared = encode(base);
      for (const session of this.memberSessions(room)) {
        const state = duelStateFor(room, session, base);
        sendRaw(session.ws, state === base ? shared : encode(state));
      }
      return;
    }
    const data = encode(room.toState(this.now()));
    for (const session of this.memberSessions(room)) sendRaw(session.ws, data);
  }

  sendState(room, session) {
    const base = room.toState(this.now());
    sendSession(session, isDuelRoom(room) ? duelStateFor(room, session, base) : base);
  }
  /**
   * A public view joins the room's delivery stream. [ASSUMED] 我方 P2P 不接（PLAN §4 Phase 3）: without the peer relay
   * there is one transport, so this is the identity — the wire is exactly the state-delta transport's frame.
   * @param {object} room @param {object} msg @param {string | null} [encoded] bytes a caller already produced
   * @returns {{ msg: object, bytes: string }}
   */
  stampPublic(room, msg, encoded = null) {
    return { msg, bytes: encoded ?? encode(msg) };
  }

  /** Match broadcast: encode once, send to every connected member. @returns {string | null} the encoded frame */
  broadcastRoom(room, msg, encoded = null) {
    if (room.disposed) return null;
    let data = encoded ?? encode(msg);
    if (data == null) { this.log.error(`[lobby] ${room.code} unserializable broadcast ${msg && msg.t}`); return null; }
    const stamped = this.stampPublic(room, msg, data);
    msg = stamped.msg;
    data = stamped.bytes;
    const members = [...this.memberSessions(room)];

    // per connection: sendSession runs the state transport, which owns each socket's delta baseline (and the
    // droppable/backpressure rules) - one shared byte string in, one frame per member out
    for (const session of members) {
      sendSession(session, msg, data);
    }
    return data;
  }

  /** Match unicast. @returns {boolean} */
  sendToPlayer(room, playerId, msg, encoded = null) {
    if (room.disposed) return false;
    const seat = room.seatOf(playerId) || room.spectatorOf(playerId);
    if (!seat || seat.isBot || seat.left) return false;
    const session = this.registry.byId(playerId);
    if (!session || session.roomCode !== room.code) return false;
    // A unicast m.public joins the room's delivery stream too (its stamps order it against peer frames).
    const stamped = this.stampPublic(room, msg, encoded ?? encode(msg));
    return sendSession(session, stamped.msg, stamped.bytes);
  }
}
