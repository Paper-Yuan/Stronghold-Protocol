// test/match/overlimit-layer-cap.test.js — 超限模式的盟约层数上限 9999（业主 2026-11-02「超限模式的层数上限为9999」）。
//
// 背景：`shared/constants.js` 的 layerGainRoom 是官方 999 的闸，`gd.bondLayerCap` 是「本模式自己的上限」
// （炸惊 规则1 的机制）。超限此前只把 9999 塞进 **客户端战斗** 的 b.start（clientCombat），服务端的整备期叠层、
// 结算落库、联防、客户端战绩上限与审计仍然按 999 闸 —— 层数在 999 就被吃掉，9999 从未真正生效。
// 现在超限把 `gd.bondLayerCap` 报成 INFINITE_BOND_LAYER_CAP，并随战斗 flags 下发（普通 / 湮灭 / 炸惊读到的仍是
// 原值；进程级 currentBondLayerCap 不动，所以同进程的普通房间不受影响）。
//
// 断言：
//   ① gd.bondLayerCap：超限 9999，普通 null；进程级上限仍是 999；
//   ② 整备期 PlayerState.addLayers：999 + 5 = 1004，9999 之后 0；普通模式仍停在 999；
//   ③ 战斗 flags 带 bondLayerCap 9999（服务端跑的战斗也一样）；
//   ④ 结算 settle：战斗报上来的 +50 在 999 层上落成 1049；普通模式仍是 999；
//   ⑤ invariants：超限 1000 层不报错、10000 层报错；普通模式 1000 层照旧报错。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { collectViolations } from '../../server/match/invariants.js';
import { BOND_LAYER_CAP, currentBondLayerCap } from '../../shared/constants.js';
import { INFINITE_BOND_LAYER_CAP } from '../../shared/infiniteMode.js';

const BOND = 'yanShip';
const SCRIPT = () => ({ duration: 2, leaks: {}, bossDps: 1e9 });

const overlimit = (extra = {}) => makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', humans: 1, seed: 11, fake: true, script: SCRIPT, ...extra });
const normal = (extra = {}) => makeMatch({ mode: 'solo', difficulty: 'ABYSS', humans: 1, seed: 11, fake: true, script: SCRIPT, ...extra });

test('① gd.bondLayerCap：超限 9999，普通 null；进程级上限不被抬高', () => {
  const before = currentBondLayerCap();
  const inf = overlimit().start();
  assert.equal(inf.m.gd.bondLayerCap, INFINITE_BOND_LAYER_CAP);
  assert.equal(inf.m.gd.bondLayerCap, 9999);
  const plain = normal().start();
  assert.equal(plain.m.gd.bondLayerCap, null, '普通模式没有模式上限（仍是 999）');
  assert.equal(currentBondLayerCap(), before, '不抬进程级上限：同进程的普通房间不受影响');
  inf.m.dispose();
  plain.m.dispose();
});

test('② 整备期 addLayers：超限 999 + 5 = 1004、9999 之后 0；普通模式仍停在 999', () => {
  const inf = overlimit().start();
  inf.toPrep(1);
  const ip = inf.ps('p_0');
  ip.layers[BOND] = BOND_LAYER_CAP;
  assert.equal(ip.addLayers(BOND, 5), 5, '超限：999 + 5 = 1004');
  assert.equal(ip.layers[BOND], BOND_LAYER_CAP + 5);
  ip.layers[BOND] = 9999;
  assert.equal(ip.addLayers(BOND, 5), 0, '超限：到 9999 就不再涨');
  assert.equal(ip.layers[BOND], 9999);

  const plain = normal().start();
  plain.toPrep(1);
  const pp = plain.ps('p_0');
  pp.layers[BOND] = BOND_LAYER_CAP;
  assert.equal(pp.addLayers(BOND, 5), 0, '普通模式：停在 999');
  assert.equal(pp.layers[BOND], BOND_LAYER_CAP);
  inf.m.dispose();
  plain.m.dispose();
});

test('③ 战斗 flags：超限的普通 / Boss 战场都带 bondLayerCap 9999；普通模式没有这个键', () => {
  const caps = [];
  const inf = overlimit();
  const m = inf.m;
  const orig = m.newBattle.bind(m);
  m.newBattle = (opts) => { caps.push({ round: m.round, kind: opts.kind, cap: opts.flags && opts.flags.bondLayerCap }); return orig(opts); };
  inf.start();
  inf.toPrep(1);
  // 跑完 R1（instant 的假战可能一步跨过 COMBAT，所以以回合推进为准）
  inf.drive(() => m.round > 1 || inf.ended != null, { maxSteps: 2e6 });
  assert.ok(caps.length > 0, '至少建了一场战斗');
  for (const c of caps) assert.equal(c.cap, 9999, `R${c.round} ${c.kind}: flags.bondLayerCap 必须是 9999`);
  m.dispose();

  const plainCaps = [];
  const plain = normal();
  const pm = plain.m;
  const origP = pm.newBattle.bind(pm);
  pm.newBattle = (opts) => { plainCaps.push(opts.flags && opts.flags.bondLayerCap); return origP(opts); };
  plain.start();
  plain.toPrep(1);
  plain.drive(() => pm.round > 1 || plain.ended != null, { maxSteps: 2e6 });
  assert.ok(plainCaps.length > 0);
  for (const cap of plainCaps) assert.equal(cap, undefined, '普通模式的 flags 不长出 bondLayerCap');
  pm.dispose();
});

test('④ 结算：战斗报上来的 +50 在 999 层上落成 1049（普通模式仍是 999）', () => {
  const run = (opts) => {
    const h = makeMatch({ ...opts, fake: true, script: () => ({ layerGains: { p_0: { [BOND]: 50 } } }) }).start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    ps.layers[BOND] = BOND_LAYER_CAP;
    ps.recompute();
    assert.ok(h.drive(() => h.m.round > 1 || h.ended != null, { maxSteps: 2e6 }), '跑完 R1');
    const out = { layers: ps.layers[BOND], h };
    return out;
  };
  const inf = run({ mode: 'solo_infinite', difficulty: 'ABYSS', humans: 1, seed: 7 });
  assert.equal(inf.layers, BOND_LAYER_CAP + 50, `超限：999 + 50 = 1049（实际 ${inf.layers}）`);
  inf.h.m.dispose();
  const plain = run({ mode: 'solo', difficulty: 'ABYSS', humans: 1, seed: 7 });
  assert.equal(plain.layers, BOND_LAYER_CAP, `普通：仍停在 999（实际 ${plain.layers}）`);
  plain.h.m.dispose();
});

test('⑤ invariants：超限 1000 层合法、10000 层报错；普通 1000 层照旧报错', () => {
  const violationsAt = (opts, layers) => {
    const h = makeMatch({ ...opts, fake: true }).start();
    h.toPrep(1);
    const ps = h.ps('p_0');
    ps.layers[BOND] = layers;
    ps.recompute();
    const out = collectViolations(h.m).filter((v) => v.includes('layers'));
    h.m.dispose();
    return out;
  };
  assert.deepEqual(violationsAt({ mode: 'solo_infinite', difficulty: 'ABYSS', humans: 1, seed: 7 }, 1000), [], '超限 1000 层合法');
  assert.equal(violationsAt({ mode: 'solo_infinite', difficulty: 'ABYSS', humans: 1, seed: 7 }, 10000).length, 1, '超限 10000 层超上限');
  assert.equal(violationsAt({ mode: 'solo', difficulty: 'ABYSS', humans: 1, seed: 7 }, 1000).length, 1, '普通模式仍然 999');
});
