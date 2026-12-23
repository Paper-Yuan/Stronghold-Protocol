// test/lobby-duel-room.test.js — 决斗模拟 (DUEL) at the platform layer: a room is created with
// `difficulty: 'DUEL'`, the lobby keeps it as asked (never lowers it to an official tier), it pins act2autochess and
// locks its content, its match runs `mode_{single,multi}_duel` over the merged pool (data/duelx/), and the official four
// difficulties (and the other play sets' rooms) are untouched.
//
// Why a test of its own: every link in this chain fails SILENTLY — handoff/ygo-mode/integration/01-mode-entry.md §2.7
// measured it: before this registration `room.create {difficulty:'DUEL'}` answered `{ok:true}` and produced a FUNNY room
// with `versionLocked:false`. So the assertions below are built on `room.state`, never on the `ok` of the create:
//   * the difficulty is DUEL (not FUNNY) and the version is pinned, locked and named;
//   * modeId is the play set's own (`mode_single_duel` / `mode_multi_duel`) on room.state;
//   * nothing of that leaks into an official room (whose room.state keeps exactly the keys it had);
//   * the match really gets the merged pool (opts.data identity) and an official match keeps the official singleton;
//   * the data set itself is untouched: data/config.json carries no duel mode row (that is the legal "no mode record"
//     state the engine falls back from, docs/DATA.md "决斗模拟合并池").

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Lobby } from '../server/lobby.js';
import { SessionRegistry } from '../server/net.js';
import { getData, getVersionData } from '../server/data.js';
import { dataForRoom, loadDuelx, resetDuelx } from '../server/duelx/index.js';
import { buildDeckForSeat, DECK_CODES, FIELD_TABLE } from '../server/duelx/deck.js';
import { getDefaultRegistry } from '../server/match/effectsMeta.js';
import { makeMatch } from './match/harness.js';
import { DIFFICULTIES, ERR, modeIdFor } from '../shared/constants.js';
import { DEFAULT_VERSION, VERSIONS, versionById } from '../shared/versions.js';
import { validateC2S } from '../shared/protocol.js';
import { DUEL_DIFFICULTY, DUEL_MODE_IDS, isDuelDifficulty, isDuelMode } from '../shared/duel-constants.js';
import { isDuelRoom } from '../shared/duelxMode.js';

const VANILLA = 'a0'.repeat(32);
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

/** A Match stand-in that records the options the lobby handed it (nothing of the engine runs). */
class RecordingMatch {
  static seen = [];
  constructor(opts) {
    /** @type {any} */
    this.opts = opts;
    RecordingMatch.seen.push(opts);
  }
  start() {}
  dispose() {}
}

/** A Lobby with one player per call and the frames that player received. */
function harness(versions = null) {
  const clock = { t: 1_000_000 };
  const registry = new SessionRegistry();
  const lobby = new Lobby({
    registry, log: quiet, MatchClass: RecordingMatch, content: { cs: VANILLA }, getData, versions,
    now: () => clock.t, seedFn: () => 4711,
  });
  const frames = new Map();
  const player = (name) => {
    const s = registry.create(name);
    s.connected = true;
    s.disconnectedAt = null;
    const box = [];
    frames.set(s.playerId, box);
    s.ws = { readyState: 1, bufferedAmount: 0, send(data) { box.push(JSON.parse(data)); }, terminate() {} };
    return s;
  };
  const state = (s) => [...frames.get(s.playerId)].reverse().find((m) => m.t === 'room.state');
  return { lobby, player, state, clock, frames };
}

const ok = (r) => assert.deepEqual(r, { ok: true });
const refused = (r, code) => assert.equal(r?.error, code, JSON.stringify(r));

/** The lobby's versions service, stubbed the way test/lobby-solo-unlimited.test.js does (data from the tree). */
function versionStub(defaultId = DEFAULT_VERSION) {
  const ids = VERSIONS.map((v) => v.id);
  const cs = Object.fromEntries(VERSIONS.filter((v) => v.dir).map((v) => [v.id, `${v.id.length}`.padStart(2, '0').repeat(32).slice(0, 64)]));
  const data = (id) => (id === DEFAULT_VERSION ? getData() : getVersionData(id));
  return {
    ids, defaultId, nonDefault: ids.filter((id) => id !== DEFAULT_VERSION),
    isEnabled: (id) => ids.includes(id),
    csOf: (id) => (id === DEFAULT_VERSION ? VANILLA : cs[id]),
    content: (id) => (id === DEFAULT_VERSION
      ? Object.freeze({ cs: VANILLA, vanilla: true, plugins: Object.freeze([]) })
      : Object.freeze({ cs: cs[id], vanilla: true, version: id, plugins: Object.freeze([]) })),
    data,
    offered: (id, mode) => (versionById(id).roomModes.includes(mode)
      ? DIFFICULTIES.filter((d) => Object.hasOwn(data(id).config.modes, modeIdFor(mode, d)))
      : []),
  };
}

// ---- the wire ------------------------------------------------------------------------------------------

test('protocol: room.create takes DUEL, room.setDifficulty does not, DIFFICULTIES stays the official four', () => {
  assert.equal(DUEL_DIFFICULTY, 'DUEL');
  assert.deepEqual([...DUEL_MODE_IDS], ['mode_single_duel', 'mode_multi_duel']);
  assert.equal(isDuelDifficulty('DUEL'), true);
  assert.equal(isDuelMode('mode_multi_duel'), true);
  assert.equal(isDuelMode('mode_multi_zhajing'), false);
  assert.equal(validateC2S({ t: 'room.create', mode: 'solo', difficulty: DUEL_DIFFICULTY }), null, '送达服务端的 create 放行');
  assert.equal(validateC2S({ t: 'room.create', mode: 'coop', difficulty: DUEL_DIFFICULTY }), null);
  assert.equal(validateC2S({ t: 'room.create', mode: 'solo', difficulty: 'DUELX' }), 'bad field difficulty');
  // 难度选择器不动：DUEL 不是 DIFFICULTIES 的一员，房间页仍是官方四张卡
  assert.deepEqual(DIFFICULTIES, ['FUNNY', 'NORMAL', 'HARD', 'ABYSS']);
  assert.equal(validateC2S({ t: 'room.setDifficulty', difficulty: DUEL_DIFFICULTY }), 'bad field difficulty');
});

// ---- room.setDeck --------------------------------------------------------------------------------------

function deckMessage() {
  const built = buildDeckForSeat(3, ['yanShip', 'skillfulShip'], loadDuelx());
  assert.equal(built.ok, true, built.detail);
  assert.equal(built.size, 40);
  assert.ok(built.deck.some((id) => loadDuelx().items[id]?.staple));
  return { t: 'room.setDeck', fields: built.fields, deck: built.deck.reverse() };
}

function checkDeckState(state, expected = null) {
  assert.ok(state);
  for (const seat of state.seats.filter(Boolean)) {
    for (const key of ['deck', 'deckFields', 'myDeck', 'myDeckFields']) assert.equal(Object.hasOwn(seat, key), false);
  }
  for (const key of ['deck', 'deckFields']) assert.equal(Object.hasOwn(state, key), false);
  assert.equal(Object.hasOwn(state, 'myDeck'), !!expected);
  assert.equal(Object.hasOwn(state, 'myDeckFields'), !!expected);
  if (expected) {
    assert.deepEqual(state.myDeck, expected.deck);
    assert.deepEqual(state.myDeckFields, expected.fields);
  }
}

test('room.setDeck wire: 0–17 fields（放开字段限制）, 40–60 cards, every entry an id', () => {
  const msg = deckMessage();
  for (const fields of [[], msg.fields, ['egirShip'], [...msg.fields, 'egirShip'], [...FIELD_TABLE]]) {
    for (const n of [40, 50, 60]) assert.equal(validateC2S({ ...msg, fields, deck: Array(n).fill(msg.deck[0]) }), null);
  }
  for (const fields of [[...FIELD_TABLE, 'egirShip'], ['bad id'], [1]]) {
    assert.equal(validateC2S({ ...msg, fields }), 'bad field fields');
  }
  for (const deck of [msg.deck.slice(1), Array(61).fill(msg.deck[0]), [...msg.deck.slice(1), ''], [...msg.deck.slice(1), 1]]) {
    assert.equal(validateC2S({ ...msg, deck }), 'bad field deck');
  }
});

test('room.setDeck gates: outside, official, spectator and started room', () => {
  const h = harness();
  const a = h.player('Host');
  const msg = deckMessage();
  refused(h.lobby.onMessage(a, msg), ERR.NOT_IN_ROOM);
  ok(h.lobby.create(a, { mode: 'solo', difficulty: 'NORMAL' }));
  const before = h.state(a);
  assert.deepEqual(h.lobby.onMessage(a, msg), { error: ERR.BAD_TARGET, detail: 'deck is only a DUEL option' });
  h.lobby.sendState(h.lobby.roomOf(a), a);
  assert.deepEqual(h.state(a), before);
  checkDeckState(h.state(a));
  ok(h.lobby.leave(a));
  ok(h.lobby.create(a, { mode: 'coop', difficulty: DUEL_DIFFICULTY }));
  const watcher = h.player('Watcher');
  ok(h.lobby.spectate(watcher, { code: a.roomCode }));
  refused(h.lobby.onMessage(watcher, msg), ERR.SPECTATOR);
  ok(h.lobby.leave(a));
  ok(h.lobby.create(a, { mode: 'solo', difficulty: DUEL_DIFFICULTY }));
  ok(h.lobby.start(a));
  refused(h.lobby.onMessage(a, msg), ERR.ROOM_STARTED);
});

test('room.setDeck validates before replacing frozen seat and session copies', () => {
  const h = harness();
  const a = h.player('Host');
  ok(h.lobby.create(a, { mode: 'solo', difficulty: DUEL_DIFFICULTY }));
  const msg = deckMessage();
  ok(h.lobby.onMessage(a, msg));
  const seat = h.lobby.roomOf(a).seatOf(a.playerId);
  const saved = seat.deck;
  const fields = seat.deckFields;
  assert.ok(Object.isFrozen(saved) && Object.isFrozen(fields));
  assert.notEqual(saved, msg.deck);
  assert.notEqual(fields, msg.fields);
  const magic = Object.keys(loadDuelx().items).find((id) => loadDuelx().items[id].itemType === 'MAGIC');
  const off = [...saved, magic];
  const excess = [...saved, ...Array(3).fill('duelx:staple_1')];
  const unknown = [...saved.slice(0, -1), 'duelx:nope'];
  ok(h.lobby.onMessage(a, { ...msg, deck: [...saved.slice(0, -1), 'duelx:spell_egirShip_1'] }));
  const savedAfterCross = seat.deck;
  const fieldsAfterCross = seat.deckFields;
  for (const [deck, code] of [[off, DECK_CODES.OFF_FIELD], [excess, DECK_CODES.STAPLE], [unknown, DECK_CODES.UNKNOWN]]) {
    const result = h.lobby.onMessage(a, { ...msg, deck });
    refused(result, ERR.BAD_TARGET);
    assert.ok(result.detail.startsWith(`${code}: `), result.detail);
    assert.equal(seat.deck, savedAfterCross);
    assert.equal(seat.deckFields, fieldsAfterCross);
    assert.equal(a.deck, savedAfterCross);
    assert.equal(a.deckFields, fieldsAfterCross);
  }
  // 自由构筑：第三个字段（只多一个可匹配标签、不带本家魔陷）是合法的，不再被 2 字段上限挡住
  ok(h.lobby.onMessage(a, { ...msg, fields: [...msg.fields, 'steadShip'] }));
  assert.deepEqual([...seat.deckFields], [...msg.fields, 'steadShip']);
  assert.deepEqual([...a.deckFields], [...msg.fields, 'steadShip']);
  // 多字段透传时不截断（lobby 的 bound 是字段表长，不是 2）
  assert.equal(seat.deckFields.length, 3);
});

test('room.setDeck private broadcast, reconnect, direct resync and room switch', () => {
  const h = harness();
  const a = h.player('A');
  const b = h.player('B');
  const watcher = h.player('Watcher');
  ok(h.lobby.create(a, { mode: 'coop', difficulty: DUEL_DIFFICULTY }));
  const room = h.lobby.roomOf(a);
  ok(h.lobby.join(b, { code: room.code }));
  ok(h.lobby.spectate(watcher, { code: room.code }));
  const msg = deckMessage();
  h.frames.get(b.playerId).length = 0;
  h.frames.get(watcher.playerId).length = 0;
  ok(h.lobby.onMessage(a, msg));
  checkDeckState(h.state(a), msg);
  checkDeckState(room.toState(h.clock.t));
  for (const other of [b, watcher]) {
    checkDeckState(h.state(other));
    h.lobby.sendState(room, other);
    checkDeckState(h.state(other));
  }
  const second = { ...msg, deck: [...msg.deck].reverse(), fields: [...msg.fields].reverse() };
  ok(h.lobby.onMessage(b, second));
  checkDeckState(h.state(a), msg);
  checkDeckState(h.state(b), second);
  checkDeckState(h.state(watcher));
  a.connected = false;
  h.lobby.onDisconnect(a);
  a.connected = true;
  h.frames.get(a.playerId).length = 0;
  h.lobby.onHello(a, { resumed: true, repeat: false });
  checkDeckState(h.state(a), msg);
  h.frames.get(a.playerId).length = 0;
  h.lobby.onHello(a, { resumed: false, repeat: true });
  checkDeckState(h.state(a), msg);
  checkDeckState(h.state(b), second);
  checkDeckState(h.state(watcher));
  ok(h.lobby.leave(a));
  assert.equal(a.deck, undefined);
  assert.equal(a.deckFields, undefined);
  ok(h.lobby.create(a, { mode: 'solo', difficulty: 'NORMAL' }));
  checkDeckState(h.state(a));
  ok(h.lobby.start(a));
  const seat = RecordingMatch.seen.at(-1).seats[0];
  assert.equal(seat.deck, null);
  assert.equal(seat.deckFields, null);
});

test('room.setDeck → startMatch → initDeck preserves all 40 cards and the submitted order', () => {
  const h = harness();
  const a = h.player('Host');
  ok(h.lobby.create(a, { mode: 'solo', difficulty: DUEL_DIFFICULTY }));
  const msg = deckMessage();
  ok(h.lobby.onMessage(a, msg));
  ok(h.lobby.start(a));
  const opts = RecordingMatch.seen.at(-1);
  assert.deepEqual(opts.seats[0].deck, msg.deck);
  assert.deepEqual(opts.seats[0].deckFields, msg.fields);
  const real = makeMatch({ ...opts, fake: true });
  try {
    real.start();
    const ps = real.ps(a.playerId);
    assert.equal(ps.deckRejected, null);
    assert.deepEqual(ps.deck, msg.deck);
    assert.deepEqual(ps.deckFields, msg.fields);
    real.toPrep(1);
    assert.deepEqual(ps.deck, msg.deck.slice(4));
    real.invariants();
  } finally {
    real.m.dispose();
  }
});

// ---- room.create: the room is a DUEL room, not a lowered official one ---------------------------------

test('create solo: difficulty DUEL is kept, the version is pinned and locked, modeId is the play set\'s own', () => {
  const h = harness();
  const host = h.player('Host');
  ok(h.lobby.create(host, { mode: 'solo', difficulty: DUEL_DIFFICULTY }));
  const st = h.state(host);
  assert.equal(st.difficulty, DUEL_DIFFICULTY, '降档到 FUNNY 是这条链最坏的形态：必须原样保留');
  assert.equal(st.mode, 'solo');
  assert.equal(st.version, DEFAULT_VERSION, '锁在 act2autochess —— 决斗数据不来自任何官方版本');
  assert.equal(st.versionLocked, true, '房间必须锁版本（否则「这局是哪个版本」随大厅设置漂移）');
  assert.equal(st.modeId, 'mode_single_duel', 'room.state 带着玩法集自己的 modeId');
  assert.equal(Object.hasOwn(st, 'erosion'), false, '决斗没有蚀流：room.state 不长出 erosion 键');
  // the same facts on the room object, and the room IS a duel room for the shared predicate
  const room = h.lobby.roomOf(host);
  assert.equal(room.versionLocked, true);
  assert.equal(isDuelRoom(room), true, 'shared/duelxMode.js 认这个房间（dataForRoom 的门）');
  assert.equal(isDuelRoom(st), true, '房间状态也认（客户端在进局前就能判）');
});

test('create coop: same difficulty, modeId mode_multi_duel, 4 seats kept', () => {
  const h = harness();
  const host = h.player('CoopHost');
  ok(h.lobby.create(host, { mode: 'coop', difficulty: DUEL_DIFFICULTY }));
  const st = h.state(host);
  assert.equal(st.difficulty, DUEL_DIFFICULTY);
  assert.equal(st.mode, 'coop');
  assert.equal(st.version, DEFAULT_VERSION);
  assert.equal(st.versionLocked, true);
  assert.equal(st.modeId, 'mode_multi_duel');
  assert.ok(st.seats.length >= 4, '同盟房仍是 4 个座位');
  assert.equal(modeIdFor('coop', DUEL_DIFFICULTY), 'mode_multi_duel');
});

test('the 规程 lobby default cannot move a DUEL room: it is still pinned to act2autochess', () => {
  const h = harness(versionStub('act3autochess@V3_1_1'));
  const host = h.player('Act3Host');
  ok(h.lobby.create(host, { mode: 'solo', difficulty: DUEL_DIFFICULTY, version: 'act3autochess@V3_1_1' }));
  const st = h.state(host);
  assert.equal(st.difficulty, DUEL_DIFFICULTY, '规程版本里也不降档');
  assert.equal(st.version, DEFAULT_VERSION, 'act3 没有决斗的模式行 ⇒ playSetVersion 回落到默认版');
  assert.equal(st.versionLocked, true);
  assert.equal(st.modeId, 'mode_single_duel');
});

// ---- the room locks ------------------------------------------------------------------------------------

test('a DUEL room locks difficulty, mode, content and version before the match', () => {
  const h = harness();
  const host = h.player('LockHost');
  ok(h.lobby.create(host, { mode: 'solo', difficulty: DUEL_DIFFICULTY }));
  refused(h.lobby.setDifficulty(host, { difficulty: 'HARD' }), ERR.BAD_TARGET);
  refused(h.lobby.setMode(host, { modeId: 'mode_single_hard' }), ERR.BAD_TARGET);
  refused(h.lobby.setPlugins(host, { plugins: [] }), ERR.BAD_TARGET);
  refused(h.lobby.proposeVersion(host, { version: 'act1autochess' }), ERR.VERSION_UNSUPPORTED);
  const st = h.state(host);
  assert.equal(st.difficulty, DUEL_DIFFICULTY, 'nothing moved the room');
  assert.equal(st.modeId, 'mode_single_duel');
});

// ---- the data hook -------------------------------------------------------------------------------------

test('startMatch hands the match the merged pool, and an official room the official data object', () => {
  // the pool is cached by the module and never replaces getData()
  resetDuelx();
  const h = harness();
  const host = h.player('DuelMatchHost');
  ok(h.lobby.create(host, { mode: 'solo', difficulty: DUEL_DIFFICULTY }));
  ok(h.lobby.start(host));
  const duelOpts = RecordingMatch.seen[RecordingMatch.seen.length - 1];
  assert.equal(duelOpts.data, dataForRoom({ difficulty: DUEL_DIFFICULTY }, getData()), 'the lobby hook is what put the pool there');
  assert.equal(duelOpts.data, loadDuelx(), 'the very pool object (data/duelx/, composed over the official data)');
  assert.equal(duelOpts.modeId, 'mode_single_duel', 'the match runs the play set\'s own mode id');
  assert.equal(duelOpts.difficulty, DUEL_DIFFICULTY);
  assert.equal(duelOpts.data.config.version, undefined, 'the pool carries no config.version (Match would throw)');
  // M1d-A · 效果注册表: the room's own registry (effect:duelx.*), never the process-wide singleton
  assert.ok(duelOpts.registry, 'a duel room is handed a registry');
  assert.notEqual(duelOpts.registry, getDefaultRegistry(), 'opts.registry is not getDefaultRegistry()');
  assert.equal(duelOpts.registry.keys().filter((k) => k.startsWith('effect:duelx.defense_')).length, 45);
  assert.equal(getDefaultRegistry().keys().filter((k) => k.includes('duelx')).length, 0, 'and the singleton stays clean');

  // the official data is not replaced, only shadowed for that one match
  assert.notEqual(duelOpts.data, getData());
  assert.equal(dataForRoom({ difficulty: 'HARD' }, getData()), getData());

  // an official room gets exactly the object it always got
  const h2 = harness();
  const host2 = h2.player('OfficialHost');
  ok(h2.lobby.create(host2, { mode: 'solo', difficulty: 'NORMAL' }));
  ok(h2.lobby.start(host2));
  const officialOpts = RecordingMatch.seen[RecordingMatch.seen.length - 1];
  assert.equal(officialOpts.data, getData(), 'official rooms are byte-identical: the same data singleton');
  assert.equal(officialOpts.modeId, 'mode_single_normal');
  // an official room's opts grow no `registry` key at all: Match falls back to the singleton exactly as before
  assert.equal(Object.hasOwn(officialOpts, 'registry'), false, 'official opts keep exactly their keys');
  assert.equal(getDefaultRegistry().keys().filter((k) => k.includes('duelx')).length, 0);
});

test('the data set itself is untouched: no duel mode row in data/config.json', () => {
  const config = getData().config;
  for (const modeId of DUEL_MODE_IDS) {
    assert.equal(Object.hasOwn(config.modes, modeId), false, `${modeId} 不在官方 config.modes 里（这是"无 mode 记录"的合法状态）`);
  }
  assert.equal(Object.keys(config.modes).length, 9, '默认配置只保留官方与训练共 9 条');
  assert.equal(Object.values(config.modes).some(m => m.annihilation || m.jibian), false);
});

// ---- the match itself ----------------------------------------------------------------------------------

test('the merged pool is playable without a mode record: a DUEL match reaches INFO_CHECK and R1', () => {
  // handoff/ygo-mode/integration/01-mode-entry.md 未知 1：无 mode 记录能否真打到 R1。GameData 拿到空 mode 记录、waves.js
  // 兜底战场 —— 这场比赛跑在虚拟时钟上，只证明引擎不会在开局把决斗卡死（不是玩法数值的验收）。
  resetDuelx();
  const h = makeMatch({ mode: 'solo', modeId: 'mode_single_duel', difficulty: DUEL_DIFFICULTY, data: loadDuelx(), seed: 3, fake: true, humans: 1 });
  h.start();
  assert.equal(h.m.phase, 'INFO_CHECK', '开局先 INFO_CHECK（客户端的第一帧）');
  const first = h.bc.find((m) => m.t === 'm.public');
  assert.ok(first, '首帧 m.public 已广播');
  assert.equal(first.difficulty, DUEL_DIFFICULTY, '首帧带着 DUEL —— 客户端 isDuelRoom(m.public) 因此为真');
  assert.equal(first.modeId, 'mode_single_duel');
  assert.equal(h.m.gd.difficulty, DUEL_DIFFICULTY);
  assert.equal(h.m.gd.zhajing, false, '决斗不点亮炸惊的门');
  assert.equal(h.m.gd.annihilation, null, '也不点亮湮灭的门');
  // the roster is the pool's: every id is a p1:/p2:/p3: key
  const ids = Object.keys(h.m.data.chess);
  assert.equal(ids.length, 219, '219 pooled operators');
  assert.deepEqual([...new Set(ids.map((id) => id.slice(0, 3)))].sort(), ['p1:', 'p2:', 'p3:']);
  h.toPrep(1);
  assert.equal(h.m.phase, 'PREP');
  assert.equal(h.m.round, 1, 'R1 的整备期到了');
  h.m.dispose();
});
