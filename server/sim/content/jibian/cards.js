import { K, P, FUNDS, ITEM_CUP, BANTENG_START, pick1, ITEM_TROPHY, chequeStore, CHEQUE_START, JISUSONGDA_ITEM, cheatOn, BANTENG_STEP, chequeSettle, chequeAccrue, cupSettle, JISUSONGDA_TIERS, openPackageOnEquip } from './cash.js';
import { MORTIS_BEAST_CARD } from '../../../../shared/mujicaJibian.js';

/** 「总攻击」发的三个 S.E.E.S 干员：[精锐, 本体]（取第一个存在的）。 */
const SEES_TRIO = Object.freeze([
  ['chess_zj_60_2_b', 'chess_zj_60_2_a'],   // 虎狼丸
  ['chess_zj_60_4_b', 'chess_zj_60_4_a'],   // 岳羽由加莉
  ['chess_zj_60_3_b', 'chess_zj_60_3_a'],   // 埃癸斯
]);

/** 「银河战舰」发的三名颂乐人偶干员：[精锐, 本体]（取第一个存在的）。 */
const GALAXY_TRIO = Object.freeze([
  ['chess_zj_tmoris_b', 'chess_zj_tmoris_a'],   // 八幡海铃
  ['chess_zj_amoris_b', 'chess_zj_amoris_a'],   // 祐天寺若麦
  ['chess_zj_dolris_b', 'chess_zj_dolris_a'],   // 三角初华
]);

// =====================================================================================================================
// prep side
//
// A `jibian:<id>` ref's onChoicePick fires exactly once, right after the ref is added (choices.js applyCard runs
// `choice:<id>` first, then re-dispatches the hook to the refs; ctx.source.kind is 'effect' on that second run).

/** 精锐蕾缪安 / 耀骑士临光 / 贝洛内 / 克莱门莎 / 玛恩纳：炸惊棋库优先，取不到退回本体或普通表。 */
const LEMUEN_ELITE = ['chess_zj_78_b', 'chess_char_6_01_b'];
const NEARL_ELITE = ['chess_zj_89_b', 'chess_char_6_17_b'];
const BELONE_ELITE = ['chess_zj_76_b', 'chess_zj_76_a'];
const CLEMENTIA_ELITE = ['chess_zj_51_b', 'chess_zj_51_a'];
const MLYNAR_ELITE = ['chess_zj_75_b', 'chess_zj_75_a', 'chess_char_5_19_b', 'chess_char_5_19_a'];
/** 红松骑士团四名成员：[炸惊记录, 普通记录]。 */
const PINUS_GRANT = Object.freeze([
  ['chess_zj_15_a', 'chess_char_1_19_a'],   // 野鬃
  ['chess_zj_29_a', 'chess_char_2_18_a'],   // 灰毫
  ['chess_zj_61_a', 'chess_char_4_20_a'],   // 远牙
  ['chess_zj_60_a', 'chess_char_4_19_a'],   // 焰尾
]);

/** 浊心斯卡蒂 (加入大群: "当你获得了浊心斯卡蒂时此惊变效果翻倍"): 本体/精锐 + 炸惊变体. */
export const SKADI_CORRUPTED = Object.freeze(['chess_char_6_04_a', 'chess_char_6_04_b', 'chess_zj_81_a', 'chess_zj_81_b']);

/**
 * 「加入大群」/「叠层手」对**卫戍特质**（reason = garrison）加层的额外层数；0 = 不加。
 *   加入大群（仅【阿戈尔】egirShip）：+100%；拥有浊心斯卡蒂时效果翻倍 → 合计 ×3（额外 +2 份）。
 *   叠层手（所有盟约，仅生效期内）：再补一份 → ×2。两张卡各加自己那一份（加法，不是互相乘）。
 */
export function jibianGarrisonExtra(n, o = {}) {
  const base = Number(n) || 0;
  if (!(base > 0)) return 0;
  let extra = 0;
  if (o.jiaru && o.bondId === 'egirShip') extra += base * (o.skadi ? 2 : 1);
  if (o.diecengshou && o.doubler) extra += base;
  return extra;
}

/**
 * 「投资未来」的预约还在不在：下一个惊变阶段只出史诗/传说（卡面「下一轮惊变阶段时，你的可选惊变只会生成史诗和
 * 传说品质」）。`consume: true` = 用掉即清（参考包的注释「生成时消费并清零」；一局里抽到一次只改一个阶段）。
 * 读的是玩家级 counters（`PlayerState.counters`），所以 `ps` 可以是真实的 PlayerState，也可以是只带 `counters` 的假对象。
 * @param {{ counters?: Record<string, number> } | null} ps
 * @param {{ consume?: boolean }} [opts]
 * @returns {boolean} 本阶段是否只出高品质
 */
export function jibianOnlyHighRarity(ps, { consume = false } = {}) {
  const n = ps && ps.counters ? Number(ps.counters[K.touziPending]) : 0;
  if (!(n > 0)) return false;
  if (consume) ps.counters[K.touziPending] = 0;
  return true;
}

/**
 * 「集中一点」的叠层改投目标：**窗口期内**返回「已激活盟约中层数最高的那个」的 id，否则（窗口外 / 本来就是它 /
 * 一个已激活盟约都没有）返回 null = 不改投。
 * 窗口口径照参考包 `player/economy.js` 的 `jizhongyidianTarget`：`until > round` 就算生效。
 * [ASSUMED] 抽到这张卡的那一回合也算在窗口内（`until = 抽到的回合 + 3` ⇒ 覆盖 r ~ r+3 四个回合的叠层）——
 *   参考包写的就是 `if (!(until > round)) return null`，卡面「接下来的三个回合」与它的差一回合由业主裁决。
 * @param {{ round?: number, until?: number, bondId?: string, ids?: string[], isActive: (id: string) => boolean,
 *   layersOf: (id: string) => number }} o
 * @returns {string|null}
 */
export function jizhongyidianTarget({ round = 0, until = 0, bondId = null, ids = [], isActive, layersOf }) {
  const u = Number(until) || 0;
  if (!(u > (Number(round) || 0))) return null;      // 窗口外（没抽到 / 已过）
  if (typeof isActive !== 'function' || typeof layersOf !== 'function') return null;
  let top = null;
  let best = -1;
  for (const id of Array.isArray(ids) ? ids : []) {
    if (!isActive(id)) continue;
    const n = Number(layersOf(id)) || 0;
    if (n > best) { best = n; top = id; }
  }
  return top && top !== bondId ? top : null;
}

/** 这一次 onChoicePick 是不是「刚抽到这张卡」(choices.js 先跑 choice:<id>、再跑 ref 上的钩子). */
const justPicked = (ctx) => !!(ctx && ctx.source && ctx.source.kind === 'effect');

/** 惊变卡池 (mode 配置的 jibian.pool), 排除只会在「第二次抽取」出现的卡与快手。 */
function cardPool(ctx) {
  const modes = (ctx.data && ctx.data.config && ctx.data.config.modes) || {};
  const md = modes[ctx.modeId] || {};
  const pool = md.jibian && Array.isArray(md.jibian.pool) ? md.jibian.pool : [];
  return pool.filter((c) => c && c.effectId && !c.secondDrawOnly && c.effectId !== 'jibian_kuaishou');
}

/** 玩家的干员 (整备区 / 临时区 / 场上) —— 「随机一名干员」的样本. */
function ownPieces(ctx) {
  const out = [];
  for (const list of [ctx.board(), ctx.hand(), ctx.temp()]) for (const p of list || []) if (p && p.kind === 'chess') out.push(p);
  return out;
}


/** 倒转区: 任务目标是「任一盟约到达 999 层」；奖励 20 资金。 */
const QUEST_LAYERS = 999;
const QUEST_FUNDS = 20;

/** 所有盟约 id —— 读数据表 (层数只写在 ps.layers 上, 一个盟约可以「有层数但当前没激活」). */
function bondIds(ctx) {
  const ids = Object.keys((ctx.data && ctx.data.bonds) || {});
  const seen = new Set(ids);
  for (const id of Object.keys(ctx.bonds() || {})) if (!seen.has(id)) { seen.add(id); ids.push(id); }
  return ids;
}

/** 倒转区的任务结算: 有盟约到 999 层就发 20 资金并撤掉这张卡. 返回是否结算. */
function questDaozhuanqu(ctx) {
  const hit = bondIds(ctx).find((id) => (Number(ctx.layers(id)) || 0) >= QUEST_LAYERS);
  if (!hit) return false;
  ctx.addFunds(QUEST_FUNDS, 'jibian');
  const self = ctx.effects().find((e) => e.key === P + 'jibian_daozhuanqu');
  if (self) ctx.removeEffect(self.id);
  const name = (ctx.gd.bond(hit) || {}).name || hit;
  ctx.toast(`倒转区：${name} 到达 ${QUEST_LAYERS} 层，奖励 ${QUEST_FUNDS} 资金`, 'info');
  return true;
}

/** 按 choices.js addRef 的形状给玩家加一张惊变卡 ref (潘多拉魔盒用). */
function addCardRef(ctx, card) {
  const id = card.effectId;
  ctx.addEffect({
    id: `${P}${id}#${ctx.incCounter(K.seq, 1)}`,
    key: P + id,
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

/**
 * 抽到一张惊变卡时要立刻做的事, 按 effectId. registerMeta 把它接到该 ref 的 onChoicePick 上; 潘多拉魔盒也直接调它
 * —— 魔盒开出来的卡必须和正常抽到一样立刻结算, 而那些 ref 是魔盒自己加的, 不会再走一遍 choices.js 的 dispatch.
 */
const ON_PICK = {
  /** 银河战舰 — 三名颂乐人偶干员（**精锐优先**，取不到退回本体），不消耗商店池。 */
  jibian_yinhezhanjian: (ctx) => {
    for (const [elite, base] of GALAXY_TRIO) {
      const id = [elite, base].find((x) => ctx.chessRecord(x));
      if (id) ctx.grantChess(id, { requirePool: false, fromPool: false });
    }
  },
  /** 遗忘女神 — 指定精锐祥子。 */
  jibian_yiwangnvshen: (ctx) => {
    if (ctx.chessRecord('chess_zj_oblvns_b')) ctx.grantChess('chess_zj_oblvns_b', { requirePool: false, fromPool: false });
  },
  /** 谁还有梦想（史诗，owner 2026-10-25）：发一名精锐白铁（维多利亚盟约）。 */
  jibian_shuihaiyoumengxiang: (ctx) => {
    if (ctx.chessRecord('chess_zj_ironmn_b')) ctx.grantChess('chess_zj_ironmn_b', { requirePool: false, fromPool: false });
  },
  /** 多首野兽 — 发一名精锐若叶睦（特质替换与【调和】盟约由 mujicaBond.js / 数据侧处理）。 */
  [MORTIS_BEAST_CARD]: (ctx) => {
    if (ctx.chessRecord('chess_zj_mortis_b')) ctx.grantChess('chess_zj_mortis_b', { requirePool: false, fromPool: false });
  },
  ...Object.fromEntries(Object.entries(FUNDS).map(([id, n]) => [id, (ctx) => ctx.addFunds(n, 'jibian')])),

  /** 这杯我请 — 计数器归零; 真正的免费在 onPrice/onBuy 里. */
  jibian_zhebeiwuqing: (ctx) => { ctx.setCounter(K.freeChess, 0); ctx.setCounter(K.freeItem, 0); },

  /** 超大杯 — 改版后改为【获得一件装备】（奖杯造型），buff 写在道具记录里. */
  jibian_chaodabei: (ctx) => { ctx.grantItem(ITEM_CUP, { toast: false }); },

  /**
   * 超前消费 — 选完**立刻**获得 `3x + 30` 资金（x = 选择时所在回合），之后三个回合（x+1 ~ x+3）整备结算的
   * **资金收入固定为 0**；挂账 pending（悬赏怪等）照发 —— 卡片文案「不受悬赏怪影响」就是这个意思。
   */
  jibian_chaoqianxiaofei: (ctx) => {
    const r = Math.max(1, Number(ctx.round) || 1);
    const sum = 3 * r + 30;
    ctx.setCounter(K.debtFrom, r + 1);
    ctx.setCounter(K.debtTo, r + 3);
    ctx.addFunds(sum, 'jibian');
    ctx.toast(`超前消费：立刻获得 ${sum} 资金，接下来三回合资金收入固定为 0`, 'info');
  },

  /** 板藤 — 只记一个卖价计数器（起价 4、每回合 +4）；卖走商店栏的「出售板藤」键位，不再发道具. */
  jibian_banteng: (ctx) => { ctx.setCounter(K.banteng, BANTENG_START); },

  /** 人才市场 — 从干员池随机一个, 无视等级 (maxTier 6). */
  jibian_rencaishichang: (ctx) => { const id = ctx.rollChess({ maxTier: 6 }); if (id) ctx.grantChess(id); },

  /** 红松骑士团 — 四名成员**各发一个**；并且本回合不能出售干员。 */
  jibian_hongsongqishituan: (ctx) => {
    for (const pair of PINUS_GRANT) {
      const id = pair.find((x) => ctx.chessRecord(x));
      if (id) ctx.grantChess(id, { requirePool: false });
    }
    ctx.setCounter(K.pinusNoSell, ctx.round);
  },

  /** 我从山中来 — 立刻一个精锐蕾缪安. */
  jibian_wocongshanzhonglai: (ctx) => {
    const id = LEMUEN_ELITE.find((x) => ctx.chessRecord(x));
    if (id) ctx.grantChess(id, { requirePool: false });
  },

  // ---- S.E.E.S 版本新增（只登记 key，效果全在战斗侧 install()）----
  jibian_shuwanzhenyan: () => {},
  jibian_wuxiaxian: () => {},
  jibian_longdechuanren: () => {},

  /** 三月五日（传说）——「你获得一个精锐结城理」。 */
  jibian_sanyuewuri: (ctx) => {
    const id = ['chess_zj_60_5_b', 'chess_zj_60_5_a'].find((x) => ctx.chessRecord(x));
    if (id) ctx.grantChess(id, { requirePool: false });
  },

  /** 潘多拉魔盒 — 失去所有惊变 (含自己), 换三个**互不重复**的随机惊变, 新卡立刻按正常抽到结算. */
  jibian_panduolamohe: (ctx) => {
    const pool = cardPool(ctx);
    for (const ref of ctx.effects()) if (typeof ref.key === 'string' && ref.key.startsWith(P)) ctx.removeEffect(ref.id);
    if (!pool.length) return;
    const drawn = new Set();
    for (let i = 0; i < 3; i++) {
      const left = pool.filter((c) => c && !drawn.has(c.effectId));
      const card = pick1(ctx, left);
      if (!card) break;
      drawn.add(card.effectId);
      addCardRef(ctx, card);
      const on = ON_PICK[card.effectId];
      if (on) on(ctx);
    }
  },

  /** 快手（隐秘）：选中时由 spDraft 把同批另外两张一起发下；本卡自身无额外效果. */
  jibian_kuaishou: () => {},

  /** 二极管（史诗）— 没有 prep 侧效果：整张卡都在战斗侧（install() 的 layerGain 钩子），这里只登记 key，
   *  否则 registerMeta 不注册 `jibian:jibian_erjiguan`，抽到它也只是个空 ref。 */
  jibian_erjiguan: () => {},

  /** ？！325799？！ / 倒转区 — 任务卡, 奖励在 onRoundStart / onLayers 发. */
  jibian_325799: () => {},
  jibian_daozhuanqu: () => {},

  /** “叠层手” — 记下五回合的窗口, 翻倍在 onLayers 做. */
  jibian_diecengshou: (ctx) => { ctx.setCounter(K.layersUntil, ctx.round + 4); },

  /** 老子是冠军他是什么 — 一个奖杯 (+100% 攻击力写在道具记录里). */
  jibian_laozishiguanjun: (ctx) => { ctx.grantItem(ITEM_TROPHY, { toast: false }); },

  // ---- 第二批 ----
  /** 总攻击（史诗）— 获得虎狼丸、岳羽由加莉、埃癸斯（精锐优先）. */
  jibian_zonggongji: (ctx) => {
    for (const [elite, base] of SEES_TRIO) {
      const id = [elite, base].find((x) => ctx.chessRecord(x));
      if (id) ctx.grantChess(id, { requirePool: false });
    }
  },

  /** ？！给给？！ — 立刻一个精锐"贝洛内". */
  jibian_geigei: (ctx) => {
    const id = BELONE_ELITE.find((x) => ctx.chessRecord(x));
    if (id) ctx.grantChess(id, { requirePool: false });
  },

  /** 魔鬼鱼（稀有）— 立刻获得一个精锐克莱门莎. */
  jibian_moguiyu: (ctx) => {
    const id = CLEMENTIA_ELITE.find((x) => ctx.chessRecord(x));
    if (id) ctx.grantChess(id, { requirePool: false });
  },

  /** “老霸道了” — 补上文案承诺的「获得一个精锐玛恩纳」（群体伤害 +325% 在 hit 钩子里）. */
  jibian_laobadao: (ctx) => {
    const id = MLYNAR_ELITE.find((x) => ctx.chessRecord(x));
    if (id) ctx.grantChess(id, { requirePool: false });
  },

  /** 迅捷 / 精准 / 灵巧 / 坚守 — 盟约 +80 层（"无需激活盟约" = 不传 requireActive）. */
  jibian_xunjie: (ctx) => ctx.addLayers('swiftShip', 80, { reason: P + 'xunjie' }),
  jibian_jingzhun: (ctx) => ctx.addLayers('preciShip', 80, { reason: P + 'jingzhun' }),
  jibian_lingqiao: (ctx) => ctx.addLayers('skillfulShip', 80, { reason: P + 'lingqiao' }),
  jibian_jianshou: (ctx) => ctx.addLayers('steadShip', 80, { reason: P + 'jianshou' }),

  /** 高级资深干员 / 资深干员 — 预约："下一次刷新"那次商店槽位全变成随机六/五阶. */
  jibian_gaojizishen: (ctx) => ctx.setCounter(K.specialTier, 6),
  jibian_zishen: (ctx) => ctx.setCounter(K.specialTier, 5),

  /** 骑士竞技 — 「获得一个精锐耀骑士临光」(+400% 那条在 hit 钩子里，见 ④). */
  jibian_qishijingji: (ctx) => {
    const id = NEARL_ELITE.find((x) => ctx.chessRecord(x));
    if (id) ctx.grantChess(id, { requirePool: false });
  },

  /** 纯粹的强大 — 立刻获得特殊的精锐斯卡蒂（记录里已 ×2）. */
  jibian_chuncuideqiangda: (ctx) => {
    if (ctx.chessRecord('chess_zj_pure_b')) ctx.grantChess('chess_zj_pure_b', { requirePool: false });
  },

  /** 投资未来 — 种一个「下个惊变阶段只出史诗/传说」的标记；`spDraft._dealJibianFor` 生成牌时消费（`jibianOnlyHighRarity`）. */
  jibian_touziweilai: (ctx) => ctx.setCounter(K.touziPending, 1),

  /** 集中一点（稀有，层数厨）：记下窗口末回合；真正的改投在 `player/economy.js` 的 addLayers（`jizhongyidianTarget`）. */
  jibian_jizhongyidian: (ctx) => ctx.setCounter(K.jizhongyidian, ctx.round + 3),

  /** “维多利亚的秘密” — 抽到时先给本回合的 1 次特殊刷新（执行走客户端按钮 → onRefresh）. */
  jibian_weiduoliyademimi: (ctx) => ctx.setCounter(K.vicCharge, 1),

  /** 加入大群 / 影分身 / 紧急调派 / 炎国游记 — 常驻钩子；必须在这里登记，registerMeta 按 ON_PICK 的键注册. */
  jibian_jiarudaqun: () => {},
  jibian_yingfenshen: () => {},
  jibian_jinjidiaopai: () => {},

  /** 炎国游记（owner 2026-10-18）：立刻一个无视商店等级的【炎】干员，之后每两回合再给一个. */
  jibian_yanguoyouji: (ctx) => { grantYanOperator(ctx); },
  // 实现在 match/effectsMeta.js 的 investRepeat（"获得时 ×2"的唯一乘法点）；2026-12-19 起它除了
  // investShip 盟约也读这张卡本身的 effect ref，否则「抽到投资人不生效」。
  jibian_touziren: () => {},

  // ---- 第三批 ----
  /** 高卢银行支票 — 抽到只把概率归到初始值、金额清 0；第一次掷出在拿到后的第一个整备阶段. */
  jibian_gaoluzhipiao: (ctx) => { chequeStore(ctx, CHEQUE_START); ctx.setCounter(K.chequeValue, 0); },

  /** 金酒之杯 — 结算在 HOOKS.onPrepEnd，但必须在这里登记 key. */
  jibian_jinjiuzhibei: () => {},

  /** 极速送达！ — 抽到一个企鹅物流包裹（EQUIP，装备即消耗）. */
  jibian_jisusongda_normal: (ctx) => { ctx.grantItem(JISUSONGDA_ITEM + 'normal', { toast: false }); },
  jibian_jisusongda_rare: (ctx) => { ctx.grantItem(JISUSONGDA_ITEM + 'rare', { toast: false }); },
  jibian_jisusongda_epic: (ctx) => { ctx.grantItem(JISUSONGDA_ITEM + 'epic', { toast: false }); },

  // 只在 HOOKS 里写条目的卡也必须在这里登记 key，否则 registerMeta 不会注册（静默失效）。
  jibian_shiguangzhimo: () => {},
  jibian_111fuhuoma: () => {},
  jibian_zhuiji: () => {},
  jibian_cengshudaluan: () => {},
  jibian_siwanghuigui: () => {},
  jibian_xuedingedemao: () => {},

  /**
   * 赤霄剑法（传说）：战斗侧在 install()（hit 改写 + 剑气波上限）；发放 = 一张**永久记录**的精锐赤刃明霄陈
   * （`chess_chen3_a` + golden，买不到但可被内容发放）。不能凭记忆写炸惊槽位 id（参考包曾误发成圣聆初雪）。
   */
  jibian_chixiaojianfa: (ctx) => {
    ctx.grantChess('chess_chen3_a', { golden: true, requirePool: false });
  },

  /** 恶魔契约 (传说)：打开 lp 抵扣（economy.spend / canAfford 读这个计数器）. */
  jibian_emoxieyue: (ctx) => ctx.setCounter(K.devPay, 1),

  /** 「神秘」商店 (史诗)：立刻一次特殊刷新，此后每 3 回合一次；商店改写在 HOOKS.onRefresh. */
  jibian_shenmishangdian: (ctx) => {
    ctx.setCounter(K.mysCharge, Math.max(1, ctx.counter(K.mysCharge) || 0));
    if (!(ctx.counter(K.mysNext) > 0)) ctx.setCounter(K.mysNext, (Number(ctx.round) || 1) + 3);
  },

  /** 人事部文件夹（史诗）：可部署人数 +2（deployCap 是三项相加，所以与文档叠加成立）. */
  jibian_renshibuwenjianjia: (ctx) => { ctx.addDeployCap(2); },
};

/** 炎国游记的实际发放（ON_PICK 立刻用一次，之后每 2 回合再调）。 */
function grantYanOperator(ctx) {
  const id = typeof ctx.rollChess === 'function' ? ctx.rollChess({ bond: 'yanShip', maxTier: 6 }) : null;
  if (!id) return false;
  ctx.grantChess(id, { requirePool: false });
  ctx.setCounter(K.yanguoLast, Number(ctx.round) || 1);
  if (typeof ctx.toast === 'function') ctx.toast('【炎国游记】获得一名【炎】盟约干员', 'reward');
  return true;
}

/** 除「抽到时」以外的 prep 钩子, 按 effectId. */
const HOOKS = {
  /** 炎国游记 — 拿到卡之后的每 2 回合补发一个【炎】干员（回合号记在 K.yanguoLast）。 */
  jibian_yanguoyouji: {
    onRoundStart(ctx) {
      const last = Number(ctx.counter(K.yanguoLast)) || 0;
      if (!(last > 0)) return;
      if ((Number(ctx.round) || 1) - last < 2) return;
      grantYanOperator(ctx);
    },
  },

  /** 「神秘」商店 — 每 3 回合充能一次；onRefresh 把这次商店换成"无视商店等级、价格 1~6 随机". */
  jibian_shenmishangdian: {
    onRoundStart(ctx) {
      const r = Number(ctx.round) || 1;
      const next = ctx.counter(K.mysNext);
      if (!(next > 0)) { ctx.setCounter(K.mysNext, r + 3); return; }
      if (r >= next) {
        ctx.setCounter(K.mysCharge, Math.max(1, (ctx.counter(K.mysCharge) || 0) + 1));
        ctx.setCounter(K.mysNext, r + 3);
      }
    },
    onRefresh(ctx) {
      const pend = ctx.counter(K.mysPending);
      if (pend !== 1) return;
      ctx.setCounter(K.mysPending, 0);
      for (const [i, s] of (ctx.shopSlots() || []).entries()) {
        if (!s || s.kind !== 'chess') continue;
        // ★ 无视当前商店等级必须用 rollChessAnyTier（它先在可用阶层里**均匀**选一个再抽）；
        //   出老千：只出 5/6 阶干员，价格固定 1。
        const cheat = cheatOn(ctx);
        const id = cheat
          ? ((typeof ctx.rollChess === 'function' ? ctx.rollChess({ minTier: 5, maxTier: 6 }) : null)
             || (typeof ctx.rollChessAnyTier === 'function' ? ctx.rollChessAnyTier({ maxTier: 6 }) : ctx.rollChess({ maxTier: 6 })))
          : (typeof ctx.rollChessAnyTier === 'function' ? ctx.rollChessAnyTier({ maxTier: 6 }) : ctx.rollChess({ maxTier: 6 }));
        if (id) ctx.setShopSlot(i, { kind: 'chess', id, price: cheat ? 1 : 1 + ctx.rng.int(6) });
      }
      ctx.toast(cheatOn(ctx) ? '“神秘”商店：只出5/6阶，价格1' : '“神秘”商店：本次刷新无视等级，价格随机', 'info');
    },
  },

  /**
   * ？* /）层数/¥）dgxu — 每回合开始时把本模式全部盟约的层数值随机重排（总和不变；未激活的也进池）。
   * 池子只含**可叠加**盟约（noStack === false，层数对不可叠加的 4 个没有任何效果）且排除本局禁用（inactiveBondIds）。
   * ★ ctx.rng 本身就是 rng（可调用且有 .int 等方法），**不是**返回 rng 的函数 —— 写成 ctx.rng().int 会把整张卡静默搞没。
   */
  jibian_cengshudaluan: {
    onRoundStart(ctx, ev) {
      const r = Number(ev && ev.round) || 1;
      if (ctx.counter(K.cengFirst) === r) return;     // 抽到这张卡的当回合不洗
      ctx.setCounter(K.cengFirst, 0);
      let allowed = null;
      try {
        const mode = ctx.gd && ctx.gd.mode && typeof ctx.gd.mode === 'object' ? ctx.gd.mode : null;
        if (mode && Array.isArray(mode.activeBondIds)) allowed = new Set(mode.activeBondIds);
      } catch { /* 无 mode 信息时退回全部 */ }
      const ids = bondIds(ctx).filter((id) => (!allowed || allowed.has(id)) && !ctx.bondNoStack(id));
      if (ids.length < 2) return;
      const vals = ids.map((id) => Number(ctx.layers(id)) || 0);
      const rng = ctx.rng;
      for (let i = vals.length - 1; i > 0; i--) { const k = rng.int(i + 1); const t = vals[i]; vals[i] = vals[k]; vals[k] = t; }
      for (let i = 0; i < ids.length; i++) ctx.setLayers(ids[i], vals[i], { reason: P + 'cengshudaluan' });
      ctx.toast('层数被打乱了……', 'info');
    },
  },

  /**
   * 追忆 (传说) —「你和你的队伍在第十三回合结束时不进入第十四回合，变为进入第十回合整备阶段，之后该惊变失效」。
   * 一次性但**不销毁**：卡保留在惊变列表里，只是失效、不能再触发第二次。
   *
   * 事件：`onRoundWouldStart(ctx, ev)`，`ev = { round }` **可变**；派发点 = `match/match/phases.js` 的
   * `startRound(r)` 第一行（早于 `this.round = r` / `phase = ROUND_START` / `ps.startRound(r)` / 抽敌方惊变 / 出怪），
   * 派发对象 = 存活玩家每人一次。engine-core 侧对改写值做了钳位（只接受 `Number.isInteger(ev.round) && > 0`），
   * 无 handler 时 `startRound` 逐字节不变 —— 所以「卡不在手上」的局零影响。
   * 本卡把 14 改成 10，写进 `jibianConsumed` 保证一局只发生一次（第二次到 13 时卡已消耗）。
   * ★ 业主 2026-11-03「炸惊追忆重复触发」：这两处原来是 `ctx.jibianConsumed?.()` / `ctx.markJibianConsumed?.()`，
   *   而 match 的 ctx 当时**根本没有**这两个方法 —— 可选调用把「缺失」静默吞成 undefined，守卫恒假、记账恒空，
   *   于是每一圈打到 14 都被改回 10（10↔14 死循环）。现在改成硬调用：契约缺失就在 dispatch 里报错（这张卡
   *   什么也不做），不再静默循环。真实 ctx 侧由 effectsMeta.makeCtx → PlayerState.jibianConsumed 提供。
   * ★ 业主 2026-11-03 同日「多人多个追忆还是按照数量触发的」→ 当天再次确认为**正确口径**：「就是按卡数量」。
   *   `ctx.jibianConsumed()` 只读**持卡人自己**的记账，所以一张卡回退一次：四人房四人各持一张「追忆」就依次
   *   回退四次（第一圈 A 触发、第二圈 B 触发……），每张卡用完即失效。禁止把它并成队友 / 全场的集合
   *   （那样会变成「一局只回退一次」，是错的）。
   */
  jibian_zhuiji: {
    onRoundWouldStart(ctx, ev) {
      if (!ev || Number(ev.round) !== 14) return;      // 卡面写的"第十三回合结束"= 即将进入第 14 回合
      if (ctx.jibianConsumed().has('jibian_zhuiji')) return;
      // 先记账、再改写：记账失败就干脆不改写（宁可这张卡没生效，也不能 10→14→10 死循环）
      ctx.markJibianConsumed('jibian_zhuiji');
      ev.round = 10;                                    // 改为进入第 10 回合整备阶段
      ctx.toast('追忆：回到第 10 回合', 'info');
    },
  },

  /** 恶魔契约 — 每回合战斗阶段开始时 +3 目标生命。 */
  jibian_emoxieyue: {
    onBattleResult(ctx) {
      ctx.setCounter(K.devPay, 1);                 // 兜底：跨回合/重连后仍然生效
      ctx.addLp?.(3);
      ctx.toast('恶魔契约：目标生命 +3', 'info');
    },
  },

  /** 111真复活吗哥 — 获得地灵时把她的卫戍效果再追加一次（等价于翻倍，只作用于地灵本人）。 */
  jibian_111fuhuoma: {
    onGain(ctx, ev) {
      if (!ev || ev.kind !== 'chess' || !ev.piece) return;
      const p = ev.piece;
      const rec = ctx.chessRecord?.(p.id || p.baseId) || null;
      const cid = p.charId || rec?.charId || null;
      if (cid !== 'char_183_skgoat') return;              // 只有地灵
      const gs = ctx.garrisonsOf ? (ctx.garrisonsOf(p.uid) || []) : [];
      const n = gs.reduce((a, g) => a + (Number(g && g.bb && g.bb.count) || 0), 0);
      if (!(n > 0)) return;
      for (const b of (ctx.pieceBonds?.(p.uid) || rec?.bonds || ['miraShip', 'visiShip'])) {
        ctx.addLayers(b, n, { requireActive: false });    // 她的卫戍是「无需激活盟约」
      }
      ctx.toast('某个干员的特质改变了……', 'info');
    },
  },

  /**
   * 时光之末（稀有）— 非 boss 战里目标生命降为 0 时不淘汰（+1 目标生命），触发即消耗。
   *
   * 事件：`onWouldEliminate(ctx, ev)`，`ev = { kind: 'normal'|'boss'|'hidden', saved: false }` **可变**；
   * 派发点 = `match/match/settle.js` 的 `eliminateBroken()`（LP ≤ 0 判定内、`ps.eliminate()` 之前），每个候选玩家一次；
   * `kind` 由本轮决定（`isHiddenRound` → hidden、`isBossRound` → boss，否则 normal）。
   * 契约：**只置 `ev.saved`** —— 调用方负责 `continue` 并把 `ps.lp` 设成 1，所以这里**不要** `addLp`（否则 +1/+1）。
   * 无 handler 时 `saved` 保持 false，淘汰路径与原来完全一致。触发即消耗（removeEffect）。
   */
  jibian_shiguangzhimo: {
    onWouldEliminate(ctx, ev) {
      if (ev && (ev.kind === 'boss' || ev.kind === 'hidden')) return;   // 卡面写的是"非boss战"
      ev.saved = true;                                                  // 不淘汰；LP 由 settle 设成 1
      const self = ctx.effects().find((e) => e.key === P + 'jibian_shiguangzhimo');
      if (self) ctx.removeEffect(self.id);
    },
  },

  /** 这杯我请: 每回合首个购买的干员和装备售价为 0（onPrice 只是问价，只有 onBuy 才置位）. */
  jibian_zhebeiwuqing: {
    onRoundStart(ctx) { ctx.setCounter(K.freeChess, 0); ctx.setCounter(K.freeItem, 0); },
    onPrice(ctx, ev) {
      const slot = ev && ev.slot;
      if (!slot || slot.sold) return;
      const item = slot.kind === 'item';
      if (ctx.counter(item ? K.freeItem : K.freeChess) === 0) ctx.setPrice(0);
    },
    onBuy(ctx, ev) {
      const item = ev && ev.kind === 'item';
      ctx.setCounter(item ? K.freeItem : K.freeChess, 1);
    },
  },

  /** 板藤: 卖价 4 起、每回合 +4；套现走商店栏的「出售板藤」键位. */
  jibian_banteng: {
    onRoundStart(ctx) {
      ctx.setCounter(K.banteng, (ctx.counter(K.banteng) || BANTENG_START) + BANTENG_STEP);
    },
  },

  /** 超前消费: x+1 ~ x+3 三个回合的**资金收入**固定为 0（基础收入与利息一起没了；ev.pending 故意不动）. */
  jibian_chaoqianxiaofei: {
    onIncome(ctx, ev) {
      if (!ev) return;
      const r = Number.isFinite(ev.round) ? ev.round : ctx.round;
      const from = ctx.counter(K.debtFrom);
      const to = ctx.counter(K.debtTo);
      if (to <= 0 || r < from || r > to) return;
      ev.income = 0;
    },
  },

  /** ？！325799？！: 活过 7 回合 (第 8 回合开始) → 随机一个已激活盟约 +325 层, 然后这张卡消失. */
  jibian_325799: {
    onRoundStart(ctx, ev) {
      const r = ev && Number.isFinite(ev.round) ? ev.round : ctx.round;
      if (r < 8) return;
      const b = pick1(ctx, Object.keys(ctx.bonds()).filter((id) => ctx.bondActive(id)));
      if (!b) return;                                  // 还没有已激活盟约: 留到下回合再结算
      ctx.addLayers(b, 325, { requireActive: true, reason: P + '325799' });
      const self = ctx.effects().find((e) => e.key === P + 'jibian_325799');
      if (self) ctx.removeEffect(self.id);
      ctx.toast(`325799：${b} 层数 +325`, 'info');
    },
  },

  /** 倒转区: 任一盟约到达 999 层 → 20 资金, 然后这张卡消失. */
  jibian_daozhuanqu: {
    onLayers(ctx) { questDaozhuanqu(ctx); },
    onRoundStart(ctx) { questDaozhuanqu(ctx); },
  },

  /**
   * “叠层手”: 五回合内, 通过特质提高的层数再补一份。
   * ★ 卫戍特质加层时 reason 是 **`'garrison'`（无冒号）**；参考包曾只查 `startsWith('garrison:')` 而永远不成立，
   *   所以这里两种写法都认。
   */
  jibian_diecengshou: {
    onLayers(ctx, ev) {
      const until = ctx.counter(K.layersUntil);
      if (!until || ctx.round > until) return;
      if (!ev || !ev.bondId || !(ev.to > ev.from)) return;
      if (!/^garrison(:|$)/.test(String(ev.reason || ''))) return;
      ctx.addLayers(ev.bondId, ev.to - ev.from, { reason: P + 'diecengshou' });   // 自己补的这份 reason 不同, 不会递归
    },
  },

  /** 加入大群 — 【阿戈尔】干员通过特质提升的层数 +100%；拥有浊心斯卡蒂时再翻倍（总共 ×3）。 */
  jibian_jiarudaqun: {
    onLayers(ctx, ev) {
      if (!ev || !ev.bondId || !(ev.to > ev.from)) return;
      if (ev.bondId !== 'egirShip') return;
      if (!/^garrison(:|$)/.test(String(ev.reason || ''))) return;
      const hasSkadi = ownPieces(ctx).some((p) => p && (SKADI_CORRUPTED.includes(p.id) || SKADI_CORRUPTED.includes(p.baseId)));
      ctx.addLayers(ev.bondId, (ev.to - ev.from) * (hasSkadi ? 2 : 1), { reason: P + 'jiarudaqun' });
    },
  },

  /** 高级资深干员 / 资深干员 — "下一次刷新变为特殊刷新"：消费预约，把干员槽位全换成随机六/五阶. */
  jibian_gaojizishen: {
    onRefresh(ctx) { specialRefreshTier(ctx); },
  },
  jibian_zishen: {
    onRefresh(ctx) { specialRefreshTier(ctx); },
  },

  /**
   * “维多利亚的秘密” — 每回合 1 次特殊刷新：无视商店等级、只出【维多利亚】干员，此次刷新后购买的首个干员 -1 资金。
   */
  jibian_weiduoliyademimi: {
    // 2026-12-18：原先只写 vicCharge，而 onRefresh 的门是 `vicRefresh === 1` —— 没有任何地方把它置 1，
    // 所以整张卡（每回合 1 次维多利亚特殊刷新 + 首购 -1）一次都不生效。回合开始同时上膛两枚计数器：
    // vicCharge 只用于展示，vicRefresh 才是 onRefresh 真正读的门；用掉即清零，下一回合重新上膛。
    onRoundStart(ctx) {
      ctx.setCounter(K.vicCharge, 1);
      ctx.setCounter(K.vicRefresh, 1);
    },
    onRefresh(ctx) {
      if (ctx.counter(K.vicRefresh) !== 1) return;
      ctx.setCounter(K.vicRefresh, 0);
      ctx.setCounter(K.vicDiscount, 1);
      for (const [i, s] of (ctx.shopSlots() || []).entries()) {
        if (!s || s.kind !== 'chess') continue;
        const id = ctx.rollChess({ bond: 'victoriaShip', maxTier: 6 });   // maxTier 6 = 无视商店等级
        if (id) ctx.setShopSlot(i, { kind: 'chess', id });
      }
      ctx.toast('维多利亚的秘密：本次刷新只会出现【维多利亚】干员', 'info');
    },
    onPrice(ctx, ev) {
      if (ctx.counter(K.vicDiscount) !== 1) return;
      const slot = ev && ev.slot;
      if (!slot || slot.sold || slot.kind !== 'chess') return;
      ctx.modifyPrice(-1);
    },
    onBuy(ctx, ev) { if (!ev || ev.kind !== 'item') ctx.setCounter(K.vicDiscount, 0); },
  },

  /**
   * “影分身” — 每个已部署干员，对它自己所属的每个盟约，盟约人数 +1。
   * bondCountBonus 是**覆盖式的玩家级整数**，所以每次重算前整表刷新（没有干员的盟约写 0）。
   *
   * 重建时机（**只挂 0.3.3 真实存在的 prep 钩子**）：回合开始 / 整备期结束 / 买 / 卖 / 合并 / 获得。
   * 参考实现还挂了 `onLayout`（摆位/移动后重算），但 0.3.3 的钩子表里没有它、也没有等价的「布局改变」事件
   * （`onActiveBonds` 只在**已激活盟约集合发生变化**时派发，同一块棋盘上挪位不会触发），所以删掉。
   * 影响面：数值上唯一要紧的时刻是 `onPrepEnd`（紧接战斗快照），它已经在了；丢的只是整备期界面里
   * 人数加成的即时刷新（下一次 onRoundStart / onBuy 等会纠正）。见 test/content/jibian-cards.test.js 的
   * 「影分身 onPrepEnd 重算」用例。
   */
  jibian_yingfenshen: {
    onRoundStart(ctx) { fenshenApply(ctx); },
    onPrepEnd(ctx) { fenshenApply(ctx); },
    onBuy(ctx) { fenshenApply(ctx); },
    onSold(ctx) { fenshenApply(ctx); },
    onMerge(ctx) { fenshenApply(ctx); },
    onGain(ctx) { fenshenApply(ctx); },
  },

  /** 紧急调派 — 完美作战时回合结束给一个"不超过当前商店等级、来自盟约层数最高盟约"的干员. */
  jibian_jinjidiaopai: {
    onBattleResult(ctx, ev) {
      if (!ev || ev.perfect !== true) return;
      const layersOf = (id) => Number(ctx.layers(id)) || 0;
      const active = bondIds(ctx).filter((id) => ctx.bondActive(id) && layersOf(id) > 0);
      const pool = active.length ? active : bondIds(ctx).filter((id) => layersOf(id) > 0);
      let top = null;
      let topN = 0;
      for (const id of pool) if (layersOf(id) > topN) { topN = layersOf(id); top = id; }
      if (!top) return;
      const id = ctx.rollChess({ bond: top, maxTier: Math.max(1, ctx.shopLevel() || 1) });
      if (!id) return;
      ctx.grantChess(id);
      const name = (ctx.gd.bond(top) || {}).name || top;
      ctx.toast(`紧急调派：完美作战 → ${name}（${topN} 层）的干员`, 'info');
    },
  },

  /** 高卢银行支票 — 每个整备阶段开始时掷一次；增量由上一场战斗结算. */
  jibian_gaoluzhipiao: {
    onPrepStart(ctx) { chequeSettle(ctx); },
    onBattleResult(ctx, ev) { chequeAccrue(ctx, ev); },
  },

  /** 金酒之杯 — 整备阶段结束时按当时资金结算，结果写进 ref params，供紧接的那场战斗读取。 */
  jibian_jinjiuzhibei: {
    onPrepEnd(ctx) { cupSettle(ctx); },
  },
};

/** 高级/资深干员的"下一次刷新全是 N 阶"（两份注册共用同一段实现，阶数在 K.specialTier 计数器里）。 */
function specialRefreshTier(ctx) {
  const tier = ctx.counter(K.specialTier);
  if (!(tier > 0)) return;
  ctx.setCounter(K.specialTier, 0);
  for (const [i, s] of (ctx.shopSlots() || []).entries()) {
    if (!s || s.kind !== 'chess') continue;
    const id = ctx.rollChess({ tier });
    if (id) ctx.setShopSlot(i, { kind: 'chess', id });
  }
  ctx.toast(`特殊刷新：本次商店全是 ${tier} 阶干员`, 'info');
}

/** “影分身”: 备战区的干员数 → bondCountBonus（覆盖式的玩家级整数）. */
function fenshenApply(ctx) {
  const bonus = new Map();
  for (const p of ctx.board() || []) {
    if (!p || p.kind !== 'chess') continue;
    for (const b of ctx.pieceBonds(p.uid) || []) bonus.set(b, (bonus.get(b) || 0) + 1);
  }
  for (const id of bondIds(ctx)) ctx.setBondCountBonus(id, bonus.get(id) || 0);
}

export function registerMeta(registry) {
  if (!registry || typeof registry.register !== 'function') return;
  for (const [id, onPick] of Object.entries(ON_PICK)) {
    registry.register(P + id, {
      onChoicePick(ctx, ev) {
        if (!justPicked(ctx)) return;   // the 'choice:<id>' run happened before the ref existed
        // choices.js 抽完一张卡会把 onChoicePick 再派发给该玩家的**所有** refs，所以要确认「这次抽的就是自己」。
        if (ev && ev.card) {
          const picked = ev.card.id || ev.card.effectId || null;
          if (picked && picked !== id) return;
        }
        onPick(ctx);
      },
      ...(HOOKS[id] || {}),
    });
  }
  /**
   * 极速送达！的三个包裹：注册 `item:chess_item_jibian_jisusongda_*`（装备即消耗）。
   * 引擎的消耗分支在装备这类道具前会先查 `registry.has('item:'+itemKey(id))`，没有就直接报错 —— 所以必须注册。
   */
  for (const itemId of Object.keys(JISUSONGDA_TIERS)) {
    registry.register(`item:${itemId}`, {
      onEquip(ctx, ev) { openPackageOnEquip(ctx, ev); },
    });
  }
}
