// test/content/zhajing_garrison_traits.test.js — 炸惊模拟 卫戍特质里「敌人消耗麻痹次数」那一条（酒神）。
//
// 数据（data/garrisons.json，编号全部从文件里现读，不写死）：
//   * garrison_zj_53_a/_b（挂在 chess_zj_53_a 普通 / chess_zj_53_b 精锐 上）
//     desc「<战斗中>每当一名敌人消耗麻痹次数时，使已激活的【维多利亚】层数+N」；
//     effectKey = act1autochess_gar_event_enemy_status_consumed，
//     bb { bond_add_count: 1 / 2 }，bbStr { status: 'palsy', bond_id: 'victoriaShip', bond_type: 'bond_by_id' }。
//   * 这条 effectKey 在 server/sim/content/garrisons/battle.js 的 INSTALLERS 里原本**没有分支** —— 特质整条静默失效
//     （玩家报告「酒神特质不生效」）。下半句「只需 2 个相同的本干员即可合成精锐」由 chess.upgradeNum=2 → gd.mergeCount
//     生效，与本文件无关。
//
// 本仓引擎的钩子是 `palsyTrigger`（server/sim/ai.js:985-999，ctx { enemy, buff, keep }）：
//   * 它在「一次普通攻击被麻痹打断」的那一刻触发，`keep === true` 表示本次**不消耗**层数
//     （真言 噤声限域 "触发麻痹时有N%概率不消耗麻痹层数"）—— 只有 !keep 才是「消耗了一次麻痹」；
//   * 参考包（modref/v2.1）用的 `palsyConsumed` 是那一版引擎的钩子名，这里移植的是语义，不是名字。
//
// 优先走真实攻击路径：敌人带着麻痹去普攻 → 引擎打断并触发钩子；只有 keep 那一条用一个高优先级处理器把 keep 置真。
//
// Run: node --test --experimental-test-isolation=none test/content/zhajing_garrison_traits.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeBattle, enemyRec } from '../helpers/battleHarness.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const GARRISONS = JSON.parse(readFileSync(join(ROOT, 'data/garrisons.json'), 'utf8'));
const CHESS = JSON.parse(readFileSync(join(ROOT, 'data/chess.json'), 'utf8'));

const ZJ = 'mode_single_zhajing';
const PLAIN = 'mode_multi_normal';
const DLL = 'chess_zj_53_a';       // 酒神（普通）
const DLL_ELITE = 'chess_zj_53_b'; // 酒神（精锐）
const SENTINEL = 'chess_zj_01_a';  // 只用来给敌人当靶子（酒神撤退后仍要能触发钩子）
const BAG = 'zj_bag';
const bag = () => enemyRec({ key: BAG, hp: 1e6, def: 0, res: 0, atk: 1, speed: 0.001, range: 4 });

/** 一名干员的所有 IN_BATTLE 卫戍特质（编号由 data/chess.json 的 garrisonIds 给出）。 */
const traitsOf = (chessId) => (CHESS[chessId]?.garrisonIds || []).map((gid) => GARRISONS[gid]).filter((g) => g && g.eventType === 'IN_BATTLE');
/** 「敌人消耗麻痹次数 → 加层」那条特质（本例的门：数据换了 id / 改名，这里直接红）。 */
const CONSUMED = 'act1autochess_gar_event_enemy_status_consumed';
const consumedTrait = (chessId) => traitsOf(chessId).find((g) => g.effectKey === CONSUMED) || null;
const BOND = consumedTrait(DLL).bbStr.bond_id;         // victoriaShip
const AMOUNT = (chessId) => Number(consumedTrait(chessId).bb.bond_add_count);

/**
 * 一场炸惊战斗：酒神站在 (11,2) —— **离敌人足够远**（不在她的攻击范围里，她那套 kit 就不会顺手给敌人补麻痹，
 * 这条特质本身也没有距离条件，见 bbStr 里没有 range_id）；靶子是 (11,5) 的另一名干员，敌人在 (11,7)（射程 4、
 * 2 s 一次普攻）。`active` 控制【维多利亚】是否已激活（fireGain 的 requireActive）。
 */
function field({ chessId = DLL, modeId = ZJ, active = true, seed = 7 } = {}) {
  const h = makeBattle({
    modeId, timeLimit: 900, autoFinish: false, seed,
    units: [{ chessId, row: 11, col: 2 }, { chessId: SENTINEL, row: 11, col: 5 }],
    defs: { enemies: { [BAG]: bag() } },
    enemies: [{ key: BAG, time: 0, pos: [11, 7] }],
    bonds: { [BOND]: { count: 4, active, tier: 1, layers: 0 } },
  });
  h.run(0.1);   // 部署完毕（deploy 事件、开局效果走完）
  const u = h.unit(chessId);
  const e = h.enemies()[0];
  assert.ok(u, `${chessId} 上场了`);
  assert.ok(e, '敌人存在');
  const layers = () => h.b.getPlayer('p1').bonds[BOND]?.layers || 0;
  let triggers = 0;
  // 真实钩子：数一数引擎到底触发了几次「普攻被麻痹打断」
  h.b.on('palsyTrigger', (ctx) => { if (ctx.enemy === e) triggers++; });
  return { h, u, e, layers, triggers: () => triggers };
}

/** 给敌人 n 层麻痹，跑到层数被消耗完（每次普攻消耗 1 层，间隔 2 s）。 */
function consume(b, e, n) {
  b.h.b.applyStatus(e, 'palsy', { value: n });
  b.h.runUntil(() => !e.findBuff('palsy'), 4 * n + 2);
}

// =====================================================================================================================
// 数据

test('数据：酒神 chess_zj_53_a/_b 带 act1autochess_gar_event_enemy_status_consumed，量 1 / 2，盟约 victoriaShip', () => {
  for (const [id, n] of [[DLL, 1], [DLL_ELITE, 2]]) {
    const g = consumedTrait(id);
    assert.ok(g, `${id}: 有这条特质`);
    assert.equal(AMOUNT(id), n, `${id}: bb.bond_add_count`);
    assert.equal(g.bbStr.status, 'palsy');
    assert.equal(g.bbStr.bond_type, 'bond_by_id');
  }
  // 后半句（2 个合成精锐）在 prep 侧：普通棋 chess.upgradeNum = 2（精锐 _b 记录上不写，合并数取 base）
  assert.equal(CHESS[DLL].upgradeNum, 2, '「只需2个相同的本干员即可合成精锐」');
  assert.equal(CHESS[DLL_ELITE].baseId, DLL, '精锐与普通同 base');
  assert.equal(BOND, 'victoriaShip');
});

// =====================================================================================================================
// 真实攻击路径

test('炸惊：敌人每消耗一次麻痹，酒神让已激活的【维多利亚】+bb.bond_add_count（真实普攻被麻痹打断）', () => {
  const b = field();
  const L0 = b.layers();
  assert.equal(b.triggers(), 0);
  consume(b, b.e, 1);
  assert.equal(b.triggers(), 1, '引擎触发了一次「攻击被麻痹打断」');
  assert.equal(b.layers(), L0 + AMOUNT(DLL), `+${AMOUNT(DLL)} 层（实际 ${b.layers() - L0}）`);
  consume(b, b.e, 1);
  assert.equal(b.triggers(), 2);
  assert.equal(b.layers(), L0 + 2 * AMOUNT(DLL), '第二次消耗再加一层');
  assert.equal(b.h.b.errors.length, 0, JSON.stringify(b.h.b.errors[0]));
});

test('炸惊：精锐酒神（chess_zj_53_b）每次消耗 +2（量取自数据）', () => {
  const b = field({ chessId: DLL_ELITE });
  const L0 = b.layers();
  consume(b, b.e, 1);
  assert.equal(b.triggers(), 1);
  assert.equal(b.layers(), L0 + AMOUNT(DLL_ELITE));
  assert.equal(AMOUNT(DLL_ELITE), 2);
});

test('炸惊：真言「噤声限域」那种不消耗（keep = true）时不加层 —— 层数没被消耗就不算「消耗麻痹次数」', () => {
  const b = field();
  // 高优先级：在酒神的卫戍处理器之前把 keep 置真（引擎据此不扣层数）
  b.h.b.on('palsyTrigger', (ctx) => { ctx.keep = true; }, { priority: 10 });
  const L0 = b.layers();
  // keep = 不消耗 ⇒ 麻痹层数一直在，敌人每次普攻都会再触发一次；跑够一次普攻的窗口就够断言了
  b.h.b.applyStatus(b.e, 'palsy', { value: 1 });
  b.h.run(2.6);
  assert.ok(b.triggers() >= 1, '钩子照样触发');
  assert.equal(b.layers(), L0, '但一次都没消耗 ⇒ 一层不加');
  // 引擎确实没扣：麻痹层数还在
  assert.equal(b.e.findBuff('palsy')?.stacks, 1, 'keep = 不消耗');
});

// =====================================================================================================================
// 离场 / 未激活 / 非炸惊

test('炸惊：酒神撤退（不在场上）时不加层 —— 钩子照常触发，只是没有持有者', () => {
  const b = field();
  b.h.b.retreat(b.u, { reason: 'retreat' });
  assert.equal(b.u.alive && b.u.deployed, false, '酒神确实不在场上');
  const L0 = b.layers();
  consume(b, b.e, 1);
  assert.ok(b.triggers() >= 1, '敌人照样被麻痹打断（靶子是另一个干员）');
  assert.equal(b.layers(), L0, '离场不加层');
});

test('炸惊：【维多利亚】未激活时不加层（fireGain 的 requireActive）', () => {
  const b = field({ active: false });
  const L0 = b.layers();
  consume(b, b.e, 1);
  assert.equal(b.triggers(), 1);
  assert.equal(b.layers(), L0, '未激活的盟约不加层');
});

test('非炸惊（官方四档）：没有这条特质 —— 麻痹照常被消耗，层数一层不加', () => {
  const b = field({ modeId: PLAIN });
  assert.equal(b.h.b.zj, null, '官方战斗没有炸惊视图');
  const L0 = b.layers();
  consume(b, b.e, 1);
  assert.equal(b.triggers(), 1, '引擎照样消耗麻痹');
  assert.equal(b.layers(), L0, '官方四档逐字节不变');
});
