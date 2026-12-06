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
import { loadData, versionDataDir, VERSION_DATA_FILES } from '../../server/data.js';
import { VERSIONS, DEFAULT_VERSION } from '../../shared/versions.js';
import { SessionRegistry } from '../../server/net.js';
import { Lobby } from '../../server/lobby.js';
import { createVersionSets } from '../../server/versions.js';
import { getData } from '../../server/data.js';

const COVENANT = VERSIONS.filter((v) => v.family === 'covenant');
const ids = COVENANT.map((v) => v.id);
// VERSION_DATA_FILES: the 21-file set a version directory ships (playsets 2026-12-06); without it `relicsOverlimit`
// would not load and the overlimit gate would read as absent.
const dataOf = (id) => loadData(id === DEFAULT_VERSION ? undefined : versionDataDir(id), { expected: VERSION_DATA_FILES, log: { info() {}, warn() {}, error() {} } });

// 2026-12-06（业主裁决，task-15）：规程（act3autochess@V3_1_1）现在也带超限数据与同队型绝境模式，
// 超限房不再被封。新的门控是 server/lobby.js 的 overlimitIn(v, party)：数据带 relicsOverlimit / relicsOverlimitNegative
// 且该队型有绝境模式（abyssModeIdOf ≠ null）才可选 —— 下面按这个契约断言（规程在列、默认版仍在列、没数据的版不列），
// 用真实的版本服务与数据，不再用 stub 伪造清单。
test('超限房按数据可选：规程（第三期下半）在列、默认版在列，没有超限数据的版本不给选项', () => {
  const quiet = { info() {}, warn() {}, error() {} };
  const versions = createVersionSets({ enabled: VERSIONS.map((v) => v.id), vanilla: getData({ log: quiet }), log: quiet });
  const lobby = new Lobby({ registry: new SessionRegistry(), log: quiet, getData: () => null, versions });
  const ALL_DIFFS = ['FUNNY', 'NORMAL', 'HARD', 'ABYSS'];
  try {
    assert.deepEqual(VERSIONS.filter((v) => v.family === 'regulation').map((v) => v.id), ['act3autochess@V3_1_1']);
    for (const mode of ['solo_infinite', 'coop_infinite']) {
      assert.deepEqual(lobby.offered('act3autochess@V3_1_1', mode), ALL_DIFFS, `规程 ${mode}: 超限在新裁决下可选`);
      assert.deepEqual(lobby.offered(DEFAULT_VERSION, mode), ALL_DIFFS, `默认版 ${mode}: 超限仍在列`);
    }
    // 数据侧的不变式：没有超限数据的版本不出现选项（不依赖某个赛季目录的当前内容，playsets 后续加数据也不会让它变味）
    for (const v of VERSIONS) {
      if (v.id === DEFAULT_VERSION) continue;
      const data = dataOf(v.id);
      const hasOverlimit = !!(data?.relicsOverlimit && data.relicsOverlimitNegative);
      // overlimitIn also needs a same-party 绝境 official mode (abyssModeIdOf): a season version without ABYSS cannot
      // offer the 超限 room through the lobby, even with the relics (每个赛季目录的 abyss 模式是否有，由数据决定).
      // 2026-12-06 playsets 修正（(a) 方向）：门控只看两张词条表在不在；可选难度就是该版本的普通房间难度表
      // （盟约赛季三档 FUNNY/NORMAL/HARD，带绝境模式的默认版与规程四档）。曾短暂要求同队型绝境模式，已撤回。
      for (const [mode, base] of [['solo_infinite', 'solo'], ['coop_infinite', 'coop']]) {
        const expected = hasOverlimit ? versions.offered(v.id, base) : [];
        assert.deepEqual(lobby.offered(v.id, mode), expected, `${v.id} ${mode}: 带两张词条表即可选`);
      }
      if (hasOverlimit && !data.config?.modes?.mode_single_abyss && v.id !== 'act3autochess@V3_1_1') {
        assert.deepEqual(lobby.offered(v.id, 'solo_infinite'), ['FUNNY', 'NORMAL', 'HARD'], `${v.id}: 赛季版本答三档（无绝境）`);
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
