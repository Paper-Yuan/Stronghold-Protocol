// test/match/overlimit-coop-bans.test.js — 业主 2026-11-03/04：「超限联机时盟约禁用不变」「联机超限里『本局禁用』的
// 名单/标记没跟着对局更新，重刷没效果」。
//
// 根因：同盟房在房里打开超限只换 room.mode，Match 的 modeId 仍按 room.difficulty 取 —— 一间「标准」同盟房开超限后
// 进的是 mode_multi_funny：标准那 10 条静态本局禁用跟着进局、战场固定为战场#01，重刷本局既换不了禁用名单也换不了地图。
//
// 规则（业主 2026-11-03，shared/infiniteMode.js 的 OVERLIMIT_DIFFICULTY）：超限（solo_infinite / coop_infinite）
// 恒按同队型的**终极**跑；版本没有终极（第一期三个版本）时 server/lobby.js 的 fallbackDifficulty 降到 HARD。
// 所以超限对局的「本局禁用」= 终极的随机禁选（3 核心 + 4 附加、没有静态禁用），重刷会换名单、也会换战场。
//
// 房间层的那一半（room.setInfinite 只换 mode、房间自己的 difficulty 不动）在 test/infinite-room.test.js。
//
// Run: node --test --experimental-test-isolation=none test/match/overlimit-coop-bans.test.js
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch } from './harness.js';

const bansOf = (m) => ({ drawn: m.disabledBonds.slice(), staticOff: [...m.staticInactiveBonds].sort(), bannedChess: m.bannedChess.slice() });

test('超限·同盟跑终极：modeId/难度 = 终极，没有静态本局禁用，随机禁选 3 核心 + 4 附加', () => {
  for (const mode of ['coop_infinite', 'solo_infinite']) {
    const m = makeMatch({ mode, difficulty: 'ABYSS', humans: mode === 'coop_infinite' ? 2 : 1, seed: 7, fake: true }).m;
    assert.equal(m.modeId, mode === 'coop_infinite' ? 'mode_multi_abyss' : 'mode_single_abyss');
    assert.equal(m.difficulty, 'ABYSS');
    assert.deepEqual([...m.staticInactiveBonds], [], `${mode}: 终极没有静态本局禁用（标准那 10 条不该出现）`);
    const drawn = m.disabledBonds;
    assert.equal(drawn.filter((id) => m.gd.bond(id)?.isCore).length, 3, `${mode}: 3 条核心`);
    assert.equal(drawn.filter((id) => m.gd.bond(id) && !m.gd.bond(id).isCore).length, 4, `${mode}: 4 条附加`);
  }
});

test('终极的战场不再固定：从 7 张里抽（标准固定为 act1autochess_m01）', () => {
  const stages = new Set();
  for (const seed of [1, 7, 11, 42, 99]) {
    const m = makeMatch({ mode: 'coop_infinite', difficulty: 'ABYSS', humans: 2, seed, fake: true }).m;
    assert.notEqual(m.stageId, 'act1autochess_m01', `seed ${seed}: 终极不含标准那张固定战场`);
    stages.add(m.stageId);
  }
  assert.ok(stages.size >= 3, `五个种子里至少抽到 3 张不同战场（实际 ${[...stages].join(',')}）`);
  // 对照：同一套代码在标准房（房间难度 FUNNY）里固定同一张图，所以「重刷」在那里永远换不了地图
  const funny = makeMatch({ mode: 'coop', difficulty: 'FUNNY', humans: 2, seed: 7, fake: true }).m;
  assert.equal(funny.stageId, 'act1autochess_m01');
});

test('重刷本局：随机禁选每次都会换，战场也换得动', () => {
  let stageChanged = 0;
  for (const seed of [1, 7, 11, 42, 99]) {
    const h = makeMatch({ mode: 'coop_infinite', difficulty: 'ABYSS', humans: 1, seed, fake: true }).start();
    const m = h.m;
    h.runToPhase('INFO_CHECK');
    const before = { ...bansOf(m), stage: m.stageId, rev: m.setupRevision };
    const r = m.requestSetupReroll('p_0', m.setupRevision);
    assert.equal(r.ok, true, `seed ${seed}: 重刷被接受`);
    assert.ok(m.setupRevision > before.rev, `seed ${seed}: setupRevision 递增`);
    assert.notDeepEqual(bansOf(m).drawn, before.drawn, `seed ${seed}: 随机禁选换了（不是「重刷没效果」）`);
    if (m.stageId !== before.stage) stageChanged++;
  }
  assert.ok(stageChanged >= 3, `五个种子中至少 3 次重刷换掉了战场（实际 ${stageChanged}）`);
});
