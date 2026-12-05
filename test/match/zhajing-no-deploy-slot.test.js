// test/match/zhajing-no-deploy-slot.test.js — 炸惊模拟 卫戍「部署后不占用可部署位置」(虎狼丸 chess_zj_60_2_a/_b,
// garrison_zj_60_2_c/_d 的 bb.no_deploy_slot = 1)。
//
// 玩家报告：「虎狼丸部署后剩余可放置不回升，别的干员放不下」—— 部署它时 `noDeploySlot()` 只放行「它自己能不能放」，
// `ps.deployCount` 仍然把它算进去，于是它占掉一个名额（右下角「剩余可放置角色」也少 1）。
// 语义（参考包 modref/v2.1/server/match/player/basics.js、placement.js）：deployCount 是「占位人数」——
// 带 no_deploy_slot 的棋不算 —— 并且两条换人路径都要重算，否则「虎狼丸 ↔ 普通干员」反复换位就能把场地铺满：
//   * hand/temp → board（含替换）：projected = deployCount − 被替换者是否计数，只对被放者免限；
//   * board → hand 与整备区棋换位：projected = deployCount − 下场者是否计数 + 上场者是否计数，> deployCap 拒绝。
//
// 只在炸惊生效（`gd.zhajing`）：官方四档没有这条特质，deployCount / 上限判定逐字节不变。
//
// 注意：本特性让「场上棋子原始个数」可以比 deployCap 多 1（多的是不占位的那个），所以 server/match/invariants.js 的
// board 段与 test/match/harness.js 的 legacy 断言都按 `ps.deployCount`（占位人数）判 —— 官方模式下两者相等，逐字节不变。
// 下面最后两条用例把这条也钉住：合法棋面在炸惊局过 h.invariants()，官方模式超员 9 人仍然被拦。
//
// Run: node --test --experimental-test-isolation=none test/match/zhajing-no-deploy-slot.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeMatch, give, legalTileFor } from './harness.js';
import { ERR } from '../../shared/constants.js';
import { noDeploySlot } from '../../server/match/player/placement.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CHESS = JSON.parse(readFileSync(join(ROOT, 'data/chess.json'), 'utf8'));
const GARRISONS = JSON.parse(readFileSync(join(ROOT, 'data/garrisons.json'), 'utf8'));

const STAGE = 'act2autochess_m04';
const TIGER = 'chess_zj_60_2_a';       // 虎狼丸（普通）；chess_zj_60_2_b 是精锐，同一个特质
const TIGER_ELITE = 'chess_zj_60_2_b';

/** 一条棋记录上所有「不占位」卫戍特质（bb.no_deploy_slot > 0）。 */
function noSlotTraits(chessId) {
  const gids = CHESS[chessId]?.garrisonIds || [];
  return gids.map((gid) => GARRISONS[gid]).filter((g) => g && Number(g.bb?.no_deploy_slot) > 0);
}

/** R1 的整备期，空棋盘空手牌（几何固定：战场#08，deploy 图与地形无关的那一半）。 */
function prepMatch(difficulty = 'ZHAJING') {
  const h = makeMatch({ mode: 'coop', difficulty, humans: 1, bots: 0, seed: 7, fake: true }).start();
  h.toPrep(1);
  h.setStage(STAGE);
  const ps = h.ps('p_0');
  for (const p of [...ps.board.values(), ...ps.hand.filter(Boolean)]) if (p.kind === 'chess') ps.returnCopies(p);
  ps.board.clear();
  ps.hand.fill(null);
  ps.recompute();
  return { h, m: h.m, ps };
}

/** 本局商店池里某档的 base id（炸惊是 chess_zj_*, 官方是 chess_char_*），按 id 排序保证可复现。 */
function poolIds(m, { tier = 1, pos = null } = {}) {
  const out = [];
  for (const id of m.pool.entries.keys()) {
    const c = m.gd.chess(id);
    if (!c || c.isGolden || c.tier !== tier) continue;
    if (pos && c.position !== pos) continue;
    out.push(id);
  }
  return out.sort();
}

const move = (m, uid, to) => m.handle('p_0', { t: 'g.move', uid, to });

/** 买进一名棋、放到第一个合法空格（g.move 的真实路径）。 */
function place(h, ps, id) {
  const piece = give(h.m, ps, id);
  const tile = legalTileFor(h.m, ps, id);
  assert.ok(tile, `${id}: 棋盘上还有合法空格`);
  assert.deepEqual(move(h.m, piece.uid, { area: 'board', row: tile[0], col: tile[1] }), { ok: true }, `${id} @ ${tile}`);
  return { piece, tile };
}

/** 棋盘上的棋子原始个数（含不占位的那些）—— 玩家在场上看到的「站着几个人」。 */
const rawChessOnBoard = (ps) => [...ps.board.values()].filter((p) => p.kind === 'chess').length;

/** 把场地填到 deployCap（deployCount = cap）。 */
function fillToCap(h, ps, n = ps.deployCap) {
  const ids = poolIds(h.m, { tier: 1 });
  assert.ok(ids.length >= n, `池子里有 ${n} 条 T1 记录（实际 ${ids.length}）`);
  const out = [];
  for (let i = 0; i < n; i++) out.push(place(h, ps, ids[i]));
  assert.equal(ps.deployCount, ps.deployCap, '填满到上限');
  return out;
}

// =====================================================================================================================
// 数据

test('数据：虎狼丸 chess_zj_60_2_a/_b 的卫戍特质带 bb.no_deploy_slot（这条用例的门）', () => {
  for (const id of [TIGER, TIGER_ELITE]) {
    const traits = noSlotTraits(id);
    assert.equal(traits.length, 1, `${id}: 一条不占位特质`);
    assert.ok(Number(traits[0].bb.no_deploy_slot) > 0);
    assert.equal(traits[0].eventType, 'IN_BATTLE', '装备/整备期的特质不参与');
  }
});

// =====================================================================================================================
// 满员时部署

test('炸惊：满 8 人时虎狼丸放得下，deployCount 仍是 8；再放普通干员仍然满（BOARD_FULL）', () => {
  const { h, m, ps } = prepMatch();
  fillToCap(h, ps);
  // 再放普通干员：满
  const blocked = give(m, ps, poolIds(m, { tier: 1 })[0]);
  const tile = legalTileFor(m, ps, blocked.id);
  assert.deepEqual(move(m, blocked.uid, { area: 'board', row: tile[0], col: tile[1] }), { error: ERR.BOARD_FULL }, '先确认满员');
  // 虎狼丸：不占位的特性放行它自己
  place(h, ps, TIGER);
  assert.equal(ps.deployCount, ps.deployCap, '虎狼丸不占位：deployCount 仍是上限');
  assert.equal(rawChessOnBoard(ps), ps.deployCap + 1, '场上确实多站了一个人');
  // 再放普通干员：仍然满（它没有被挤掉名额）
  const again = give(m, ps, poolIds(m, { tier: 1 })[1]);
  const t2 = legalTileFor(m, ps, again.id);
  assert.deepEqual(move(m, again.uid, { area: 'board', row: t2[0], col: t2[1] }), { error: ERR.BOARD_FULL }, '剩余可放置没有回升');
});

test('炸惊：虎狼丸在场时它不挤占普通干员的名额（7 人 + 虎狼丸 ⇒ 还能再放 1 名普通干员）', () => {
  const { h, m, ps } = prepMatch();
  const ids = poolIds(m, { tier: 1 });
  for (let i = 0; i < ps.deployCap - 1; i++) place(h, ps, ids[i]);
  assert.equal(ps.deployCount, ps.deployCap - 1);
  place(h, ps, TIGER);
  assert.equal(ps.deployCount, ps.deployCap - 1, '虎狼丸不占位');
  // 第 8 名普通干员放得下
  const eighth = give(m, ps, ids[ps.deployCap - 1]);
  const t = legalTileFor(m, ps, eighth.id);
  assert.deepEqual(move(m, eighth.uid, { area: 'board', row: t[0], col: t[1] }), { ok: true }, '第 8 名普通干员放得下');
  assert.equal(ps.deployCount, ps.deployCap);
  assert.equal(rawChessOnBoard(ps), ps.deployCap + 1, '场上 9 人，8 个占位 + 虎狼丸');
  // 第 9 名普通干员：满
  const ninth = give(m, ps, ids[0]);
  const t2 = legalTileFor(m, ps, ninth.id);
  assert.deepEqual(move(m, ninth.uid, { area: 'board', row: t2[0], col: t2[1] }), { error: ERR.BOARD_FULL }, '第 9 名普通干员被拒');
});

// =====================================================================================================================
// 两条换人路径（否则反复换位就能刷满场）

test('炸惊：整备区的普通干员替换场上的虎狼丸 ⇒ BOARD_FULL（净 +1，反复换位不能刷满场）', () => {
  const { h, m, ps } = prepMatch();
  fillToCap(h, ps);
  const tiger = place(h, ps, TIGER);
  assert.equal(ps.deployCount, ps.deployCap);
  const swapIn = give(m, ps, poolIds(m, { tier: 1 })[0]);
  assert.deepEqual(move(m, swapIn.uid, { area: 'board', row: tiger.tile[0], col: tiger.tile[1] }), { error: ERR.BOARD_FULL },
    '替换一个不占位的棋子是净 +1');
  assert.equal(ps.deployCount, ps.deployCap, '被拒后什么都没变');
  assert.equal(rawChessOnBoard(ps), ps.deployCap + 1);
});

test('炸惊：整备区的虎狼丸替换场上的普通干员 ⇒ 允许（净 −1）', () => {
  const { h, m, ps } = prepMatch();
  const placed = fillToCap(h, ps);
  const tiger = give(m, ps, TIGER);   // 留在整备区
  const target = placed[0];
  assert.deepEqual(move(m, tiger.uid, { area: 'board', row: target.tile[0], col: target.tile[1] }), { ok: true },
    '换上不占位的一个、换下一个占位的：名额少一个');
  assert.equal(ps.deployCount, ps.deployCap - 1);
  assert.ok(ps.hand.some((p) => p && p.uid === target.piece.uid), '被换下的普通干员回到整备区');
});

test('炸惊：撤回路径 —— 把场上的虎狼丸换进整备区的普通干员格 ⇒ BOARD_FULL，普通干员换普通干员 ⇒ 允许', () => {
  const { h, m, ps } = prepMatch();
  const placed = fillToCap(h, ps);
  const tiger = place(h, ps, TIGER);
  // 整备区放一名普通干员
  const bench = give(m, ps, poolIds(m, { tier: 1 })[0]);
  const idx = ps.hand.findIndex((p) => p && p.uid === bench.uid);
  assert.ok(idx >= 0);
  assert.deepEqual(move(m, tiger.piece.uid, { area: 'hand', idx }), { error: ERR.BOARD_FULL },
    '换下场的不占位、换上场的占位：净 +1，超过上限');
  assert.equal(ps.deployCount, ps.deployCap, '被拒后什么都没变');
  assert.equal(rawChessOnBoard(ps), ps.deployCap + 1);
  // 普通干员 ↔ 整备区的普通干员：净 0，照旧允许
  const normal = placed[0];
  assert.deepEqual(move(m, normal.piece.uid, { area: 'hand', idx }), { ok: true }, '净 0 的撤回换人照旧');
  assert.equal(ps.deployCount, ps.deployCap);
  assert.ok(ps.board.has(tiger.tile.join(',')) || [...ps.board.values()].some((p) => p.uid === tiger.piece.uid), '虎狼丸还在场上');
});

// =====================================================================================================================
// 官方四档不放松

test('官方模式：没有这条特质 —— 9 人照旧满（BOARD_FULL），noDeploySlot 恒为 false', () => {
  const { h, m, ps } = prepMatch('NORMAL');
  assert.equal(ps.gd.zhajing, false, '官方房');
  fillToCap(h, ps);
  const extra = give(m, ps, poolIds(m, { tier: 1 })[0]);
  const t = legalTileFor(m, ps, extra.id);
  assert.deepEqual(move(m, extra.uid, { area: 'board', row: t[0], col: t[1] }), { error: ERR.BOARD_FULL }, '官方房照旧满');
  // 即便把虎狼丸捏进官方房（正常玩法拿不到它），这条特质也不生效
  assert.equal(noDeploySlot(ps.gd, { kind: 'chess', id: TIGER }), false);
  const tiger = give(m, ps, TIGER);
  const t2 = legalTileFor(m, ps, TIGER);
  assert.deepEqual(move(m, tiger.uid, { area: 'board', row: t2[0], col: t2[1] }), { error: ERR.BOARD_FULL }, '官方房虎狼丸照常占位');
});

// =====================================================================================================================
// 引擎不变式（server/match/invariants.js + test/match/harness.js 的 legacy 断言）：都按「占位人数」判

test('炸惊：合法棋面「满 8 人 + 虎狼丸」过引擎不变式（场上 9 个棋子、占位仍是 8）', () => {
  const { h, ps } = prepMatch();
  fillToCap(h, ps);
  place(h, ps, TIGER);
  assert.equal(ps.deployCount, ps.deployCap, '占位人数 = 上限');
  assert.equal(rawChessOnBoard(ps), ps.deployCap + 1, '场上确实 9 个棋子');
  h.invariants();   // collectViolations + harness legacy 都读 ps.deployCount：这个局面合法
});

test('官方模式：同一个 checker 仍然拦超员（原始棋子数 = 占位人数）', () => {
  const { h, m, ps } = prepMatch('NORMAL');
  fillToCap(h, ps);
  // 绕过 g.move 直接摆上去，造出真正的 9 人局面（官方房拿不到虎狼丸，用第 9 条普通棋）
  const spare = poolIds(m, { tier: 1 })[ps.deployCap];
  const tile = legalTileFor(m, ps, spare);
  assert.ok(tile, '还有合法空格');
  give(m, ps, spare, 'board', tile);
  assert.equal(rawChessOnBoard(ps), ps.deployCap + 1);
  assert.equal(ps.deployCount, ps.deployCap + 1, '官方模式没有免限棋：占位人数跟着涨');
  assert.throws(() => h.invariants(), /占位 > cap|deployCount/, '超员仍被拦');
});
