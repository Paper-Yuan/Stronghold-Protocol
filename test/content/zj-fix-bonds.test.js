// test/content/zj-fix-bonds.test.js — 惊变羁绊的**实际效果**（server/sim/content/jibianBonds.js 的 install / registerMeta）。
//
// 与 test/content/jibian-bonds.test.js 的分工：那份钉**元数据**（18 条表的 id / tiers / members / data 镜像），
// 这份钉**效果**——每一条在 docs/zhajing/effects.json 里曾标 `inert` 的羁绊（steady / layers_fan / freeship /
// roguelike_fan / army_alert / siracusa_wrath / true_investor）加伟大的封印的那一半「本回合无法再部署」。
//
// 每条都按同一副骨架写：
//   ① 没凑齐（或一张都没有）⇒ 一点效果都没有（不是「小一点」，是逐字节等于没有这个模块）；
//   ② 凑齐 ⇒ 效果按 data/jibianBonds.json 的 effect 文案生效（断言里先引用那句文案，再钉数字/发卡）。
// 为什么必须逐条走真实路径：这 7 条全是**静默失效**型——处理器抛异常只落 log.error、羁绊没接上就只是「没效果」，
// 引擎不变量、golden、reportError 全都不动（zhajing-e2e.test.js 的 BUG-2 就是这个形状）。
//
// 两侧入口都是现成的，本文件不改任何生产文件：
//   * 战斗侧：server/sim/content/index.js 的 DOMAIN_NAMES 有 'jibianBonds'，installContent() 调 install(battle)；
//     羁绊从 `battle.players[].playerEffects` 的 `jibian:<effectId>` 读（与 jibian.js 的卡同一份）。
//   * 整备侧：registerAllMeta() → registerMeta(registry) 注册 `global:jibianbonds`，用真实 Match 的
//     makeCtx（ctx.effects() / counter / grantChess / addEffect / setPrice / addLayers / triggerGarrisons …）。
// 只读、不写文件、不依赖真实时钟与 Math.random（harness 的虚拟调度器 + battle.rng）。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch, give as givePiece, giveItem } from '../match/harness.js';
import { makeBattle } from '../helpers/battleHarness.js';
import { MODULES } from '../../server/sim/content/index.js';
import { getDefaultRegistry } from '../../server/match/effectsMeta.js';
import { jibianBonds, WILD_CARD } from '../../server/sim/content/jibianBonds.js';

/** 一条羁绊的定义（名字 / tiers / 卡面 effect 文案）。 */
const bondDef = (id) => {
  const def = jibianBonds().find((b) => b.id === id);
  assert.ok(def, `jibianBonds.js 缺 ${id}`);
  return def;
};

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 公共夹具

/** 一张惊变卡在玩家状态里的最小 EffectRef（与 choices.js applyDefault / 潘多拉魔盒同形）。 */
const cardRef = (id) => ({
  id: `t_${id}`, key: `jibian:${id}`, name: id, desc: '', iconKind: 'choice', iconId: id, counter: null,
  battle: true, params: {}, data: { effectId: id }, jibian: true, rarity: 'normal',
});

/** 给玩家「发」这几张惊变卡（直接写 effects：本文件测的是羁绊，不是抽卡流程）。 */
const giveCards = (ps, ...ids) => {
  for (const id of ids) ps.effects.push(cardRef(id));
  return ps;
};

/** 玩家手上的惊变卡 id 集合。 */
const ownedIds = (ps) => new Set(ps.effects.filter((e) => e && e.jibian === true).map((e) => e.data.effectId));

/** 一名玩家拥有的惊变卡 ref 条数。 */
const refCount = (ps) => ps.effects.filter((e) => e && e.jibian === true).length;

/** 整备侧的处理器抛异常时只进 log.error（静默失效的防线）。 */
const noError = (h) => assert.deepEqual(h.logs.error, [], `整备侧处理器抛异常：${JSON.stringify(h.logs.error)}`);

/**
 * 炸惊单人局走到 R1 休整期（INFO_CHECK → 指派 → R1 惊变 → PREP），并清掉本局已经抽到的惊变卡——
 * 牌面干净，只有用例自己给的卡（`markOnce` 计数器是玩家级的，所以每个用例必须自己开一局）。
 */
function prep({ mode = 'solo', difficulty = 'ZHAJING' } = {}) {
  const h = makeMatch({ mode, difficulty, seed: 7 }).start();
  const m = h.m;
  const reach = () => m.phase === 'PREP' && m.round === 1;
  for (let i = 0; i < 200000 && !reach(); i++) {
    const ps = m.players.get('p_0');
    if (m.phase === 'INFO_CHECK' && !ps.infoReady) m.handle('p_0', { t: 'g.infoReady' });
    if (m.phase === 'BAND_DRAFT' && m.draftTurn() === 'p_0') m.handle('p_0', { t: 'g.band', bandId: 'band_bldsk' });
    if (m.phase === 'SP_DRAFT' && m.spTurn() === 'p_0') {
      const idx = m.sp.cards.map((c) => c.idx).find((k) => m.sp.taken[k] == null);
      if (idx != null) m.handle('p_0', { t: 'g.choice', idx });
    }
    if (!h.sched.runNext()) break;
  }
  assert.ok(reach(), `没走到 R1 休整期（停在 ${m.phase} R${m.round}）`);
  const ps = m.players.get('p_0');
  ps.effects = ps.effects.filter((e) => !e || !e.jibian);
  assert.deepEqual(ps.jibianOwnedIds(), [], '用例开始前手上没有任何惊变卡');
  return { h, m, ps };
}

/** 一局炸惊战斗（默认一名结城理站在平地上）；`refs` 写成玩家持有的惊变卡。 */
function zjBattle({ refs = [], units = [{ chessId: 'chess_zj_60_5_a', row: 9, col: 3 }], enemies = [], round = 1 } = {}) {
  return makeBattle({
    units,
    enemies,
    modeId: 'mode_single_zhajing',
    seed: 7,
    round,
    playerEffects: refs.map(cardRef),
    // 炸惊的层数上限是 9999（规则1）；普通局的 layerGainsEnabled 由 kind 推出来，测试里显式写死
    flags: { layerGainsEnabled: true, bondLayerCap: 9999 },
    autoFinish: false,
    timeLimit: 600,
  });
}

/** 一场战斗里 `bondId` 的一笔层数收入实际加了多少（走真实的 battle.addLayers → layerGain 钩子）。 */
function layersGained(refs, { bondId = 'yanShip', n = 10 } = {}) {
  const h = zjBattle({ refs });
  h.run(0.2);
  return { added: h.b.addLayers('p1', bondId, n, 'test'), h };
}

/** onPrice 问价（与 player/economy.js priceOf 的 ev 同形）。 */
function priceOf(m, ps, id, basePrice = 30) {
  const ev = { slot: { kind: 'chess', id, basePrice, sold: false, frozen: false }, kind: 'chess', id, price: basePrice };
  m.dispatch(ps, 'onPrice', ev);
  return ev.price;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 0. 接线：两个入口真的被调到（漏一行 = 下面全部静默失效）

describe('惊变羁绊 · 接线（install / registerMeta）', () => {
  test('DOMAIN_NAMES 注册了 jibianBonds，install 与 registerMeta 都看得见，整备侧 7 个钩子齐全', () => {
    const names = MODULES.map(([n]) => n);
    assert.ok(names.includes('jibianBonds'), `DOMAIN_NAMES 缺 jibianBonds: ${names.join(',')}`);
    const mod = MODULES.find(([n]) => n === 'jibianBonds')[1];
    assert.equal(typeof mod.install, 'function', '战斗侧 install 装上了（文件没被 safeImport 吞掉）');
    assert.equal(typeof mod.registerMeta, 'function', '整备侧 registerMeta 装上了');

    const handler = getDefaultRegistry().get('global:jibianbonds');
    assert.ok(handler, 'registry 里有 global:jibianbonds');
    for (const hook of ['onChoicePick', 'onPrepStart', 'onRoundStart', 'onPrice', 'onSpend', 'onGain', 'onLayers']) {
      assert.equal(typeof handler[hook], 'function', `缺 ${hook}（这条羁绊对应的一半会静默失效）`);
    }

    // 战斗侧：install() 真的跑过；没有任何 `jibian:` 卡时它一条钩子都不挂（非炸惊对局零影响）
    const h = zjBattle();
    assert.equal(h.b._jibianBondsInstalled, true, 'install() 被 installContent 调到了');
    assert.equal(h.b.addLayers('p1', 'yanShip', 10, 'test'), 10, '没有羁绊 → 层数原样（没有 layerGain 乘区）');
    assert.equal(h.b.errorCount, 0);
  });

  test('整备侧的炸惊门：非炸惊局（NORMAL）即使手里有同样的卡也一个效果都不发', () => {
    const { h, m, ps } = prep({ mode: 'solo', difficulty: 'NORMAL' });
    assert.equal(m.gd.zhajing, false);
    giveCards(ps, 'jibian_lala', 'jibian_geigei');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(refCount(ps), 2, '卡还在手里');
    assert.equal(ps.hand.filter((p) => p && p.id === 'chess_zj_90_b').length, 0, '普通局不发荒芜拉普兰德');
    assert.equal(ps.hand.filter((p) => p && p.id === 'chess_zj_57_b').length, 0, '普通局也不发缄默德克萨斯');
    noError(h);
    m.dispose();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 1. steady 脚踏实地（战斗侧 layerGain 乘区 + 整备侧 onLayers 补差额）

describe('脚踏实地 steady', () => {
  test('战斗侧：2 张 ×2、3 张 ×3、没凑齐原样（文案：层数增加100%／二档200%）', () => {
    const def = bondDef('steady');
    assert.match(def.effect, /层数增加100%/);
    assert.match(def.effect, /二档200%/);

    assert.equal(layersGained([]).added, 10, '一张都没有 → 10 层原样');
    assert.equal(layersGained(['jibian_jingzhun']).added, 10, '1 张不到 2 档 → 原样');
    assert.equal(layersGained(['jibian_jingzhun', 'jibian_xunjie']).added, 20, '2 档：10 → 20（+100%）');
    assert.equal(layersGained(['jibian_jingzhun', 'jibian_jingzhun']).added, 10, '同一张抽两次只算 1 个人头');
    assert.equal(layersGained(['jibian_jingzhun', 'jibian_xunjie', 'jibian_lingqiao']).added, 30, '3 档：10 → 30（+200%）');
    // 「羁绊之力」万能卡：任何羁绊 +1 人头（自己不产生效果）
    assert.equal(layersGained(['jibian_jingzhun', WILD_CARD]).added, 20, '1 张成员 + 羁绊之力 = 2 档');
    // 每一笔层数收入都过这个钩子，不是只对某个盟约
    assert.equal(layersGained(['jibian_jingzhun', 'jibian_xunjie'], { bondId: 'steadShip' }).added, 20, '别的盟约同样翻倍');
    // `addLayers` 的返回值就是**记账后**的层数（钩子之后的钳制值），所以上面的 20 已经是账本上的数字
    const { h } = layersGained(['jibian_jingzhun', 'jibian_xunjie']);
    assert.deepEqual(h.hooks.layerGain.map((c) => c.n), [20], '钩子拿到的 n 也是 20（不是「事件改了、账没改」）');
    assert.equal(h.b.errorCount, 0);
  });

  test('整备侧：onLayers 补差额（10 层 → 20 层），没凑齐不补，补的那一笔不自我循环', () => {
    const { h, m, ps } = prep();
    ps.bonds.yanShip = { count: 3, active: true, tier: 1, layers: 0 };
    ps.layers.yanShip = 0;
    // 没凑齐：整备期叠 10 层就是 10 层
    assert.equal(ps.addLayers('yanShip', 10, { reason: 'bond' }), 10);
    assert.equal(ps.layers.yanShip, 10, 'steady 没凑齐 → 不补差额');
    ps.layers.yanShip = 0;

    giveCards(ps, 'jibian_jingzhun', 'jibian_xunjie');
    assert.equal(ps.addLayers('yanShip', 10, { reason: 'bond' }), 10, '原始那一笔仍是 10');
    assert.equal(ps.layers.yanShip, 20, '钩子补上另外 10 层（总 20）');

    // 3 档：再叠 10 → 总共 +20
    giveCards(ps, 'jibian_lingqiao');
    ps.layers.yanShip = 0;
    ps.addLayers('yanShip', 10, { reason: 'bond' });
    assert.equal(ps.layers.yanShip, 30, '3 档 +200%（10 → 30）');
    noError(h);
    m.dispose();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 2. layers_fan 层数厨（[3]：翻倍）

describe('层数厨 layers_fan', () => {
  test('战斗侧：3 张 → ×2；与脚踏实地同时激活 → 相乘（×2×2=×4）；没凑齐原样', () => {
    const def = bondDef('layers_fan');
    assert.match(def.effect, /层数翻倍/);
    const three = ['jibian_daozhuanqu', 'jibian_325799', 'jibian_jizhongyidian'];

    assert.equal(layersGained(['jibian_daozhuanqu', 'jibian_325799']).added, 10, '2 张不到 3 档 → 原样');
    assert.equal(layersGained(three).added, 20, '3 档：10 → 20（翻倍）');
    // [ASSUMED] 两条同时激活时相乘（各自都是「获得的层数」的乘区）
    assert.equal(layersGained([...three, 'jibian_jingzhun', 'jibian_xunjie']).added, 40, '层数厨 ×2 × 脚踏实地 ×2 = ×4');
  });

  test('整备侧：onLayers 翻倍（10 层 → 20 层）；2 张不到 3 档不翻', () => {
    const { h, m, ps } = prep();
    ps.bonds.yanShip = { count: 3, active: true, tier: 1, layers: 0 };
    ps.layers.yanShip = 0;
    giveCards(ps, 'jibian_daozhuanqu', 'jibian_325799');
    ps.addLayers('yanShip', 10, { reason: 'bond' });
    assert.equal(ps.layers.yanShip, 10, '2 张 → 不翻倍');

    giveCards(ps, 'jibian_jizhongyidian');
    ps.layers.yanShip = 0;
    ps.addLayers('yanShip', 10, { reason: 'bond' });
    assert.equal(ps.layers.yanShip, 20, '3 档 → 翻倍（10 → 20）');
    noError(h);
    m.dispose();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 3. great_seal 伟大封印：处决（jibian.js）+ 「本回合无法再部署」（install 的 death 钩子）

describe('伟大封印 great_seal', () => {
  const SEAL = ['jibian_sanyuewuri', 'jibian_zonggongji'];
  /** 一名结城理 + 一只厚血敌人。`respawnTime` 是 70s，所以「不再部署」要跑过 70s 才算数。 */
  const sealBattle = (refs, round = 1) => zjBattle({
    refs,
    units: [{ chessId: 'chess_zj_60_5_a', row: 9, col: 3 }],
    enemies: [{ key: 'enemy_1006_shield_3', time: 0, routeIndex: 0 }],
    round,
  });

  test('凑齐：结城理阵亡 → 处决血量最高的敌人、respawnAt=Infinity、mem.greatSealBanRound=本回合，跑过再部署时间也不回来', () => {
    const def = bondDef('great_seal');
    assert.match(def.effect, /无法再部署/);
    const h = sealBattle(SEAL);
    h.run(0.2);
    const u = h.unit('chess_zj_60_5_a');
    assert.ok(u.alive && u.deployed, '开局在场');
    h.b.kill(u);
    assert.equal(h.b.__greatSealBan && h.b.__greatSealBan.playerId, 'p1', 'jibian.js 的 death 钩子（priority 20）先写下了封印记录');
    assert.equal(u.respawnAt, Infinity, '本文件的 death 钩子（priority 10）把它推成 Infinity = 无法再部署');
    assert.equal(u.mem.greatSealBanRound, 1, '整备期读的回合标记也写了');
    assert.equal(h.enemies().length, 0, '血量最高的敌人被处决');
    // 跑过 70s 的再部署时间：仍然不回来（对照组会在同一时刻复活）
    h.run(76);
    assert.equal(u.alive, false, '锁定之后 76 秒也不该复活');
    assert.equal(u.deployed, false);
    assert.equal(h.b.errorCount, 0);
  });

  test('对照：没有这两张卡 → 不处决、不锁，70 秒后照常再部署；别的战斗（下一回合）也不继承锁定', () => {
    const off = sealBattle([]);
    off.run(0.2);
    const u = off.unit('chess_zj_60_5_a');
    off.b.kill(u);
    assert.ok(Number.isFinite(u.respawnAt), `没有羁绊 → respawnAt 是正常值（${u.respawnAt}）`);
    assert.equal(u.mem.greatSealBanRound, undefined, '没有封印标记');
    assert.equal(off.enemies().length, 1, '没有处决');
    off.run(76);
    assert.ok(u.alive && u.deployed, '对照组 76 秒后已经复活（证明上面那条不是「本来就回不来」）');

    // 下一回合 = 新的一场战斗：锁定不跨战斗（respawnAt 是战斗内的字段，封印记录也只在那一场里）
    const next = sealBattle(SEAL, 2);
    next.run(0.2);
    const v = next.unit('chess_zj_60_5_a');
    assert.ok(v.alive && v.deployed, '第二回合的结城理照常在场');
    assert.equal(v.mem.greatSealBanRound, undefined, '上一场的锁定不继承到下一场');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 4. siracusa_wrath 叙拉古人的愤怒（立刻获得精锐的荒芜拉普兰德和缄默德克萨斯）

describe('叙拉古人的愤怒 siracusa_wrath', () => {
  test('凑齐两张 → 手上多出 chess_zj_90_b 与 chess_zj_57_b；只有一张 → 一张都不发；一次性', () => {
    const def = bondDef('siracusa_wrath');
    assert.match(def.effect, /荒芜拉普兰德/);
    assert.match(def.effect, /缄默德克萨斯/);
    const { h, m, ps } = prep();
    const has = (id) => ps.hand.some((p) => p && p.id === id);

    giveCards(ps, 'jibian_lala');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(has('chess_zj_90_b'), false, '只有 1 张（不到 2 档）→ 不发');
    assert.equal(has('chess_zj_57_b'), false);

    giveCards(ps, 'jibian_geigei');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(has('chess_zj_90_b'), true, '精锐荒芜拉普兰德到手');
    assert.equal(has('chess_zj_57_b'), true, '精锐缄默德克萨斯到手');
    const n = ps.hand.filter(Boolean).length;

    // 一次性：下一次钩子不再发（计数器 jibian:bond:siracusa_wrath:done）
    m.dispatch(ps, 'onRoundStart', { round: 2 });
    assert.equal(ps.hand.filter(Boolean).length, n, '第二次不重复发卡');
    assert.equal(ps.counters['jibian:bond:siracusa_wrath:done'], 1);
    noError(h);
    m.dispose();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 5. army_alert 惊动军方（立刻获得一个精锐望）

describe('惊动军方 army_alert', () => {
  test('凑齐两张 → 获得 chess_zj_74_b（精锐望）；只有一张 → 不发；一次性', () => {
    const def = bondDef('army_alert');
    assert.match(def.effect, /精锐望/);
    const { h, m, ps } = prep();
    const has = (id) => ps.hand.some((p) => p && p.id === id);

    giveCards(ps, 'jibian_yanrenhuifei');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(has('chess_zj_74_b'), false, '1 张不到 2 档');

    giveCards(ps, 'jibian_yanguoyouji');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(has('chess_zj_74_b'), true, '精锐望到手');
    assert.equal(ps.counters['jibian:bond:army_alert:done'], 1);
    m.dispatch(ps, 'onRoundStart', { round: 2 });
    assert.equal(ps.hand.filter((p) => p && p.id === 'chess_zj_74_b').length, 1, '只发一次');
    noError(h);
    m.dispose();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 6. freeship 包邮（5 阶不再消耗资金；二档加 6 阶）

describe('包邮 freeship', () => {
  test('2 张 → 5 阶 0 元、6 阶仍原价；3 张 → 6 阶也 0 元；其它阶 / 已售出 / 装备不动', () => {
    const def = bondDef('freeship');
    assert.match(def.effect, /购买5阶干员时不再需要消耗资金/);
    const { h, m, ps } = prep();
    const zjIds = Object.keys(m.gd.raw.chess).filter((id) => /^chess_zj_/.test(id));
    const tierOf = (id) => Number(m.gd.chess(id).tier);
    const t5 = zjIds.find((id) => tierOf(id) === 5);
    const t6 = zjIds.find((id) => tierOf(id) === 6);
    const t4 = zjIds.find((id) => tierOf(id) === 4);
    assert.ok(t5 && t6 && t4, '数据里有 4 / 5 / 6 阶的炸惊干员');

    // 没凑齐：全是原价
    assert.equal(priceOf(m, ps, t5), 30);
    assert.equal(priceOf(m, ps, t6), 30);

    giveCards(ps, 'jibian_jisusongda_normal', 'jibian_jisusongda_rare');
    assert.equal(priceOf(m, ps, t5), 0, '5 阶 0 元');
    assert.equal(priceOf(m, ps, t6), 30, '6 阶还是一档之外');
    assert.equal(priceOf(m, ps, t4), 30, '4 阶不动');
    // 装备 / 已售出的格子不沾
    const item = { slot: { kind: 'item', id: 'chess_item_1_01_a', basePrice: 30, sold: false }, kind: 'item', id: 'chess_item_1_01_a', price: 30 };
    m.dispatch(ps, 'onPrice', item);
    assert.equal(item.price, 30, '装备价不动');
    const sold = { slot: { kind: 'chess', id: t5, basePrice: 30, sold: true }, kind: 'chess', id: t5, price: 30 };
    m.dispatch(ps, 'onPrice', sold);
    assert.equal(sold.price, 30, '已售出的格子不再问价');

    giveCards(ps, 'jibian_jisusongda_epic');
    assert.equal(priceOf(m, ps, t6), 0, '3 档：6 阶也 0 元');
    assert.equal(priceOf(m, ps, t4), 30, '4 阶仍然原价');
    noError(h);
    m.dispose();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 7. roguelike_fan 集成战略爱好者（随机获得一个未获得过的藏品类惊变）

describe('集成战略爱好者 roguelike_fan', () => {
  /** 「藏品类」的权威清单 = 这条羁绊自己的 members（data 里没有「藏品类」分类字段，见 jibianBonds.js 的 roguelikeFan）。 */
  const TREASURES = bondDef('roguelike_fan').members;

  test('「藏品类」= members：3 张只补这 7 张里自己没有的一张，2 张不发，6 档再补最后一张，两档各一次', () => {
    const def = bondDef('roguelike_fan');
    assert.match(def.effect, /随机获得一个未获得过的藏品类惊变/);
    assert.deepEqual(TREASURES.slice(), [
      'jibian_gaoluzhipiao', 'jibian_banteng', 'jibian_zhuiji', 'jibian_wenmingdecunxu',
      'jibian_shiguangzhimo', 'jibian_jinjiuzhibei', 'jibian_chouminglu',
    ], '「藏品类」就是这 7 张藏品（members 即清单）');
    const { h, m, ps } = prep();
    const given = ['jibian_shiguangzhimo', 'jibian_jinjiuzhibei', 'jibian_chouminglu'];

    giveCards(ps, 'jibian_shiguangzhimo', 'jibian_jinjiuzhibei');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(refCount(ps), 2, '2 张不到 3 档 → 不发卡');

    giveCards(ps, 'jibian_chouminglu');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(refCount(ps), 4, '3 档 → 多出一张惊变');
    const added = [...ownedIds(ps)].filter((id) => !given.includes(id));
    assert.equal(added.length, 1, `新增正好一张：${added.join(',')}`);
    assert.ok(TREASURES.includes(added[0]), `${added[0]} 必须是这 7 张藏品之一（不是全池随手一张）`);
    assert.equal(given.includes(added[0]), false, '已经拥有的 3 张不会再发');
    assert.ok(m.gd.jibian().pool.some((c) => c.effectId === added[0]), '发出来的那张在惊变池里有卡面（ref 沿用 name / desc / rarity）');
    const ref = ps.effects.find((e) => e.jibian === true && e.data.effectId === added[0]);
    assert.ok(ref && ref.name && ref.name !== added[0], 'ref 带的是卡面名字，不是裸 id');
    assert.equal(ps.counters['jibian:bond:roguelike_fan:3'], 1);

    m.dispatch(ps, 'onRoundStart', { round: 2 });
    assert.equal(refCount(ps), 4, '3 档只发一次');

    // 6 档：只补到 6 张，池子里正好剩最后一张 ⇒ 抽到的一定是它（同时证明「已有的一张都不会再出」）
    const missing = TREASURES.filter((id) => !ownedIds(ps).has(id));
    assert.equal(missing.length, 3, `3 档之后还差 3 张：${missing.join(',')}`);
    giveCards(ps, missing[0], missing[1]);
    const before = refCount(ps);
    const had = ownedIds(ps);
    m.dispatch(ps, 'onRoundStart', { round: 2 });
    assert.equal(refCount(ps), before + 1, '6 档再发一张');
    assert.deepEqual([...ownedIds(ps)].filter((id) => !had.has(id)), [missing[2]], '6 档发的是唯一还没拿到的那张藏品');
    assert.equal(ps.counters['jibian:bond:roguelike_fan:6'], 1);

    m.dispatch(ps, 'onRoundStart', { round: 3 });
    assert.equal(refCount(ps), before + 1, '6 档也只发一次');
    assert.deepEqual([...ownedIds(ps)].sort(), TREASURES.slice().sort(), '两档发完 = 7 张藏品全齐');
    noError(h);
    m.dispose();
  });

  test('7 张全在手上 → 没有「未获得过的」藏品，一张都不发（不会退化成全池乱抽）', () => {
    const { h, m, ps } = prep();
    giveCards(ps, ...TREASURES);
    assert.equal(refCount(ps), 7, '7 张全在手（7 ≥ 6，两档都到）');
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(refCount(ps), 7, '没有可发的藏品 → 一张都不多');
    assert.deepEqual([...ownedIds(ps)].sort(), TREASURES.slice().sort(), '手上的仍是这 7 张');
    noError(h);
    m.dispose();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 8. true_investor 真·投资人（返还触发前消耗的所有资金；【获得时】效果加倍）

describe('真·投资人 true_investor', () => {
  test('4 张：凑齐前花的资金在凑齐那一刻全额返还（只返还一次），没有 4 张不返还', () => {
    const def = bondDef('true_investor');
    assert.match(def.effect, /返还触发前消耗的所有资金/);
    const { h, m, ps } = prep();
    const funds0 = ps.funds;

    // 记流水的前提：手里至少有 1 张成员卡（没有 → 别的玩家一局下来一个计数器都不多）
    m.dispatch(ps, 'onSpend', { amount: 5, reason: 'buy', total: 0 });
    assert.equal(ps.counters['jibian:bond:true_investor:spent'] ?? 0, 0, '一张成员卡都没有 → 不记账');

    giveCards(ps, 'jibian_touziren');
    m.dispatch(ps, 'onSpend', { amount: 5, reason: 'buy', total: 0 });
    m.dispatch(ps, 'onSpend', { amount: 7, reason: 'refresh', total: 0 });
    assert.equal(ps.counters['jibian:bond:true_investor:spent'], 12, '1~3 张期间花掉 5 + 7 = 12');
    // 还没凑齐（3 张）：不返还
    m.dispatch(ps, 'onRoundStart', { round: 1 });
    assert.equal(ps.funds, funds0, '不到 4 档 → 不返还');

    // 第 4 张：凑齐的那一刻（抽卡后的 onChoicePick 扫一次）返还
    giveCards(ps, 'jibian_shenmishangdian', 'jibian_touziweilai', 'jibian_gaoluzhipiao');
    m.dispatch(ps, 'onChoicePick', { kind: 'choice', card: { id: 'jibian_gaoluzhipiao' } });
    assert.equal(ps.funds, funds0 + 12, `返还 12 资金（${funds0} → ${ps.funds}）`);
    assert.equal(ps.counters['jibian:bond:true_investor:spent'], 0, '账本清零');
    assert.equal(ps.counters['jibian:bond:true_investor:done'], 1);

    // 只返还一次：之后的钩子 / 花费都不再返还，也不再记账
    const after = ps.funds;
    m.dispatch(ps, 'onRoundStart', { round: 2 });
    assert.equal(ps.funds, after, '第二次不重复返还');
    m.dispatch(ps, 'onSpend', { amount: 9, reason: 'buy', total: 0 });
    assert.equal(ps.counters['jibian:bond:true_investor:spent'], 0, '完成之后不再记账');
    assert.equal(ps.funds, after, '也不当场返还');
    noError(h);
    m.dispose();
  });

  test('4 张之后：获得干员时把它的「获得时」特质再跑一遍（triggerGarrisons SERVER_GAIN），获得装备不跑', () => {
    const { h, m, ps } = prep();
    const calls = [];
    const orig = m.dispatcher.triggerGarrisons.bind(m.dispatcher);
    m.dispatcher.triggerGarrisons = (...a) => { calls.push({ uid: a[1] && a[1].uid, eventType: a[2] }); return orig(...a); };
    try {
      // 凑齐 4 张（onChoicePick 扫一次即完成一次性奖励）
      giveCards(ps, 'jibian_touziren', 'jibian_shenmishangdian', 'jibian_touziweilai', 'jibian_gaoluzhipiao');
      m.dispatch(ps, 'onChoicePick', { kind: 'choice', card: { id: 'jibian_gaoluzhipiao' } });
      assert.equal(ps.counters['jibian:bond:true_investor:done'], 1);

      const piece = givePiece(m, ps, 'chess_zj_60_5_a', 'hand');
      calls.length = 0;
      m.dispatch(ps, 'onGain', { piece, kind: 'chess' });
      assert.equal(calls.length, 1, '获得干员 → 重放一次它的获得时特质');
      assert.equal(calls[0].uid, piece.uid);
      assert.equal(calls[0].eventType, 'SERVER_GAIN');

      // 装备没有「获得时特质」可重放：不跑
      const itemId = Object.keys(m.gd.raw.items || {}).find((id) => m.gd.item(id));
      const item = itemId ? giveItem(m, ps, itemId, 'hand') : null;
      if (item) {
        calls.length = 0;
        m.dispatch(ps, 'onGain', { piece: item, kind: 'item' });
        assert.equal(calls.length, 0, '装备不重放');
      }
    } finally {
      m.dispatcher.triggerGarrisons = orig;
    }
    noError(h);
    m.dispose();
  });

  test('没凑齐（3 张）时获得干员不重放（对照，证明上面的调用来自羁绊而不是别的钩子）', () => {
    const { h, m, ps } = prep();
    const calls = [];
    const orig = m.dispatcher.triggerGarrisons.bind(m.dispatcher);
    m.dispatcher.triggerGarrisons = (...a) => { calls.push({ uid: a[1] && a[1].uid, eventType: a[2] }); return orig(...a); };
    try {
      giveCards(ps, 'jibian_touziren', 'jibian_shenmishangdian', 'jibian_touziweilai');
      const piece = givePiece(m, ps, 'chess_zj_60_5_a', 'hand');
      calls.length = 0;
      m.dispatch(ps, 'onGain', { piece, kind: 'chess' });
      assert.equal(calls.length, 0, '3 张（不到 4 档）→ 不重放');
    } finally {
      m.dispatcher.triggerGarrisons = orig;
    }
    noError(h);
    m.dispose();
  });
});
