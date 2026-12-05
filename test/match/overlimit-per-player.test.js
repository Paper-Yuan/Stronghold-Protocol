// test/match/overlimit-per-player.test.js — 超限模拟「词条」**每人一份**：各玩家独立抽选、效果各自独立（业主 2026-11-02）。
//
// 业主报的现象：超限局里「词条选择」看起来是共享的 —— 全房同一手候选、同一份已选、效果也一起生效。根因是三层都挂在
// 房间级：`enterRelicDraft` 只抽一次 3 张给全房（`m.sp.cards`）、`m.relicsOverlimit.{picked,negPicked}` 是单一对象、
// battleInput / 整备期钩子 / LC-SP1 的 +10 都读房间状态（见 handoff/overlimit-per-player/REPORT.md）。
//
// 现在：候选 = `ps.relicDraft`（每人一手，只进 m.private），已选 = `ps.relicsOverlimit`，match 级只剩
// `m.relicDraftRounds` 排期。这里是双人房（coop_infinite）的验收：
//   1. 两人各抽一手（公开帧不带牌、私有视图互不泄漏）；
//   2. 各选不同词条 → 各自只吃自己的效果（battleInput / 失效条款 / 整备期收入）；
//   3. 同一张词条两个人可以各选一次（无放回只在自己的池子里成立）；
//   4. 单人局沿用旧 RNG salt ⇒ 抽到的牌与改动前逐字节相同（「单人无变化」的证据）。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  RELIC_CARD_FAMILY, drawRelicCards, drawRelicHand, negativeBattleList, overlimitActiveIds,
  overlimitBattleList, relicPool, relicRng, relicTable,
} from '../../server/match/relicsOverlimit.js';
import { makeMatch } from './harness.js';

const BAND = 'band_bldsk';
const isRelicDraft = (h) => h.m.phase === 'SP_DRAFT' && h.m.sp && h.m.sp.family === RELIC_CARD_FAMILY;

/**
 * 推进到 `pred` 成立，但**不替玩家选词条**（词条三选一要由测试自己点）—— 其它阶段（信息确认 / 选盟约 / 机变 / 整备）
 * 照常自动作答。harness 的 h.drive 会把词条也一并选掉，这里要的是「停在浮层上」的那一帧。
 */
function driveTo(h, pred, label) {
  for (let i = 0; i < 200000; i++) {
    if (pred()) return h;
    if (h.ended) break;
    for (const ps of h.m.players.values()) {
      if (ps.isBot || ps.left) continue;
      if (h.m.phase === 'INFO_CHECK' && !ps.infoReady) h.m.handle(ps.playerId, { t: 'g.infoReady' });
      if (h.m.phase === 'BAND_DRAFT' && h.m.draftTurn() === ps.playerId) h.m.handle(ps.playerId, { t: 'g.band', bandId: BAND });
      // 旧版词条抉择（TRAIT_DRAFT）已按业主 2026-11-02 删除，这里没有对应分支要替玩家作答
      if (h.m.phase === 'SP_DRAFT' && h.m.sp && h.m.sp.family !== RELIC_CARD_FAMILY && h.m.spTurn() === ps.playerId) {
        const idx = h.m.sp.cards.map((c) => c.idx).find((k) => h.m.sp.taken[k] == null);
        if (idx != null) h.m.handle(ps.playerId, { t: 'g.choice', idx });
      }
      if (h.m.phase === 'PREP' && ps.alive && !ps.ready) {
        if (ps.personalChoice) h.m.handle(ps.playerId, { t: 'g.choice', idx: 0, choiceId: ps.personalChoice.id });
        if (!ps.tempEmpty) ps.resolveTemp();
        h.m.handle(ps.playerId, { t: 'g.ready', ready: true });
      }
    }
    if (pred()) return h;
    if (!h.sched.runNext()) break;
  }
  assert.ok(pred(), `${label}（phase ${h.m.phase} R${h.m.round}${h.ended ? ', ended' : ''}）`);
  return h;
}

/** 双人超限房（R3 的词条三选一就停在浮层上，谁都没选）。 */
function twoHumanRoom(seed = 21) {
  const h = makeMatch({
    mode: 'coop_infinite', difficulty: 'HARD', humans: 2, seed, fake: true,
    script: () => ({ duration: 1, leaks: {}, bossDps: 1e9 }),
  }).start();
  driveTo(h, () => isRelicDraft(h) && h.m.round === 3, 'R3 应该开词条三选一');
  return h;
}

const hand = (h, pid) => {
  const d = h.ps(pid).relicDraft;
  return d && Array.isArray(d.cards) ? d.cards.map((c) => c.id) : [];
};
const privRelics = (h, pid) => h.ps(pid).privateView().relicsOverlimit;

/** 公开帧里有没有出现这些 id（别人不该看到我的候选 / 已选）。 */
const publicMentions = (h, ids) => h.bc
  .filter((msg) => msg.t === 'm.public')
  .filter((msg) => ids.some((id) => JSON.stringify(msg).includes(id)));

test('双人房：每人一手候选（公开帧不带牌、m.private 互不泄漏），各自只看到自己的三张', () => {
  const h = twoHumanRoom();
  const p0 = 'p_0';
  const p1 = 'p_1';

  // 阶段骨架：order 是两名玩家，但**一张候选都不在公开帧里**
  assert.deepEqual(h.m.sp.order.slice().sort(), [p0, p1]);
  assert.equal(h.m.sp.cards.length, 0, 'm.sp.cards 为空（候选在 ps.relicDraft）');
  const pubFrame = [...h.bc].reverse().find((msg) => msg.t === 'm.public' && msg.sp && msg.sp.family === RELIC_CARD_FAMILY);
  assert.deepEqual(pubFrame.sp.cards, [], 'm.public.sp 不带候选');
  assert.equal('cards' in h.ps(p0).privateView().relicsOverlimit, false, '私有视图的 relicsOverlimit 形状不变（没有 cards）');

  // 每人一手，各自三张；卡片是词条卡（kind: 'overlimit'）
  assert.equal(hand(h, p0).length, 3, `${p0} 一手三张`);
  assert.equal(hand(h, p1).length, 3, `${p1} 一手三张`);
  for (const c of h.ps(p0).relicDraft.cards) assert.equal(c.kind, 'overlimit');

  // 两份状态是**各自的对象**（不是同一份）
  assert.notEqual(h.ps(p0).relicsOverlimit, h.ps(p1).relicsOverlimit, '不是同一份已选');
  assert.notEqual(h.ps(p0).relicDraft, h.ps(p1).relicDraft, '不是同一手候选');

  // 视图：各自私有视图里只有自己那一手；两边都还没选
  const v0 = h.ps(p0).privateView();
  const v1 = h.ps(p1).privateView();
  assert.deepEqual(v0.relicDraft.cards.map((c) => c.id), hand(h, p0));
  assert.deepEqual(v1.relicDraft.cards.map((c) => c.id), hand(h, p1));
  assert.deepEqual(privRelics(h, p0).picked, []);
  assert.deepEqual(privRelics(h, p1).picked, []);
  assert.equal(privRelics(h, p0).pool.length, 36, '各自的池子都是全表（谁都还没选）');
  assert.equal(privRelics(h, p1).pool.length, 36);

  // 公开帧里一个候选 id 都没有（两人合起来六张）
  const allIds = [...hand(h, p0), ...hand(h, p1)];
  assert.deepEqual(publicMentions(h, allIds), [], '公开帧不泄漏候选');
  h.m.dispose();
});

test('双人房：两人各选不同词条 —— 先选的人不会把牌拿走，各自只记自己的；选完才收尾', () => {
  const h = twoHumanRoom();
  const p0 = 'p_0';
  const p1 = 'p_1';
  const h0 = hand(h, p0);
  const h1 = hand(h, p1);
  // 各选一张**不同**的（万一两手牌完全相同，就用不同的下标）
  const idx0 = 0;
  const idx1 = h1.findIndex((id) => id !== h0[idx0]);
  assert.ok(idx1 >= 0, '两人各有一张不同的可选卡');
  const pick0 = h0[idx0];
  const pick1 = h1[idx1];

  assert.deepEqual(h.m.handle(p0, { t: 'g.choice', idx: idx0 }), { ok: true });
  // 选完一手即收起：p_0 的候选消失、p_1 的三张原样还在
  assert.equal(h.ps(p0).relicDraft, null, 'p_0 的手牌用完即弃');
  assert.equal('relicDraft' in h.ps(p0).privateView(), false, 'p_0 的私有视图不再带候选');
  assert.deepEqual(hand(h, p1), h1, 'p_0 的选择没有动到 p_1 的候选');
  assert.equal(h.m.phase, 'SP_DRAFT', '还有一个人没选，阶段不收尾');
  assert.deepEqual(h.m.sp.picks, { [p0]: idx0 });

  // 公开状态位：选过的人 ready、没选的人 deciding（不再按轮次判；markPublic 是下一拍才发，所以直接读 publicView）
  const pub = h.m.publicView();
  const st = Object.fromEntries(pub.players.map((p) => [p.playerId, p.status]));
  assert.equal(st[p0], 'ready');
  assert.equal(st[p1], 'deciding');

  assert.deepEqual(h.m.handle(p1, { t: 'g.choice', idx: idx1 }), { ok: true });
  // 两人都选完 ⇒ 收尾：词条三选一让出阶段（同一回合接着开既有的机变，所以 sp 可能是下一份 draft，但不再是 overlimit）
  assert.notEqual(h.m.sp && h.m.sp.family, RELIC_CARD_FAMILY, '词条三选一已收尾');
  assert.equal(h.ps(p0).relicDraft, null);
  assert.equal(h.ps(p1).relicDraft, null);

  // 各自的已选：一人一张，互不相同，互不包含
  assert.deepEqual(privRelics(h, p0).picked, [pick0]);
  assert.deepEqual(privRelics(h, p1).picked, [pick1]);
  assert.equal(privRelics(h, p0).picked.includes(pick1), false, 'p_0 没有拿到 p_1 那条');
  assert.equal(privRelics(h, p1).picked.includes(pick0), false, 'p_1 也没有拿到 p_0 那条');

  // 战斗输入：各拿各的（同一个 at = 3）
  assert.deepEqual(overlimitBattleList(h.ps(p0)), [{ id: pick0, at: 3 }]);
  assert.deepEqual(overlimitBattleList(h.ps(p1)), [{ id: pick1, at: 3 }]);
  assert.deepEqual(h.ps(p0).battleInput().relicsOverlimit, [{ id: pick0, at: 3 }]);
  assert.deepEqual(h.ps(p1).battleInput().relicsOverlimit, [{ id: pick1, at: 3 }]);
  assert.deepEqual(overlimitActiveIds(h.ps(p0)), [pick0]);
  assert.deepEqual(overlimitActiveIds(h.ps(p1)), [pick1]);

  // 公开帧里依旧看不到任何一个人的已选 id
  assert.deepEqual(publicMentions(h, [pick0, pick1]), [], '公开帧不泄漏已选');
  h.m.dispose();
});

test('双人房：同一张词条两个人可以各选一次（无放回只在自己的池子里成立）', () => {
  const h = twoHumanRoom();
  // 直接摆好：两人都还没选，各自池子里都有 LC-002
  const card = { id: 'LC-002', group: 'lc', impl: 'bleed', negative: false };
  assert.equal(h.m.takeOverlimitRelic(h.ps('p_0'), card), true, 'p_0 选走 LC-002');
  assert.equal(h.m.takeOverlimitRelic(h.ps('p_0'), card), false, 'p_0 同一条不叠加两份');
  assert.equal(h.m.takeOverlimitRelic(h.ps('p_1'), card), true, 'p_1 也选走同一条：两人各自的无放回互不影响');
  assert.deepEqual(privRelics(h, 'p_0').picked, ['LC-002']);
  assert.deepEqual(privRelics(h, 'p_1').picked, ['LC-002']);
  h.m.dispose();
});

test('双人房：效果各自独立 —— LC-SP1 的 +10 只发给选它的那个人；失效条款也只按自己的清单判', () => {
  const h = twoHumanRoom();
  const p0 = h.ps('p_0');
  const p1 = h.ps('p_1');
  const f0 = p0.funds;
  const f1 = p1.funds;
  assert.equal(h.m.takeOverlimitRelic(p0, { id: 'LC-SP1', group: 'sp', impl: 'stat_fund' }), true);
  assert.equal(p0.funds, f0 + 10, '选走 LC-SP1 的人 +10 资金');
  assert.equal(p1.funds, f1, '队友一分钱都没多（改动前是全房各 +10）');

  // 失效条款（FGO-11 被 FGO-Ⅹ 顶掉）只在**自己的**清单里成立
  p0.relicsOverlimit = { picked: ['FGO-11'], negPicked: [], log: [] };
  p0.relicsOverlimit = { picked: ['FGO-11'], negPicked: [], log: [] };
  p1.relicsOverlimit = { picked: ['FGO-11', 'FGO_X'], negPicked: [], log: [] };
  assert.deepEqual(overlimitActiveIds(p0), ['FGO-11'], 'p_0 没有 Ⅹ ⇒ FGO-11 照常生效');
  assert.deepEqual(overlimitActiveIds(p1), ['FGO_X'], 'p_1 自己有 Ⅹ ⇒ 他自己的 FGO-11 失效');
  h.m.dispose();
});

test('双人房：整备期收益也各算各的 —— FGO-09 只加选它那个人的每回合资金', () => {
  const h = twoHumanRoom();
  const p0 = h.ps('p_0');
  const p1 = h.ps('p_1');
  const incomeOf = (ps) => {
    const ev = { round: h.m.round, income: h.m.gd.income(h.m.round), pending: 0 };
    h.m.dispatch(ps, 'onIncome', ev);
    return ev.income;
  };
  p0.relicsOverlimit = { picked: [], negPicked: [], log: [] };
  p1.relicsOverlimit = { picked: [], negPicked: [], log: [] };
  const base0 = incomeOf(p0);
  const base1 = incomeOf(p1);
  p0.relicsOverlimit.picked.push('FGO-09');
  assert.equal(incomeOf(p0) - base0, 2, 'p_0 选了 FGO-09：每回合 +2');
  assert.equal(incomeOf(p1) - base1, 0, 'p_1 没选：一分不加');
  h.m.dispose();
});

test('双人房：负面词条也各自记账（negPicked / 战斗输入的负面键互不影响）', () => {
  const h = twoHumanRoom();
  const p0 = h.ps('p_0');
  const p1 = h.ps('p_1');
  p0.relicsOverlimit = { picked: [], negPicked: [], log: [] };
  p1.relicsOverlimit = { picked: [], negPicked: [], log: [] };
  assert.equal(h.m.takeNegativeRelic(p0, { id: 'LC-D01', negative: true, tierIndex: 1 }), true);
  assert.deepEqual(privRelics(h, 'p_0').negPicked, [{ id: 'LC-D01', tier: 1 }]);
  assert.deepEqual(privRelics(h, 'p_1').negPicked, [], 'p_1 的负面清单还是空的');
  assert.deepEqual(negativeBattleList(p0).map((x) => [x.id, x.tier]), [['LC-D01', 1]]);
  assert.deepEqual(negativeBattleList(p1), []);
  assert.deepEqual(p0.battleInput().relicsOverlimitNegative.map((x) => x.tier), [1]);
  assert.equal('relicsOverlimitNegative' in p1.battleInput(), false, 'p_1 的战斗输入没有负面键');
  h.m.dispose();
});

test('单人局：第一位庄家沿用旧 RNG salt ⇒ 抽到的牌与改动前逐字节相同', () => {
  const h = makeMatch({
    mode: 'solo_infinite', difficulty: 'HARD', seed: 21, fake: true,
    script: () => ({ duration: 1, leaks: {}, bossDps: 1e9 }),
  }).start();
  const ps = h.ps('p_0');
  const table = relicTable(h.m.gd);
  assert.ok(table, '超限局拿得到词条表');
  // 改动前的手牌 = relicRng(m, `${kind}:${round}:${已选数}`) + relicPool（这条路径现在是「第一位庄家」的 salt）
  const legacy = (kind, round, picked) => drawRelicCards(
    relicRng(h.m, `${kind}:${round}:${picked.length}`), relicPool(table, kind, picked), 3,
  ).map((c) => c.id);
  for (const [kind, round] of [['lc', 3], ['lc', 8], ['infinite', 26]]) {
    const before = legacy(kind, round, []);
    const now = drawRelicHand(ps, kind, round, { first: true }).map((c) => c.id);
    assert.deepEqual(now, before, `${kind} R${round}：单人那一手与改动前的 salt 完全一致`);
  }
  // 第二名玩家（同盟房）才在 salt 后面追 pid —— 两条随机流互不消耗
  const p1 = { playerId: 'p_1', m: h.m, gd: h.m.gd, relicsOverlimit: { picked: [], negPicked: [], log: [] } };
  const other = drawRelicHand(p1, 'lc', 3, { first: false }).map((c) => c.id);
  const reference = drawRelicCards(
    relicRng(h.m, 'lc:3:0:p_1'), relicPool(table, 'lc', []), 3,
  ).map((c) => c.id);
  assert.deepEqual(other, reference, '第二名（以及之后的）玩家各自一条带 pid 的随机流');
  h.m.dispose();
});
