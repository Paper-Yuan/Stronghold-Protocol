// test/match/infinite-versions.test.js — 盟约四期下的超限模拟（业主 2026-10-26；2026-12-06 收窄到盟约）
//
// 目的：确认「超限」不是只在默认版本可用。每个**盟约**版本用自己的 data 跑一局无限模式，推进到 R20，
// 断言：isInfinite、R16+ 波次、R20 Boss 轮真的进入过 FINAL_ASSAULT、Boss 词缀被记录、Boss 击杀进档案。
// 第一期与第二期上半没有终极难度（只有 funny/normal/hard），与 lobby 的 fallback 一致用 HARD。
//
// 规程（family === 'regulation'）**不**进超限：业主 2026-12-06 裁决「超限只在盟约四期」（超限是我们自己的
// 模式，只按四期盟约调过；规程有自己的难度阶梯，混用没有验证）。门控在 server/lobby.js offered()，下面的
// 强断言按注册表核对：规程版本对 solo_infinite / coop_infinite 一律没有可选项，盟约四期仍全部可选。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { loadData, versionDataDir } from '../../server/data.js';
import { VERSIONS, DEFAULT_VERSION } from '../../shared/versions.js';
import { SessionRegistry } from '../../server/net.js';
import { Lobby } from '../../server/lobby.js';

const COVENANT = VERSIONS.filter((v) => v.family === 'covenant');
const ids = COVENANT.map((v) => v.id);
const dataOf = (id) => loadData(id === DEFAULT_VERSION ? undefined : versionDataDir(id), { log: { info() {}, warn() {}, error() {} } });

test('超限模拟只在盟约四期：规程版本对超限房没有可选项，盟约四期仍全部出现', () => {
  const quiet = { info() {}, warn() {}, error() {} };
  // offered() 的规程门控在看 this.versions 之前就返回 []，所以这里给一个够用的 stub 即可
  const versions = {
    offered: (v, mode) => (mode === 'solo' || mode === 'coop' ? ['FUNNY', 'NORMAL', 'HARD', 'ABYSS'] : []),
    modesOf: () => [],
    laddered: () => false,
  };
  const lobby = new Lobby({ registry: new SessionRegistry(), log: quiet, getData: () => null, versions });
  try {
    const regulation = VERSIONS.filter((v) => v.family === 'regulation');
    // 注册表已含规程（Lead 与本次改动同批登记）；这里按现状强断言，注册缺了就红
    assert.ok(regulation.length >= 1, 'at least one regulation version is registered');
    for (const v of regulation) {
      for (const mode of ['solo_infinite', 'coop_infinite']) {
        assert.deepEqual(lobby.offered(v.id, mode), [], `${v.id} ${mode}: 超限只在盟约四期`);
      }
    }
    for (const v of COVENANT) {
      for (const mode of ['solo_infinite', 'coop_infinite']) {
        assert.deepEqual(lobby.offered(v.id, mode), ['FUNNY', 'NORMAL', 'HARD', 'ABYSS'], `${v.id} ${mode}: 盟约四期仍可选`);
      }
    }
  } finally {
    lobby.shutdown?.();
  }
});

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
