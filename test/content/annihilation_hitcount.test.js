// test/content/annihilation_hitcount.test.js — 湮灭模拟（`isAnnihilationBattle`）「次数怪」的血量豁免。
//
// 口径：次数怪的 maxHp 就是「要被打几次」（server/sim/attack/health.js：带 hitCount / hitCountArts 的目标每段伤害
// 只扣 1 点），所以它不吃关卡 / 回合的敌方血量倍率 —— 与超限模拟（test/content/overlimit_hitcount.test.js）和炸惊同口径，
// 只是按各自模式的旗子走。湮灭的血量阶梯是指数的（1.25^e 单人 / 1.3^e 同盟，蚀流 ≥3 再 ×1.2），不豁免的话 R20 就是
// ×42.6 / ×79.8、R30 ×130 / ×296 —— 青铜镜的 30 次会变成上千次。
//   · 落点：server/sim/content/enemies/archetypes.js 的 `times()`（14 个频次 / 器物 key 的 spawn）。敌方倍率本身仍由
//     server/sim/battle/spawns.js 的 `def.maxHp × mods.hpMul` 生效（mods 来自 gamedata.enemyScale 的蚀流阶梯），
//     豁免只把「次数」的基数换回 def 的原始 maxHp；atk / def / res / speed 照常放大。
//   · 湮灭的旗子有两条路：`gd.annihilationFlags()` 下发的 `flags.annihilation`（正式对局的四个 field 都走这条），
//     以及 Battle 自己的 `modeId`（派生 field / 只带 modeId 的 spec）—— 两条都测。
//   · 分裂出来的次数怪（spawnChildren 继承父级 mods）同样豁免：身观 / 磨砻这一路就是玩家看到的那批。
//   · 普通局一帧不变：同一条记录 + 同样的 mods 仍按 hpMul 放大（PR #272 的官方口径）。
//   · Boss 召唤物（刺胄之弹 / 余音，spawn 之后 `setHits(e, e.base.maxHp)`）不经过 `times()`，本豁免碰不到它们。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, enemyRec, checkInvariants } from '../helpers/battleHarness.js';
import { annihilationData } from '../match/harness.js';
const DATA = annihilationData();
import { GameData } from '../../server/match/gamedata.js';

const close = (a, b, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} expected ${b}, got ${a}`);

const SINGLE = 'mode_single_annihilation';
/** 蚀流 5 的 R20：血量 1.25^16 = ×35.53，蚀流 ≥3 再 ×1.2 ⇒ ×42.63（同一条记录在普通局是 ×1）。 */
const gd = new GameData(DATA, SINGLE, { erosion: 5 });
const SCALE = gd.enemyScale(20);
const MODS = { hpMul: SCALE.hpMul, atkMul: SCALE.atkMul, speedMul: SCALE.speedMul };
const ANN_FLAGS = gd.annihilationFlags('normal', 20);
const HP_MUL_R20 = Math.pow(1.25, 16) * 1.2;

/** 青铜镜（enemy_1200_msfjin）：数据的 maxHp 30 = 要挨 30 段伤害。器物 key 的数据 atk 全是 0，所以把同一条记录的
 *  atk / def / res 覆盖成非零值（key 不变 ⇒ `times()` 照旧挂在它身上），用来观察「其余属性照常放大」。 */
const MIRROR = 'enemy_1200_msfjin';
const MIRROR_HP = 30, MIRROR_ATK = 120, MIRROR_DEF = 40, MIRROR_RES = 10;
const DEFS = {
  enemies: {
    [MIRROR]: enemyRec({ key: MIRROR, hp: MIRROR_HP, atk: MIRROR_ATK, def: MIRROR_DEF, res: MIRROR_RES, speed: 0.5, bat: 1 }),
    enemy_test_plain: enemyRec({ key: 'enemy_test_plain', hp: 2000, atk: 100, speed: 0 }),
  },
};

/** Spawn `key` with `mods` in a battle, one tick, and return the enemy. */
function spawnOne({ key = MIRROR, flags = {}, modeId = null, mods = null, defs = DEFS } = {}) {
  const h = makeBattle({ defs, enemies: [{ key, mods }], flags, ...(modeId ? { modeId } : {}) });
  h.step(1);
  const e = h.enemy(key);
  assert.ok(e && e.alive, `${key} spawned`);
  return { h, e };
}

// ---------------------------------------------------------------------------------------------------------------------
// 1 · 湮灭 R20：次数不变，其余属性照常放大

test('湮灭 R20 次数怪: maxHp (= 受击次数) is the data count; atk / speed still × the 蚀流 ladder', () => {
  assert.equal(ANN_FLAGS.annihilation, true, 'annihilationFlags 带模式旗子');
  const plain = spawnOne();
  const ann = spawnOne({ flags: ANN_FLAGS, mods: MODS });
  close(MODS.hpMul, HP_MUL_R20, 1e-9, '蚀流 5 R20 的血量倍率');
  assert.equal(ann.e.s.maxHp, plain.e.s.maxHp, '湮灭 R20 的次数 == 普通模式下同一条记录的次数');
  assert.equal(ann.e.s.maxHp, MIRROR_HP, '还是 30 次（×42.63 不进次数）');
  assert.equal(ann.e.hp, MIRROR_HP, '满血上场');
  assert.ok(ann.e.findBuff('ab:hitCount'), '仍然是次数怪：每段伤害只扣 1 点');
  // 其余属性照常吃回合倍率（确认豁免只动 maxHp）
  assert.ok(ann.e.s.atk > plain.e.s.atk, `湮灭 atk ${ann.e.s.atk} > 普通 ${plain.e.s.atk}`);
  close(ann.e.s.atk, MIRROR_ATK * MODS.atkMul, 1e-9, 'atk × 蚀流');
  close(ann.e.s.def, MIRROR_DEF, 1e-9, 'def 不变（湮灭的 scale 不带 defMul）');
  close(ann.e.s.moveSpeed, 0.5 * MODS.speedMul, 1e-9, 'speed × 1.15');
  checkInvariants(plain.h.b);
  checkInvariants(ann.h.b);
});

// ---------------------------------------------------------------------------------------------------------------------
// 2 · 普通局一帧不变：同一条记录 + 同样的 mods 仍按 hpMul 放大

test('without the annihilation flag the same record still takes hpMul (ordinary mode unchanged)', () => {
  const { h, e } = spawnOne({ mods: MODS });
  assert.equal(e.s.maxHp, Math.round(MIRROR_HP * MODS.hpMul), '30 次 × 42.63 = 1279 次（PR #272 的老行为）');
  assert.ok(e.findBuff('ab:hitCount'));
  checkInvariants(h.b);
});

// ---------------------------------------------------------------------------------------------------------------------
// 3 · 真实出场路径：器物是「击杀召唤」出来的，孩子的次数同样豁免（mods 随 spawnChildren 继承）

test('湮灭: a death-spawned 次数怪 inherits its parent\'s mods but not the 蚀流 hit count', () => {
  const run = (flags, mods) => {
    const h = makeBattle({ enemies: [{ key: 'enemy_1199_sfjin', mods }], flags }); // 身观 · death: 1 青铜镜
    h.step(1);
    const parent = h.enemy('enemy_1199_sfjin');
    assert.ok(parent, '身观 spawned');
    h.b.kill(parent, null);
    h.step(1);
    const kid = h.b.enemies.find((e) => e.alive && e.defId === MIRROR);
    assert.ok(kid, '青铜镜 spawned on death');
    return { h, kid };
  };
  const base = run({}, null);              // 普通模式的同一条记录（无回合倍率）
  const plain = run({}, MODS);             // 非湮灭局 + 湮灭 R20 的 mods：老行为
  const ann = run(ANN_FLAGS, MODS);        // 湮灭局 + 同 mods
  assert.equal(ann.kid.mods.hpMul, MODS.hpMul, '孩子的 mods 继承父级（血量倍率仍随 spawnChildren 走）');
  assert.equal(plain.kid.mods.hpMul, MODS.hpMul);
  assert.equal(base.kid.s.maxHp, MIRROR_HP);
  assert.equal(ann.kid.s.maxHp, base.kid.s.maxHp, '湮灭 R20 的次数 == 普通模式同记录的次数');
  assert.equal(plain.kid.s.maxHp, Math.round(MIRROR_HP * MODS.hpMul), '普通局：孩子的次数照旧 × 42.63');
  checkInvariants(base.h.b);
  checkInvariants(plain.h.b);
  checkInvariants(ann.h.b);
});

// ---------------------------------------------------------------------------------------------------------------------
// 4 · 只带 modeId 的派生 field 走同一条门

test('湮灭: modeId alone (no flags.annihilation) opens the same gate', () => {
  const ann = spawnOne({ modeId: SINGLE, mods: MODS });
  assert.equal(ann.e.s.maxHp, MIRROR_HP, 'modeId = mode_single_annihilation ⇒ 次数豁免');
  const multi = spawnOne({ modeId: 'mode_multi_annihilation', mods: MODS });
  assert.equal(multi.e.s.maxHp, MIRROR_HP, '同盟的 modeId 同样豁免');
  checkInvariants(ann.h.b);
  checkInvariants(multi.h.b);
});

// ---------------------------------------------------------------------------------------------------------------------
// 5 · 豁免没误伤：非次数怪在湮灭下仍然被放大

test('湮灭: a non-hit-count enemy still gets its maxHp scaled', () => {
  const plain = spawnOne({ key: 'enemy_test_plain' });
  const ann = spawnOne({ key: 'enemy_test_plain', flags: ANN_FLAGS, mods: MODS });
  assert.equal(plain.e.s.maxHp, 2000);
  close(ann.e.s.maxHp, 2000 * MODS.hpMul, 1e-9, '非次数怪：2000 × 42.63');
  assert.ok(ann.e.s.maxHp > plain.e.s.maxHp, '仍然被放大');
  assert.ok(!ann.e.findBuff('ab:hitCount'), '不是次数怪');
  assert.equal(ann.e.hp, ann.e.s.maxHp, '满血上场');
  checkInvariants(ann.h.b);
});

// ---------------------------------------------------------------------------------------------------------------------
// 6 · Boss 召唤物不动（设计意图）：bosses.js 在 spawn 之后 `setHits(e, e.base.maxHp)`，次数仍跟回合倍率。

test('湮灭: boss parts that setHits(e.base.maxHp) keep the round\'s hit count', () => {
  for (const [key, dataHits] of [['enemy_9016_acstmr', 8], ['enemy_9023_acdums', 10]]) {
    const ann = spawnOne({ key, flags: ANN_FLAGS, mods: MODS });
    assert.equal(ann.e.s.maxHp, Math.round(dataHits * MODS.hpMul), `${key}: 仍然 × 42.63（Boss 召唤物照旧）`);
    assert.ok(ann.e.findBuff('ab:hitCount'), `${key}: 是次数怪`);
    checkInvariants(ann.h.b);
  }
});
