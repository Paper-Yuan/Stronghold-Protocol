// test/content/zj-fix-greatseal-bridge.test.js — 伟大封印「战斗 → 整备期」回流的两条通道（2026-12-18）：
//   ① 服务端跑的战斗：match/combat.js 直接读 battle.__greatSealBan；
//   ② 客户端战斗（f.battle === null）：只能靠结果里的 perPlayer[p].greatSealBan（sim/battle/lifecycle.js 写入）。
// 两条都只在真正触发时才有这个键；官方局结果为逐字节不变。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeBattle } from '../helpers/battleHarness.js';
import { makeMatch } from '../match/harness.js';

function battleOf() {
  const h = makeBattle({ units: [{ chessId: 'chess_char_1_01_a', row: 9, col: 6 }], seed: 7, modeId: 'mode_single_zhajing', autoFinish: false, timeLimit: 60 });
  return h.b;
}

test('① 战斗结果：battle.__greatSealBan 写进 perPlayer[pid].greatSealBan；没触发时没有这个键', () => {
  const b = battleOf();
  const pid = b.players[0].playerId;
  const clean = b._buildResult();
  assert.equal(clean.perPlayer[pid].greatSealBan, undefined, '没触发 ⇒ 官方结果不变');

  b.__greatSealBan = { playerId: pid, round: 3 };
  const res = b._buildResult();
  assert.equal(res.perPlayer[pid].greatSealBan, 3);
  for (const other of Object.keys(res.perPlayer)) {
    if (other !== pid) assert.equal(res.perPlayer[other].greatSealBan, undefined, '别人的结果不带');
  }
});

test('② 客户端战斗回流：_collectSimErrors 读 perPlayer.greatSealBan 写进玩家状态', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING' });
  const ps = [...h.m.players.values()][0];
  assert.equal(ps.mem && ps.mem.greatSealBanRound, undefined);
  h.m._collectSimErrors({ battle: null }, { perPlayer: { [ps.playerId]: { greatSealBan: 4 } }, errors: 0 });
  assert.equal(ps.mem.greatSealBanRound, 4, '客户端战斗结果也能带回整备期');
});

test('官方局：没有 perPlayer.greatSealBan 时玩家状态不变', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'NORMAL' });
  const ps = [...h.m.players.values()][0];
  h.m._collectSimErrors({ battle: null }, { perPlayer: { [ps.playerId]: { leaked: [] } }, errors: 0 });
  assert.equal(ps.mem && ps.mem.greatSealBanRound, undefined);
});
