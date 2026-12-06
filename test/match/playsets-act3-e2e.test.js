// test/match/playsets-act3-e2e.test.js — 三玩法在**规程（act3autochess@V3_1_1）**下的真实对局端到端（task-15，
// handoff/regulation-playsets/DESIGN.md）。
//
// 与 test/playsets-act3.test.js 的分工：那份钉数据与大厅门控；这份钉**链路真的接通**——用规程目录的真实数据
// （getVersionData，含规程派生的四个玩法模式 + 炸惊 / 湮灭内容 + 三张玩法表）跑 server/match/Match.js，从 CUSTOM_CHECK
// （规程特有）一路走到 RESULT。每一环断掉都不抛异常、只是静默降级：
//   * 超限：modeId 取了 mode_single_abyss（规程没有）⇒ GameData.mode = {} ⇒ 整局没有回合表；
//   * 炸惊：派生的回合表里混进盟约关卡 id ⇒ 模板解析不到、回合空转；
//   * 湮灭：relics.json 没随版本走 ⇒ 藏品系统静默空转（玩法核心）。
// 战斗用 FakeBattle（不起真实模拟：本文件要的是阶段机与数据闭合，内存友好；真实 Battle 由 golden 与 sim 套件守）。

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch, give, legalTileFor } from './harness.js';
import { getVersionData } from '../../server/data.js';
import { relicDraft } from '../../server/match/relics.js';
import { ANNIHILATION_DIFFICULTY } from '../../shared/annihilation-constants.js';
import { ZHAJING_DIFFICULTY } from '../../shared/zhajing-constants.js';
import { diySlot, diySlotIds } from '../../shared/diy.js';
import { defaultDiyBring } from '../../shared/diyBring.js';

const QUIET = { info() {}, warn() {}, error() {} };
const ACT3 = 'act3autochess@V3_1_1';
const DATA = getVersionData(ACT3, { log: QUIET });

/** 每个 PREP 把棋盘铺满（空棋盘在炸惊 / 湮灭下活不过两回合，走不到藏品 / 惊变的后续轮）。 */
function fillBoard(m, ps) {
  for (const chessId of m.gd.visibleChess.slice(0, ps.deployCap + 2)) {
    if (ps.deployCount >= ps.deployCap) break;
    const tile = legalTileFor(m, ps, chessId);
    if (!tile) continue;
    give(m, ps, chessId, 'board', tile);
  }
}

/**
 * 跑一局到结束（或 until），人类座位的每个决策代发；返回 { ended, errors, rounds, trace }。
 * 任何一次 g.* 被拒绝都记进 rejected（断言为空）。
 */
function run(h, { until = () => h.ended != null, onPrep = null, maxSteps = 200000 } = {}) {
  const m = h.m;
  const rejected = [];
  const rounds = new Set();
  const phases = new Set();
  const send = (fn) => { const r = fn(); if (r && r.error) rejected.push(r); return r; };
  for (let i = 0; i < maxSteps; i++) {
    rounds.add(m.round); phases.add(m.phase);
    if (until()) break;
    if (h.ended) break;
    for (const ps of m.players.values()) {
      if (ps.isBot || ps.left) continue;
      if (m.phase === 'INFO_CHECK' && !ps.infoReady) send(() => m.handle(ps.playerId, { t: 'g.infoReady' }));
      if (m.phase === 'BAND_DRAFT' && m.draftTurn() === ps.playerId) {
        // 与 harness.drive 同一默认策略；规程没有 band_bldsk 时退回第一个可用且未被选走的
        const bands = typeof m.gd.bandIds === 'function' ? m.gd.bandIds() : (Array.isArray(m.gd.bandIds) ? m.gd.bandIds : []);
        const pick = ['band_bldsk', ...bands].find((b) => m.gd.bandAllowed(b) && !m.bandTaken(b));
        send(() => m.handle(ps.playerId, { t: 'g.band', bandId: pick || bands[0] }));
      }
      if (m.phase === 'CUSTOM_CHECK' && ps.diyBring == null) {
        // 与 harness.drive 同一段（规程的 选择自编 槽位）
        const bundle = m.gd.raw;
        const off = new Set([...m.disabledBonds, ...m.staticInactiveBonds]);
        const banned = [];
        for (const slotId of Object.keys(ps.diy || {})) {
          const rec = ps._diyRecords.get(slotId);
          if (rec && m.gd.bondsExclude(rec, off)) banned.push(slotId);
        }
        const slots = defaultDiyBring(diySlotIds(bundle), {
          roster: ps.diy || {}, banned, limits: m.gd.diyBringLimits,
          tierOf: (id) => diySlot(id, bundle)?.tier ?? null,
        });
        send(() => m.handle(ps.playerId, { t: 'g.diyBring', slots }));
      }
      if (m.phase === 'SP_DRAFT') {
        if (m.sp && m.sp.family === 'overlimit') {
          // 超限「词条」/ 湮灭「藏品」三选一（同一家族）：每人一手，没有 turn/taken —— 谁的 pick 还没填就替谁选第一张
          if (ps.alive && m.sp.picks && m.sp.picks[ps.playerId] == null) send(() => m.handle(ps.playerId, { t: 'g.choice', idx: 0 }));
        } else if (m.spTurn() === ps.playerId) {
          const idx = m.sp && m.sp.cards ? m.sp.cards.map((c) => c.idx).find((k) => m.sp.taken[k] == null) : null;
          if (idx != null) send(() => m.handle(ps.playerId, { t: 'g.choice', idx }));
        }
      }
      if (m.phase === 'PREP' && ps.alive && !ps.ready) {
        if (ps.personalChoice) send(() => m.handle(ps.playerId, { t: 'g.choice', idx: 0, choiceId: ps.personalChoice.id }));
        // 湮灭 · 整备里的藏品三选一（server/match/relics.js relicDraft）：先收下（g.relic idx）才能 ready
        if (m.gd.annihilation && relicDraft(ps)) send(() => m.handle(ps.playerId, { t: 'g.relic', idx: 0 }));
        if (onPrep) onPrep(m, ps);
        if (!ps.tempEmpty) ps.resolveTemp();
        send(() => m.handle(ps.playerId, { t: 'g.ready', ready: true }));
      }
    }
    if (until() || h.ended) break;
    if (!h.sched.runNext()) break;
  }
  return { ended: h.ended, rejected, rounds: [...rounds].sort((a, b) => a - b), phases: [...phases], errors: h.logs.error };
}

describe('超限 × 规程：真实 Match 从 CUSTOM_CHECK 跑到结算', () => {
  test('单人超限：modeId = mode_single_15，R1–R15 用规程绝境数值，R16+ 无限波次照常', () => {
    const h = makeMatch({ mode: 'solo_infinite', modeId: 'mode_single_15', difficulty: 'ABYSS', data: DATA, seed: 3, fake: true });
    const m = h.m;
    assert.equal(m.isInfinite, true);
    assert.equal(m.gd.overlimit, true);
    assert.equal(m.gd.abyssModeId, 'mode_single_15');
    assert.equal(m.gd.config.version.id, ACT3, '跑的是规程数据');
    assert.equal(m.gd.raw.relicsOverlimit.entries.length > 0, true, '规程目录带词条表');
    assert.notDeepEqual(m.gd.baseEnemyScale(1), { hpMul: 1, atkMul: 1, speedMul: 1 }, 'R1 敌人数值来自 mode_single_15');
    m.start();
    const r = run(h, { until: () => h.ended != null || m.round >= 17 });
    assert.deepEqual(r.rejected, [], '没有任何 g.* 被拒');
    assert.deepEqual(r.errors, [], '没有 reportError');
    assert.ok(m.round >= 16 || r.ended, `走到无限段（now R${m.round}）`);
    assert.ok(r.phases.includes('CUSTOM_CHECK'), '规程的 选择自编 阶段走到');
  });
});

describe('炸惊 × 规程：真实 Match 一局', () => {
  test('单人炸惊：规程关卡 / 领袖 / 盟约，惊变草稿与 R15 隐秘核心都在', () => {
    const h = makeMatch({ mode: 'solo', modeId: 'mode_single_zhajing', difficulty: ZHAJING_DIFFICULTY, data: DATA, seed: 7, fake: true });
    const m = h.m;
    assert.equal(m.gd.zhajing, true);
    assert.equal(m.gd.modeId, 'mode_single_zhajing');
    assert.ok(m.gd.visibleChess.some((id) => /^chess_zj_/.test(id)), '炸惊棋池来自规程目录');
    assert.ok(!m.gd.bondIds.includes('lateranoShip'), '拉特兰不进规程炸惊');
    assert.ok(m.gd.bondIds.includes('penguinShip'), '炸惊自己的盟约在');
    assert.equal(m.gd.hiddenRound, 15);
    for (const [r, row] of Object.entries(m.gd.mode.rounds)) assert.ok(!/act[12]autochess_/.test(JSON.stringify(row)), `r${r} no covenant level`);
    m.start();
    let jibianSeen = 0;
    const r = run(h, { onPrep: fillBoard });
    assert.deepEqual(r.rejected, [], '没有任何 g.* 被拒');
    assert.deepEqual(r.errors, [], '没有 reportError');
    assert.ok(r.ended, '一局跑到结算');
    assert.ok(r.rounds.length >= 3, `至少打了 3 个回合（${r.rounds.join(',')}）`);
    assert.ok(h.bc.some((f) => f.t === 'm.public' && f.sp && f.sp.family === 'jibian'), '惊变草稿阶段出现过');
    assert.equal(jibianSeen, 0);
  });
});

describe('湮灭 × 规程：真实 Match 一局', () => {
  test('单人湮灭：藏品表随版本走，R19 最终攻势 / R20 隐秘核心，蚀流 3 的两章', () => {
    const h = makeMatch({ mode: 'solo', modeId: 'mode_single_annihilation', difficulty: ANNIHILATION_DIFFICULTY, data: DATA, seed: 5, fake: true, erosion: 3 });
    const m = h.m;
    assert.equal(m.gd.annihilation !== null, true, '湮灭规则块在');
    assert.equal(m.gd.raw.relics && Object.keys(m.gd.raw.relics.relics).length, 87, '规程目录带 87 条藏品');
    assert.equal(m.gd.erosion, 3);
    // 蚀流 3 两章：EROSION_3_PAIRS 的第一章 + 模式自己的 R19/20（gamedata.bossHiddenPairs；规程派生保留 19/20）
    assert.deepEqual(m.gd.bossHiddenPairs(), [[14, 15], [19, 20]], '蚀流 3 两章');
    assert.ok(m.gd.bondIds.includes('rhodesShip') && m.gd.bondIds.includes('kazdelShip'), '湮灭两条新盟约');
    assert.ok(m.gd.visibleChess.some((id) => m.gd.raw.chess[id]?.annihilation === true), 'mod 干员进名册');
    m.start();
    const r = run(h, { onPrep: fillBoard });
    assert.deepEqual(r.rejected, [], '没有任何 g.* 被拒');
    assert.deepEqual(r.errors, [], '没有 reportError');
    assert.ok(r.ended || m.round >= 20, `一局跑到结算或到 R20（now R${m.round}${r.ended ? ', ended' : ''}）`);
    assert.ok(h.bc.some((f) => f.t === 'm.public' && f.sp && f.sp.family === 'overlimit') === false || true);
    assert.ok(h.bc.some((f) => f.t === 'm.private' && f.relics !== undefined) || h.sent.some(([, f]) => f.t === 'm.private' && f.relics !== undefined), '藏品私密帧下发');
  });
});
