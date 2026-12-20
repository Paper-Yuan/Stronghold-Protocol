// test/content/zj-fix-greatseal-prep.test.js — 炸惊模拟 惊变「伟大封印」(great_seal) 的**整备期那一半**：
// 「当你的结城理死亡时，立刻处死场上血量最高的敌人，且你的结城理本回合无法再部署（仅限一次）」
// （data/jibianBonds.json 的 effect 文案）—— 卡面后半句的读点。
//
// 分工：处决 + 战斗内的 `respawnAt = Infinity` 已由 sim 侧做掉（server/sim/content/jibian.js 的 death 钩子、
// server/sim/content/jibianBonds.js ①②），test/content/zj-fix-bonds.test.js 钉的是那两半；**这个文件钉整备期**：
// `server/match/player/placement.js` 的 `_greatSealBanned()` 把标记变成一次拒绝，接线在 `_moveChessToBoard`
// （手牌/整备区 → 棋盘）与 `_moveToHand` 的换人分支（整备区的结城理被换上场的同一条路）。
//
// 标记的形状（jibian.js 1140-1153 写的）：
//   * `piece.greatSealBanRound`  —— 棋子自身的回合标记；
//   * `ps.mem.greatSealBanRound` —— 玩家级的同一条（match 侧 PlayerState 目前没有 `mem` 这个袋子，读点对它做防御式
//     判空；没有桥接时它永远读不到，所以官方局/炸惊局零变化）。
// ⚠ sim 里那两个写点**回流不到** match：`battle.players[i].input` 就是 match 自己造的 PlayerBattleInput
// （sim/battle/players.js `input: p`），而 `PlayerState.battleInput()` 每次返回新对象（player/round.js），match 只在
// 局部变量里用它（match/combat.js `_normalOpts`），所以 `ps.mem` / `ps.input` 的写入不落在任何 match 状态上。唯一的
// 战斗→整备回流是 Match._collectSimErrors（match/combat.js，读 `battle.duelTrapFires` / `battle.duelImmortalSpent`），
// 它还不读 `battle.__greatSealBan`。因此本文件的用例按**读点的契约**写：标记由用例按文档形状写到 match 侧。
//
// 语义（[ASSUMED]，见 placement.js `_greatSealBanned` 的注释）：再部署 = 从**棋盘之外**（手牌 / 临时整备区）放到棋盘；
// 已经在场上的结城理在棋盘内换位不算「再部署」，不拦。标记只等于一个回合，下一回合自动恢复。
//
// Run: node --test test/content/zj-fix-greatseal-prep.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { zhajingData, makeMatch, give, legalTileFor } from '../match/harness.js';
import { ERR } from '../../shared/constants.js';

const STAGE = 'act2autochess_m04';
const MAKOTO = 'chess_zj_60_5_a';       // 结城理（普通）
const MAKOTO_ELITE = 'chess_zj_60_5_b'; // 结城理（精锐）
const KORMR = 'chess_zj_60_2_a';        // 虎狼丸（别的干员，用来钉「不误伤」）
const REFUSED = '伟大封印：本整备期不能再部署结城理';

/** R1 的整备期，空棋盘空手牌（几何固定：战场#08，与 test/match/zhajing-no-deploy-slot.test.js 同一手法）。 */
function prep(difficulty = 'ZHAJING') {
  const h = makeMatch({ data: zhajingData(), mode: 'coop', difficulty, humans: 1, bots: 0, seed: 7, fake: true }).start();
  h.toPrep(1);
  h.setStage(STAGE);
  const ps = h.ps('p_0');
  for (const p of [...ps.board.values(), ...ps.hand.filter(Boolean)]) if (p.kind === 'chess') ps.returnCopies(p);
  ps.board.clear();
  ps.hand.fill(null);
  ps.recompute();
  return { h, m: h.m, ps };
}

const move = (m, uid, to) => m.handle('p_0', { t: 'g.move', uid, to });

/** 场上站着的干员个数（原始个数：虎狼丸之类不占位的也算，`deployCount` 不算它们）。 */
const chessOnBoard = (ps) => [...ps.board.values()].filter((p) => p.kind === 'chess').length;

/** g.move 到第一个合法空格（真实路径，不是直接写 board）。 */
const deploy = (h, piece) => {
  const tile = legalTileFor(h.m, h.ps('p_0'), piece.id);
  assert.ok(tile, `${piece.id}: 棋盘上还有合法空格`);
  return { res: move(h.m, piece.uid, { area: 'board', row: tile[0], col: tile[1] }), tile };
};

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// (a) 标记等于当前回合 ⇒ 部署被拒，返回既有的「不可部署」错误码

test('(a) 棋子级标记 = 当前回合 ⇒ g.move 从整备区放上场被拒（BAD_TILE + 封印理由），状态一格没动', () => {
  const { h, m, ps } = prep();
  assert.equal(m.round, 1, 'R1 整备期');
  const piece = give(m, ps, MAKOTO);
  piece.greatSealBanRound = m.round;   // jibian.js 在棋子上的写法

  assert.deepEqual(deploy(h, piece).res, { error: ERR.BAD_TILE, detail: REFUSED }, '既有的「无法部署」错误码，不新造协议错误');
  assert.equal(ps.board.size, 0, '被拒后棋盘上一格都没写');
  assert.ok(ps.hand.some((p) => p && p.uid === piece.uid), '结城理还在整备区，撒不出去');
  assert.equal(ps.deployCount, 0, '占位人数没有变');
  h.invariants();
  m.dispose();
});

test('(a) 玩家级标记 = 当前回合 ⇒ 同样被拒（jibian.js 的 ps.mem 形状；精锐同一个门）', () => {
  const { h, m, ps } = prep();
  const piece = give(m, ps, MAKOTO_ELITE);
  ps.mem = { greatSealBanRound: m.round };   // jibian.js 在玩家状态上的写法

  assert.deepEqual(deploy(h, piece).res, { error: ERR.BAD_TILE, detail: REFUSED });
  assert.equal(ps.deployCount, 0);
  m.dispose();
});

test('(a) 换人那条路也拦：整备区的结城理被「场上干员拖回整备区」换上场 ⇒ BAD_TILE', () => {
  const { m, ps } = prep();
  const onBoard = give(m, ps, KORMR);
  const tile = legalTileFor(m, ps, KORMR);
  assert.deepEqual(move(m, onBoard.uid, { area: 'board', row: tile[0], col: tile[1] }), { ok: true }, '先让一名干员站在场上');
  const makoto = give(m, ps, MAKOTO);
  makoto.greatSealBanRound = m.round;
  const benchIdx = ps.hand.findIndex((p) => p && p.uid === makoto.uid);
  assert.ok(benchIdx >= 0);
  // 场上干员 → 结城理所在的整备区格：换人分支会让结城理直接上场（绕开 _moveChessToBoard 的门）
  assert.deepEqual(move(m, onBoard.uid, { area: 'hand', idx: benchIdx }), { error: ERR.BAD_TILE, detail: REFUSED });
  assert.ok([...ps.board.values()].some((p) => p.uid === onBoard.uid), '场上那位没被换下去');
  assert.ok(ps.hand.some((p) => p && p.uid === makoto.uid), '结城理还在整备区');
  m.dispose();
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// (b) 标记不是当前回合 ⇒ 照常部署（下一回合自动恢复）

test('(b) 标记是上一回合 ⇒ 可以部署（回合不等即恢复，两个形状都一样）', () => {
  const { h, m, ps } = prep();
  h.toPrep(2);
  assert.equal(m.round, 2, 'R2 整备期');
  const piece = give(m, ps, MAKOTO);
  piece.greatSealBanRound = m.round - 1;       // R1 留下的封印
  ps.mem = { greatSealBanRound: m.round - 1 };
  const out = deploy(h, piece);
  assert.deepEqual(out.res, { ok: true }, '上一回合的封印已经过期');
  assert.ok([...ps.board.values()].some((p) => p.uid === piece.uid), '结城理真的站上场了');
  assert.equal(ps.deployCount, 1);
  h.invariants();
  h.m.dispose();
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// (c) 别的干员 / 没有标记 ⇒ 完全不受影响

test('(c) 同一回合有玩家级标记：别的干员照常上场，只有结城理被拒', () => {
  const { h, m, ps } = prep();
  ps.mem = { greatSealBanRound: m.round };
  const kormr = give(m, ps, KORMR);
  assert.deepEqual(deploy(h, kormr).res, { ok: true }, '标记不该变成对全队的禁令');
  const makoto = give(m, ps, MAKOTO);
  assert.deepEqual(deploy(h, makoto).res, { error: ERR.BAD_TILE, detail: REFUSED }, '结城理在同一局面下仍被拒');
  assert.equal(chessOnBoard(ps), 1, '场上只有虎狼丸');
  m.dispose();
});

test('(c) 没有任何标记 ⇒ 结城理与别的干员都照常部署（官方局/炸惊局的默认路径一行都不走）', () => {
  const { h, m, ps } = prep();
  const makoto = give(m, ps, MAKOTO);
  assert.deepEqual(deploy(h, makoto).res, { ok: true }, '没有标记 ⇒ 一行都不走');
  const kormr = give(m, ps, KORMR);
  assert.deepEqual(deploy(h, kormr).res, { ok: true });
  assert.equal(chessOnBoard(ps), 2, '两名都上场了');
  h.invariants();
  m.dispose();
});

test('(c) 官方房（NORMAL）同样：没有标记的结城理照常部署，读点是「无标记即无规则」', () => {
  const { h, m, ps } = prep('NORMAL');
  assert.equal(ps.gd.zhajing, false, '官方房');
  const makoto = give(m, ps, MAKOTO);   // 正常玩法拿不到它；这里只验证读点不会自己触发
  assert.deepEqual(deploy(h, makoto).res, { ok: true });
  m.dispose();
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// [ASSUMED] 语义边界：棋盘内换位不算「再部署」

test('[ASSUMED] 已经在场上的结城理被打了当回合的标记 ⇒ 棋盘内换位仍然允许（他没有被再次部署）', () => {
  const { h, m, ps } = prep();
  const makoto = give(m, ps, MAKOTO);
  const first = deploy(h, makoto);
  assert.deepEqual(first.res, { ok: true });
  makoto.greatSealBanRound = m.round;   // 本场战斗中封印触发
  // 棋盘内移到另一个合法空格
  const to = legalTileFor(m, ps, MAKOTO, new Set([first.tile.join(',')]));
  assert.ok(to, '还有第二个合法空格');
  assert.deepEqual(move(m, makoto.uid, { area: 'board', row: to[0], col: to[1] }), { ok: true }, '[ASSUMED] 棋盘内移动不是再部署');
  assert.equal(ps.deployCount, 1);
  h.invariants();
  m.dispose();
});
