// server/match/match/common.js — constants and small helpers shared by the Match method modules
// (server/match/match/*.js); server/match/Match.js re-exports FLOW_TICKER_PRIORITY, DELAYS and BAND_TURN_SECONDS.

import { layerGainRoom } from '../../../shared/constants.js';
import { JIBIAN_COUNTER_KEYS, jizhongyidianTarget } from '../../sim/content/jibian.js';

/**
 * Ticker priority of the remake's match-flow notices (隐秘核心已解锁, 联防阶段, a player out or gone): the official lines
 * (research 06 §9.2) go BOSS_HIT 30 > CHAR_DAMAGE 20 > SHOP_LEVEL 11 > GOLDEN_CHAR 2 > CHAR_GIFT 1; ours sit under the
 * leader-damage lines [ASSUMED].
 */
export const FLOW_TICKER_PRIORITY = 25;
/** Boss clock period (overtime drain, end checks, silence watchdog) in real ms. */
export const BOSS_CLOCK_MS = 250;
export const OK = Object.freeze({ ok: true });
export const fail = (error, detail) => (detail ? { error, detail } : { error });

/** Fixed presentation delays (real ms, × timerScale). */
export const DELAYS = Object.freeze({
  ROUND_START: 2000,
  COMBAT_END: 1500,
  SETTLE: 3000,
  BOT_ACTION: 900,
  BOT_STAGGER: 350,
  PUBLIC_THROTTLE: 100,
});

/**
 * Seconds of one turn of the co-op strategy draft (user playtest #4 item 4: the old 12 s per turn — research 06 §724,
 * itself [ASSUMED] — inside the 50 s step was far too little and counted apart from the header's 50 s). [ASSUMED]: the
 * official data only gives the whole BAND_CHECK step (autoChessData.enterStepList: 50 s, hint 15 s); the turn clock is
 * the remake's (50 s per turn per the owner's 2026-10-10 official-play report). It is also the step's only countdown (m.public.deadline = draft.turnDeadline). × timerScale.
 */
export const BAND_TURN_SECONDS = 50;

/** Replace the round's temporary balance with a detached, bounded copy of the own-field result. */
export function applyTempLayers(gd, ps, result) {
  const balance = {};
  for (const [id, amount] of Object.entries(result?.tempLayerGains ?? {})) {
    if (!gd.bond(id) || (gd.regulationLayers && gd.bond(id).noStack) || !Number.isFinite(amount) || amount < 1) continue;
    balance[id] = Math.min(10000, Math.floor(amount));
  }
  if (Object.keys(balance).length) ps.tempLayers = balance;
  else delete ps.tempLayers;
}

/**
 * 炸惊模拟 惊变「集中一点」(jibian_jizhongyidian) 的结算落层：窗口期内这一场战斗的 gains **合成一笔**投给「已激活盟约中
 * 层数最高的那个」，而不是各自回到原盟约（卡面「接下来的三个回合，你所有的叠层效果都只会给到你已激活盟约中层数最高的
 * 盟约」）。选择与窗口判定沿用整备侧同一个纯函数 `jizhongyidianTarget`（并列取盟约表里靠前的那个，不另立排序）。
 *
 * 三种「不改投」都返回**原来那个对象**，调用方的循环与派发与改前逐字节相同：
 *   * 没有这张卡 / 窗口外（`until` 不再 > `round`）：`counter` 在官方四档根本不存在；
 *   * 没有已激活盟约（`top` 为 null）；
 *   * gains 已经只有一笔且就在 `top` 上（战斗侧 `addLayers` 已经改投过的常见情形）—— 这时再重排只是空转。
 * @param {any} ps the settled player's PlayerState (its `m.round`, `counters`, `bonds`, `layers`)
 * @param {Record<string, number>|null|undefined} layerGains the battle's own ledger (`reason='battle'` gains)
 * @returns {Record<string, number>} the gains to commit
 */
export function jizhongyidianMergedGains(ps, layerGains) {
  if (!layerGains || typeof layerGains !== 'object') return layerGains;
  const keys = Object.keys(layerGains);
  if (!keys.length) return layerGains;
  const round = Number(ps && ps.m && ps.m.round) || 0;
  const until = Number(ps && ps.counters && ps.counters[JIBIAN_COUNTER_KEYS.jizhongyidian]);
  const top = jizhongyidianTarget({
    round,
    until,
    bondId: null,                      // 这里只要「最高的已激活盟约」，改不改投由下面比较 keys 决定
    ids: Object.keys((ps && ps.bonds) || {}),
    isActive: (id) => !!(ps.bonds[id] && ps.bonds[id].active),
    layersOf: (id) => (ps.layers ? ps.layers[id] : 0),
  });
  if (!top || (keys.length === 1 && keys[0] === top)) return layerGains;
  let total = 0;
  for (const k of keys) if (Number.isFinite(layerGains[k]) && layerGains[k] > 0) total += layerGains[k];
  if (!(total > 0)) return layerGains;
  return { [top]: total };
}

/**
 * Keep one battle's permanent IN_BATTLE gains on the player. The same write a normal SETTLE uses and the boss /
 * hidden finish uses: unknown bonds, non-positive counts, and a bond already at BOND_LAYER_CAP add nothing and
 * dispatch nothing. `dispatch` is Match.dispatch.
 */
export function commitBattleLayerGains(gd, ps, layerGains, dispatch) {
  for (const [bondId, n] of Object.entries(jizhongyidianMergedGains(ps, layerGains) || {})) {
    if (!gd.bond(bondId) || (gd.regulationLayers && gd.bond(bondId).noStack) || !(n > 0)) continue;
    const before = ps.layers[bondId] || 0;
    // 我方 炸惊模拟 规则1 / 超限模拟: a mode that configures its own per-bond cap (gd.bondLayerCap, 9999) bounds the
    // gain with it instead of the official 999 `layerGainRoom` enforces (null in every other mode ⇒ the old line);
    // 无尽湮灭 (gd.unlimitedLayers) takes the in-battle gains whole.
    const cap = gd.bondLayerCap;
    const add = gd.annihilation && gd.unlimitedLayers ? Math.floor(n)
      : cap ? Math.max(0, Math.min(Math.floor(n), Math.max(0, cap - before))) : layerGainRoom(before, Math.floor(n));
    if (!(add > 0)) continue;
    ps.layers[bondId] = before + add;
    dispatch(ps, 'onLayers', { bondId, from: before, to: ps.layers[bondId], reason: 'battle' });
  }
}
