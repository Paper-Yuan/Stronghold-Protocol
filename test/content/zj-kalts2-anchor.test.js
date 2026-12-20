// test/content/zj-kalts2-anchor.test.js — 炸惊模拟 · 凯尔希·思衡托 (`chess_zj_12_a` / `_b`) 的 S3 战术锚点
// (`token_10068_kalts2_mtship`) 在导入记录里真的可达。
//
// 根因（数据生成阶段）：`tools/extract-zhajing-research.mjs` 的 `normalizeChess` 只保留「包内 tokens.json 或本仓
// data/tokens.json 里有记录」的召唤物，锚点两边都没有，于是被删掉并记进 `_extract.chessRepairs.droppedTokens`
// （`chess_zj_12_{a,b}` 的 `tokens` 因此是空的）。可**本仓服务得了它**：`simdata.js rawToken` 回落到
// `data/backups.json` `tokens`，而 0.3.3 的备份表里有这条完整记录（`char_1052_kalts2` 的三个 owner 变体）——
// 丢掉它的后果是链式的、界面上看不出错：
//   `GameData.placeableTokens` 读 `chess.tokens` ⇒ 空表 ⇒ 锚点永远进不了手牌 ⇒
//   S3 破梏重生「立刻获得战术锚点」局内空转。
// 业主 2026-11-01 裁决：改生成，不手改 data/**。于是两处改动，本文件逐条钉住：
//   ① `tools/build-data.mjs restoreDroppedChessTokens`：把 droppedTokens 里**能解析到记录**的补回棋子 `tokens`
//      （只补这一项，其它一行不动）；`tools/extract-zhajing-research.mjs` 的 tokenMaps 同时认 backups，重跑提取器
//      也不会再丢；
//   ② `server/match/gamedata.js token()`：与 `rawToken` 同样的两段查找（tokens.json → backups.json `tokens`），
//      否则整备侧的 `placeableTokens` 看不见它（界面、判合法格、invariants 也都不认识这枚棋子）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeBattle } from '../helpers/battleHarness.js';
import { makeMatch, zhajingData, give, legalTileFor } from '../match/harness.js';
const DATA = zhajingData();

const ANCHOR = 'token_10068_kalts2_mtship';
const CHESS = ['chess_zj_12_a', 'chess_zj_12_b'];
const KALTS2 = 'char_1052_kalts2';
const S3 = 'skchr_kalts2_3';

const byDef = (h, id) => h.b.allyUnits.find((u) => u.defId === id) || null;

test('S3 战术锚点: the imported 炸惊 records list it, and this data set can serve it at all', () => {
  const token = DATA.backups.tokens[ANCHOR];
  assert.ok(token, 'data/backups.json `tokens` 里有这条记录（0.3.3 的 自选 召唤物表）');
  assert.deepEqual([token.kind, token.placeable, token.position], ['summon', true, 'RANGED']);
  assert.deepEqual(
    Object.keys(token.variants).sort(),
    [`${KALTS2}@2/1/4/0`, `${KALTS2}@2/60/7/1`, `${KALTS2}@2/60/7/3`].sort(),
    'owner 变体按 charId@status 键（自选层），不是棋子的 id',
  );
  assert.equal(token.ownerRangeOutside, true, '「仅可以部署在凯尔希·思衡托攻击范围外的远程位」');
  assert.equal(token.rangedTilesOnly, true);
  for (const id of CHESS) {
    const rec = DATA.chess[id];
    assert.ok(rec, `${id} 在 data/chess.json`);
    assert.equal(rec.zhajing, true, `${id}: 炸惊导入记录`);
    assert.deepEqual(rec.tokens, [ANCHOR], `${id}: tokens 不再被生成阶段丢掉`);
  }
});

test('S3 战术锚点: every dropped token is back, and no official chess gained a backups-only summon', () => {
  // research 自己记的账：`_extract.chessRepairs.droppedTokens` = 提取器当初删掉的 [chessId, [tokenId…]]
  const research = JSON.parse(readFileSync(new URL('../../docs/research/18-zhaijing-content.json', import.meta.url), 'utf8'));
  const dropped = research?._extract?.chessRepairs?.droppedTokens;
  assert.ok(Array.isArray(dropped) && dropped.length, '研究文件里记着被丢掉的召唤物');
  const restored = [];
  for (const [chessId, ids] of dropped) {
    const rec = DATA.chess[chessId];
    assert.ok(rec, `${chessId} 在 data/chess.json`);
    for (const tokenId of ids) {
      assert.ok((rec.tokens || []).includes(tokenId), `${chessId}: ${tokenId} 补回了 tokens`);
      assert.ok(DATA.backups.tokens[tokenId] || DATA.tokens[tokenId], `${chessId}: ${tokenId} 在这份数据里解析得到`);
      restored.push(`${chessId}:${tokenId}`);
    }
  }
  // 只补了这些：被丢过的账目一条不多一条不少（本仓只有 chess_zj_12 的两个形态）
  assert.deepEqual(restored.sort(), [`chess_zj_12_a:${ANCHOR}`, `chess_zj_12_b:${ANCHOR}`].sort());
  // 任何一条**官方**棋都不能引用「只存在于 backups.json」的召唤物 —— 补回只在炸惊 / 湮灭的导入记录上生效，
  // 官方池的整备行为一个字节都不变（golden 因此零位移）。
  const backupsOnly = new Set(Object.keys(DATA.backups.tokens).filter((id) => !DATA.tokens[id]));
  const leaked = [];
  for (const [id, rec] of Object.entries(DATA.chess)) {
    if (rec.zhajing === true || rec.annihilation === true) continue;
    for (const t of rec.tokens || []) {
      const tokenId = typeof t === 'string' ? t : t?.tokenId;
      if (tokenId && backupsOnly.has(tokenId)) leaked.push(`${id} → ${tokenId}`);
    }
  }
  assert.deepEqual(leaked, [], '官方棋没有一条引用 backups-only 的召唤物');
});

test('S3 战术锚点: the prep side resolves it (GameData.token) and hands it to the hand (placeableTokens)', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', humans: 1, bots: 0, seed: 7 });
  h.start();
  assert.ok(h.drive(() => h.m.phase === 'PREP' && h.m.round === 1, { ready: false }), `没有走到 PREP（${h.m.phase}）`);
  const m = h.m;
  const gd = m.gd;
  assert.equal(DATA.tokens[ANCHOR], undefined, 'data/tokens.json 里没有它（记录的归宿是 backups.json）');
  const rec = gd.token(ANCHOR);
  assert.ok(rec, 'gm.token 认得它（否则整备侧连这枚棋子的名字都读不到）');
  assert.deepEqual([rec.kind, rec.placeable], ['summon', true]);
  for (const id of CHESS) {
    assert.deepEqual(gd.placeableTokens(id, { skillIndex: DATA.chess[id].skill.index }), [{ tokenId: ANCHOR, count: 1 }],
      `${id}: 一手一枚锚点（deployLimit 1）`);
  }
  h.dispose?.();
});

test('S3 战术锚点: placing her in prep really puts it in the hand, and it is placeable only outside her range', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', humans: 1, bots: 0, seed: 7 });
  h.start();
  assert.ok(h.drive(() => h.m.phase === 'PREP' && h.m.round === 1, { ready: false }));
  const m = h.m;
  const ps = h.ps('p_0');
  h.setStage('act1autochess_m03'); // 有 高台 的官方舞台（锚点只能落在远程位）
  const tile = legalTileFor(m, ps, 'chess_zj_12_a');
  assert.ok(tile, '她有合法格子');
  give(m, ps, 'chess_zj_12_a', 'board', tile);
  const stack = ps.hand.find((p) => p && p.kind === 'token' && p.id === ANCHOR);
  assert.ok(stack, '锚点进了手牌');
  assert.equal(stack.count, 1, '一枚');
  // 合法格 = 远程位 且 在她攻击范围外（与 自选 那条路同一套规则，见 test/match/feedback5-we2-placement.test.js）
  const map = ps.deployMap();
  const excluded = ps.summonExcluded(stack);
  let legal = 0;
  for (const [k, v] of map) {
    const [r, c] = k.split(',').map(Number);
    assert.equal(ps._legal(stack, r, c), v === 'ranged' && !excluded.has(k), `tile ${k}`);
    if (ps._legal(stack, r, c)) legal++;
  }
  assert.ok(legal > 0, '这张图上有能落锚点的远程位');
  h.dispose?.();
});

test('S3 战术锚点: the kit reads it off the chess record and the anchor stands in battle (无敌、不攻击)', () => {
  const h = makeBattle({
    modeId: 'mode_single_zhajing', timeLimit: 30, autoFinish: false,
    units: [
      { uid: 1, chessId: 'chess_zj_12_a', row: 10, col: 5 },
      { uid: 2, kind: 'token', tokenId: ANCHOR, ownerUid: 1, row: 10, col: 9, dir: 'RIGHT' },
    ],
  });
  h.step();
  const u = byDef(h, 'chess_zj_12_a');
  assert.ok(u && u.alive && u.deployed, '凯尔希·思衡托上场');
  assert.deepEqual(u.def.tokens, [ANCHOR], 'kit/tokens 侧读到的就是这条（content/tokens.js tokenIdsOf 读 def.tokens）');
  assert.equal(u.kit.generic, undefined, '不是 generic kit：走的是 op-kalts2.js');
  assert.deepEqual(Object.keys(u.kit.skills).sort(), ['skchr_kalts2_1', 'skchr_kalts2_2', S3].sort(), '三个技能都在 kit 里');
  const td = h.b.data.getToken(ANCHOR, 'chess_zj_12_a', u.def.loadout ?? null);
  assert.ok(td, 'getToken 解析得到锚点（rawToken → backups.json）');
  assert.equal(td.type, 'token');
  assert.equal(td.untargetable, true, '「不会受到攻击」');
  const a = byDef(h, ANCHOR);
  assert.ok(a && a.alive && a.deployed, '锚点作为棋子站在场上');
  assert.ok(a.findBuff('kalts2:anchor'), '锚点的 kit 生效（无敌 / 不可选中 / 不阻挡）');
  assert.equal(h.b.errors.length, 0, JSON.stringify(h.b.errors[0] ?? null));
});
