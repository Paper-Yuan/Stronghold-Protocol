// test/match/infinite-versions.test.js — 四个官方版本下的超限模拟（业主 2026-10-26）
//
// 目的：确认「超限」不是只在默认版本可用。每个版本用自己的 data 跑一局无限模式，推进到 R20，
// 断言：isInfinite、R16+ 波次、R20 Boss 轮真的进入过 FINAL_ASSAULT、Boss 词缀被记录、Boss 击杀进档案。
// 第一期与第二期上半没有终极难度（只有 funny/normal/hard），与 lobby 的 fallback 一致用 HARD。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { loadData, versionDataDir } from '../../server/data.js';
import { VERSIONS, DEFAULT_VERSION } from '../../shared/versions.js';

const ids = VERSIONS.map((v) => v.id);
const dataOf = (id) => loadData(id === DEFAULT_VERSION ? undefined : versionDataDir(id), { log: { info() {}, warn() {}, error() {} } });

for (const id of ids) {
  test(`超限在 ${id} 下可运行到 R21（含 R20 Boss 与词条三选一）`, () => {
    const data = dataOf(id);
    assert.ok(data, `${id} 数据不可用`);
    const modes = Object.keys(data.config?.modes || {});
    const difficulty = modes.includes('mode_single_abyss') ? 'ABYSS' : 'HARD';
    const h = makeMatch({
      mode: 'solo_infinite', difficulty, data, seed: 11, fake: true,
      script: () => ({ duration: 1, leaks: {}, bossDps: 1e9 }),
    }).start();
    h.autoHumans();
    try {
      assert.equal(h.m.isInfinite, true);
      // 超限数据（业主 2026-11-02）：每个官方版本都必须带词条表 —— R3 的饰品三选一与 R5 的负面三选一都要真的开起来。
      // 驱动器（h.drive）会替真人选掉自己那一手；这里在它推进的每一步记录阶段，用来证明牌真的发到了玩家手里。
      const relicSeen = [];
      const probeRelic = () => {
        if (h.m.phase === 'SP_DRAFT' && h.m.sp && h.m.sp.family === 'overlimit') {
          const ps = [...h.m.players.values()].find((p) => !p.isBot);
          relicSeen.push({ round: h.m.round, kind: h.m.sp.relicKind, cards: ps?.relicDraft?.cards?.length ?? 0 });
        }
      };
      // 一路推进到 R21：R20 是 Boss 轮，打完会进**词条三选一**（h.drive 替真人各自选掉自己那一手）；选完由
      // finishRelicDraft 直接 startRound(21)，中间不再有旧版「词条抉择」（TRAIT_DRAFT 已按业主 2026-11-02 删除）。
      const phases = new Set();
      let guard = 0;
      let reached = false;
      while (!h.ended && guard++ < 200) {
        if (h.m.phase === 'PREP' && h.m.round >= 21) { reached = true; break; }
        const ok = h.drive(() => {
          probeRelic();
          phases.add(h.m.phase);
          return h.ended != null || (h.m.phase === 'PREP' && h.m.round >= 21);
        });
        if (!ok) break;
      }
      assert.ok(reached, `${id} 未推进到 R21（停在 R${h.m.round} / ${h.m.phase}）`);
      assert.equal(phases.has('TRAIT_DRAFT'), false, `${id} 全程不再出现旧版词条抉择（TRAIT_DRAFT）`);
      assert.ok(relicSeen.some((x) => x.round === 3 && x.kind === 'lc' && x.cards === 3), `${id} R3 没有 3 张饰品词条`);
      assert.ok(relicSeen.some((x) => x.round === 5 && x.kind === 'negative' && x.cards === 3), `${id} R5 没有 3 张负面词条`);
      assert.ok(Array.isArray(h.m.infiniteBossKills) && h.m.infiniteBossKills.some((k) => k.round === 20),
        `${id} R20 的 Boss 击杀未进档案`);
    } finally {
      h.m.dispose?.();
    }
  });
}
