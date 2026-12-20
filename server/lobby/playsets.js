import { resetAiTakeover } from '../aiTakeover.js';
import { randomInt } from 'node:crypto';
import { isSoloRoomMode, isInfiniteMode, SOLO_INFINITE, COOP_INFINITE, OVERLIMIT_DIFFICULTY } from '../../shared/infiniteMode.js';
import { DIFFICULTIES, ERR, MAX_SEATS, MAX_SPECTATORS, modeIdFor } from '../../shared/constants.js';
import { ANNIHILATION_DIFFICULTY } from '../../shared/annihilation-constants.js';
import { ZHAJING_DIFFICULTY } from '../../shared/zhajing-constants.js';
import { DUEL_MAX_DECK_FIELDS, isDuelDifficulty } from '../../shared/duel-constants.js';
import { DECK_CODES, DECK_SIZE_MAX, DECK_SIZE_MIN, validateDeck } from '../duelx/deck.js';
import { isDuelRoom } from '../../shared/duelxMode.js';
import { zjRosterIds } from '../../shared/zhajingBase.js';
import { checkLoadout, checkLoadoutOps, checkNotOwned, checkDiyPicks, charPotentialChanges, checkSkinSelection, operatorCharIds } from '../../shared/protocol.js';
import { isErrCode } from '../net.js';
import { lookup } from '../data.js';
import { Match as DefaultMatch } from '../match/Match.js';
import { annihilationRoster, abyssModeIdOf } from '../match/gamedata.js';
import { ruleOption } from '../../shared/plugins/rules.js';
import { DEFAULT_VERSION, baseRoomMode } from '../../shared/versions.js';
import { modeOfDifficulty, modeSupportsVersion } from '../../shared/modes/index.js';
import { buildMatchModeOpts, composeRoomData, assertRoomLock } from '../modes/index.js';
import { isPlaySetDifficulty, DEFAULT_DIFFICULTY, OK, fail, matchAnswer, normalizeAnnMods, freezeLoadout, freezeOps, opsCharIds, freezeDiy } from './rooms.js';

/** @typedef {import('../lobby.js').Room} Room */
/** @typedef {import('./rooms.js').Seat} Seat */

export class LobbyPlaysets {
  // ---------------------------------------------------------------------------------------------------
  // room.* handlers
  // ---------------------------------------------------------------------------------------------------

  // Official version directories contain no play-set rows. Use the manifest pin.
  playSetIn(v, difficulty) {
    const mode = modeOfDifficulty(difficulty);
    return !!mode && modeSupportsVersion(mode.id, v);
  }

  playSetVersion(version, difficulty) {
    if (!isPlaySetDifficulty(difficulty)) return null;
    return this.playSetIn(version, difficulty) ? version : DEFAULT_VERSION;
  }

  create(session, { mode, difficulty: asked, test, version: askedVersion, soloUnlimited, erosion: askedErosion, annMods, modeId: askedMode, plugins } = {}) {
    // A test room exists only when the process switch allowed it. The check runs before the room is built.
    if (test === true && this.testEnabled !== true) return fail(ERR.TEST_DISABLED);
    // the official version (header "Official versions"): left out, the server's default. A play set pins it BEFORE that
    // lookup, so neither the ask nor the lobby default can move it (playSetVersion above).
    if (isInfiniteMode(mode)) {
      try { assertRoomLock({ mode, difficulty: asked }, 'setInfinite'); }
      catch { return fail(ERR.BAD_TARGET, 'play-set mode is locked'); }
    }
    const askedDiff = DIFFICULTIES.includes(asked) || isPlaySetDifficulty(asked) ? asked : DEFAULT_DIFFICULTY;
    const version = this.playSetVersion(askedVersion ?? this.defaultVersion(), askedDiff) ?? askedVersion ?? this.defaultVersion();
    if (!this.versionEnabled(version)) return fail(ERR.VERSION_UNKNOWN);
    if (!this.offered(version, mode).length) return fail(ERR.VERSION_UNSUPPORTED, `${version} has no ${mode} rooms`);
    if (!this.versionAvailable(version)) return fail(ERR.VERSION_UNSUPPORTED, 'the data of this version is not available');
    // left out: the default (header); the protocol refuses any other value that is not a difficulty; one the version
    // lacks is lowered (终极 → 绝境)
    // 湮灭模拟 is a play set, not one of the official four (ANNIHILATION_DIFFICULTY): it is taken as asked, never lowered
    // to an official tier. Any other value is a difficulty — the protocol refuses anything else — and one the version
    // lacks is lowered (终极 → 绝境)
    const difficulty = this.fallbackDifficulty(version, mode, DIFFICULTIES.includes(asked) || isPlaySetDifficulty(asked) ? asked : DEFAULT_DIFFICULTY);
    const cur = this.roomOf(session);
    if (cur && cur.match) return fail(ERR.ROOM_STARTED, 'leave your running match first');
    if (this.rooms.size >= this.opts.maxRooms) return fail(ERR.INTERNAL, 'too many rooms');
    const key = session.limitKey || null;
    // The room being left disappears with this create when the creator is its only human (a spectator is none).
    const leaving = !!cur && cur.activeHumans().length === 1 && !cur.spectatorOf(session.playerId);
    if (key && this.opts.maxRoomsPerAddr > 0) {
      if (this.countRooms((r) => r.ownerKey === key) - (leaving && cur.ownerKey === key ? 1 : 0) >= this.opts.maxRoomsPerAddr) {
        this.limitWarn(`room limit (${this.opts.maxRoomsPerAddr}) reached for ${session.addr}`);
        return fail(ERR.RATE, 'too many rooms from your network');
      }
    }
    // A fixed key (--room-code) can only belong to one room. This player's own room may hold it and can be left
    // below (then the key is free again); any other room — or a room this session only watches as a spectator —
    // keeps it, and the create is refused before anything is removed.
    const fixed = this.opts.roomCode || null;
    const fixedIsMine = !!fixed && !!cur && this.rooms.get(fixed) === cur;
    if (fixed) {
      const taken = this.rooms.get(fixed);
      const mine = cur && cur.seatOf(session.playerId);
      const onlyMe = mine && cur.activeHumans().length === 1;
      if (taken && !(taken === cur && onlyMe)) {
        return fail(ERR.ROOM_CODE_TAKEN, 'the fixed alliance key is in use');
      }
    }
    // Treat this sole-human room as yielding its key, but keep membership until all content/version checks pass.
    const code = this.genCode(fixedIsMine ? cur : null);
    if (!code) return fixed ? fail(ERR.ROOM_CODE_TAKEN, 'the fixed alliance key is in use')
      : fail(ERR.INTERNAL, 'no room code available');
    // Resolved before the creator leaves the old room (a refusal keeps them there), so a set that room alone holds counts
    // as freed (limits.maxSets), as when the room went first before M1.
    const resolved = this.resolveInitialContent(plugins, version, leaving ? cur.content : null);
    if ('error' in resolved) return resolved;
    const initial = resolved.content;
    if (cur) this.removeMember(cur, session.playerId);
    // 蚀流 (the 湮灭模拟 play set, header "蚀流"): the tier this create asked for, defaulting to 1 — never refused for
    // being absent. The Room drops a value outside 1..EROSION_MAX to 1, and a create of another difficulty passes 1, so a
    // stray erosion cannot change a normal room.
    const room = this.newRoom(code, mode, difficulty, this.now(), version, difficulty === ANNIHILATION_DIFFICULTY ? askedErosion : 1);
    room.maxSpectators = this.opts.maxSpectators ?? MAX_SPECTATORS;
    // 湮灭专属 mod 的房间级开关 (docs/ANNIHILATION-MODS.md §2.3.3): only an ANNIHILATION create reads the key — like `erosion`
    // above, any other difficulty IGNORES it (a normal create stays the message it was, and its room.state grows no key).
    if (difficulty === ANNIHILATION_DIFFICULTY && annMods !== undefined) {
      const normalized = normalizeAnnMods(annMods);
      if (normalized) room.annMods = normalized;
    }
    // a laddered version (规程's solo): the asked official mode, else the first of the difficulty (标准 → 规程等级1); the
    // room's difficulty follows the mode (极速模拟's FAST counts as 标准). Dormant while no laddered version is registered.
    // 我方玩法（炸惊 / 湮灭 / 决斗）不是官方阶梯的一档：它们的 modeId 由 difficulty 定（mode_*_zhajing /
    // mode_*_annihilation / mode_*_duel），不走这条 ladder 分支 —— 否则规程单人玩法房会被降到「规程等级1」（task-15）。
    const playSet = isPlaySetDifficulty(difficulty);
    if (this.laddered(version, mode) && !playSet) {
      room.modeId = this.ladderMode(version, mode, difficulty, askedMode ?? null);
      const m = this.versionModes(version, mode).find((x) => x.id === room.modeId);
      if (m) room.difficulty = DIFFICULTIES.includes(m.difficulty) ? m.difficulty : 'FUNNY';
    }
    // 决斗模拟：`isPlaySetDifficulty` 把它算作玩法集（playSet 为真），上面那条 ladder 分支的门是 `!playSet` —— 所以
    // 它本来就不会替这里填 modeId；而它的两条 config.modes 行活在合并池里（data/duelx/config.json），任何官方版本
    // 目录都查不到。这里补上 modeIdFor 的答案，room.state 因此带着 `mode_single_duel` / `mode_multi_duel` ——
    // 客户端（shared/duelxMode.js isDuelRoom）与 startMatch 的 opts.modeId 读的都是它，两处不漂。官方房不受影响。
    if (isDuelDifficulty(difficulty)) room.modeId = modeIdFor(mode, difficulty);
    room.test = test === true;
    // 「不限时」 only on a solo room of a version whose solo is timed (header). Anywhere else the key is ignored, so a
    // stray true cannot change a default or co-op create.
    if (mode === 'solo' && soloUnlimited === true && this.versionSoloTimed(version)) room.soloUnlimited = true;
    room.content = initial;
    if (initial !== this.baseContent(version)) this.holdContent(initial);
    room.ownerKey = key;
    room.seats[0] = this.humanSeat(0, session, room);
    room.hostId = session.playerId;
    this.rooms.set(code, room);
    session.roomCode = code;
    session.notice = null;
    session.pendingResult = null;
    this.log.info(`[lobby] ${code} created (${mode}/${difficulty}${version !== DEFAULT_VERSION ? `, ${version}` : ''}${room.test ? ', test' : ''}) by ${session.name}`);
    if (plugins !== undefined && initial?.plugins?.length) {
      this.log.info(`[lobby] ${code} plugins: ${initial.plugins.map((p) => `${p.id}@${p.version}`).join(', ')}${room.modded ? ` (content ${initial.cs.slice(0, 8)})` : ''}`);
    }
    this.broadcastState(room);
    return OK;
  }

  setDeck(session, { fields, deck } = {}) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (!isDuelRoom(room)) return fail(ERR.BAD_TARGET, 'deck is only a DUEL option');
    const verdict = validateDeck(deck, fields, this.dataFor(room));
    if (!verdict.ok) return fail(ERR.BAD_TARGET, `${verdict.code}: ${verdict.detail}`);

    const seat = room.seatOf(session.playerId);
    session.deck = Object.freeze([...deck]);
    session.deckFields = Object.freeze([...fields]);
    seat.deck = session.deck;
    seat.deckFields = session.deckFields;
    this.broadcastState(room);
    return OK;
  }

  setDifficulty(session, { difficulty }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    // 炸惊模拟 (play set, shared/zhajing-constants.js): the difficulty is fixed at room.create — its card pool, 惊变 roster
    // and bond overrides all key off it, so it can never be flipped to an official difficulty (and back) inside the room.
    // Owner 2026-10-28: 「难度也锁定，因为卡池做了改动」. 决斗模拟 (DUEL) is the same: its difficulty picks the merged pool.
    // ANNIHILATION keeps its own rules untouched.
    try { assertRoomLock(room, 'setDifficulty'); }
    catch { return fail(ERR.BAD_TARGET, 'the difficulty of a play-set room is locked'); }
    // the room's version offers it (header "Official versions": 第二期上半 / 第一期 have no 终极)
    if (!this.offered(room.version, room.mode).includes(difficulty)) return fail(ERR.BAD_TARGET, 'not a mode of this version');
    this.dropReplay(room, session.playerId);
    // a laddered room (规程's solo) moves to the first official mode of that difficulty
    const modeId = this.laddered(room.version, room.mode) ? this.ladderMode(room.version, room.mode, difficulty, null) : null;
    // a plugin mode chosen (header "Gameplay plugins") carries its own difficulty: picking one leaves it
    if (room.difficulty !== difficulty || room.content?.modeId || room.modeId !== modeId) {
      room.difficulty = difficulty;
      // 业主 2026-10-28: the version is pinned by the PLAY SET, not by the lobby default. Entering / leaving one re-pins it
      // (an annihilation room always plays a version that carries the play set), so the pair (difficulty, version) can never
      // drift: the room's current version carries it ⇒ stay; else the default version (which always does).
      const pin = this.playSetVersion(room.version, difficulty);
      if (pin || room.versionLocked !== (pin !== null)) {
        room.versionLocked = pin !== null;
        if (pin) room.version = pin;
      }
      room.modeId = modeId;
      if (room.content?.modeId) { const rest = { ...room.content }; delete rest.modeId; room.content = Object.freeze(rest); }
      for (const s of room.seats) if (s && !s.isBot && s.playerId !== room.hostId) s.ready = false;
      this.broadcastState(room);
    }
    return OK;
  }

  /**
   * 超限模拟 as a room setting (room.setInfinite; the owner's decision of 2026-10-28): the host turns the room's party
   * kind into its infinite mode, or back, from the room's own 选择模拟协议 dialog. Host-only, before the match. A room
   * MODE and never a difficulty: `room.difficulty` is untouched (an infinite room runs its party's 终极 mode — modeIdFor
   * keys off the party through baseRoomMode), and the version keeps offering what it offered (server/versions.js
   * baseRoomMode maps `*_infinite` back to its party). Like a difficulty change it un-readies the other humans.
   * @param {import('../net.js').Session} session @param {{ on: boolean }} msg
   */
  setInfinite(session, { on }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (room.versionVote) return fail(ERR.VERSION_VOTE);
    try { assertRoomLock(room, 'setInfinite'); }
    catch { return fail(ERR.BAD_TARGET, 'play-set mode is locked'); }
    // a gameplay-plugin room carries its own modes: 超限 is a room mode of the official set, so it stays out of one
    if (room.content?.modeId) return fail(ERR.BAD_TARGET, 'the room plays a plugin mode');
    const solo = isSoloRoomMode(room.mode);
    const next = on ? (solo ? SOLO_INFINITE : COOP_INFINITE) : (solo ? 'solo' : 'coop');
    if (room.mode === next) return OK;
    // 超限 rooms keep every seat a normal room of their party has (a solo stays 1; a co-op keeps its AI teammates)
    this.dropReplay(room, session.playerId);
    room.mode = next;
    for (const s of room.seats) if (s && !s.isBot && s.playerId !== room.hostId) s.ready = false;
    this.broadcastState(room);
    return OK;
  }

  /**
   * 蚀流 (erosion, the 湮灭模拟 play set; header "蚀流"): host-only, before the match, like room.setDifficulty. The level is
   * a tier 1..EROSION_MAX the match reads as its difficulty's erosion (Match opts.erosion → GameData). A room whose
   * difficulty is not `ANNIHILATION` refuses it — the tier means nothing there and a room state must not grow a key its
   * mode ignores. Like a difficulty change it un-readies the other humans and drops the host's result replay.
   */
  setErosion(session, { level }) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (room.difficulty !== ANNIHILATION_DIFFICULTY) return fail(ERR.BAD_MSG, 'erosion is an annihilation option');
    this.dropReplay(room, session.playerId);
    if (room.erosion !== level) {
      room.erosion = level;
      for (const s of room.seats) if (s && !s.isBot && s.playerId !== room.hostId) s.ready = false;
      this.broadcastState(room);
    }
    return OK;
  }

  /**
   * 湮灭专属 mod 的房间级开关 (docs/ANNIHILATION-MODS.md §2.3.3): host-only, before the match, the in-room twin of
   * `room.create.annMods` — same rights and shape as room.setErosion just above.
   * The payload is the room's WHOLE selection (`{ shopBias?: boolean, …, kazdelShip?: boolean }`); the room keeps the
   * booleans it was sent (显式 `false` 就是「关掉一条缺省开的 mod」，见 `ANN_MOD_DEFAULT_ON`），`room.state.annMods` 回显的
   * 是其中 `true` 的那些键。`{}` = 房间没动过设置（于是 rhodesShip / kazdelShip 按缺省开）。`comms` is normalised to
   * `commsPriority`. A room whose difficulty is not `ANNIHILATION` refuses it with BAD_TARGET — the switches mean nothing
   * there, and its room.state must not grow a key its mode ignores (the same reason setErosion uses BAD_MSG for a
   * non-annihilation room: an unknown/ meaningless option).
   * Like a difficulty change it un-readies the other humans and drops the host's result replay, and it takes effect from the
   * NEXT match (the match snapshots `annMods` at construction).
   * @param {import('../net.js').Session} session
   * @param {{ annMods?: Record<string, boolean> }} msg
   */
  setAnnMods(session, { annMods } = {}) {
    const room = this.roomOf(session);
    if (!room) return fail(ERR.NOT_IN_ROOM);
    if (room.spectatorOf(session.playerId)) return fail(ERR.SPECTATOR);
    if (room.hostId !== session.playerId) return fail(ERR.NOT_HOST);
    if (room.match) return fail(ERR.ROOM_STARTED);
    if (room.difficulty !== ANNIHILATION_DIFFICULTY) return fail(ERR.BAD_TARGET, 'annMods are an annihilation option');
    const next = normalizeAnnMods(annMods);
    if (!next) return fail(ERR.BAD_MSG, 'bad annMods');
    this.dropReplay(room, session.playerId);
    if (JSON.stringify(room.annMods || {}) !== JSON.stringify(next)) {
      room.annMods = next;
      for (const s of room.seats) if (s && !s.isBot && s.playerId !== room.hostId) s.ready = false;
      this.broadcastState(room);
    }
    return OK;
  }

  /**
   * Can this version run an 超限 room of that party? It needs a same-party
   * official 绝境 mode (the run plays it) and the two 词条 tables. The default version always does; another only when its
   * data loaded with both. A missing / unloaded version answers false (it cannot be offered anyway).
   * @param {string} v @param {'solo' | 'coop'} party @returns {boolean}
   */
  overlimitIn(v, _party) {
    if (v === DEFAULT_VERSION) return true;
    let data;
    try { data = this.versions?.data ? this.versions.data(v) : null; } catch { data = null; }
    if (!data) return false;
    if (!data.relicsOverlimit || !data.relicsOverlimitNegative) return false;
    // 不要求同队型绝境：第一期 / 第二期上半没有绝境也照开超限（对局跑 fallbackDifficulty 降到的难度，业主 2026-11-02
    // 口径；infiniteModeId 在那里退回 modeIdFor 的惯常答案）—— 与改前一致，integration 2026-12-06 复核指出过。
    return true;
  }

  /**
   * The official mode an 超限 room plays. Normally `modeIdFor` of the party
   * and difficulty (`mode_single_abyss` / `mode_multi_abyss`) — the answer every covenant version gives, byte for byte as
   * before. 规程 has no `mode_single_abyss`: there the run plays the version's own same-party 绝境 (abyssModeIdOf:
   * `mode_single_15`, the lowest 等级 with difficulty ABYSS). Only a version whose config lacks the usual id takes the
   * derived one; nothing changes for a version that has it.
   * @param {string} v @param {string} mode @param {string} difficulty
   */
  infiniteModeId(v, mode, difficulty) {
    const usual = modeIdFor(mode, difficulty);
    // the default version (盟约四期) has both ids: the usual answer, untouched
    if (v === DEFAULT_VERSION) return usual;
    const modes = this.versions?.data ? this.versions.data(v)?.config?.modes : null;
    if (modes && !modes[usual]) {
      const derived = abyssModeIdOf(modes, baseRoomMode(mode) === 'solo');
      if (derived) return derived;
    }
    return usual;
  }

  /**
   * room.loadout (DESIGN §16): check the operator loadout — and its per-operator 潜能 / 练度 `ops` (0.2.2) — against the
   * game data, store both on the session and the seat, and — while a match runs — hand them to the match (accepted only
   * during INFO_CHECK, see the header). Either part refused: nothing is stored.
   */
  loadout(session, { entries, ops, mode }) {
    const room = this.roomOf(session);
    // checked against the room's own data: a room with gameplay plugins knows its plugins' operators (header "Gameplay plugins")
    const data = this.dataFor(room);
    // 炸惊模拟 · 卡池调整: `mode: 'zhajing'` writes the play set's OWN loadout profile (its roster records are
    // `visible:false`, so it is checked against shared/zhajingBase.js zjRosterIds instead of the official visible list).
    // The two profiles are stored side by side (session/seat `.zjLoadout` vs `.loadout`) and never overwrite each other;
    // a 'zhajing' write to any other room is refused, so an official or 湮灭 match can never pick it up. `ops`
    // (潜能/练度) is an official-ownership setting and does not apply to the play set's roster — it is ignored here.
    const zj = mode === 'zhajing';
    // 湮灭模拟 · 卡池调整: `mode: 'annihilation'` writes the THIRD profile (`.annLoadout`), the twin of the 炸惊 branch
    // below. Annihilation plays the OFFICIAL roster (its ids are the visible ones), so the check runs against that roster
    // rather than the 炸惊 one; a write to any other room is refused, so an official or 炸惊 match never carries it.
    // 这个名册与 `GameData.visibleChess` 是**同一份口径**（`annihilationRoster`）：房间关掉一条内容 mod，它带进来的干员
    // 立刻不在名册里，写入的调配也就被拒 —— 房间改开关 → 重广播 room.state → 客户端重算，这条链就通了。
    if (mode === 'annihilation') {
      if (!room || room.difficulty !== ANNIHILATION_DIFFICULTY) return fail(ERR.BAD_TARGET, 'not an ANNIHILATION room');
      const annRoster = new Set(annihilationRoster(data.chess || {}, data.bonds || {}, room.annMods));
      const resAnn = checkLoadout(entries, (id) => lookup('chess', id, data), { roster: annRoster });
      if (!resAnn || resAnn.error) return fail(resAnn && isErrCode(resAnn.error) ? resAnn.error : ERR.BAD_MSG, resAnn && resAnn.detail);
      const annLoadout = freezeLoadout(resAnn.loadout);
      const annCs = this.settingsCs(room, session.playerId);
      session.annLoadout = annLoadout;
      session.annLoadoutCs = annCs;
      const annSeat = room.seatOf(session.playerId);
      if (annSeat) { annSeat.annLoadout = annLoadout; annSeat.annLoadoutCs = annCs; }
      this.broadcastState(room);
      if (!room.match || !annSeat || typeof room.match.setLoadout !== 'function') return OK; // stored for the next match
      let ra;
      try { ra = room.match.setLoadout(session.playerId, annLoadout, null, 'annihilation'); } catch (e) {
        this.log.error(`[lobby] ${room.code} match.setLoadout(annihilation) threw`, e);
        return fail(ERR.INTERNAL);
      }
      if (ra && typeof ra.then === 'function') return Promise.resolve(ra).then(matchAnswer, () => fail(ERR.INTERNAL));
      const ansA = matchAnswer(ra);
      // a match past INFO_CHECK refuses (its loadout is locked) — the profile is still stored for the next one
      return ansA && ansA.error === ERR.WRONG_PHASE ? OK : ansA;
    }
    if (zj) {
      if (!room || room.difficulty !== ZHAJING_DIFFICULTY) return fail(ERR.BAD_TARGET, 'not a ZHAJING room');
      const resZj = checkLoadout(entries, (id) => lookup('chess', id, data), { roster: zjRosterIds(data.chess) });
      if (!resZj || resZj.error) return fail(resZj && isErrCode(resZj.error) ? resZj.error : ERR.BAD_MSG, resZj && resZj.detail);
      const zjLoadout = freezeLoadout(resZj.loadout);
      const zjCs = this.settingsCs(room, session.playerId);
      session.zjLoadout = zjLoadout;
      session.zjLoadoutCs = zjCs;
      const zjSeat = room.seatOf(session.playerId);
      if (zjSeat) { zjSeat.zjLoadout = zjLoadout; zjSeat.zjLoadoutCs = zjCs; }
      this.broadcastState(room);
      if (!room.match || !zjSeat || typeof room.match.setLoadout !== 'function') return OK; // stored for the next match
      let rz;
      try { rz = room.match.setLoadout(session.playerId, zjLoadout, null, 'zhajing'); } catch (e) {
        this.log.error(`[lobby] ${room.code} match.setLoadout(zhajing) threw`, e);
        return fail(ERR.INTERNAL);
      }
      if (rz && typeof rz.then === 'function') return Promise.resolve(rz).then(matchAnswer, () => fail(ERR.INTERNAL));
      const ans = matchAnswer(rz);
      // a match past INFO_CHECK refuses (its loadout is locked) — the profile is still stored for the next one
      return ans && ans.error === ERR.WRONG_PHASE ? OK : ans;
    }
    const res = checkLoadout(entries, (id) => lookup('chess', id, data));
    if (!res || res.error) return fail(res && isErrCode(res.error) ? res.error : ERR.BAD_MSG, res && res.detail);
    const ids = opsCharIds(data);
    const resOps = checkLoadoutOps(ops, (id) => ids.has(id), (id) => charPotentialChanges(data, id));
    if (!resOps || resOps.error) return fail(resOps && isErrCode(resOps.error) ? resOps.error : ERR.BAD_MSG, resOps && resOps.detail);
    const loadout = freezeLoadout(res.loadout);
    const opsSet = freezeOps(resOps.ops);
    const cs = this.settingsCs(room, session.playerId);
    session.loadout = loadout;
    session.ops = opsSet;
    session.loadoutCs = cs;
    if (!room) return OK;
    const seat = room.seatOf(session.playerId);
    if (seat) { seat.loadout = loadout; seat.ops = opsSet; seat.loadoutCs = cs; }
    if (!room.match || !seat) return OK; // a spectator's loadout stays on its session, never reaching the match
    if (typeof room.match.setLoadout !== 'function') return fail(ERR.ROOM_STARTED, 'stored for the next match');
    let r;
    try {
      // Preserve named defaults for prep merging: normalisation drops them, but they mean reset this operator.
      r = ruleOption(room.content?.rules, 'prepLoadout') === 'prep'
        ? room.match.setLoadout(session.playerId, entries, ops)
        : room.match.setLoadout(session.playerId, loadout, opsSet);
    } catch (e) {
      this.log.error(`[lobby] ${room.code} match.setLoadout threw`, e);
      return fail(ERR.INTERNAL);
    }
    // a match in a match host answers later (header "Gameplay plugins")
    if (r && typeof r.then === 'function') return Promise.resolve(r).then(matchAnswer, () => fail(ERR.INTERNAL));
    return matchAnswer(r);
  }

  /**
   * room.ownership (0.2.0 补位): keep the droppable chess of the not-owned list, store it on the session and the seat
   * (see the header). A running match never takes it: it keeps the list its seat had at its start.
   */
  ownership(session, { notOwned }) {
    const room = this.roomOf(session);
    const data = this.dataFor(room);
    const res = checkNotOwned(notOwned, (id) => lookup('chess', id, data));
    if (!res || res.error) return fail(ERR.BAD_MSG, res && res.detail);
    const list = Object.freeze(res.notOwned.slice());
    const cs = this.settingsCs(room, session.playerId);
    session.notOwned = list;
    session.notOwnedCs = cs;
    if (!room) return OK;
    const seat = room.seatOf(session.playerId);
    if (seat) { seat.notOwned = list; seat.notOwnedCs = cs; }
    if (room.match && seat) return fail(ERR.ROOM_STARTED, 'stored for the next match');
    return OK;
  }

  /**
   * room.diy (0.2.0 自选编队): keep the legal picks (checkDiyPicks against the data and KITTED_CHARS — the room's own in a
   * room with gameplay plugins), store them on the session and the seat (see the header). A running match never takes
   * them: it keeps the picks its seat had at its start.
   */
  diy(session, { picks }) {
    const room = this.roomOf(session);
    const res = checkDiyPicks(picks, { data: this.dataFor(room), kitted: this.kittedFor(room) });
    if (!res || !('ok' in res)) return fail(ERR.BAD_MSG, res && res.detail);
    const kept = freezeDiy(res.picks);
    const cs = this.settingsCs(room, session.playerId);
    session.diy = kept;
    session.diyCs = cs;
    if (!room) return OK;
    const seat = room.seatOf(session.playerId);
    if (seat) { seat.diy = kept; seat.diyCs = cs; }
    if (room.match && seat) return fail(ERR.ROOM_STARTED, 'stored for the next match');
    return OK;
  }

  /**
   * The game data of a room's content (header "Gameplay plugins", "Official versions"): its content set's, else its
   * version's — outside a room, the server's default version's —, else the server's. Another version's data that cannot
   * be read is logged and nothing (every check then refuses), never 第二期下半's.
   * @param {Room | null} room
   */
  dataFor(room) {
    return composeRoomData(room, this.baseDataFor(room));
  }

  baseDataFor(room) {
    if (room?.modded) {
      try {
        const d = this.plugins?.dataOf?.(room.content.cs);
        if (d) return d;
      } catch (e) { this.log.error(`[lobby] ${room.code} content data failed`, e); }
    }
    const v = room ? room.version : this.defaultVersion();
    if (v !== DEFAULT_VERSION) {
      try {
        const d = this.versions?.data(v);
        if (d) return d;
        this.warnOnce(`[lobby] the data of ${v} is not available`);
      } catch (e) { this.log.error(`[lobby] ${room?.code ?? '----'} the data of ${v} failed`, e); }
      return Object.freeze({});
    }
    return this.safeData();
  }

  /**
   * A human seat's stored settings for a match of `room` (header "Gameplay plugins", the design study's §6.9): kept as
   * they are when they were checked for the room's content; filtered to its data otherwise — an id it does not know is
   * dropped, the rest kept (never the whole setting refused). A loadout or 干员持有 list checked for another data set also
   * loses every chess id whose operator (charId) differs between the two (header "Official versions": chess ids are
   * reused across versions); in a room of another version than 第二期下半, one whose data is unknown (an unverified
   * stamp) is dropped whole.
   * @param {Room} room @param {Seat} s @param {Readonly<Record<string, any>>} data
   */
  seatSettings(room, s, data) {
    const cs = this.csOf(room);
    const vanillaCs = this.vanilla?.cs ?? null;
    const other = (checked) => !!cs && (checked ?? vanillaCs) !== cs;
    const versioned = room.version !== DEFAULT_VERSION;
    let loadout = s.loadout || null;
    let ops = s.ops || null;
    let notOwned = s.notOwned || null;
    let diy = s.diy || null;
    // 炸惊模拟 · 卡池调整: the play set's OWN loadout profile, filtered against its roster (zjRosterIds — those records are
    // `visible:false`, so the official check would drop every entry). A profile stored while the room was something else,
    // or a room that is not ZHAJING at all, leaves it OFF the seat entirely: it can never reach an official match.
    let zjLoadout = null;
    if (room.difficulty === ZHAJING_DIFFICULTY && s.zjLoadout) {
      const chessRec = (id) => lookup('chess', id, data);
      const roster = zjRosterIds(data.chess);
      const keep = {};
      for (const [id, e] of Object.entries(s.zjLoadout)) {
        const r = checkLoadout({ [id]: { skill: e.skill, ...(e.module != null ? { module: e.module } : {}) } }, chessRec, { roster });
        if (r && !r.error && r.loadout[id]) keep[id] = r.loadout[id];
      }
      zjLoadout = freezeLoadout(keep);
    }
    // 湮灭模拟 · 卡池调整: the seat's annihilation profile, filtered against the room's own OFFICIAL roster (annihilation
    // plays the visible operators). A profile stored while the room was something else, or a room that is not
    // ANNIHILATION at all, leaves it OFF the seat entirely: it can never reach an official or 炸惊 match.
    let annLoadout = null;
    if (room.difficulty === ANNIHILATION_DIFFICULTY && s.annLoadout) {
      const chessRec = (id) => lookup('chess', id, data);
      const roster = new Set(Object.entries(data.chess || {}).filter(([, c]) => c && !c.isGolden && !c.isDiy && !c.isHidden
        && c.grantOnly !== true && Number.isInteger(c.tier) && c.visible === true && c.zhajing !== true).map(([id]) => id));
      const keep = {};
      for (const [id, e] of Object.entries(s.annLoadout)) {
        const r = checkLoadout({ [id]: { skill: e.skill, ...(e.module != null ? { module: e.module } : {}) } }, chessRec, { roster });
        if (r && !r.error && r.loadout[id]) keep[id] = r.loadout[id];
      }
      annLoadout = freezeLoadout(keep);
    }
    const chess = (id) => lookup('chess', id, data);
    /** the chess ids of `from` whose operator is the room data's too (null `from`: every id) */
    const sameOperator = (from, id) => !from || (lookup('chess', id, from)?.charId ?? null) === (chess(id)?.charId ?? undefined);
    if (loadout && other(s.loadoutCs)) {
      const from = this.dataOfCs(s.loadoutCs ?? vanillaCs);
      const keep = {};
      if (from || !versioned) {
        for (const [id, e] of Object.entries(loadout)) {
          if (!sameOperator(from, id)) continue;
          const r = checkLoadout({ [id]: { skill: e.skill, ...(e.module != null ? { module: e.module } : {}) } }, chess);
          if (r && !r.error && r.loadout[id]) keep[id] = r.loadout[id];
        }
      }
      loadout = freezeLoadout(keep);
      const ids = opsCharIds(data);
      const changes = (x) => charPotentialChanges(data, x);
      const keepOps = {};
      for (const [id, e] of Object.entries(ops || {})) {
        // a 潜能 that changes nothing on this content's operator (a plugin's char_x_ without a curve) is dropped, its 练度
        // kept — as the page's sanitizeOps does (public/js/ui/loadoutModel.js)
        const one = changes(id) === false ? { cultivate: e.cultivate } : { potential: e.potential, cultivate: e.cultivate };
        const r = checkLoadoutOps({ [id]: one }, (x) => ids.has(x), changes);
        if (r && !r.error && r.ops[id]) keepOps[id] = r.ops[id];
      }
      ops = freezeOps(keepOps);
    }
    if (notOwned && other(s.notOwnedCs)) {
      const from = this.dataOfCs(s.notOwnedCs ?? vanillaCs);
      const r = from || !versioned ? checkNotOwned(notOwned.filter((id) => sameOperator(from, id)), chess) : null;
      notOwned = r && !r.error ? Object.freeze(r.notOwned.slice()) : null;
    }
    if (diy && other(s.diyCs)) {
      const r = checkDiyPicks({ ...diy }, { data, kitted: this.kittedFor(room) });
      diy = r && 'ok' in r ? freezeDiy(r.picks) : null;
    }
    // 干员皮肤 (docs/SKINS.md): the skinId lives in a cosmetic overlay, not the content set, but the KEY is an operator
    // of this room. A charId the content does not have is dropped; a map that is no longer a plain charId→skinId
    // selection is left off the seat rather than handed to the match.
    let skins = null;
    if (s.skins && typeof s.skins === 'object') {
      const ids = operatorCharIds(data);
      const res = checkSkinSelection(s.skins, (id) => ids.has(id));
      if (res.ok) skins = Object.freeze({ ...res.skins });
    }
    // 决斗模拟 M1a · 卡组: the seat's own deck (an ordered list of pool ids, index 0 = 牌库顶) and the fields it
    // declares (1..17 — 大盟约数量不限) — handed to the match only in a duel room. room.setDeck validates on submission
    // and initDeck revalidates against the match pool before accepting the ordered list.
    // What the lobby DOES own is the COPY's bound (M1a 审查, 未验证 2): `[...s.deck]` would otherwise copy an array of any
    // length. A list past L1's ceiling is REFUSED, never truncated — a truncated
    // deck is a deck the player never built — so it stays off the seat (the match then auto-builds, exactly as it does for
    // an illegal deck) and the refusal is logged with the L1 code instead of vanishing.
    const handed = isDuelRoom(room) && Array.isArray(s.deck) ? s.deck : null;
    const tooLong = !!handed && handed.length > DECK_SIZE_MAX;
    if (tooLong) {
      this.log.warn(`[lobby] ${room.code} ${s.name}: a deck of ${handed.length} cards is refused (${DECK_CODES.SIZE}: L1 is ${DECK_SIZE_MIN}–${DECK_SIZE_MAX}) — this seat's deck is auto-built`);
    }
    return {
      loadout, ops, notOwned, diy, skins, zjLoadout, annLoadout,
      bans: room.difficulty === ZHAJING_DIFFICULTY ? (s.bans || null) : null,
      deck: handed && !tooLong ? Object.freeze([...handed]) : null,
      deckFields: isDuelRoom(room) && !tooLong && Array.isArray(s.deckFields) ? Object.freeze(s.deckFields.filter((x) => typeof x === 'string').slice(0, DUEL_MAX_DECK_FIELDS)) : null,
    };
  }

  // ---------------------------------------------------------------------------------------------------
  // Match wiring
  // ---------------------------------------------------------------------------------------------------

  /** @param {Room} room @param {string | null} [key] per-network limit key of the starter */
  startMatch(room, key = null) {
    if (room.test && !this.testEnabled) return fail(ERR.TEST_DISABLED);
    // another official version's match runs in that version's match host — never here, where every module singleton
    // holds 第二期下半's data (header "Official versions"); a test that gave its own MatchClass runs it in place
    const versioned = room.version !== DEFAULT_VERSION;
    if (versioned && !(room.modded ? this.hosts : this.versionHosts) && this.MatchClass === DefaultMatch) {
      this.log.error(`[lobby] ${room.code} has no match host for ${room.version}`);
      return fail(ERR.INTERNAL, 'no match host for this version');
    }
    // (room.start refuses during a vote; a start from elsewhere voids it)
    if (room.versionVote) this.voidVersionVote(room, 'members');
    const host = room.seatOf(room.hostId);
    if (host) host.ready = true;
    // the room's data: its content set's in a room with gameplay plugins (header "Gameplay plugins")
    const modeOpts = buildMatchModeOpts(room, this.baseDataFor(room));
    const { data } = modeOpts;
    const seats = room.seats.filter(Boolean).map((s) => {
      // a setting checked for another content is filtered to this room's data (header "Gameplay plugins")
      const own = s.isBot ? null : this.seatSettings(room, s, data);
      return {
        seat: s.seat, playerId: s.playerId, name: s.name, isBot: s.isBot, connected: s.connected,
        // DESIGN §16: the human's checked operator loadout and (0.2.2) per-operator 潜能 / 练度 (bots fight with the defaults)
        loadout: own ? own.loadout : null,
        // 炸惊模拟 · 卡池调整: the play set's own skill / module profile (null in every other room, bots included)
        zjLoadout: own ? own.zjLoadout : null,
        // 湮灭模拟 · 卡池调整: the annihilation profile (null in every other room, bots included)
        annLoadout: own ? own.annLoadout : null,
        // 炸惊模拟 · 卡池预选: the seat's own bans (null in every other room, bots included) — PlayerState reads it once at
        // construction, so a change made mid-match only takes effect from the NEXT match
        bans: own ? own.bans : null,
        ops: own ? own.ops : null,
        // 0.2.0 补位: the chess the human marked as not owned (bots own every operator)
        notOwned: own ? own.notOwned : null,
        // 0.2.0 自选编队: the human's checked DIY picks (bots field no 自选 piece [ASSUMED])
        diy: own ? own.diy : null,
        // 决斗模拟 M1a · 卡组: the seat's own deck and the fields it declares (null in every other room, bots
        // included — seatSettings gates them on isDuelRoom). The match re-checks L1–L9 against its own data and falls
        // back to the deterministic auto build, so an illegal or absent deck never blocks the start.
        deck: own ? own.deck : null,
        deckFields: own ? own.deckFields : null,
        // 干员皮肤 (docs/SKINS.md): the appearances the human wears, keyed by operator charId (bots always default)
        skins: own ? own.skins : null,
      };
    });
    // lastPublic / results: the latest m.public broadcast and the m.result frames (encoded), kept for the replay.
    const ctx = { live: true, ended: false, disposed: false, match: null, lastPublic: null, sharedResult: null, results: new Map() };
    let seed;
    try { seed = this.seedFn() >>> 0; } catch { seed = randomInt(2 ** 32); }
    const modded = room.modded;
    // 超限（solo_infinite / coop_infinite）恒按同队型的**终极**跑（业主 2026-11-03，shared/infiniteMode.js 的
    // OVERLIMIT_DIFFICULTY）：房间的 difficulty 只是「关掉超限后回到哪一档」，超限对局不读它 —— 否则一间「标准」
    // 同盟房开超限后进的是 mode_multi_funny：标准那 10 条静态本局禁用跟着进局、战场固定为战场#01，重刷本局既
    // 换不了禁用名单也换不了地图。版本没有终极（第一期）时 fallbackDifficulty 按既有规则降到 HARD。
    const matchDifficulty = isInfiniteMode(room.mode)
      ? this.fallbackDifficulty(room.version, room.mode, OVERLIMIT_DIFFICULTY)
      : room.difficulty;
    try {
      const opts = {
        roomCode: room.code,
        mode: room.mode,
        difficulty: matchDifficulty,
        // a plugin mode the host chose (header "Gameplay plugins"), a laddered room's official mode (规程's solo), else the
        // official mode of the difficulty
        modeId: room.content?.modeId || room.modeId || this.infiniteModeId(room.version, room.mode, matchDifficulty),
        // 「AI 队友最后选择」 (GitHub #338): fixed for the match
        aiPicksLast: !isSoloRoomMode(room.mode) && room.aiPicksLast === true,
        seats,
        // 房间人数 (room.setSeats, TWELVE_PLAYER_MODE §1): a room the host raised above MAX_SEATS hands the capacity to the
        // match, which then fields one team per 4 seats (server/match/teams.js). A default 4-seat room's opts keep exactly
        // the keys they had, so its match is the byte-identical four-doctor one.
        ...(room.maxSeats > MAX_SEATS ? { maxSeats: room.maxSeats } : {}),
        // the spectator seats (header): watched like eliminated players, never players
        spectators: room.spectators.map((s) => s.playerId),
        // the room's host: the current executor of a delegated bot layout rehearsal (DESIGN §14; setHost follows a
        // migration while the match runs)
        hostId: room.hostId,
        // only a room created as a test room; a normal match opts object does not grow a test key
        ...(room.test === true ? { test: true } : {}),
        seed,
        // the room's match number: with the seed it keeps battleIds unique across the room's matches (DESIGN §14)
        matchNo: room.matchCount + 1,
        // the room's content hash (header "Content identity"): copied into every BattleSpec; its visual set too (a
        // replay names the art), and with gameplay plugins a b.result must name the room's cs (header "Gameplay plugins")
        ...(room.content ? { cs: room.content.cs } : {}),
        ...(room.content?.vs ? { vs: room.content.vs } : {}),
        ...(modded || versioned ? { requireCs: true } : {}),
        // another official version (header "Official versions"): its registry id; a default room's opts keep their keys
        ...(versioned ? { version: room.version } : {}),
        // 「不限时」 (header): only while the room's flag is on, so a default match's opts keep their keys
        ...(isSoloRoomMode(room.mode) && room.soloUnlimited === true ? { soloUnlimited: true } : {}),
        // 蚀流 (the 湮灭模拟 play set, header "蚀流"): the room's tier — only an ANNIHILATION room carries the key, so a
        // default match's opts keep their keys (Match then defaults it to 1). annMods 传**存的整张表**（含显式 false）：
        // 一局比赛要按它决定名册 / 装备池里有什么，回显用的 annModsEcho 只给客户端看。
        ...(room.difficulty === ANNIHILATION_DIFFICULTY ? { erosion: room.erosion, annMods: room.annMods } : {}),
        // The list the lobby just checked the picks with (kittedFor). Vanilla rooms omit it: setDiy stays on
        // KITTED_CHARS, and the worker payload / test journal of a normal match do not grow a key.
        ...(modded ? { kitted: this.kittedFor(room) } : {}),
        ...(room.content?.rules ? { rules: room.content.rules } : {}),
        ...modeOpts,
        log: this.log,
        now: this.now,
        // the server's own simulation pool (server/workers/roomPool.js) for bot rehearsals, when the operator started
        // one: null keeps every rehearsal on this thread, exactly as before (Match.simPool / MatchRehearsal.poolRehearsal)
        // The vanilla worker holds only the base tables. Rehearse private pools with the match's own DataSource.
        ...(!modded && !versioned && data === this.baseDataFor(room) && this.simPool ? { simPool: this.simPool } : {}),
        send: (playerId, msg, encoded) => (ctx.live ? this.matchSend(room, ctx, playerId, msg, encoded) : false),
        broadcast: (msg, encoded) => { if (ctx.live) this.matchBroadcast(room, ctx, msg, encoded); },
        onEnd: (summary) => this.onMatchEnd(room, ctx, summary),
      };
      // a room with gameplay plugins plays in its content set's match host, a room of another official version in that
      // version's; every other room here, as always
      const match = modded && this.hosts ? this.hosts.create(room.content.cs, opts)
        : versioned && this.versionHosts ? this.versionHosts.create(room.content.cs, opts)
          : new this.MatchClass(opts);
      ctx.match = match;
      room.match = match;
      room.matchCtx = ctx;
      room.matchKey = key;
      room.replay = null;
      room.matchCount++;
      this.log.info(`[lobby] ${room.code} match #${room.matchCount} starting (${room.mode}/${matchDifficulty}, ${seats.length} seats, seed ${seed}${room.test ? ', test' : ''}${modded ? `, content ${room.content.cs.slice(0, 8)}${match.hosted ? ' in its match host' : ''}` : ''}${versioned ? `, version ${room.version}${match.hosted ? ' in its match host' : ''}` : ''})`);
      this.broadcastState(room);
      match.start();
    } catch (e) {
      this.log.error(`[lobby] ${room.code} match failed to start`, e);
      if (room.matchCtx === ctx) {
        resetAiTakeover(room);
        room.match = null; room.matchCtx = null; room.matchKey = null;
      }
      this.disposeMatchCtx(ctx);
      this.broadcastState(room);
      // the match hosts refuse one content set more than they run (PLUGIN_BUSY: server/match/host/index.js)
      return fail(e && isErrCode(e.code) ? e.code : ERR.INTERNAL, 'match failed to start');
    }
    return OK;
  }
}
