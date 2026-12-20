// Lobby and Room constructors. See lobby/rooms.js for the protocol and lifecycle notes.
import { LobbyRooms, RoomMethods, isPlaySetDifficulty, LOBBY_DEFAULTS, noopLog } from './lobby/rooms.js';
import { LobbySeats } from './lobby/seats.js';
import { LobbyVotes } from './lobby/votes.js';
import { LobbyPlaysets } from './lobby/playsets.js';
import { LobbyMessages } from './lobby/messages.js';
import { LobbyReconnect } from './lobby/reconnect.js';
export { CODE_ALPHABET, CHAT_MAX, CHAT_CD_MS, CHAT_KEEP, LOBBY_DEFAULTS, DEFAULT_DIFFICULTY, SOLO_RECONNECT_FALLBACK_SEC, BOT_NAMES } from './lobby/rooms.js';
import { randomInt } from 'node:crypto';
import { MAX_SEATS, MAX_SPECTATORS, acceptedSpectatorSeats } from '../shared/constants.js';
import { EROSION_MAX } from '../shared/annihilation-constants.js';
import { getData as defaultGetData } from './data.js';
import { Match as DefaultMatch } from './match/Match.js';
import { isContentHash } from '../shared/plugins/identity.js';
import { DEFAULT_VERSION } from '../shared/versions.js';
import { parseTestModeEnv, unrecognizedTestMode } from './testMode.js';

/** @typedef {import('./lobby/rooms.js').Seat} Seat */
/** One room: 4 seat slots, host, difficulty, optional running match. */
export class Room {
  /**
   * @param {string} code @param {'solo'|'coop'} mode @param {string} difficulty @param {number} now
   * @param {string} [version] the official version the room plays (header "Official versions")
   * @param {number} [erosion] the 蚀流 tier (1..EROSION_MAX) of an ANNIHILATION room; anything else ⇒ 1 (header "蚀流")
   */
  constructor(code, mode, difficulty, now, version = DEFAULT_VERSION, erosion = 1) {
    this.code = code;
    this.mode = mode;
    this.difficulty = difficulty;
    /** the official version the room plays (shared/versions.js id; header "Official versions") */
    this.version = version;
    /**
     * 业主 2026-10-28: a PLAY SET room (炸惊 / 湮灭) pins its version — the lobby default never moves it, no version vote is
     * taken, and room.state always names it (`version` + `versionLocked`). Official rooms keep `false`, so their
     * room.state stays byte-identical.
     */
    this.versionLocked = isPlaySetDifficulty(difficulty);
    /**
     * the open version vote, else null: `{ id, proposerId, version, voters, agreed, expiresAt, timer }`
     * @type {{ id: number, proposerId: string, version: string, voters: string[], agreed: Set<string>, expiresAt: number, timer: any } | null}
     */
    this.versionVote = null;
    /** the last vote id (room.state.versionVote.id: 1, 2, …) */
    this.versionVoteSeq = 0;
    /** the lobby clock of the last proposal, and the time before which no proposal is taken (a declined / expired vote) */
    this.versionProposeAt = -Infinity;
    this.versionRetryAt = -Infinity;
    /**
     * 「AI 队友最后选择」 (room.setAiPicksLast, GitHub #338; co-op only, off by default): the match's strategy and 机变 drafts
     * put every human seat before every AI seat (Match opts.aiPicksLast). Kept across the room's matches.
     */
    this.aiPicksLast = false;
    // [ASSUMED] Remake cooperation option, approved 2026-10-24; host opt-in before the match.
    this.aiTakeoverEnabled = false;
    /**
     * 「不限时」 (room.setSoloUnlimited, DESIGN §35.23.10; a timed solo only, off by default): the match is built with
     * opts.soloUnlimited. room.state omits the key unless this is true.
     */
    this.soloUnlimited = false;
    /**
    /**
     * 蚀流 (the 湮灭模拟 play set; room.setErosion, header "蚀流"): the room's tier 1..EROSION_MAX, which startMatch hands
     * to the match (Match opts.erosion → GameData). Kept across the room's matches like the difficulty; it means nothing
     * on an official difficulty (there no mode reads it) and defaults to 1.
     */
    this.erosion = Number.isInteger(erosion) && erosion >= 1 && erosion <= EROSION_MAX ? erosion : 1;
    /**
     * 湮灭专属 mod 的房间级开关 (docs/ANNIHILATION-MODS.md §2.3.3; room.setAnnMods / room.create.annMods): 玩家**写过**的
     * 布尔值，`true` = 开、`false` = 显式关掉一条缺省开的 mod（rhodesShip / kazdelShip 缺省开，见 gamedata.js 的
     * `ANN_MOD_DEFAULT_ON`）。`{}` = 房间没动过设置。A ROOM setting like `erosion` above — it does NOT enter the content
     * hash `cs` — and it means nothing outside an ANNIHILATION room (GameData ignores it there, room.state does not
     * publish it). Match 拿这张表（含 false）决定名册 / 装备池；`room.state.annMods` 另走 `annModsEcho`（只发 true）。
     * @type {Readonly<Record<string, boolean>>}
     */
    this.annMods = Object.freeze({});
    /**
     * The official mode of a laddered room (header "Official versions": 规程's solo plays 规程等级 1–20 and 极速模拟, more
     * modes than one per difficulty — versions.laddered); null elsewhere, where the difficulty names the mode. room.state
     * omits the key while null.
     * @type {string | null}
     */
    this.modeId = null;
    /** @type {string | null} */
    this.hostId = null;
    /**
     * 房间人数 (room.setSeats, the owner's decision 2026-10-31): the room's seat capacity, 4 / 8 / 12. `MAX_SEATS` (4)
     * unless the host raised it before the match; it sizes `seats` and is published as `room.state.maxSeats` only when
     * above 4, so a default room's state stays byte-identical.
     * @type {4|8|12}
     */
    this.maxSeats = MAX_SEATS;
    /** @type {(Seat | null)[]} */
    this.seats = new Array(this.maxSeats).fill(null);
    /** @type {{ playerId: string, name: string, connected: boolean, content?: 'ready' | 'failed' | null, contentGen?: number }[]} spectator seats, ≤ maxSpectators (header) */
    this.spectators = [];
    /** How many spectator seats this room offers. Lobby.create stamps the server's cap; a bare Room keeps the default. */
    this.maxSpectators = MAX_SPECTATORS;
    /** @type {any} running Match instance */
    this.match = null;
    /** @type {{ live: boolean, ended: boolean, disposed: boolean, match: any } | null} */
    this.matchCtx = null;
    this.matchCount = 0;
    /** @type {any} summary passed to onEnd by the last match */
    this.lastSummary = null;
    /**
     * Frames of the last match's end, replayed on resync to humans who have not moved on yet.
     * @type {{ publicFrame: string | null, frames: Map<string, string>, pending: Set<string> } | null}
     */
    this.replay = null;
    /** @type {string[] | null} plugins of the room's set that changed on disk — the host not told yet (Lobby.pluginsChanged) */
    this.pluginsChanged = null;
    this.pluginNoticeKeys = {};
    /** @type {string | null} per-network limit key of the creator (net.js clientAddress) */
    this.ownerKey = null;
    /** @type {string | null} per-network limit key of whoever started the running match */
    this.matchKey = null;
    this.createdAt = now;
    this.disposed = false;
    /**
     * The content set the room plays (DESIGN §32): `{ cs, vanilla, plugins }` — the server's vanilla set, or with the
     * cosmetic plugins its host switched on (header "The room's plugins": `vs`, `warnings`, `bytes` beside them), or a
     * content set with gameplay plugins (header "Gameplay plugins": `vanilla: false`, its own cs, `dataBytes`, `modes`,
     * `modeId`); null when the lobby has no content identity (room.state then carries none).
     * @type {Readonly<{ cs: string, vanilla: boolean, plugins: readonly object[], vs?: string, warnings?: readonly object[],
     *   bytes?: number, dataBytes?: number, modes?: readonly object[], modeId?: string }> | null}
     */
    this.content = null;
    /** Test room (DESIGN §34.8). Set only at create, and only when the process switch is on. Never flipped later. */
    this.test = false;
    /** the room's queue (header "Gameplay plugins": Lobby.serial): what is still waiting or running, and its tail */
    this.queue = { pending: 0, tail: Promise.resolve() };
    /** room.chat (房间与局内文字聊天): the last lines broadcast, and the id to give the next one (memory only) */
    this.chatLog = [];
    this.chatSeq = 0;
  }
}

/** Room registry + lobby message handlers. Pass an instance as the `handler` of net.js Network. */
export class Lobby {
  /**
   * @param {{
   *   registry: import('./net.js').SessionRegistry,
   *   log?: { info: Function, warn: Function, error: Function, debug?: Function },
   *   MatchClass?: new (opts: object) => any,
   *   getData?: () => object,
   *   now?: () => number,
   *   seedFn?: () => number,
   *   content?: { cs: string } | null,
   *   plugins?: { resolve: (ids: string[], opts?: { scope?: 'room' | 'personal', settings?: object, replacing?: object | null, version?: string }) => any,
   *     hold?: (vs: string) => void, release?: (vs: string) => void, holdContent?: (cs: string) => void,
   *     releaseContent?: (cs: string) => void, onContentStale?: (fn: (cs: string, ids: string[]) => void) => () => void, onStale?: (fn: (vs: string, ids: string[]) => void) => () => void,
   *     unofficial?: () => number, hasNotices?: () => boolean, defaults?: () => string[], defaultsFor?: (version: string) => { ids: string[], skipped: string[] }, dataOf?: (cs: string) => any, kittedOf?: (cs: string) => any,
   *     contentInUse?: () => number } | null,
   *   hosts?: { create: (cs: string, opts: object) => any, stats?: () => object } | null,
   *   versions?: ReturnType<typeof import('./versions.js').createVersionSets> | null,
   *   versionHosts?: { create: (cs: string, opts: object) => any, stats?: () => object } | null,
   *   options?: Partial<typeof LOBBY_DEFAULTS>,
   * }} opts
   *   content: the server's vanilla content (server/plugins/identity.js; header "Content identity"); plugins: what a host
   *   chooses from — the room's sets (server/plugins/roomSets.js: visual sets and content sets; header "The room's
   *   plugins", "Gameplay plugins"); hosts: the match hosts a room with gameplay plugins runs its match in
   *   (server/match/host/index.js; none: such a match runs here, unit tests); versions: the official versions this server
   *   offers (server/versions.js; none: 第二期下半 alone — header "Official versions"); versionHosts: the match hosts of
   *   the other versions (server/match/host/index.js, kind 'version')
   */
  constructor({ registry, log = noopLog, MatchClass = DefaultMatch, getData = defaultGetData, now = Date.now, seedFn, content = null, plugins = null, hosts = null,
    versions = null, versionHosts = null, simPool = null, options = {} }) {
    this.registry = registry;
    /** the vanilla content set every room plays (header "Content identity"), or null */
    this.vanilla = content && isContentHash(content.cs) ? Object.freeze({ cs: content.cs, vanilla: true, plugins: Object.freeze([]) }) : null;
    /** the server's room sets — visual and content (header "The room's plugins", "Gameplay plugins"), or null */
    this.plugins = plugins;
    /** the match hosts (header "Gameplay plugins"), or null */
    this.hosts = hosts;
    /** the official versions this server offers and their match hosts (header "Official versions"), or null */
    this.versions = versions;
    this.versionHosts = versionHosts;
    /**
     * The server's own simulation pool for bot rehearsals (server/workers/roomPool.js), or null when the operator
     * started none — then every rehearsal stays on this thread, exactly as before.
     */
    this.simPool = simPool;
    this.log = log;
    this.MatchClass = MatchClass;
    this.getData = getData;
    this.now = now;
    this.seedFn = seedFn || (() => randomInt(2 ** 32));
    const testModeOpt = options.testMode;
    const testHostOpt = options.testHost;
    if (Object.hasOwn(options, 'testMode') || Object.hasOwn(options, 'testHost')) {
      options = { ...options };
      delete options.testMode;
      delete options.testHost;
    }
    this.opts = { ...LOBBY_DEFAULTS, ...options };
    // An unusable spectator cap (0, junk, above 8) is dropped, so rooms keep MAX_SPECTATORS (config.js already warned).
    if (Object.hasOwn(this.opts, 'maxSpectators') && acceptedSpectatorSeats(this.opts.maxSpectators) == null) {
      delete this.opts.maxSpectators;
    }
    // A fixed alliance key (--room-code / roomCode): every room this process creates uses it. server/index.js parses
    // the argument once at startup; a test passes it directly. Nothing is read from the environment or persisted.
    if (this.opts.roomCode) {
      // The fixed key is an admission secret: ordinary room lifecycle logs must not expose it either.
      const key = this.opts.roomCode;
      this.log = Object.fromEntries(['info', 'warn', 'error', 'debug'].map(level => [level,
        (...args) => log[level]?.(...args.map(value => typeof value === 'string' ? value.split(key).join('[fixed room]') : value)),
      ]));
    }
    // Test rooms stay off until the bound address is known (setTestHost). An empty host fails closed, so a
    // server that is about to bind 0.0.0.0 does not briefly accept test rooms on the default. [ASSUMED] the
    // env words are parsed in server/testMode.js.
    const rawMode = testModeOpt != null ? testModeOpt : (typeof process !== 'undefined' && process.env ? process.env.SP_TEST_MODE : undefined);
    this.testMode = parseTestModeEnv(rawMode);
    this.testUnrecognized = unrecognizedTestMode(rawMode);
    this.testHost = '';
    this.testEnabled = false;
    this.testWarn = this.testUnrecognized;
    if (testHostOpt != null) this.setTestHost(testHostOpt);
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
    /** @type {Map<string, NodeJS.Timeout>} lobby grace timers by playerId */
    this.graceTimers = new Map();
    /** @type {Map<string, NodeJS.Timeout>} deferred (coalesced) resyncs by playerId */
    this.resyncTimers = new Map();
    /** per-network limit warnings: at most one log line per 10 s (the rest are counted) */
    this.limitLog = { at: -Infinity, suppressed: 0 };
    /** log lines said once (warnOnce) */
    this.told = new Set();
    /** a held visual set whose plugins changed on disk: its rooms' hosts are told (header "The room's plugins") */
    this.offStale = typeof plugins?.onStale === 'function' ? plugins.onStale((vs, ids) => this.pluginsChanged(vs, ids)) : null;
    /**
     * Whether a room applies a change of its plugins on disk by itself (header "The room's plugins"): `({ code, hostId,
     * humans, inMatch }) => boolean`, set by the plugin studio (server/studio/index.js); null — every host is told.
     * @type {((room: { code: string, hostId: string, humans: number, inMatch: boolean }) => boolean) | null}
     */
    this.autoApplyPlugins = null;
    this.offContentStale = plugins?.onContentStale?.((cs, ids) => this.pluginsChanged(cs, ids, 'content')) || null;
  }

  newRoom(...args) { return new Room(...args); }
}

function install(target, parts) {
  for (const part of parts) {
    for (const key of Reflect.ownKeys(part.prototype)) {
      if (key === 'constructor') continue;
      if (Object.prototype.hasOwnProperty.call(target.prototype, key)) throw new Error(target.name + '.' + String(key) + ' is defined twice');
      Object.defineProperty(target.prototype, key, Object.getOwnPropertyDescriptor(part.prototype, key));
    }
  }
}

install(Room, [RoomMethods]);
install(Lobby, [LobbyRooms, LobbySeats, LobbyVotes, LobbyPlaysets, LobbyMessages, LobbyReconnect]);
