// test/match/overlimit-hidden-core.test.js — 超限模式的 R15 隐秘核心：战绩要落到结果（业主 2026-11-02
// 「隐秘回合不该显示？？」「隐秘boss看不见」）。
//
// 超限的时间轴（docs/proposals/OVERLIMIT.md §1.2）是 R1–R14 常规 → R15 隐秘核心 → R16 起无限段。R15 确实会打，
// 服务端也真的刷出隐秘领袖（hiddenBossId，boss_8 假想敌：胄），但超限的两条捷径分支此前都不记 hiddenReached /
// hiddenCleared：结局牌写成「击败了敌方领袖！」而不是「击败了全部领袖！」，结算 / 结果页的隐秘 boss 徽章也永远不出现。
// 这个文件钉住：
//   ① R14 胜利 → R15 是 HIDDEN_CORE，hiddenReached=true，战场 kind='hidden'，领袖是 hiddenBossId；
//   ② 打穿 R15 → R16 照常继续，hiddenCleared=true；
//   ③ 结束时 outcome / m.result 带上 hiddenReached / hiddenCleared / hiddenBossId（结算页据此画隐秘 boss 徽章）；
//   ④ 普通模式（不满足隐秘核心解锁条件的局）行为不变。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { PHASE } from '../../shared/constants.js';

const SCRIPT = () => ({ duration: 2, leaks: {}, bossDps: 1e9 });

/** 超限单人，自动托管，走到 R15 的隐秘核心。 */
function toHiddenCore() {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', humans: 1, seed: 11, fake: true, script: SCRIPT });
  h.start();
  h.autoHumans();
  h.toPrep(14);
  const ok = h.drive(() => h.m.phase === PHASE.HIDDEN_CORE || h.ended != null, { maxSteps: 2e6 });
  assert.ok(ok, `没进到隐秘核心（phase ${h.m.phase} R${h.m.round}${h.ended ? ' ended' : ''}）`);
  return h;
}

test('① R14 胜利后进入 R15 隐秘核心：hiddenReached、hidden 战场、隐秘领袖都在', () => {
  const h = toHiddenCore();
  const m = h.m;
  assert.equal(m.round, 15);
  assert.equal(m.phase, PHASE.HIDDEN_CORE);
  assert.equal(m.hiddenReached, true, '进入隐秘核心就要记下来（结局牌 / 结算页读它）');
  assert.equal(m.gd.hiddenRound, 15);
  assert.equal(m.hiddenBossId, 'boss_8', '隐秘领袖 = 假想敌：胄');
  assert.deepEqual(m.fields.map((f) => f.kind), ['hidden'], 'R15 是隐秘核心战场，不是普通作战');
  const bopts = m.fields[0].battle ? m.fields[0].battle.opts : null;
  if (bopts) {
    assert.equal(bopts.kind, 'hidden');
    assert.equal(bopts.bossId, 'boss_8');
    assert.ok((bopts.spawns || []).some((s) => s.tag === 'boss'), '隐秘领袖的 spawn 必须在（客户端据此画 boss）');
  }
  m.dispose();
});

test('② 打穿隐秘核心后本局继续到 R16，并记下 hiddenCleared', () => {
  const h = toHiddenCore();
  const m = h.m;
  const ok = h.drive(() => (m.round >= 16 && m.phase === PHASE.PREP) || h.ended != null, { maxSteps: 2e6 });
  assert.ok(ok, '没能从隐秘核心走到 R16');
  assert.equal(m.round, 16);
  assert.equal(m.phase, PHASE.PREP);
  assert.equal(m.hiddenCleared, true, '隐秘核心打穿之后本局还继续，必须记在 Match 上');
  m.dispose();
});

test('③ 结束时的 outcome / m.result 带隐秘核心战绩与隐秘领袖（结算页据此画徽章）', () => {
  const h = toHiddenCore();
  const m = h.m;
  h.drive(() => (m.round >= 16 && m.phase === PHASE.PREP) || h.ended != null, { maxSteps: 2e6 });
  m.finish({ victory: true, reason: 'retreat' });
  assert.equal(m.outcome.hiddenReached, true);
  assert.equal(m.outcome.hiddenCleared, true);
  const r = m.lastResultMsg;
  assert.equal(r.hiddenReached, true);
  assert.equal(r.hiddenCleared, true);
  assert.equal(r.hiddenBossId, 'boss_8', '结果帧带隐秘领袖 id（screens/result.js、settle.js 读它）');
  assert.equal(r.roundsPassed, m.round, '超限的回合数仍是实际回合（不受 hiddenCleared 影响）');
  m.dispose();
});

test('④ 普通模式不变：不满足隐秘核心条件时 R14 胜利直接结束，hiddenReached 仍为 false', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ABYSS', humans: 1, seed: 11, fake: true, script: SCRIPT });
  h.start();
  h.autoHumans();
  h.toPrep(14);
  h.drive(() => h.ended != null, { maxSteps: 2e6 });
  assert.ok(h.ended, '普通局应当结束');
  assert.equal(h.m.hiddenReached, false, '没有 350 层时进不了隐秘核心');
  assert.equal(h.m.lastResultMsg.hiddenReached, false);
  h.m.dispose();
});
