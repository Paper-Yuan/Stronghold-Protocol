// test/match/zhajing-client-cap.test.js — 炸惊模拟 规则1「盟约层数上限 9999」的**客户端/下发链路**。
//
// 背景：服务端三条写层路径（sim flags.bondLayerCap、结算 settle、整备期 PlayerState.addLayers）已按模式上限修好
// （test/match/zhajing-layer-cap.test.js），但客户端战斗还有两条 999 的缝：
//   ① server/match/match/clientCombat.js 的 b.start 只在 `isInfinite`（超限）时带 `bondLayerCap`，炸惊局不下发 ——
//      浏览器 worker 里那份 shared/constants.js 的实时上限就一直是 999；
//   ② 就算下发了，public/js/battle/runner.js → simHost.js 的 WorkerSimHost.start 也把第二个参数丢了（只
//      rpc('start', [spec])），simWorkerRuntime.js 的 `args[1].bondLayerCap` 永远读不到。
// 这里钉五段：b.start 的下发（炸惊 / 超限有、普通没有，含一局真实对局）、runner 的透传、WorkerSimHost 的 RPC
// 形状、worker 侧的消费（并在下一局收回官方 999，复用的 worker 不残留）。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch } from './harness.js';
import { createBattleRunner } from '../../public/js/battle/runner.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { createSimWorker } from '../../public/js/battle/simWorkerRuntime.js';
import { createStore, initialState } from '../../public/js/store.js';
import { currentBondLayerCap, setBondLayerCap, BOND_LAYER_CAP } from '../../shared/constants.js';
import { INFINITE_BOND_LAYER_CAP } from '../../shared/infiniteMode.js';
import { fixtureSpec } from '../helpers/simHostFixture.js';

/** A b.start field record as clientCombat._startMsg reads it (no scheduler needed). */
const field = (over = {}) => ({ battleId: 'b1', fieldId: 'n:p_0', kind: 'normal', spec: { players: [], timeLimit: 60 }, mode: 'client', authority: 'p_0', done: false, startAt: 0, result: null, ...over });

const quietLog = { info() {}, debug() {}, warn() {}, error() {} };

/** The lowest connected human of a first cell simulates it: b.start goes to that recipient. */
function startMsgs(difficulty, mode = 'solo') {
  const h = makeMatch({ mode, difficulty, humans: 1, seed: 11, fake: true, clientCombat: true, log: quietLog }).start();
  h.autoHumans();
  const starts = [];
  h.onSend.push((pid, msg) => { if (msg.t === 'b.start') starts.push(msg); });
  h.drive(() => starts.length > 0 || h.ended != null, { maxSteps: 2e6 });
  return { h, starts };
}

describe('炸惊 · 盟约层上限 9999 的客户端下发（规则1）', () => {
  test('① b.start：炸惊 9999、超限 9999、官方四档不带这个键', () => {
    const zj = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', seed: 7, fake: true }).start();
    assert.equal(zj.m.gd.bondLayerCap, 9999, '炸惊的模式上限来自 data/config.json');
    assert.equal(zj.m._startMsg(field(), 'p_0').bondLayerCap, 9999, '炸惊的 b.start 必须带 9999（旧实现不带）');
    zj.m.dispose();

    const inf = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', seed: 7, fake: true }).start();
    assert.equal(inf.m._startMsg(field(), 'p_0').bondLayerCap, INFINITE_BOND_LAYER_CAP, '超限照旧 9999');
    inf.m.dispose();

    const plain = makeMatch({ mode: 'solo', difficulty: 'NORMAL', seed: 7, fake: true }).start();
    const msg = plain.m._startMsg(field(), 'p_0');
    assert.ok(!('bondLayerCap' in msg), '官方模式不带这个键（客户端读不到就保持 999）');
    plain.m.dispose();
  });

  test('② 真实一局：炸惊的 b.start 到了客户端手里带着 9999', () => {
    const { h, starts } = startMsgs('ZHAJING');
    assert.ok(starts.length > 0, 'COMBAT 真的下发了 b.start');
    for (const m of starts) {
      assert.equal(m.bondLayerCap, 9999, `${m.fieldId}: b.start.bondLayerCap`);
      // 两半口径一致：spec 的 flags 也带同一个数（sim 的 Battle.addLayers 读它），b.start 的键给 worker 的实时上限
      assert.equal(m.spec.flags && m.spec.flags.bondLayerCap, 9999, `${m.fieldId}: spec.flags.bondLayerCap`);
    }
    h.m.dispose();
  });

  test('③ runner：把 b.start 的 bondLayerCap 交给 remote host 的 start 第二参数（官方局不带）', async (t) => {
    const cs = 'a'.repeat(64);
    const content = { cs, data: { marker: true } };
    const starts = [];
    const runner = createBattleRunner({
      net: { on: () => () => {}, send() {}, request: () => Promise.resolve() },
      store: createStore(initialState),
      contentFor: async () => content, simContent: () => content, vanillaCs: () => 'b'.repeat(64),
      createHost: () => ({
        remote: true, stopped: false, cs: null, meter: { lp: 0 },
        battle: { finished: false, time: 0, tickCount: 0, leakedCount: 0, flags: {}, allyUnits: [], snapshot: () => ({}), drainEvents: () => [], fieldMeta: () => ({ units: [] }), getPlayer: () => null },
        async load(got) { this.cs = got; },
        async start(spec, opts) { starts.push(opts); },
        async syncPool() {},
        stop() { this.stopped = true; },
        progress: () => ({ gt: 0, killed: 0, total: 0, done: false, leaks: 0 }),
        compactResult: () => null,
      }),
      raf: () => 1, caf: () => {}, setInterval: () => 1, clearInterval: () => {}, now: () => 1000, doc: null,
    });
    t.after(() => runner.dispose());
    const spec = { ...fixtureSpec(), cs };
    await runner.onStart({ battleId: 'zj', fieldId: 'n:p_0', authoritative: true, spec, bondLayerCap: 9999 });
    assert.deepEqual(starts.at(-1), { bondLayerCap: 9999 }, 'worker 的 start 第二个参数带着模式上限');
    await runner.onStart({ battleId: 'plain', fieldId: 'n:p_0', authoritative: false, spec });
    assert.deepEqual(starts.at(-1), { bondLayerCap: 0 }, '官方局没有上限（worker 侧按 0 忽略）');
  });

  test('④ WorkerSimHost.start：把上限放进 RPC 的第二个参数', async () => {
    const sent = [];
    let port;
    const host = new WorkerSimHost({ workerFactory: () => (port = {
      terminate() {},
      postMessage(m) {
        sent.push(m);
        if (m.method === 'load') port.onmessage({ data: { id: m.id, value: {} } });
        if (m.method === 'start') port.onmessage({ data: { id: m.id, value: { ev: [], state: { finished: false, tickCount: 0 }, meter: { lp: 0 }, snap: {}, meta: { units: [] }, players: {}, ops: {} } } });
      },
    }) });
    await host.load('a', { cs: 'a', data: {} });
    await host.start({ battleId: 'zj' }, { bondLayerCap: 9999 });
    assert.deepEqual(sent.filter((m) => m.method === 'start').at(-1).args, [{ battleId: 'zj' }, { bondLayerCap: 9999 }]);
    await host.start({ battleId: 'plain' });
    assert.deepEqual(sent.filter((m) => m.method === 'start').at(-1).args, [{ battleId: 'plain' }, null], '没有上限：第二次参数是 null');
    host.stop();
  });

  test('⑤ simWorkerRuntime：start 的第二个参数把工人线程那份实时上限抬到 9999（炸惊）；没带时回到官方 999', async (t) => {
    const battle = {
      time: 0, tickCount: 0, finished: false, killed: 0, total: 0, leakedCount: 0, flags: {}, enemies: [], allyUnits: [],
      snapshot: () => ({}), drainEvents: () => [], fieldMeta: () => ({ units: [] }), getPlayer: () => null,
    };
    const sim = {
      ds: {},
      spec: { createBattleFromSpec: () => battle, attachLpMeter: () => ({ lp: 0 }), battleProgress: () => ({}) },
    };
    const worker = createSimWorker({ loadSim: async () => sim });
    const before = currentBondLayerCap();
    t.after(() => setBondLayerCap(before));
    await worker('load', [{ cs: 'a'.repeat(64), data: { marker: true } }]);
    await worker('start', [{ battleId: 'zj', players: [], kind: 'normal' }, { bondLayerCap: 9999 }]);
    assert.equal(currentBondLayerCap(), 9999, '工人线程里的 layerGainRoom 闸抬到 9999');
    // 同一个 worker 会留给下一局（simHost 的 parked 复用）：官方局不带上限时必须退回 999，不能残留炸惊的 9999
    await worker('start', [{ battleId: 'plain', players: [], kind: 'normal' }, null]);
    assert.equal(currentBondLayerCap(), BOND_LAYER_CAP, '没带上限的 b.start 把闸收回官方 999');
  });
});
