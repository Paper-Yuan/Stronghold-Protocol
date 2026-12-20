// test/content/zj-fix-jizhong-battle.test.js — 炸惊模拟 惊变「集中一点」(`jibian_jizhongyidian`) 的**战斗侧 + 结算落层**。
//
// 卡面（`data/config.json` → `modes.mode_single_zhajing.jibian.pool[]`）：
//   「接下来的三个回合，你所有的叠层效果都只会给到你已激活盟约中层数最高的盟约。」
//
// 整备期那一半（`server/match/player/economy.js` 的 `addLayers` → `jizhongyidianTarget`，test/content/zj-fix-cards-a.test.js）
// 之外的另外两处：
//   ① 战斗内加层：`server/sim/battle/economy.js` 的 `addLayers` → `_jizhongyidianTarget`（窗口末回合由
//      `PlayerBattleInput.jizhongyidianUntil` 下发，writer = `server/match/player/round.js` 的 `battleInput`）；
//   ② 结算落层：`server/match/match/common.js` 的 `commitBattleLayerGains` → `jizhongyidianMergedGains`（这一场
//      `reason === 'battle'` 的 gains 合成一笔投给同一目标）。
// 两边用的是**同一个纯函数**（`jizhongyidianTarget`：最高的已激活盟约，并列取盟约表里靠前的那个），所以这里也断言并列口径。
// 断言的都是具体 id / 具体数字，不是「没抛异常」。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeBattle } from '../helpers/battleHarness.js';
import { makeMatch } from '../match/harness.js';
import { buildBattleSpec } from '../../server/sim/spec.js';
import { commitBattleLayerGains, jizhongyidianMergedGains } from '../../server/match/match/common.js';

const WINDOW_KEY = 'jibian:jizhongyidian:until';

/** 开战快照的三条盟约：yanShip 最高(40)、egirShip 层数更高但**没激活**（不能被选中）。 */
const bondsOf = () => ({
  yanShip: { count: 3, active: true, tier: 1, layers: 40 },
  preciShip: { count: 2, active: true, tier: 1, layers: 10 },
  egirShip: { count: 4, active: false, tier: 0, layers: 900 },
});

/**
 * 一场只有一名玩家的平地战斗，开战快照 = bondsOf()；`until` = 窗口末回合（`null` ⇒ 战斗输入里连这个键都没有 = 没抽到
 * 这张卡 / 官方四档 / 湮灭 / 超限 / 同盟的形状）。
 */
function battleWithWindow({ until = 6, round = 5, effects = ['jibian_jizhongyidian'], bonds = bondsOf() } = {}) {
  return makeBattle({
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0, units: [], bonds,
      playerEffects: effects.map((id) => ({ key: 'jibian:' + id })),
      ...(until == null ? {} : { jizhongyidianUntil: until }),
    }],
    round,
    modeId: 'mode_single_zhajing',
    seed: 7,
    autoFinish: false,
    timeLimit: 600,
  });
}

/** 结算落层的宿主：`commitBattleLayerGains` 只碰 gd / ps.m.round / counters / bonds / layers / dispatch。 */
function settleHost({ round = 5, until = 6, layers = { yanShip: 40, preciShip: 10, egirShip: 900 } } = {}) {
  const gd = { bond: (id) => ({ bondId: id }), regulationLayers: false };
  const ps = {
    playerId: 'p1',
    m: { round },
    counters: until == null ? {} : { [WINDOW_KEY]: until },
    bonds: { yanShip: { active: true }, preciShip: { active: true }, egirShip: { active: false } },
    layers: { ...layers },
  };
  const commit = (gains) => {
    const calls = [];
    commitBattleLayerGains(gd, ps, gains, (_p, hook, ev) => calls.push({ hook, ...ev }));
    return calls;
  };
  return { ps, commit };
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// (a) 战斗侧：窗口期内整场战斗的加层都只进「已激活盟约中层数最高的那个」

test('集中一点 · 战斗侧：窗口内整场战斗的叠层只进最高盟约，原盟约一分不加', () => {
  const h = battleWithWindow({ until: 6, round: 5 });
  const b = h.b;
  assert.equal(b.addLayers('p1', 'preciShip', 10, 'garrison'), 10);
  assert.equal(b.getPlayer('p1').bonds.preciShip.layers, 10, '原盟约(10)没加');
  assert.equal(b.getPlayer('p1').bonds.yanShip.layers, 50, '改投到最高的 yanShip(40→50)');
  assert.equal(b.getPlayer('p1').bonds.egirShip.layers, 900, '层数最高但没激活的盟约不可能是目标');
  // 同一场战斗里的第二、三笔也投给它（目标在本场只挑一次）
  assert.equal(b.addLayers('p1', 'egirShip', 5, 'garrison'), 5);
  assert.equal(b.addLayers('p1', 'preciShip', 5, 'garrison'), 5);
  assert.equal(b.getPlayer('p1').bonds.yanShip.layers, 60);
  assert.equal(b.getPlayer('p1').bonds.preciShip.layers, 10);
  assert.deepEqual(b._pp('p1').layerGains, { yanShip: 20 }, '战斗账本（结算读的那一份）也只有这一笔');
});

test('集中一点 · 战斗侧：并列时照纯函数的既有规则（取盟约表里靠前的那个）', () => {
  // preciShip 与 yanShip 同为最高层：`bonds` 的键序里 yanShip 在前 ⇒ 目标是 yanShip
  const h = battleWithWindow({ until: 6, bonds: { ...bondsOf(), preciShip: { count: 2, active: true, tier: 1, layers: 40 } } });
  h.b.addLayers('p1', 'preciShip', 3, 'garrison');
  assert.equal(h.b.getPlayer('p1').bonds.yanShip.layers, 43, '并列时取键序靠前的 yanShip');
  assert.equal(h.b.getPlayer('p1').bonds.preciShip.layers, 40);
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// (b) 结算落层：这一场 reason='battle' 的 gains 合成一笔

test('集中一点 · 结算落层：这一场的 gains 合成一笔投给同一目标（reason 仍是 battle）', () => {
  const { ps, commit } = settleHost({ until: 6, round: 5 });
  const calls = commit({ preciShip: 7, swiftShip: 3 });
  assert.equal(calls.length, 1, '两笔合成一次落层');
  assert.equal(calls[0].hook, 'onLayers');
  assert.equal(calls[0].bondId, 'yanShip', '投给最高的已激活盟约');
  assert.equal(calls[0].reason, 'battle');
  assert.equal(calls[0].from, 40);
  assert.equal(calls[0].to, 50, '7+3 一起落在 yanShip 上');
  assert.equal(ps.layers.preciShip, 10, '原盟约一分没加');
  assert.equal(ps.layers.swiftShip, undefined);

  // 改投之后照样受落层的层数上限约束（官方 999；炸惊的 9999 由 gd.bondLayerCap 走同一条线）
  const capped = settleHost({ layers: { yanShip: 995, preciShip: 10, egirShip: 900 } });
  const c2 = capped.commit({ preciShip: 7, swiftShip: 3 });
  assert.equal(c2.length, 1);
  assert.equal(c2[0].to, 999);
  assert.equal(capped.ps.layers.preciShip, 10);
});

test('集中一点 · 结算落层：战斗侧已经改投过（只有一笔且就在目标上）时原样返回，不重复派发', () => {
  const { ps, commit } = settleHost({ until: 6, round: 5 });
  const gains = { yanShip: 20 };
  assert.equal(jizhongyidianMergedGains(ps, gains), gains, '同一个对象：循环与派发与改前逐字节相同');
  assert.equal(commit(gains).length, 1);
  assert.equal(ps.layers.yanShip, 60);
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// (c) 窗口外 / 没这张卡：战斗侧与结算落层都照常各回各的

test('集中一点：窗口外 / 没这张卡时战斗侧照常各回各的盟约', () => {
  // 窗口已过：until 不再 > 战斗的 round
  const past = battleWithWindow({ until: 5, round: 5 });
  past.b.addLayers('p1', 'preciShip', 10, 'garrison');
  assert.equal(past.b.getPlayer('p1').bonds.preciShip.layers, 20, '窗口外按原样加');
  assert.equal(past.b.getPlayer('p1').bonds.yanShip.layers, 40);

  // 没这张卡：战斗输入里连 jizhongyidianUntil 都没有（官方四档 / 湮灭 / 超限 / 同盟 / 没抽到的炸惊局）
  const none = battleWithWindow({ until: null });
  none.b.addLayers('p1', 'preciShip', 10, 'garrison');
  assert.equal(none.b.getPlayer('p1').bonds.preciShip.layers, 20);
  assert.deepEqual(none.b._pp('p1').layerGains, { preciShip: 10 });
});

test('集中一点：窗口外 / 没这张卡时结算落层照常各自回原盟约', () => {
  const past = settleHost({ until: 5, round: 5 });
  const calls = past.commit({ preciShip: 7, swiftShip: 3 });
  assert.deepEqual(calls.map((c) => c.bondId), ['preciShip', 'swiftShip'], '各自回到原盟约');
  assert.deepEqual(calls.map((c) => c.reason), ['battle', 'battle']);
  assert.equal(past.ps.layers.preciShip, 17);
  assert.equal(past.ps.layers.swiftShip, 3);
  assert.equal(past.ps.layers.yanShip, 40, '窗口外不碰最高盟约');

  const none = settleHost({ until: null });
  const c2 = none.commit({ preciShip: 7 });
  assert.deepEqual(c2.map((c) => c.bondId), ['preciShip']);
  assert.equal(none.ps.layers.preciShip, 17);
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// (d) 下发链路：battleInput → BattleSpec → 战斗（同一份 spec 也发给客户端，所以两端算出来的目标一致）

test('集中一点：battleInput 把窗口末回合带进战斗输入与 spec；没有这张卡时不加这个键', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', seed: 7 }).start();
  const m = h.m;
  const reach = () => m.phase === 'PREP' && m.round === 1;
  for (let i = 0; i < 200000 && !reach(); i++) {
    const p = m.players.get('p_0');
    if (m.phase === 'INFO_CHECK' && !p.infoReady) m.handle('p_0', { t: 'g.infoReady' });
    if (m.phase === 'BAND_DRAFT' && m.draftTurn() === 'p_0') m.handle('p_0', { t: 'g.band', bandId: 'band_bldsk' });
    if (m.phase === 'SP_DRAFT' && m.spTurn() === 'p_0') {
      const idx = m.sp.cards.map((c) => c.idx).find((k) => m.sp.taken[k] == null);
      if (idx != null) m.handle('p_0', { t: 'g.choice', idx });
    }
    if (!h.sched.runNext()) break;
  }
  assert.ok(reach(), `没走到 R1 休整期（停在 ${m.phase} R${m.round}）`);
  const ps = m.players.get('p_0');

  // 没有这张卡（计数器不存在）⇒ 战斗输入里没有这个键（逐字节等于改前）
  assert.equal('jizhongyidianUntil' in ps.battleInput({ side: 'L', colOffset: 0 }), false);

  // 抽到这张卡：窗口末回合 = 抽到的回合 + 3（卡面「接下来的三个回合」）
  ps.counters[WINDOW_KEY] = m.round + 3;
  const input = ps.battleInput({ side: 'L', colOffset: 0 });
  assert.equal(input.jizhongyidianUntil, m.round + 3);
  // spec 是 JSON 往返（服务端与客户端同一份），这个键必须活下来
  const spec = buildBattleSpec({ players: [input], round: m.round, modeId: m.modeId, stageId: m.stageId });
  assert.equal(spec.players[0].jizhongyidianUntil, m.round + 3);
});
