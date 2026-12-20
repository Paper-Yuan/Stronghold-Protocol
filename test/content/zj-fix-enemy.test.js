import { modeTable } from '../helpers/modeTable.js';
// test/content/zj-fix-enemy.test.js — 敌方惊变里两张「算得出但没落到出怪表上」的卡：
//
// ① 谁选的鸭爵？？ (`ejibian_yajue`)：牌面「第 7、8 回合时，所有小怪会 100% 触发鸭爵的效果」。
//    落地 = sim/content/ejibian.js 的 jibianDuckParams（回合门 + replaceAll）+ duckParamsOf / duckEnemyKeys，
//    改写 = match/waves.js:applyYajue（buildNormalWave / buildBossWave 里调用）。
// ② 入职测试 (`ejibian_ruzhiceshi`)：牌面「每回合 15% 的概率使所有小怪变成 100 只加强版源石虫」，
//    隐藏说明「源石虫的数值按变之前的怪来」。落地 = sim/content/ejibian.js 的 ruzhiSpawnCounts / ruzhiSlimeMods /
//    applyRuzhiSlime，改写位置 = match/waves.js:applyJibianPlan（**先算数量乘区，再套源石虫**）。
// ③ 隐秘惊变 10 张的 id 对表（HIDDEN_CARD_IDS ↔ data/modes/zhajing/config.json 的 hidden.pool）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRng } from '../../server/sim/rng.js';
import { buildNormalWave, buildBossWave } from '../../server/match/waves.js';
import {
  HIDDEN_CARD_IDS, SLIME_KEY, DUCK_BAND_ID, DUCK_PARAM_KEY,
  ruzhiSpawnCounts, ruzhiSlimeMods, applyRuzhiSlime,
} from '../../server/sim/content/ejibian.js';

const SLIME = SLIME_KEY;
const G1 = 'enemy_grunt_1';
const F1 = 'enemy_fly_1';
const BOSS = 'enemy_boss_1';
const BOUNTY = 'enemy_bounty_1';
/** 鸭爵盟约 enemylist 的四只（data/modes/zhajing/bands.json band_ducklord，顺序即数据顺序）。 */
const DUCKS = ['enemy_2002_bearmi_2', 'enemy_2034_sythef_2', 'enemy_2085_skzjxd_2', 'enemy_2001_duckmi_2'];

const rec = (key, rank, stats, extra = {}) => ({ key, rank, stats, isFlyEnemy: extra.fly === true, ...extra });
const ENEMIES = {
  [SLIME]: rec(SLIME, 'NORMAL', { maxHp: 550, atk: 130, def: 0, res: 0, moveSpeed: 0.5, aspd: 100 }),
  [G1]: rec(G1, 'NORMAL', { maxHp: 1100, atk: 300, def: 50, res: 0, moveSpeed: 0.4, aspd: 120 }),
  [F1]: rec(F1, 'NORMAL', { maxHp: 700, atk: 200, def: 0, res: 0, moveSpeed: 0.8, aspd: 100 }, { fly: true }),
  [BOSS]: rec(BOSS, 'BOSS', { maxHp: 9000, atk: 900, def: 300, res: 30, moveSpeed: 0.3, aspd: 100 }),
  [BOUNTY]: rec(BOUNTY, 'NORMAL', { maxHp: 600, atk: 150, def: 0, res: 0, moveSpeed: 0.5, aspd: 100 }),
};
for (const d of DUCKS) ENEMIES[d] = rec(d, 'NORMAL', { maxHp: 800, atk: 250, def: 20, res: 0, moveSpeed: 0.5, aspd: 100 });

const ROUTE = { motion: 'WALK', start: [9, 0], end: [9, 10], checkpoints: [] };

/** 一轮普通波：2 个地面组（4 + 26 只）+ 1 个飞行组（6 只）。 */
const normalTpl = () => ({
  kind: 'normal',
  routes: [ROUTE],
  extraRoutes: [],
  overrides: {},
  spawns: [
    { action: 'SPAWN', key: G1, count: 4, interval: 2, time: 5 },
    { action: 'SPAWN', key: F1, count: 6, interval: 2, time: 10 },
    { action: 'SPAWN', key: G1, count: 26, interval: 1, time: 30 },
  ],
});

/** boss 波：1 个领袖 + 1 个部位 + 2 个地面小怪。 */
const bossTpl = () => ({
  kind: 'boss',
  routes: [ROUTE],
  extraRoutes: [],
  overrides: {},
  spawns: [
    { action: 'SPAWN', key: BOSS, count: 1, time: 0, tag: 'boss' },
    { action: 'SPAWN', key: G1, count: 2, time: 1, tag: 'part' },
    { action: 'SPAWN', key: G1, count: 3, interval: 2, time: 6 },
    { action: 'SPAWN', key: G1, count: 5, interval: 1, time: 20 },
  ],
});

/** 够用的假 gd：波浪侧查表 + 鸭爵盟约记录（形状照 data/modes/zhajing/bands.json）。 */
function fakeGd({ scale = { hpMul: 1, atkMul: 1 }, tpl = normalTpl(), boss = bossTpl(), bounty = [] } = {}) {
  return {
    generation: {},
    factions: { generation: {}, templateSlots: {}, entries: {} },
    enemyCountMul: 1,
    choices: { cards: { bounty } },
    enemy: (k) => ENEMIES[k] || null,
    enemyScale: () => scale,
    combatTimeLimit: () => 999,
    roundCfg: () => ({ template: 'TPL', bossTemplates: { [BOSS]: 'BTPL' } }),
    wave: (id) => (id === 'TPL' ? tpl : id === 'BTPL' ? boss : null),
    band: (id) => (id === DUCK_BAND_ID ? {
      buffs: [{
        key: DUCK_PARAM_KEY,
        bb: { min: 0, max: 2, round: 5, minweight: 0.6, maxweight: 0.99 },
        bbStr: { enemylist: DUCKS.join(',') },
      }],
    } : null),
  };
}

/** 一轮（pick 恒为 null：占位符替换不动这一轮的 key，测的是敌方惊变自己的改写）。 */
const build = (gd, round, opts) => buildNormalWave(gd, createRng(7), { picks: [] }, round, opts);
const totalOf = (spawns) => spawns.reduce((a, s) => a + Math.max(1, Number(s.count) || 1), 0);

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// ② 入职测试：「100 只」

test('入职测试折算：整轮合计 100 只、按原始只数摊（最大余数法）、每组至少 1', () => {
  const spawns = [
    { enemyKey: G1, count: 4, time: 5, interval: 2, preview: { fly: false } },
    { enemyKey: F1, count: 6, time: 10, interval: 2, preview: { fly: true } },
    { enemyKey: G1, count: 26, time: 30, interval: 1, preview: { fly: false } },
  ];
  const counts = ruzhiSpawnCounts(spawns);
  assert.ok(counts instanceof Map);
  // 飞行 6 只换不了但要占预算 ⇒ 地面合计 94（4:26 分 94 ⇒ 13 + 81）
  assert.deepEqual([...counts.entries()], [[0, 13], [2, 81]]);
  assert.equal([...counts.values()].reduce((a, b) => a + b, 0), 94);
  // 每组至少 1：1 只的组也留在分配表里
  const tiny = ruzhiSpawnCounts([{ enemyKey: G1, count: 1, time: 0, interval: 0, preview: { fly: false } }]);
  assert.deepEqual([...tiny.values()], [100], '单组也能凑满牌面的 100 只');
  // 没有可替换的组 / 全是飞行 ⇒ null（调用方整条不动）
  assert.equal(ruzhiSpawnCounts([]), null);
  assert.equal(ruzhiSpawnCounts([{ enemyKey: F1, count: 6, preview: { fly: true } }]), null);
  assert.equal(ruzhiSpawnCounts([{ enemyKey: G1, count: 2, tag: 'boss' }]), null);
  // 退化形态（真实模板不可达，记录在案）：可替换组数 > 预算时「每组至少 1」退不回去 ⇒ 合计 = 组数，不是 100
  const degenerate = [
    ...[0, 1, 2, 3, 4].map((i) => ({ enemyKey: G1, count: 1, time: i, interval: 0, preview: { fly: false } })),
    { enemyKey: F1, count: 96, time: 10, interval: 0, preview: { fly: true } },
  ];
  assert.deepEqual([...ruzhiSpawnCounts(degenerate).values()], [1, 1, 1, 1, 1], '5 组各 1 只（预算只剩 4，退不回去）');
});

test('入职测试落地：小怪换源石虫、整轮合计 100 只、飞行组保留、末只时刻不变', () => {
  const w = build(fakeGd(), 5, { plan: { countMul: 1, sameTime: false, slime: true } });
  const ground = w.spawns.filter((s) => !s.preview.fly);
  const fly = w.spawns.filter((s) => s.preview.fly);
  for (const s of ground) {
    assert.equal(s.enemyKey, SLIME, '地面组换成源石虫');
    assert.equal(s.slimeFixed, true, '打上「已折算」标记');
  }
  assert.equal(fly.length, 1);
  assert.equal(fly[0].enemyKey, F1, '飞行单位换不了（路线对不上）');
  assert.equal(totalOf(w.spawns), 100, `整轮合计 100 只，实际 ${totalOf(w.spawns)}`);
  assert.deepEqual(ground.map((s) => s.count), [13, 81]);
  // 折算后末只仍落在这一组原本的出完时刻之内（4 只 × 2s ⇒ 5..11s；26 只 × 1s ⇒ 30..55s）
  const last = (s) => Math.max(0, s.time) + (Math.max(1, s.count) - 1) * Math.max(0, s.interval);
  assert.ok(Math.abs(last(ground[0]) - 11) < 1e-9, `第一组末只 ${last(ground[0])}`);
  assert.ok(Math.abs(last(ground[1]) - 55) < 1e-9, `第二组末只 ${last(ground[1])}`);
});

test('入职测试顺序：100 只不再吃 countMul（先算数量乘区，再套源石虫）', () => {
  const plan = { countMul: 1.4, sameTime: false, slime: true };
  const w = build(fakeGd(), 5, { plan });
  assert.equal(totalOf(w.spawns), 100, `有 countMul 也是 100，实际 ${totalOf(w.spawns)}`);
  // 反证：同一份 countMul 在没有「入职测试」时确实生效（50 → ×1.4 逐组取整：6 + 8 + 36 = 50）
  const plain = build(fakeGd(), 5, { plan: { countMul: 1.4, sameTime: false, slime: false } });
  assert.equal(totalOf(plain.spawns), 50);
  // 本轮 scale 自带的 countMul（炸惊 1.2）同样被折算覆盖
  const scaled = build(fakeGd({ scale: { hpMul: 1, atkMul: 1, countMul: 1.2 } }), 5, { plan });
  assert.equal(totalOf(scaled.spawns), 100, `enemyScale.countMul 也被覆盖，实际 ${totalOf(scaled.spawns)}`);
});

test('入职测试数值：「按变之前的怪」—— HP / 攻击 / 移速 / 攻速折成乘区，查不到记录就不动', () => {
  const gd = fakeGd();
  const mods = ruzhiSlimeMods(gd, G1, { hpMul: 1.5, atkMul: 2 });
  assert.ok(Math.abs(mods.hpMul - 1.5 * (1100 / 550)) < 1e-9, `hpMul ${mods.hpMul}`);
  assert.ok(Math.abs(mods.atkMul - 2 * (300 / 130)) < 1e-9, `atkMul ${mods.atkMul}`);
  assert.ok(Math.abs(mods.speedMul - 0.4 / 0.5) < 1e-9, `speedMul ${mods.speedMul}`);
  assert.equal(mods.aspdAdd, 20, '攻速走加算差值（120 − 100）');
  assert.equal(ruzhiSlimeMods(gd, 'enemy_missing'), null, '查不到原怪 ⇒ null');
  assert.equal(ruzhiSlimeMods({ enemy: () => null }, G1), null, '查不到源石虫 ⇒ null');

  // 走完整条路：spec.mods 带上比例，飞行组一个字段都不改
  const w = build(gd, 5, { plan: { countMul: 1, sameTime: false, slime: true } });
  const slime = w.spawns.find((s) => s.enemyKey === SLIME);
  assert.ok(Math.abs(slime.mods.hpMul - 2) < 1e-9, `源石虫 hpMul ${slime.mods.hpMul}`);
  assert.equal(slime.mods.slot, 'N');
  const fly = w.spawns.find((s) => s.preview.fly);
  assert.equal(fly.mods.hpMul, 1);
  assert.equal(fly.slimeFixed, undefined);

  // 数据里没有源石虫：applyRuzhiSlime 整条不动
  const noSlime = { enemy: (k) => (k === SLIME ? null : ENEMIES[k] || null) };
  const spawns = [{ enemyKey: G1, count: 3, time: 1, interval: 1, preview: { fly: false } }];
  const snap = JSON.stringify(spawns);
  assert.equal(applyRuzhiSlime(noSlime, spawns), 0);
  assert.equal(JSON.stringify(spawns), snap);
});

test('两张卡同回合命中：入职测试优先 ⇒ 这一轮 0 只鸭爵、赏金合计 0、整轮仍 100 只（不白送 94 资金）', () => {
  const w = build(fakeGd(), 7, {
    plan: { countMul: 1, sameTime: false, slime: true },
    jibian: ['ejibian_ruzhiceshi', 'ejibian_yajue'],
  });
  assert.equal(w.spawns.filter((s) => s.tag === 'duck').length, 0, '折出来的源石虫不再被鸭爵换（也没有 1 资金赏金）');
  const coins = w.spawns.reduce((a, s) => a + Math.max(0, Number(s.bounty && s.bounty.coins) || 0), 0);
  assert.equal(coins, 0, `赏金合计 ${coins}（官方「神秘顾客」是每人每回合 0~2 资金）`);
  assert.equal(totalOf(w.spawns), 100);
  for (const s of w.spawns.filter((x) => !x.preview.fly)) assert.equal(s.enemyKey, SLIME);
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// ① 谁选的鸭爵？？：「第 7/8 回合所有小怪 100%」

test('谁选的鸭爵：第 7 / 第 8 回合把所有小怪换成鸭爵四只之一（一轮一种、带 1 资金赏金、飞行不换）', () => {
  for (const round of [7, 8]) {
    const w = build(fakeGd(), round, { jibian: ['ejibian_yajue'] });
    const ducks = w.spawns.filter((s) => s.tag === 'duck');
    const fly = w.spawns.filter((s) => s.preview.fly);
    assert.equal(ducks.length, 2, `R${round}：两个地面组都换（100%）`);
    assert.equal(fly.length, 1, `R${round}：飞行组还在`);
    assert.equal(fly[0].enemyKey, F1, `R${round}：飞行单位不换`);
    assert.equal(fly[0].tag, undefined);
    const kind = ducks[0].enemyKey;
    assert.ok(DUCKS.includes(kind), `R${round}：换成了鸭爵四只之一：${kind}`);
    for (const s of ducks) {
      assert.equal(s.enemyKey, kind, `R${round}：一轮只抽一种（与 duckGlobal 每轮一次一致）`);
      assert.equal(s.bounty.coins, 1, `R${round}：击倒这些敌人者获得 1 资金`);
      assert.equal(s.mods.slot, 'N', `R${round}：槽位/联防类按换上去的鸭爵算`);
      assert.equal(s.preview.fly, false);
    }
    // 数量与时间不动（这张卡只换「出什么」）
    assert.deepEqual(ducks.map((s) => s.count), [4, 26], `R${round}：数量不动`);
  }
});

test('谁选的鸭爵：同一 rng 状态 ⇒ 同一只鸭爵，且不消耗本轮波次的随机数', () => {
  const run = () => {
    const gd = fakeGd();
    const rng = createRng(11);
    const before = rng.state();
    const a = build(gd, 7, { jibian: ['ejibian_yajue'] });
    const after = rng.state();
    const b = build(gd, 7, { jibian: ['ejibian_yajue'] });
    return { a: a.spawns.filter((s) => s.tag === 'duck')[0].enemyKey, b: b.spawns.filter((s) => s.tag === 'duck')[0].enemyKey, before, after };
  };
  const r = run();
  assert.equal(r.a, r.b, '同 seed 同结果');
  assert.equal(r.before, r.after, '鸭爵的种类走派生流，不动主随机序列');
});

test('谁选的鸭爵：回合 6 / 回合 9 / 没有这张卡 ⇒ 一个字段都不改（官方局零变化）', () => {
  const base = JSON.stringify(build(fakeGd(), 6).spawns);
  for (const [round, cards] of [[6, ['ejibian_yajue']], [9, ['ejibian_yajue']], [7, null], [7, []], [7, ['ejibian_xianfazhiren']]]) {
    const w = build(fakeGd(), round, { jibian: cards });
    assert.equal(JSON.stringify(w.spawns), base, `round=${round} cards=${JSON.stringify(cards)} 不改动`);
  }
  // 数据里没有鸭爵盟约记录（没有 enemylist）⇒ 也不改
  const noBand = { ...fakeGd(), band: () => null };
  const w = build(noBand, 7, { jibian: ['ejibian_yajue'] });
  assert.equal(JSON.stringify(w.spawns), base);
});

test('谁选的鸭爵：boss 波只换小怪，领袖/部位保留；与「全军出击」同时在时鸭爵不被悬赏怪盖掉', () => {
  const gd = fakeGd({ bounty: [{ enemyKey: BOUNTY }] });
  const w = buildBossWave(gd, createRng(3), { picks: [] }, 7, { bossId: BOSS, solo: false, jibian: ['ejibian_yajue', 'ejibian_quanjunchuji'] });
  const boss = w.spawns.find((s) => s.tag === 'boss');
  const part = w.spawns.find((s) => s.tag === 'part');
  assert.equal(boss.enemyKey, BOSS, '领袖保留');
  assert.equal(part.enemyKey, G1, '部位保留');
  const minions = w.spawns.filter((s) => s !== boss && s !== part);
  assert.equal(minions.length, 2);
  for (const s of minions) {
    assert.equal(s.tag, 'duck', '两个小怪组都是鸭爵（不是 bounty）');
    assert.ok(DUCKS.includes(s.enemyKey));
  }
  // 只有「全军出击」时才是悬赏怪（对照片：这张卡自己没坏）
  const only = buildBossWave(gd, createRng(3), { picks: [] }, 7, { bossId: BOSS, solo: false, jibian: ['ejibian_quanjunchuji'] });
  assert.ok(only.spawns.filter((s) => s.tag === 'bounty').length > 0);
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// ③ 隐秘惊变 10 张

test('隐秘惊变：10 张 id 与 data 池一一对应，且每张在 server/ 都有运行时读取点', () => {
  assert.equal(HIDDEN_CARD_IDS.length, 10);
  assert.equal(new Set(HIDDEN_CARD_IDS).size, 10, '没有重复 id');
  const cfg = modeTable('zhajing', 'config');
  const mode = cfg.modes && cfg.modes.mode_single_zhajing;
  assert.ok(mode && mode.enemyJibian && Array.isArray(mode.enemyJibian.hidden.pool), 'data 里有隐秘池');
  const pool = mode.enemyJibian.hidden.pool.map((c) => c.effectId || c.id);
  assert.deepEqual([...HIDDEN_CARD_IDS].sort(), pool.slice().sort(), '导出表与数据池一一对应');

  // 每张卡都必须有「读过这张卡 id」的落点（不是只在常量表里躺着的空卡）。战斗侧 7 张读 HIDDEN_CARDS.<key>，
  // Match 侧 3 张读自己的字符串 id / PANDORA_ID；文件 = server/sim/content/ejibian.js。
  const src = readFileSync(new URL('../../server/sim/content/ejibian.js', import.meta.url), 'utf8');
  const READ_POINTS = {
    ejibian_hidden_absolute: /has\(HIDDEN_CARDS\.absolute\)/,   // boss 生命 ×11 / 攻 ×2（enemySpawn priority 20）
    ejibian_hidden_cannon: /has\(HIDDEN_CARDS\.cannon\)/,       // 防 ×4 / 攻 ×3 / 法抗定 70
    ejibian_hidden_sacrifice: /has\(HIDDEN_CARDS\.sacrifice\)/, // 每 100 层盟约 boss 生命 +1%
    ejibian_hidden_random: /has\(HIDDEN_CARDS\.random\)/,       // boss 基础数值 50%–999%（battle.rng）
    ejibian_hidden_song: /has\(HIDDEN_CARDS\.song\)/,           // every(15) 神经损伤
    ejibian_hidden_dps: /has\(HIDDEN_CARDS\.dps\)/,             // every(50) 回 10% 生命
    ejibian_hidden_puppet: /has\(HIDDEN_CARDS\.puppet\)/,       // 1% 血换 boss（damaged）
    ejibian_hidden_snap: /set\.has\('ejibian_hidden_snap'\)/,   // 盟约层数 ×0.5（Match 侧）
    ejibian_hidden_purge: /set\.has\('ejibian_hidden_purge'\)/, // 某个盟约层数清零（全场同一条）
    ejibian_hidden_pandora: /const PANDORA_ID = 'ejibian_hidden_pandora'/, // 再发 3 张（7.99% 抽隐秘池）
  };
  for (const [id, probe] of Object.entries(READ_POINTS)) {
    assert.ok(HIDDEN_CARD_IDS.includes(id), `${id} 在导出表里`);
    assert.match(src, probe, `${id} 在 server/sim/content/ejibian.js 里有读取点`);
  }
  assert.match(src, /set\.has\(PANDORA_ID\)/, '潘多拉在 applyHiddenMatchCards 里被派发');
  assert.match(src, /function applyPandoraCards/, '潘多拉的落点函数存在');

  // 抽到即生效的那条路：phases.js 的 drawHiddenJibian 把保底隐秘卡 append 进 enemyJibianCards 并当回合结算
  const phases = readFileSync(new URL('../../server/match/match/phases.js', import.meta.url), 'utf8');
  assert.match(phases, /applyHiddenMatchCards\(this, \[guarantee\.id\]\)/, 'drawHiddenJibian 调 Match 侧结算');
  assert.match(phases, /enemyJibianCards\.push/, '抽到的卡进 enemyJibianCards（→ 战斗 flags.enemyJibian）');
});
