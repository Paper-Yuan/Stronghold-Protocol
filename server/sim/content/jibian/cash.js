import { activeBonds, ownedJibianIdsOf } from '../jibianBonds.js';

/** EffectRef key prefix of a 惊变 card. */
const P = 'jibian:';

/** 立刻获得 N 资金 (捐赠 / 我在马路边捡到一分钱). */
const FUNDS = { jibian_juanzeng: 15, jibian_malubian: 5 };

/** 惊变卡要用到的数据记录 (data/items.json)：奖杯 / 超大杯的道具记录由数据层提供，buff 走 attr_common_global_buff。 */
const ITEM_TROPHY = 'chess_item_jibian_trophy';
const ITEM_CUP = 'chess_item_jibian_chaodabei';
/** 板藤的卖价：起价 / 每回合涨幅 */
const BANTENG_START = 4;
const BANTENG_STEP = 4;

/** 高卢银行支票：三项初始权重（百分点，和 = 99）与固定的 +100 概率（百分点）。 */
const CHEQUE_START = Object.freeze({ up: 33, zero: 33, down: 33 });
const CHEQUE_JACKPOT = 0.1;
const CHEQUE_KILL_GAIN = 2;
const CHEQUE_LEAK_GAIN = 0.5;
const CHEQUE_SAVE_GAIN = 0.5;

/** 金酒之杯：每 5 资金 → 攻速 +7；资金 > 该阈值时每 5 资金再加 10% 攻击 / 生命。 */
const CUP_FUNDS_PER = 5;
const CUP_ASPD_PER = 7;
const CUP_BONUS_FUNDS = 50;
const CUP_ATKHP_PER = 0.1;

/** 极速送达！三档包裹 → 开启后随机的干员**阶**列表。 */
const JISUSONGDA_TIERS = Object.freeze({
  chess_item_jibian_jisusongda_normal: Object.freeze([1, 2, 3, 4]),
  chess_item_jibian_jisusongda_rare: Object.freeze([5]),
  chess_item_jibian_jisusongda_epic: Object.freeze([6]),
});
const JISUSONGDA_ITEM = 'chess_item_jibian_jisusongda_';

/** ctx.counter 的键 (玩家级、跨回合持久)。全部带 `jibian:` 前缀。 */
const K = {
  freeChess: P + 'zhebeiwuqing:chess',
  freeItem: P + 'zhebeiwuqing:item',
  debtFrom: P + 'chaoqianxiaofei:from',
  debtTo: P + 'chaoqianxiaofei:to',
  banteng: P + 'banteng:value',
  layersUntil: P + 'diecengshou:until',
  specialTier: P + 'zishen:tier',
  vicCharge: P + 'weiduoliyademimi:charge',
  vicRefresh: P + 'weiduoliyademimi:pending',
  vicDiscount: P + 'weiduoliyademimi:discount',
  seq: P + 'seq',
  chequeW10: P + 'gaoluzhipiao:w10',
  chequeW0: P + 'gaoluzhipiao:w0',
  chequeWm10: P + 'gaoluzhipiao:wm10',
  chequeValue: P + 'gaoluzhipiao:value',
  touziPending: P + 'touziweilai:pending',
  jizhongyidian: P + 'jizhongyidian:until',
  pinusNoSell: P + 'hongsongqishituan:nosell',
  yanguoLast: P + 'yanguoyouji:last',
  devPay: P + 'emoxieyue:pay',
  mysCharge: P + 'shenmishangdian:charge',
  mysNext: P + 'shenmishangdian:next',
  mysPending: P + 'shenmishangdian:pending',
  cengFirst: P + 'cengshudaluan:first',
};

/**
 * 几张卡在 **match 侧** 被读的计数器键（prep 侧写在这里、由 prep 侧自己消费，所以键名必须是单一来源）：
 *   `touziweilai`  — 「投资未来」的预约：下一个惊变阶段只出史诗/传说，`spDraft._dealJibianFor` 生成牌时消费并清零。
 *   `jizhongyidian`— 「集中一点」的窗口末回合：`player/economy.js` 的 `addLayers` 读它决定要不要把叠层改投到最高盟约。
 * 两份值就是 K 里那一对，加进这个对象只是让 match 侧 import 时不必硬编码字符串。
 */
export const JIBIAN_COUNTER_KEYS = Object.freeze({
  touziweilai: K.touziPending,
  jizhongyidian: K.jizhongyidian,
});

/**
 * 两张「可兑现」的炸惊道具：卖掉它就把计数器里的资金兑现给玩家（板藤 4 起步、每回合 +4；支票每整备阶段 ±10）。
 * 普通道具仍然不可出售（economy.js sell 门的既有行为），所以这张表就是那扇门的白名单，键是 item id、值是计数器键。
 * @type {Readonly<Record<string, string>>}
 */
export const JIBIAN_CASH_ITEMS = Object.freeze({
  chess_item_jibian_banteng: K.banteng,
  chess_item_jibian_gaoluzhipiao: K.chequeValue,
});


/** 随机取一个 (ctx.rng 是 meta 专用流, 和商店/战斗的随机互不干扰). */
const pick1 = (ctx, arr) => (arr && arr.length ? arr[Math.min(arr.length - 1, Math.floor(ctx.rng() * arr.length))] : null);

const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);

/** 高卢银行支票的三项当前权重（写不出有效的一组时退回初始 33/33/33）。 */
function chequeWeights(ctx) {
  const up = finite(ctx.counter(K.chequeW10), 0);
  const zero = finite(ctx.counter(K.chequeW0), 0);
  const down = finite(ctx.counter(K.chequeWm10), 0);
  if (!(up + zero + down > 0)) return { up: CHEQUE_START.up, zero: CHEQUE_START.zero, down: CHEQUE_START.down };
  return { up: Math.max(0, up), zero: Math.max(0, zero), down: Math.max(0, down) };
}

/** 把三项权重写回计数器。 */
function chequeStore(ctx, w) {
  ctx.setCounter(K.chequeW10, w.up);
  ctx.setCounter(K.chequeW0, w.zero);
  ctx.setCounter(K.chequeWm10, w.down);
}

/**
 * 掷出本次提现的状态：先看固定的 0.1% (+100)，再在 +10 / 0 / -10 三项里按各自权重归一化抽。
 * 四项初始权重 33/33/33/0.1 之和是 99.1，归一化让「+100 恰为 0.1%」与「三项之和不被 0.9 的余量带偏」同时成立。
 */
function chequeRoll(ctx, w) {
  const r = ctx.rng() * 100;
  if (r < CHEQUE_JACKPOT) return 100;
  const total = w.up + w.zero + w.down;
  if (!(total > 0)) return 0;
  let x = ((r - CHEQUE_JACKPOT) / (100 - CHEQUE_JACKPOT)) * total;
  if (x < w.up) return 10;
  x -= w.up;
  if (x < w.zero) return 0;
  return -10;
}

/**
 * 给 `key` 加 Δ，并从**另外两项**按当前比例扣掉同样多 —— 保证三项之和不变；某项扣到 0 就停止。
 * 口径：**每个事件各扣一次**（5 次击杀 = 连着做 5 次 Δ=2）。
 */
function chequeAdd(w, key, delta) {
  const out = { up: w.up, zero: w.zero, down: w.down };
  if (!(delta > 0)) return out;
  out[key] = Math.max(0, out[key] + delta);
  const others = key === 'up' ? ['zero', 'down'] : key === 'zero' ? ['up', 'down'] : ['up', 'zero'];
  let left = delta;
  for (let pass = 0; pass < 4 && left > 1e-9; pass++) {
    const avail = others.reduce((s, k) => s + Math.max(0, out[k]), 0);
    if (!(avail > 1e-9)) break;
    let taken = 0;
    for (const k of others) {
      if (!(out[k] > 0)) continue;
      const take = Math.min(out[k], left * (out[k] / avail));
      if (!(take > 0)) continue;
      out[k] -= take;
      taken += take;
    }
    if (!(taken > 0)) break;
    left -= taken;
  }
  for (const k of ['up', 'zero', 'down']) if (out[k] < 1e-9) out[k] = 0;
  return out;
}

/** 出老千（jibian_cheat 羁绊）是否已激活 —— 卡面改写的总开关。 */
function cheatOn(ctx) {
  try {
    const ps = ctx && (ctx.ps || ctx.player);
    return activeBonds(ownedJibianIdsOf(ps)).some((a) => a.def.id === 'cheat');
  } catch { return false; }
}

/**
 * 高卢银行支票：**每个整备阶段开始时**掷一次，把这一掷的增减量**累加**到当前提现金额上（基础 0，扣不到负数）。
 * 权重掷完立刻归回初始 —— 战斗里攒的加成本次结算用掉，只影响下一次。
 */
function chequeSettle(ctx) {
  const w = chequeWeights(ctx);
  // ★ 出老千：+10 的概率变成 99.9%，保留 0.1% 的 +100
  const roll = cheatOn(ctx) ? (ctx.rng() < 0.999 ? 10 : 100) : chequeRoll(ctx, w);
  const prev = Math.max(0, finite(ctx.counter(K.chequeValue), 0));
  ctx.setCounter(K.chequeValue, Math.max(0, prev + roll));
  chequeStore(ctx, CHEQUE_START);
}

/** 高卢银行支票的进度：这一场战斗的击杀 / 漏怪 / 被队友兜住分别把对应结果的概率往上推。 */
function chequeAccrue(ctx, ev) {
  const r = ev && ev.result ? ev.result : null;
  if (!r) return;
  let w = chequeWeights(ctx);
  const kills = Math.max(0, Math.trunc(finite(r.killed, 0)));
  for (let i = 0; i < kills; i++) w = chequeAdd(w, 'up', CHEQUE_KILL_GAIN);
  const leaked = (Array.isArray(r.leaked) ? r.leaked : []).filter((l) => l && l.counted !== false);
  for (let i = 0; i < leaked.length; i++) w = chequeAdd(w, 'down', CHEQUE_LEAK_GAIN);
  const saved = chequeSavedByMates(ctx, ev, leaked);
  for (let i = 0; i < saved; i++) w = chequeAdd(w, 'zero', CHEQUE_SAVE_GAIN);
  chequeStore(ctx, w);
}

/**
 * 「被队友兜住一只怪」——只有联防（unite）里才有这件事：自己**能重新进场**的漏怪数，减去联防打完后仍然活着
 * （perPlayer.leaked 里 sourcePlayerId 是自己）和没来得及进场（unspawned）的那些，剩下的就是队友替你拦下的。
 */
function chequeSavedByMates(ctx, ev, leaked) {
  const unite = ev && ev.unite;
  if (!unite || typeof unite !== 'object') return 0;
  const pid = ctx.playerId;
  const fielded = leaked.filter((l) => ctx.gd.enemy(l.enemyKey)).length;
  if (!(fielded > 0)) return 0;
  let survived = 0;
  for (const pp of Object.values(unite.perPlayer || {})) {
    for (const l of (pp && pp.leaked) || []) if (l && l.counted !== false && l.sourcePlayerId === pid) survived++;
  }
  for (const u of unite.unspawned || []) if (u && u.sourcePlayerId === pid) survived++;
  return Math.max(0, fielded - survived);
}

/**
 * 金酒之杯：**整备阶段结束时**结算一次，把结果写进这张卡自己的 ref `params`（battleInput 会把 params 带进战斗）。
 * 反复结算：每个整备阶段结束时都重算一次，覆盖上一次的数值。
 */
function cupSettle(ctx) {
  const refs = ctx.effects().filter((e) => e.key === P + 'jibian_jinjiuzhibei');
  if (!refs.length) return;
  const funds = Math.max(0, Math.trunc(finite(ctx.funds(), 0)));
  const n = Math.floor(funds / CUP_FUNDS_PER);
  const aspd = CUP_ASPD_PER * n;
  const pct = funds > CUP_BONUS_FUNDS ? CUP_ATKHP_PER * n : 0;
  for (const ref of refs) ctx.addEffect({ id: ref.id, params: { funds, n, aspd, atkPct: pct, hpPct: pct } });
  if (n > 0) ctx.toast(`金酒之杯：${funds} 资金 → 全体攻速 +${aspd}${pct > 0 ? `，攻击力与生命 +${Math.round(pct * 100)}%` : ''}`, 'info');
}

/**
 * 极速送达！的随机干员：**纯按阶随机**（不受商店等级 / 池子余量 / 拥有情况限制）。
 * 取 `gd.visibleChess`（已排除精锐、隐藏变体与自选），先抽阶，该阶空了就往低阶退。
 */
function openPackage(ctx, tiers) {
  const list = (ctx.gd && Array.isArray(ctx.gd.visibleChess) ? ctx.gd.visibleChess : [])
    .filter((id) => {
      const c = ctx.gd.chess(id);
      return !!(c && Number.isInteger(c.tier) && !c.isGolden && !c.isDiy && !c.isHidden);
    });
  if (!list.length) return null;
  const byTier = new Map();
  for (const id of list) {
    const t = ctx.gd.tierOf(id);
    if (!byTier.has(t)) byTier.set(t, []);
    byTier.get(t).push(id);
  }
  const wanted = pick1(ctx, tiers);
  const chain = [];
  if (wanted != null) chain.push(wanted);
  for (const t of [...new Set(Array.isArray(tiers) ? tiers : [])].sort((a, b) => b - a)) if (t !== wanted) chain.push(t);
  for (const t of chain) {
    const pool = byTier.get(t);
    if (!pool || !pool.length) continue;
    const id = pick1(ctx, pool);
    if (id) return ctx.grantChess(id, { requirePool: false });
  }
  return null;
}

/**
 * `item:chess_item_jibian_jisusongda_*` 的 onEquip（装备即消耗）：先销毁包裹，再按阶发人。
 * 记录是 `kind = consume_on_equip` 时引擎自己摘掉包裹（ev.consumed === true），那条路这里不再销毁。
 */
function openPackageOnEquip(ctx, ev) {
  const item = (ev && ev.item) || (ctx.source && ctx.source.piece) || null;
  const tiers = (item && JISUSONGDA_TIERS[item.id]) || null;
  if (!item || !tiers) return;
  if (ev && ev.consumed !== true) ctx.destroyPiece(item.uid);
  const got = openPackage(ctx, tiers);
  if (!got) ctx.toast('极速送达！：包裹里没有可获得的干员', 'warn');
}

export { K, P, FUNDS, ITEM_CUP, BANTENG_START, pick1, ITEM_TROPHY, chequeStore, CHEQUE_START, JISUSONGDA_ITEM, cheatOn, BANTENG_STEP, chequeSettle, chequeAccrue, cupSettle, JISUSONGDA_TIERS, openPackageOnEquip };
