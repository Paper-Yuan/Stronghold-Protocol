// Act 3 supports overlimit. Pinned play sets must fail before starting a match.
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

for (const difficulty of [ZHAJING_DIFFICULTY, ANNIHILATION_DIFFICULTY]) {
  test(`Act 3 rejects pinned play set ${difficulty}`, () => {
    const modeId = 'mode_single_' + difficulty.toLowerCase();
    assert.equal(DATA.config.modes[modeId], undefined);
    assert.throws(() => makeMatch({ mode: 'solo', modeId, difficulty, data: DATA, fake: true }),
      { name: 'RangeError', message: 'Match: mode ' + modeId + ' is unavailable in ' + ACT3 });
  });
}
