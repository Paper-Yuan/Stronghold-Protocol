import { modeTable } from '../helpers/modeTable.js';
// test/content/zj-fix-cards-a.test.js — 四张「配置里有、代码零实现」的炸惊卡（子代理 zj-cardfix-a 的切片）：
//   二极管 jibian_erjiguan（epic）/ 快手 jibian_kuaishou（hidden）/ 投资未来 jibian_touziweilai（normal）/
//   集中一点 jibian_jizhongyidian（rare）。
// 卡面原文在 data/modes/zhajing/config.json 的 modes.mode_single_zhajing.jibian.pool[]（下面每条用例的注释里抄了相关那一句）。
// 断言的都是**具体数值/具体 id**，不是「没抛异常」；所有随机都走 battle.rng 或固定种子的 LCG，没有 Math.random / 时钟。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, hashOf } from '../helpers/battleHarness.js';
import { jizhongyidianTarget, jibianOnlyHighRarity } from '../../server/sim/content/jibian.js';
import { MatchSpDraft } from '../../server/match/match/spDraft.js';
import { PlayerEconomy } from '../../server/match/player/economy.js';

const OP = 'chess_char_1_01_a';

/** 一张只有本人的平地战斗：卡以 playerEffects 进（key = `jibian:<effectId>`），autoFinish 关掉。 */
function battleWith(effects = [], extra = {}) {
  return makeBattle({
    units: [{ chessId: OP, row: 9, col: 6 }],
    seed: 7,
    modeId: 'mode_single_zhajing',
    playerEffects: effects.map((e) => (typeof e === 'string' ? { key: 'jibian:' + e } : e)),
    autoFinish: false,
    timeLimit: 600,
    captureNoisy: false,
    ...extra,
  });
}

// ── 战斗侧要用到的真数据：惊变池与品质权重都从 data/modes/zhajing/config.json 读，不在这里抄一份 ───────────────────────────
const CFG = modeTable('zhajing', 'config');
const JC = CFG.modes.mode_single_zhajing.jibian;
/** gamedata.jibian() 把 rarityWeights 摊成 [品质, 权重] 数组（顺序固定），这里照同一份口径拼。 */
const RARITY_ORDER = ['normal', 'rare', 'epic', 'legend', 'hidden'];
const RARITY_WEIGHTS = RARITY_ORDER
  .map((r) => [r, Math.max(0, Number((JC.rarityWeights || {})[r]) || 0)])
  .filter(([, v]) => v > 0);
/** 只要 jibianDraftCards 用到的那几个面（pool / 权重 / 高品质的卡面 id 查询）。 */
const GD = {
  jibian: () => ({ cards: JC.cards, rarityWeights: RARITY_WEIGHTS, noCoreBondLegendWeight: JC.noCoreBondLegendWeight, pool: JC.pool }),
  effect: () => null,
  item: () => null,
  bond: () => null,
};

/** 固定种子的线性同余 rng（`()` + `.int(n)`，与 match 的 rngDraft 同形状）。 */
function lcg(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  next.int = (n) => Math.floor(next() * n);
  return next;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 1. 二极管（epic）
//    「你的干员触发卫戍特质时，会获得以下随机一种效果：·此次特质效果翻倍 / ·此次特质效果不生效」

test('二极管 (jibian_erjiguan)：卫戍特质加层要么 ×2、要么整次不生效，且抽样走 battle.rng', () => {
  // 没有这张卡：10 层就是 10 层（基线）
  const plain = battleWith([]);
  assert.equal(plain.battle.addLayers('p1', 'yanShip', 10, 'garrison'), 10, '无卡时原样加层');

  // 有这张卡：每一次「特质触发」的加层结果只能是 0（不生效）或 20（翻倍）
  const seen = new Set();
  for (let seed = 1; seed <= 24; seed++) {
    const h = battleWith(['jibian_erjiguan'], { seed });
    const added = h.battle.addLayers('p1', 'yanShip', 10, 'garrison');
    assert.ok(added === 0 || added === 20, `seed ${seed}: ${added} 必须是 0 或 20`);
    seen.add(added);
    assert.equal(h.b.errorCount, 0);
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), [0, 20], '两种结果都要能被掷到（真的在抽，且两半都在）');
});

test('二极管：同 seed 同输入结果完全相同（确定性），且只认同 reason=garrison 的加层', () => {
  const run = (seed) => {
    const h = battleWith(['jibian_erjiguan'], { seed });
    return h.battle.addLayers('p1', 'yanShip', 10, 'garrison');
  };
  const a = run(11);
  const b = run(11);
  assert.equal(a, b, '同 seed 两次同一个结果');

  // 不是特质触发的加层（商店/卡牌/战斗结算 reason）一律不动
  const h = battleWith(['jibian_erjiguan'], { seed: 11 });
  assert.equal(h.battle.addLayers('p1', 'yanShip', 10, 'choice'), 10, 'reason=choice 不吃二极管');
  const rolled = h.battle.addLayers('p1', 'yanShip', 7, 'garrison');
  assert.ok(rolled === 0 || rolled === 14, `garrison 才掷：${rolled} 必须是 0 或 14`);

  // 快照：同 seed 的两场战斗逐位相同
  const one = battleWith(['jibian_erjiguan'], { seed: 5 });
  const two = battleWith(['jibian_erjiguan'], { seed: 5 });
  for (const h of [one, two]) { h.battle.addLayers('p1', 'yanShip', 10, 'garrison'); h.step(2); }
  assert.equal(hashOf(one.snapshot()), hashOf(two.snapshot()), '同 seed 的战斗快照哈希一致');
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 2. 快手（hidden）
//    「选择此惊变后，获得另外两张可选惊变。」（灰字：手快全拿了）

test('快手 (jibian_kuaishou)：选中后同手牌另外两张一并纳入，且只作用于这一手', () => {
  const make = () => ({
    sp: {
      cards: [{ id: 'jibian_yanrenhuifei' }, { id: 'jibian_kuaishou' }, { id: 'jibian_jizhongyidian' }],
      // 快手那一格已经先被 _applyCard 记进 handTaken（按下标 1）
      handTaken: new Set([1]),
      // 上一手用过的槽位记录（全场）：绝不能把这一手的 0 / 2 连坐掉
      taken: { 0: 'p9', 1: 'p1' },
      jibian: { claimed: new Set(['jibian_kuaishou']) },
    },
  });

  const f = make();
  const got = MatchSpDraft.prototype._kuaishouCompanions.call(f, 1);
  assert.deepEqual(got.map((c) => c.id), ['jibian_yanrenhuifei', 'jibian_jizhongyidian'], '另外两张都被发下');
  assert.deepEqual([...f.sp.handTaken].sort((a, b) => a - b), [0, 1, 2], '三个槽位都关了');
  assert.ok(f.sp.jibian.claimed.has('jibian_yanrenhuifei'), '被别人拿走的那张离开牌库');
  assert.ok(f.sp.jibian.claimed.has('jibian_jizhongyidian'));

  // 再调一次不会重复发：槽位已关、只剩空集
  assert.deepEqual(MatchSpDraft.prototype._kuaishouCompanions.call(f, 1), [], '不重复发同一手牌');

  // 一手只有两张（另一张已被取走）：只发剩下那张，不补新卡、不报错
  const g = { sp: { cards: [{ id: 'jibian_kuaishou' }, null, { id: 'jibian_touziweilai' }], handTaken: new Set([0, 2]), jibian: { claimed: new Set() } } };
  assert.deepEqual(MatchSpDraft.prototype._kuaishouCompanions.call(g, 0), [], '空槽与已关槽位都不发');
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 3. 投资未来（normal）
//    「下一轮惊变阶段时，你的可选惊变只会生成史诗和传说品质」

/** `_dealJibianFor` 只碰 this.sp / this.gd / this.rngDraft / _jibianOwned / _jibianNoCore，所以给它一份够用的假宿主。 */
function dealHost(seed, counters) {
  const ps = { playerId: 'p1', counters: { ...counters } };
  const host = {
    gd: GD,
    rngDraft: lcg(seed),
    _jibianOwned: () => new Set(),
    _jibianNoCore: () => false,
    sp: { jibian: { cards: JC.cards, claimed: new Set(), highRarity: new Set() }, cards: [], handTaken: new Set(), rerolledBy: {} },
  };
  return { ps, host, deal: () => MatchSpDraft.prototype._dealJibianFor.call(host, ps) };
}

const HIGH = new Set(['epic', 'legend', 'hidden']);

test('投资未来 (jibian_touziweilai)：预约那一手只出史诗/传说（含隐秘），且用掉即清', () => {
  const { ps, host, deal } = dealHost(9, { 'jibian:touziweilai:pending': 1 });
  assert.equal(deal(), true, '发下一手牌');
  assert.equal(ps.counters['jibian:touziweilai:pending'], 0, '生成时消费并清零');
  assert.equal(host.sp.cards.length, 3);
  for (const c of host.sp.cards) assert.ok(HIGH.has(c.rarity), `卡面品质 ${c.rarity} 必须是史诗/传说/隐秘`);
  assert.ok(host.sp.jibian.highRarity.has('p1'), '本阶段的重抽也守这条规则');

  // 对照：没有预约的那一手，普通品质会回来（否则上一条断言可能只是"池子里全是高品质"）
  const ctl = dealHost(9, {});
  ctl.deal();
  assert.ok(ctl.host.sp.cards.some((c) => !HIGH.has(c.rarity)), '没预约时普通/稀有卡照常出现');
  assert.equal(ctl.ps.counters['jibian:touziweilai:pending'], undefined, '没预约就不写计数器');
});

test('投资未来：jibianOnlyHighRarity 的读/消费契约（consume 才清，空了就是 false）', () => {
  const ps = { counters: { 'jibian:touziweilai:pending': 1 } };
  assert.equal(jibianOnlyHighRarity(ps), true, '只读不清');
  assert.equal(ps.counters['jibian:touziweilai:pending'], 1);
  assert.equal(jibianOnlyHighRarity(ps, { consume: true }), true, '消费的那次仍然返回 true');
  assert.equal(ps.counters['jibian:touziweilai:pending'], 0, '用掉即清');
  assert.equal(jibianOnlyHighRarity(ps, { consume: true }), false, '第二次就是 false');
  assert.equal(jibianOnlyHighRarity({ counters: {} }), false, '没有计数器 = false');
  assert.equal(jibianOnlyHighRarity(null), false, '没有玩家 = false');
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// 4. 集中一点（rare）
//    「接下来的三个回合，你所有的叠层效果都只会给到你已激活盟约中层数最高的盟约。」

const pe = PlayerEconomy.prototype;

/** addLayers 只碰这些字段：gd / bonds / layers / counters / m / playerId / recompute。 */
function economyHost({ round = 5, until = 6 } = {}) {
  const dispatched = [];
  const host = {
    playerId: 'p1',
    gd: { bond: (id) => ({ bondId: id }), regulationLayers: false, bondLayerCap: 9999 },
    bonds: {
      yanShip: { active: true },
      preciShip: { active: true },
      egirShip: { active: false },      // 没激活：层数再高也不能被选中
    },
    layers: { yanShip: 40, preciShip: 10, egirShip: 900 },
    counters: until == null ? {} : { 'jibian:jizhongyidian:until': until },
    m: { round, phase: 'prep', sendTo() {}, dispatch(_ps, hook, ev) { dispatched.push({ hook, ...ev }); } },
    recompute() {},
  };
  return { host, dispatched };
}

test('集中一点 (jibian_jizhongyidian)：窗口期内叠层改投「已激活盟约中层数最高的那个」', () => {
  const { host, dispatched } = economyHost({ round: 5, until: 6 });
  assert.equal(pe.addLayers.call(host, 'preciShip', 10, { reason: 'jibian:xunjie' }), 10);
  assert.equal(host.layers.yanShip, 50, '层数落到了最高的 yanShip');
  assert.equal(host.layers.preciShip, 10, '原来的目标一分没加');
  assert.equal(host.layers.egirShip, 900, '没激活的盟约不动（哪怕层数最高）');
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].bondId, 'yanShip', 'onLayers 派发的是改投后的盟约');
  assert.equal(dispatched[0].from, 40);
  assert.equal(dispatched[0].to, 50);
});

test('集中一点：窗口外不改投；目标本来就是最高的那个也不改投；叠加受层数上限约束', () => {
  // 窗口外（until 不再 > round）
  const out = economyHost({ round: 5, until: 5 });
  pe.addLayers.call(out.host, 'preciShip', 10, { reason: 'x' });
  assert.equal(out.host.layers.preciShip, 20, '窗口外按原样加');
  assert.equal(out.host.layers.yanShip, 40);

  // 没有这张卡（没有计数器）
  const none = economyHost({ round: 5, until: null });
  pe.addLayers.call(none.host, 'preciShip', 10, { reason: 'x' });
  assert.equal(none.host.layers.preciShip, 20, '没抽到就不改投');

  // 目标本来就是它：照常加、不重复派发
  const same = economyHost({ round: 5, until: 6 });
  pe.addLayers.call(same.host, 'yanShip', 10, { reason: 'x' });
  assert.equal(same.host.layers.yanShip, 50);

  // 改投之后照样受本模式的层数上限（gd.bondLayerCap）约束
  const capped = economyHost({ round: 5, until: 6 });
  capped.host.layers.yanShip = 9995;
  assert.equal(pe.addLayers.call(capped.host, 'preciShip', 10, { reason: 'x' }), 4, '改投后仍受 gd.bondLayerCap=9999 封顶');
  assert.equal(capped.host.layers.yanShip, 9999);
  assert.equal(capped.host.layers.preciShip, 10, '原来的目标仍然一分没加');
});

test('集中一点的判定是纯函数：窗口 + 只认已激活 + 排除自己', () => {
  const st = { active: { a: true, b: true, c: false }, layers: { a: 4, b: 9, c: 99 } };
  const ids = ['a', 'b', 'c'];
  const isActive = (id) => st.active[id] === true;
  const layersOf = (id) => st.layers[id];
  assert.equal(jizhongyidianTarget({ round: 5, until: 6, bondId: 'a', ids, isActive, layersOf }), 'b');
  assert.equal(jizhongyidianTarget({ round: 6, until: 6, bondId: 'a', ids, isActive, layersOf }), null, '窗口外');
  assert.equal(jizhongyidianTarget({ round: 5, until: 6, bondId: 'b', ids, isActive, layersOf }), null, '本来就是它');
  assert.equal(jizhongyidianTarget({ round: 5, until: 0, bondId: 'a', ids, isActive, layersOf }), null, '没抽到');
  assert.equal(jizhongyidianTarget({
    round: 5, until: 6, bondId: 'x', ids: ['c'], isActive, layersOf,
  }), null, '一个已激活的都没有 ⇒ 不改投');
});
