// server/sim/content/jibianBonds.js — 惊变羁绊（凑齐固定惊变卡 → 特殊效果）。
//
// Ported from the 炸惊模拟 reference pack (0.3.1-mod.4, modref/v2.1/server/sim/content/jibianBonds.js) to this
// repository (0.3.3) as a ZHAJING-mode-only content module. Pure JS, no imports, no Node APIs: the browser's local
// battle simulator loads this same file, so the bond table is inlined here and `data/jibianBonds.json` is only a
// human-readable mirror (the data side owns that file).
//
//   activeBonds(ownedIds) → [{ def, tier, have }]
//   bondHintsFor(cardId, ownedIds) → [{ name, have, need, tiers, tier, effect }]
//   ownedJibianIdsOf(playerStateOrSnapshot) → Set<effectId>
//
// 羁绊的**实际效果**也在这个文件里（原本 18 条里有 7 条只有卡面文案、全仓无读取方）：
//   install(battle)        — 战斗侧：steady / layers_fan 的层数乘区（`layerGain` 钩子）、great_seal 的再部署锁
//                            （`death` 钩子把 respawnAt 推到 Infinity —— 引擎里「无法再部署」就是这个字段）。
//   registerMeta(registry) — 整备侧：siracusa_wrath / army_alert / roguelike_fan / true_investor 的一次性奖励，
//                            freeship 的 0 元价（`onPrice`），steady / layers_fan 的整备期补层（`onLayers`）。
// 两个入口都不需要别的文件改一行：server/sim/content/index.js 的 DOMAIN_NAMES 里有 'jibianBonds'，installContent()
// 会调 install()、registerAllMeta() 会调 registerMeta()。整备侧用**一个 global 键**（而不是给每张卡加 ref），
// 因为 global 处理器对每个玩家、每个 hook 都跑一次，而羁绊是「玩家的卡集合」的派生状态，不是一个 ref。
//
// 语义要点（照参考实现，勿改）：
//   * 「已拥有」= EffectRef key 以 `jibian:` 开头的那些；**同一张卡抽到多次只算一个人头**（Set）。
//   * 匹配赛阶段的玩家状态把惊变放在 `effects`，战斗快照里的玩家用 `playerEffects` —— 两种都要认，
//     只读其一会让「包邮 / 真·投资人 / 出老千」这类羁绊静默失效（参考包踩过）。
//   * 档位是阈值（tiers [2,3] → 2 或 3），不是档位序号。
//   * 「羁绊之力」是万能卡：任何羁绊的人数 +1，自己没有效果。
//   * roguelike_fan 的 members **就是「藏品类」清单**：data 的 jibian.pool 没有「藏品类」这个分类字段（每条只有
//     rarity / bond / hidden / secondDrawOnly），而这 7 张藏品正好是卡面「藏品类」的全部成员 ⇒ 它的随机池就是 members。

const BONDS = Object.freeze([
  { id: 'ave_mujica', name: '开始吧，今夜的假面舞会', tiers: [2, 3], members: ['jibian_yinhezhanjian', 'jibian_yiwangnvshen', 'jibian_duoshouyeshou'], effect: '一档（2）：【颂乐人偶】干员开启技能进入Fever状态所需的Fever上限减半（450→225）；Fever期间所有干员获得所有【颂乐人偶】成员攻击力总和30%的鼓舞效果。二档（3）：所需的Fever上限减少至50；鼓舞效果提升至50%。' },
  { id: 'dmg2dmg', name: '伤害转伤害', tiers: [2], members: ['jibian_wulizhuanmofa', 'jibian_mofazhuanwuli'], effect: '你的干员造成的所有伤害变为真实伤害，攻击力+50%。' },
  { id: 'steady', name: '脚踏实地', tiers: [2, 3], members: ['jibian_jingzhun', 'jibian_xunjie', 'jibian_lingqiao', 'jibian_touziren', 'jibian_jianshou'], effect: '你的附属盟约层数叠加时获得的层数增加100%。（二档200%）' },
  { id: 'glory', name: '重振荣光', tiers: [2, 3], members: ['jibian_hongsongqishituan', 'jibian_qishijingji', 'jibian_laobadao'], effect: '你的【卡西米尔】干员攻击距离+1，攻击力+100%。（二档翻倍）' },
  { id: 'empathy', name: '共感', tiers: [2], members: ['jibian_huolibuzu', 'jibian_meiguozidan', 'jibian_chunyinzidan', 'jibian_wocongshanzhonglai'], effect: '把场上所有干员的攻击力变成整备阶段结束时场上攻击力最高干员的攻击力。' },
  { id: 'siracusa_wrath', name: '叙拉古人的愤怒', tiers: [2], members: ['jibian_lala', 'jibian_geigei'], effect: '你立刻获得精锐的荒芜拉普兰德和缄默德克萨斯。' },
  { id: 'freeship', name: '包邮', tiers: [2, 3], members: ['jibian_jisusongda_normal', 'jibian_jisusongda_rare', 'jibian_jisusongda_epic'], effect: '你在购买5阶干员时不再需要消耗资金。（二档增加6阶）' },
  { id: 'roguelike_fan', name: '集成战略爱好者', tiers: [3, 6], members: ['jibian_gaoluzhipiao', 'jibian_banteng', 'jibian_zhuiji', 'jibian_wenmingdecunxu', 'jibian_shiguangzhimo', 'jibian_jinjiuzhibei', 'jibian_chouminglu'], effect: '你随机获得一个未获得过的藏品类惊变。' },
  { id: 'cheat', name: '出老千', tiers: [2], members: ['jibian_daluandou', 'jibian_xuedingedemao', 'jibian_shenmishangdian', 'jibian_gaoluzhipiao', 'jibian_erjiguan'], effect: '你的部分惊变效果改变。' },
  { id: 'modern_strongest', name: '现代最强', tiers: [3], members: ['jibian_liuyan', 'jibian_wuxiaxian', 'jibian_qingpaibeibu'], effect: '你的所有干员释放技能不再需要技力，攻击力+1000%，攻击速度+360，攻击距离+2。' },
  { id: 'army_alert', name: '惊动军方', tiers: [2], members: ['jibian_yanrenhuifei', 'jibian_yanguoyouji', 'jibian_chixiaojianfa'], effect: '你立刻获得一个精锐望。' },
  { id: 'great_seal', name: '伟大封印', tiers: [2], members: ['jibian_sanyuewuri', 'jibian_zonggongji'], effect: '当你的结城理死亡时，立刻处死场上血量最高的敌人，且你的结城理本回合无法再部署（仅限一次）。' },
  { id: 'true_investor', name: '真·投资人', tiers: [4], members: ['jibian_touziren', 'jibian_touziweilai', 'jibian_shenmishangdian', 'jibian_gaoluzhipiao', 'jibian_banteng', 'jibian_juanzeng', 'jibian_panduolamohe', 'jibian_malubian', 'jibian_jinjiuzhibei', 'jibian_rencaishichang'], effect: '返还触发前消耗的所有资金，并使每个【获得时】效果翻倍。' },
  { id: 'toopainful', name: '因为太怕痛就全点防御力了', tiers: [2, 3], members: ['jibian_zheshe', 'jibian_jianshou', 'jibian_daoqiangburu', 'jibian_fushi'], effect: '一档：防御力和法术抗性增加70%；二档：被你干员阻挡的敌人每秒受到最大生命值10%的真实伤害。' },
  { id: 'glorious_evo', name: '光荣进化', tiers: [2], members: ['jibian_jiarudaqun', 'jibian_chuncuideqiangda', 'jibian_moguiyu'], effect: '你的【阿戈尔】干员基础数值提升300%。' },
  { id: 'steel_heart', name: '钢化你心', tiers: [2], members: ['jibian_xinzhigang', 'jibian_xingjieshenti', 'jibian_tankeyinqing', 'jibian_bawangxuekai'], effect: '你的所有干员生命值+100%。（最终乘算）' },
  { id: 'craftsman', name: '工匠精神', tiers: [2], members: ['jibian_weiduoliyademimi', 'jibian_shuihaiyoumengxiang'], effect: '你的干员每装备1个维式战锤系列武器，会额外获得5%的攻击力加成（最终乘算）。' },
  { id: 'layers_fan', name: '层数厨', tiers: [3], members: ['jibian_cengshudaluan', 'jibian_daozhuanqu', 'jibian_325799', 'jibian_diecengshou', 'jibian_jizhongyidian'], effect: '你的所有盟约层数叠加时获得的层数翻倍。' },
].map((b) => Object.freeze({
  id: b.id,
  name: b.name,
  tiers: Object.freeze(b.tiers.slice().sort((a, z) => a - z)),
  members: Object.freeze(b.members.slice()),
  effect: b.effect,
})));

/** 全部羁绊（只读）。 */
export function jibianBonds() {
  return BONDS;
}

/** 「羁绊之力」属于所有羁绊（没有自己的效果，只提供一个人头）。 */
export const WILD_CARD = 'jibian_jibangzhili';

/** 这张卡属于哪些羁绊。 */
export function bondsOfCard(cardId) {
  const id = String(cardId || '');
  if (id === WILD_CARD) return BONDS.slice();
  return BONDS.filter((b) => b.members.includes(id));
}

/**
 * 玩家状态 → 已拥有的惊变 effectId 集合。
 *
 * 匹配赛阶段的效果在 **`effects`**（choices.js applyDefault 写的 EffectRef），战斗快照里的玩家才用
 * **`playerEffects`**（round.js 生成）。两种都要认 —— 只读 playerEffects 会让对应的羁绊静默失效。
 * @param {any} ps
 * @returns {Set<string>}
 */
export function ownedJibianIdsOf(ps) {
  const out = new Set();
  const refs = Array.isArray(ps && ps.effects) && ps.effects.length
    ? ps.effects
    : (Array.isArray(ps && ps.playerEffects) ? ps.playerEffects : []);
  for (const ref of refs) {
    const k = ref && ref.key;
    if (typeof k === 'string' && k.startsWith('jibian:')) out.add(k.slice('jibian:'.length));
  }
  return out;
}

/** 已拥有的卡 → 已激活的羁绊（只返回达到最低阈值的）。`have` 含「羁绊之力」的 +1。 */
export function activeBonds(ownedIds) {
  const owned = ownedIds instanceof Set ? ownedIds : new Set(ownedIds || []);
  const wild = owned.has(WILD_CARD);
  const out = [];
  for (const def of BONDS) {
    let have = 0;
    for (const m of def.members) if (owned.has(m)) have++;
    if (wild) have += 1;
    if (!have) continue;
    let tier = 0;
    for (const t of def.tiers) if (have >= t) tier = Math.max(tier, t);
    if (tier > 0) out.push({ def, tier, have });
  }
  return out;
}

/** 卡面要显示的羁绊进度（这张卡本身不算）。 */
export function bondHintsFor(cardId, ownedIds) {
  const defs = bondsOfCard(cardId);
  if (!defs.length) return [];
  const owned = ownedIds instanceof Set ? ownedIds : new Set(ownedIds || []);
  const wild = owned.has(WILD_CARD) && String(cardId || '') !== WILD_CARD;
  return defs.map((def) => {
    let have = 0;
    for (const m of def.members) if (owned.has(m)) have++;
    if (wild) have += 1;
    return {
      name: def.name,
      have,
      need: def.tiers[0] || 2,
      tiers: def.tiers.slice(),
      tier: def.tiers.filter((n) => have >= n).length,
      effect: def.effect || '',
    };
  });
}

// =====================================================================================================================
// 羁绊的实际效果

/** EffectRef key 前缀（与 choices.js addRef / jibian.js 的 `P` 同一个值）。 */
const REF = 'jibian:';

/** 每名玩家此刻激活的羁绊：Map<effectId, tier>（tier 是阈值，不是档位序号）。 */
function tiersOf(ownedIds) {
  const out = new Map();
  for (const a of activeBonds(ownedIds)) out.set(a.def.id, a.tier);
  return out;
}

/** 整场战斗里每名玩家的激活羁绊：Map<playerId, Map<effectId, tier>>。 */
function tiersByPlayer(battle) {
  const out = new Map();
  for (const ps of (battle && battle.players) || []) {
    const pid = ps && ps.playerId;
    if (pid == null) continue;
    const t = tiersOf(ownedJibianIdsOf(ps));
    if (t.size) out.set(pid, t);
  }
  return out;
}

/**
 * 层数收入的额外倍率（steady 脚踏实地 / layers_fan 层数厨）。
 *
 *   steady     「附属盟约层数叠加时获得的层数增加100%（二档200%）」→ 阈值 2 时 ×2、阈值 3 时 ×3。
 *   layers_fan 「所有盟约层数叠加时获得的层数翻倍」                → 阈值 3 时 ×2。
 *
 * [ASSUMED] data/bonds.json 的 21 条盟约没有「主盟约 / 附属盟约」之分（无主附字段），引擎也没有这个概念，
 * 所以 steady 对**全部**盟约的层数收入生效，而不是只对某个子集。
 * [ASSUMED] 两条同时激活时相乘（各自都是「获得的层数」的乘区；原文没写叠加方式，取最能兑现两张卡的读法）。
 */
function layerMulOf(tiers) {
  let mul = 1;
  const steady = tiers.get('steady') || 0;
  if (steady >= 3) mul *= 3;
  else if (steady >= 2) mul *= 2;
  if ((tiers.get('layers_fan') || 0) >= 3) mul *= 2;
  return mul;
}

/** 结城理的 chess id 前缀（jibian.js 的伟大封印判定用同一个前缀）。 */
const MAKOTO = 'chess_zj_60_5';

/**
 * 战斗侧。没有一名玩家凑齐羁绊时**一个钩子都不挂**，所以非炸惊对局（没有任何 `jibian:` ref）零开销、零影响。
 * 由 server/sim/content/index.js 的 installContent() 调用（DOMAIN_NAMES 里排在 'jibian' 之后）。
 * @param {any} battle
 */
export function install(battle) {
  if (!battle || battle._jibianBondsInstalled) return;
  battle._jibianBondsInstalled = true;
  const byPlayer = tiersByPlayer(battle);
  if (!byPlayer.size) return;

  // ① steady / layers_fan —— 战斗内每一笔层数收入（特质 / 助力 / 藏品）都过 battle.addLayers 的 `layerGain` 钩子，
  //    ctx.n 可变（economy.js 在这个钩子之后才钳上限），乘区就落在这里。
  let anyMul = false;
  for (const t of byPlayer.values()) if (layerMulOf(t) > 1) anyMul = true;
  if (anyMul) {
    battle.on('layerGain', (c) => {
      if (!c || typeof c.bondId !== 'string' || !Number.isFinite(c.n) || !(c.n > 0)) return;
      const t = byPlayer.get(c.playerId);
      if (!t) return;
      const mul = layerMulOf(t);
      if (mul > 1) c.n = Math.floor(c.n * mul);
    });
  }

  // ② great_seal —— 处决那一半已在 jibian.js 的 death 钩子（priority 20）里；这里补它写完却没人读的**代价**：
  //    「你的结城理本回合无法再部署」。引擎的「再部署」就是 respawnAt（battle/deploy.js 的 _checkRedeploys 跳过
  //    还没到点的单位），把复活时刻推到 Infinity 即锁死 —— 与 jibian.js 头注「无法再部署 = respawnAt = Infinity」
  //    同一口径。priority 10 = 排在 jibian.js 的 20 之后，读它写下的 `battle.__greatSealBan`：只有真正触发封印的
  //    那一次死亡才锁（上一次战斗用过封印时 jibian.js 直接 return，不写这条记录）。
  //    [ASSUMED] 整备期的那一半（下一轮整备期不能再把它摆回场上）不在本文件的写域：整备期部署校验在
  //    server/match/player/placement.js，那里至今没有 greatSealBanRound 的读取点 —— 见 .sp-tmp/zj-audit/F2-bonds.md。
  if ([...byPlayer.values()].some((t) => (t.get('great_seal') || 0) > 0)) {
    battle.on('death', (c) => {
      const u = c && c.unit;
      if (!u || u.side !== 'ally' || u.kind !== 'op' || !u.s) return;
      const t = byPlayer.get(u.ownerId);
      if (!t || !(t.get('great_seal') > 0)) return;
      const cid = String(u.chessId || u.baseId || u.defId || '');
      if (!cid.startsWith(MAKOTO)) return;
      const ban = battle.__greatSealBan;
      if (!ban || ban.playerId !== u.ownerId) return;
      u.respawnAt = Infinity;
      u.mem = u.mem || {};
      u.mem.greatSealBanRound = Number(ban.round) || 0;
    }, { priority: 10 });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// 整备侧

/** 计数器键（玩家级、跨回合持久）。 */
const CK = (id, what) => `jibian:bond:${id}:${what}`;

/** 精锐优先、取不到退回本体 —— 与 jibian.js 的 ON_PICK 同一个发卡形状（不占商店池）。 */
const LAPPLAND = ['chess_zj_90_b', 'chess_zj_90_a', 'chess_char_6_18_b', 'chess_char_6_18_a']; // 荒芜拉普兰德
const TEXAS = ['chess_zj_57_b', 'chess_zj_57_a', 'chess_char_4_16_b', 'chess_char_4_16_a']; // 缄默德克萨斯
const WANG = ['chess_zj_74_b', 'chess_zj_74_a']; // 望

/**
 * 「藏品类」惊变的权威集合 = roguelike_fan 自己的 members（依据见 roguelikeFan 的注释）。
 * 卡面元数据（name / desc / rarity / flavor）另外从本 mode 的 jibian.pool 取，见 treasureMeta。
 */
const TREASURE_IDS = (BONDS.find((b) => b.id === 'roguelike_fan') || { members: [] }).members;

/** 炸惊模式开关：本文件的整备侧效果都只在这个模式里生效。 */
const inZhajing = (ctx) => !!(ctx && ctx.gd && ctx.gd.zhajing === true);

/** `ctx` 这名玩家已拥有的惊变 effectId（判据与卡面、与战斗侧同一份 ownedJibianIdsOf）。 */
function ownedFromCtx(ctx) {
  return ownedJibianIdsOf({ effects: typeof ctx.effects === 'function' ? ctx.effects() : [] });
}

const tiersFromCtx = (ctx) => tiersOf(ownedFromCtx(ctx));

/** 一次性奖励的去重：第一次返回 true 并记账。 */
function markOnce(ctx, id, what = 'done') {
  const k = CK(id, what);
  if (ctx.counter(k) > 0) return false;
  ctx.setCounter(k, 1);
  return true;
}

/** 按候选表发第一个**数据里存在**的干员（精锐优先）。 */
function grantFirst(ctx, ids) {
  for (const id of ids) {
    if (typeof ctx.chessRecord === 'function' && ctx.chessRecord(id)) return ctx.grantChess(id, { requirePool: false, fromPool: false });
  }
  return null;
}

/** 叙拉古人的愤怒：「你立刻获得精锐的荒芜拉普兰德和缄默德克萨斯」。 */
function siracusaWrath(ctx) {
  if (!markOnce(ctx, 'siracusa_wrath')) return;
  grantFirst(ctx, LAPPLAND);
  grantFirst(ctx, TEXAS);
}

/** 惊动军方：「你立刻获得一个精锐望」。 */
function armyAlert(ctx) {
  if (!markOnce(ctx, 'army_alert')) return;
  grantFirst(ctx, WANG);
}

/**
 * 集成战略爱好者：「你随机获得一个未获得过的藏品类惊变」。
 *
 * 「藏品类」= 这条羁绊自己的 members：高卢银行支票 / 板藤 / 追忆 / 文明的存续 /「时光之末」/ 金酒之杯 / 仇名录。
 * 依据：data 里没有「藏品类」这个分类字段（config.json 的 jibian.pool 每条只有 effectId / name / desc / rarity /
 * flavor，可选的 bond / hidden / secondDrawOnly），而 members 列出的正是这 7 张藏品 ⇒ members 就是权威清单，
 * 随机池因此收窄成「这 7 张里自己没有的」，不再从全池随机。7 张在 zhajing 的池里都带卡面，抽到的 ref 沿用原卡面；
 * 池里缺某一张时退回 `{ effectId }` —— 照发（members 是权威，池子只是元数据来源）。
 *
 * 阈值 [3, 6] 各发一次（`markOnce` 分记 3 / 6 两个键）：原文只写「获得一个」，但这条羁绊确实有两个阈值，
 * 一档一次是能兑现两个阈值的读法。发出去的那张卡自己也是成员，所以它同时抬升本羁绊的人数（3 档发完 = 4 人，
 * 仍不到 6 档）；7 张全齐之后没有可发，也不会再发。
 *
 * 口径保留（与潘多拉魔盒同一条）：新加的这张卡**不重放它自己的「抽到时」结算** —— `ctx.addEffect` 只写 ref，
 * 没有第二次 dispatch 的通道，所以它只作为 ref 生效（战斗侧读 `jibian:<id>`，整备侧要等下一次正常抽到）。
 */
function roguelikeFan(ctx, tier) {
  for (const want of [3, 6]) {
    if (!(tier >= want)) continue;
    if (!markOnce(ctx, 'roguelike_fan', String(want))) continue;
    const card = pickUnownedTreasure(ctx);
    if (card) addCardRef(ctx, card);
  }
}

/** 藏品类（members）里一张「未获得过」的卡；卡面优先用惊变池里那一份，池里没有就只带 effectId。 */
function pickUnownedTreasure(ctx) {
  const owned = ownedFromCtx(ctx);
  const list = TREASURE_IDS.filter((id) => !owned.has(id));
  if (!list.length) return null;
  const meta = treasureMeta(ctx);
  const r = typeof ctx.rng === 'function' ? Number(ctx.rng()) : 0;
  const i = Math.min(list.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * list.length)));
  const id = list[i];
  return meta.get(id) || { effectId: id, name: id };
}

/** 惊变池里那 7 张藏品的卡面（name / desc / rarity / flavor），按 effectId 索引；池里没有的 id 不进表。 */
function treasureMeta(ctx) {
  const out = new Map();
  const j = ctx && ctx.gd && typeof ctx.gd.jibian === 'function' ? ctx.gd.jibian() : null;
  const pool = j && Array.isArray(j.pool) ? j.pool : [];
  for (const c of pool) {
    const id = c && (c.effectId || c.id || c.key);
    if (typeof id === 'string' && TREASURE_IDS.includes(id)) out.set(id, c);
  }
  return out;
}

/** 按 choices.js addRef 的形状给玩家加一张惊变卡 ref（潘多拉魔盒 / 集成战略爱好者共用）。 */
function addCardRef(ctx, card) {
  const id = card.effectId || card.id;
  if (!id || typeof ctx.addEffect !== 'function') return null;
  return ctx.addEffect({
    id: `${REF}${id}#${ctx.incCounter('jibian:bonds:seq', 1)}`,
    key: REF + id,
    name: card.name || id,
    desc: card.desc || '',
    iconKind: 'choice',
    iconId: id,
    counter: null,
    battle: true,
    params: {},
    data: { effectId: id },
    jibian: true,
    rarity: card.rarity ?? null,
    flavor: card.flavor ?? null,
  });
}

/** 真·投资人：「返还触发前消耗的所有资金」（消耗由 onSpend 记账）。 */
function trueInvestor(ctx) {
  if (!markOnce(ctx, 'true_investor')) return;
  const spent = Math.max(0, Math.floor(ctx.counter(CK('true_investor', 'spent')) || 0));
  if (spent > 0) {
    ctx.addFunds(spent, 'jibian');
    ctx.setCounter(CK('true_investor', 'spent'), 0);
  }
  if (typeof ctx.toast === 'function') ctx.toast(`真·投资人：返还 ${spent} 资金，此后【获得时】效果翻倍`, 'info');
}

/** 一次性羁绊奖励：每次 hook 扫一遍，用计数器去重 —— 这张卡无论从哪条路凑齐都能兑现。 */
function bondSweep(ctx) {
  if (!inZhajing(ctx)) return;
  const tiers = tiersFromCtx(ctx);
  if (!tiers.size) return;
  if ((tiers.get('siracusa_wrath') || 0) > 0) siracusaWrath(ctx);
  if ((tiers.get('army_alert') || 0) > 0) armyAlert(ctx);
  if ((tiers.get('roguelike_fan') || 0) > 0) roguelikeFan(ctx, tiers.get('roguelike_fan'));
  if ((tiers.get('true_investor') || 0) > 0) trueInvestor(ctx);
}

/**
 * 包邮：「你在购买5阶干员时不再需要消耗资金（二档增加6阶）」。
 * `onPrice` 是**问价**（不是购买），所以只改这一个价格事件的 ev.price；已售出的格子不算。
 */
function freeshipPrice(ctx, ev) {
  if (!inZhajing(ctx)) return;
  const slot = ev && ev.slot;
  if (!slot || slot.sold) return;
  if ((slot.kind || (ev && ev.kind)) !== 'chess') return;
  const tier = tiersFromCtx(ctx).get('freeship') || 0;
  if (!(tier > 0)) return;
  const rec = typeof ctx.chessRecord === 'function' ? ctx.chessRecord(slot.id ?? (ev && ev.id)) : null;
  const level = Number(rec && rec.tier);
  if (level === 5 || (level === 6 && tier >= 3)) ctx.setPrice(0);
}

/**
 * 真·投资人的账本：`onSpend` 在**付款完成**之后派发（player/economy.js:40），amount 就是这次花掉的资金。
 * 只给「已持有至少一张 true_investor 成员卡」的玩家记账 —— 别的玩家一局下来一个计数器都不多。
 */
function investorSpend(ctx, ev) {
  if (!inZhajing(ctx)) return;
  const amount = Math.floor(Number(ev && ev.amount));
  if (!(amount > 0)) return;
  if (ctx.counter(CK('true_investor', 'done')) > 0) return;
  const owned = ownedFromCtx(ctx);
  let mine = false;
  for (const id of (BONDS.find((b) => b.id === 'true_investor') || { members: [] }).members) {
    if (owned.has(id)) { mine = true; break; }
  }
  if (!mine) return;
  ctx.incCounter(CK('true_investor', 'spent'), amount);
}

/**
 * 真·投资人：「并使每个【获得时】效果翻倍」→ 把这次获得的干员自己的「获得时」特质再跑一遍
 * （ctx.triggerGarrisons 的 SERVER_GAIN；与【盟约】投资人 investShip 的 repeat 是两条独立通道）。
 * [ASSUMED] 只对干员生效：装备的「获得时」不是特质，没有可重放的入口。
 */
function investorGain(ctx, ev) {
  if (!inZhajing(ctx)) return;
  if (ctx.counter(CK('true_investor', 'done')) === 0) return;
  const p = ev && ev.piece;
  if (!p || ev.kind !== 'chess' || typeof ctx.triggerGarrisons !== 'function') return;
  ctx.triggerGarrisons(p.uid, 'SERVER_GAIN');
}

/**
 * steady / layers_fan 的整备期那一半：整备期层数收入走 ps.addLayers，它加完之后派发 `onLayers`
 * （ev = { bondId, from, to, reason }），所以这里补上差额。
 * 自己补的那一笔用 `jibian:bond:` 开头的 reason 并按 reason 短路 —— 否则会无限自我加层。
 */
function layerBoost(ctx, ev) {
  if (!inZhajing(ctx)) return;
  if (!ev || typeof ev.bondId !== 'string') return;
  if (typeof ev.reason === 'string' && ev.reason.startsWith('jibian:bond:')) return;
  const gained = Math.floor(Number(ev.to) - Number(ev.from));
  if (!(gained > 0)) return;
  const mul = layerMulOf(tiersFromCtx(ctx));
  if (!(mul > 1)) return;
  const extra = Math.floor(gained * mul) - gained;
  if (extra > 0) ctx.addLayers(ev.bondId, extra, { requireActive: false, reason: 'jibian:bond:layers' });
}

/**
 * 整备侧注册（server boot 时由 registerAllMeta 调用一次）。
 *
 * 用一个 `global:` 键而不是给每张卡加 handler：羁绊是「这名玩家的卡集合」的派生状态，没有自己的 EffectRef；
 * global 处理器对每个玩家、每个 hook 各跑一次，正好是它的判定面。真正的门槛是 inZhajing + 已拥有卡集合。
 * @param {{ register?: (key: string, handler: any) => any }} registry
 */
export function registerMeta(registry) {
  if (!registry || typeof registry.register !== 'function') return;
  registry.register('global:jibianbonds', {
    // 抽卡后立刻结算（「立刻获得…」类）；其余 hook 只是兜底：潘多拉魔盒那种不经 onChoicePick 的加卡路径
    // 会在下一次整备期开始时补发，而不是永远不发。
    onChoicePick(ctx) { bondSweep(ctx); },
    onPrepStart(ctx) { bondSweep(ctx); },
    onRoundStart(ctx) { bondSweep(ctx); },
    onPrice(ctx, ev) { freeshipPrice(ctx, ev); },
    onSpend(ctx, ev) { investorSpend(ctx, ev); },
    onGain(ctx, ev) { investorGain(ctx, ev); },
    onLayers(ctx, ev) { layerBoost(ctx, ev); },
  });
}
