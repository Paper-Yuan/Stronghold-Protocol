// test/infinite-room.test.js — 超限模拟（solo_infinite）必须是**单人房**。
//
// owner 报告：选「超限模拟」进的是同盟房。原因是房间的「独占单人」判定全都写成 `mode === 'solo'` 而超限模拟的
// 标记是 'solo_infinite'（Room 里一直存着它），于是它按同盟房对待：能被别人加入、能加 AI、对外报 4 个座位。
// 现在这些判定统一走 shared/infiniteMode.js 的 isSoloRoomMode(mode)。

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { startServer } from '../server/index.js';
import { StubMatch as Match } from '../server/match/StubMatch.js';
import { TestClient } from './helpers/wsClient.js';

const log = { info() {}, warn() {}, debug() {}, error() {} };

describe('超限模拟是单人房', () => {
  let srv;
  before(async () => { srv = await startServer({ port: 0, host: '127.0.0.1', log, MatchClass: Match }); });
  after(async () => { await srv?.close(); });

  const ok = async (c, msg) => { const r = await c.request(msg); assert.equal(r.t, 'ok', JSON.stringify(r)); return r; };
  const err = async (c, msg, code) => { const r = await c.request(msg); assert.equal(r.t, 'error', JSON.stringify(r)); assert.equal(r.code, code, JSON.stringify(r)); return r; };
  const join = async (name) => { const c = await TestClient.connect(`ws://127.0.0.1:${srv.port}/ws`); const w = await c.hello(name); c.id = w.playerId; return c; };

  test('房间留着 solo_infinite 标记，别人进不来、加不了 AI、座位只有 1 个', async () => {
    const host = await join('InfiniteHost');
    const other = await join('Other');
    try {
      await ok(host, { t: 'room.create', mode: 'solo_infinite', difficulty: 'HARD', modIds: [] });
      const st = await host.waitFor('room.state', (s) => !!s.code, 4000);
      assert.equal(st.mode, 'solo_infinite', '房间保留超限模拟的标记（客户端与模拟规则都靠它）');
      assert.equal(st.seats.filter(Boolean).length, 1, '单人房只有 1 个占用座位（槽位数组仍是 4 个）');
      await err(other, { t: 'room.join', code: st.code }, 'ROOM_FULL');
      await err(host, { t: 'room.addBot' }, 'ROOM_FULL');   // lobby.js: 'solo rooms cannot have AI teammates'
      // 房间卡的容量：/api/rooms 只列同盟房（单人房不对外），所以直接问 roomStatus。
      const { roomStatus } = await import('../server/publicApi.js');
      const seat = { playerId: 'p1', name: 'A', ready: false };
      const card = (mode) => roomStatus({ code: 'TEST', mode, seats: [seat, null, null, null], disposed: false }, Date.now());
      assert.equal(card('solo_infinite').capacity, 1, '超限模拟房容量是 1（不是 4）');
      assert.equal(card('solo_infinite').joinable, false, '而且不可加入');
      assert.equal(card('solo').capacity, 1);
      assert.equal(card('coop').capacity, 4);
    } finally { await host.terminate().catch(() => {}); await other.terminate().catch(() => {}); }
  });

  test('普通 solo 与 coop 不受影响', async () => {
    const a = await join('SoloA');
    const b = await join('CoopB');
    try {
      await ok(a, { t: 'room.create', mode: 'solo', difficulty: 'NORMAL' });
      const solo = await a.waitFor('room.state', (s) => !!s.code, 4000);
      assert.equal(solo.mode, 'solo');
      await ok(b, { t: 'room.create', mode: 'coop', difficulty: 'NORMAL' });
      const coop = await b.waitFor('room.state', (s) => !!s.code, 4000);
      assert.equal(coop.mode, 'coop');
      assert.ok(coop.seats.length >= 4, '同盟房仍是 4 个座位');
    } finally { await a.terminate().catch(() => {}); await b.terminate().catch(() => {}); }
  });

  // 房内开关超限（业主 2026-10-28）：同盟不再有单独的「超限 · 同盟」建盟入口，改由房主在房间里打开 ——
  // 与单人走同一条路，都从 选择模拟协议 的「特殊难度」卡进入。room.setInfinite 换的是房间 mode，不是难度。
  test('房主可在房内开关超限：同盟 ↔ 超限同盟，难度不变、座位不变', async () => {
    const host = await join('InfHost');
    const other = await join('InfOther');
    try {
      await ok(host, { t: 'room.create', mode: 'coop', difficulty: 'ABYSS' });
      const st = await host.waitFor('room.state', (s) => !!s.code, 4000);
      assert.equal(st.mode, 'coop');
      assert.equal(st.infinite, undefined, '普通房不长出 infinite 键');
      const code = st.code;

      await ok(host, { t: 'room.setInfinite', on: true });
      const on = await host.waitFor('room.state', (s) => s.mode === 'coop_infinite', 4000);
      assert.equal(on.infinite, true, 'room.state 带 infinite 标记');
      assert.equal(on.difficulty, 'ABYSS', '超限是房间 mode，难度字段不动');
      assert.equal(on.seats.filter(Boolean).length, 1, '同盟房仍保留 4 个座位槽');

      await ok(host, { t: 'room.setInfinite', on: false });
      const off = await host.waitFor('room.state', (s) => s.mode === 'coop', 4000);
      assert.equal(off.infinite, undefined);
      assert.equal(off.difficulty, 'ABYSS');

      // 权限：非房主不能改
      await ok(other, { t: 'room.join', code });
      await err(other, { t: 'room.setInfinite', on: true }, 'NOT_HOST');
    } finally { await host.terminate().catch(() => {}); await other.terminate().catch(() => {}); }
  });

  test('单人房房内开超限后仍是单人房：别人进不来', async () => {
    const host = await join('SoloInfHost');
    const other = await join('SoloInfOther');
    try {
      await ok(host, { t: 'room.create', mode: 'solo', difficulty: 'HARD' });
      const st = await host.waitFor('room.state', (s) => !!s.code, 4000);
      await ok(host, { t: 'room.setInfinite', on: true });
      const on = await host.waitFor('room.state', (s) => s.mode === 'solo_infinite', 4000);
      assert.equal(on.difficulty, 'HARD', '难度不变');
      assert.equal(on.seats.filter(Boolean).length, 1, '仍只有 1 个占用座位');
      await err(other, { t: 'room.join', code: st.code }, 'ROOM_FULL');
    } finally { await host.terminate().catch(() => {}); await other.terminate().catch(() => {}); }
  });

  // 业主 2026-11-03/04：「超限联机时盟约禁用不变」「重刷没效果」。根因是同盟房开超限只换 room.mode，Match 的 modeId
  // 仍按 room.difficulty 取 —— 标准房开超限后进的是 mode_multi_funny（标准那 10 条静态本局禁用 + 固定战场#01）。
  // 现在超限对局恒按同队型的终极跑（shared/infiniteMode.js OVERLIMIT_DIFFICULTY）；房间自己的难度只是关掉超限后回去的那一档。
  test('超限房的对局按同队型的终极跑：标准同盟房开超限 → mode_multi_abyss（房间难度不动）', async () => {
    const host = await join('InfDiffHost');
    try {
      await ok(host, { t: 'room.create', mode: 'coop', difficulty: 'FUNNY' });
      const st = await host.waitFor('room.state', (s) => !!s.code, 4000);
      await ok(host, { t: 'room.setInfinite', on: true });
      await host.waitFor('room.state', (s) => s.mode === 'coop_infinite', 4000);
      // 房主一人也是合法同盟房（可加 AI）；房主不必准备
      await ok(host, { t: 'room.start' });
      const room = srv.lobby.rooms.get(st.code);
      assert.equal(room.match.modeId, 'mode_multi_abyss', '超限对局不跑房间的标准模式');
      assert.equal(room.match.difficulty, 'ABYSS');
      assert.equal(room.difficulty, 'FUNNY', '房间自己的难度不变（关掉超限回去的那一档）');
      // 第一期版本没有终极：按既有 fallback 降到 HARD（offered 列表也仍然只列它有的三档）
      const offered = srv.lobby.offered('act1autochess', 'coop_infinite');
      if (offered.length) {
        assert.deepEqual([...offered], ['FUNNY', 'NORMAL', 'HARD']);
        assert.equal(srv.lobby.fallbackDifficulty('act1autochess', 'coop_infinite', 'ABYSS'), 'HARD');
      }
    } finally { await host.terminate().catch(() => {}); }
  });
});
