// shared/duel-rules.js — 决斗模拟's draw/hand RULE NUMBERS, one copy for the server and the client.
//
// Sources: handoff/ygo-mode/gdd/deck-summon.md §2 (抽牌与手牌: the K table's K7/K8/K11/K12 + §2.4 爆牌 + §2.6 抽空) and
// handoff/ygo-mode/M1-PLAN.md §3 (M1b) / §6 (状态放哪). The M1b row names this file: "`shared/duel-rules.js`（新，K 表
// 默认值，服务端与客户端共用）".
//
// Why a shared module and not constants inside server/match/player/duel.js: the client must SHOW the same prices the
// server CHARGES (5 资金 for a 额外抽出, 1 资金 for a 洗切, 4 cards at R1) and the server cannot be imported by the browser
// (shared/duelxMode.js's header: "the client cannot import `server/`"). Two copies would drift; the rule numbers live
// here and both sides read them.
//
// Everything is a DEFAULT, not a mode record: 决斗模拟 has no per-mode tuning block yet (M1). A mode record would win
// only if a later slice wires one in — until then these numbers are the single truth for the K table's draw row.
//
// 确定性: this module is pure data + three tiny functions. No clock, no Math.random, no I/O (M1-PLAN §6 确定性四律 ①).

import { GEO } from './constants.js';

/**
 * 决斗模拟's K-table defaults for 抽牌与手牌 (GDD §2 / §5.5 / 旋钮 K7/K8/K11/K12).
 *
 * | key | value | source |
 * |---|---|---|
 * | `openingDraw` | 4 | §2.1 R1 进入整备抽 4 ("开局抽 4"), K7 |
 * | `drawPerRound` | 1 | §2.1 R2–R15 固定 1 张，不随任何等级增长（J1 取消卡组深度等级），K8 |
 * | `extraDrawCost` | 5 | §2.2 额外抽 1 张 = 5 资金，K11 |
 * | `extraDrawPerRound` | 1 | §2.2 每回合最多 1 次，K12 |
 * | `shuffleCost` | 1 | §5.5 洗切 1 资金（J1「只保留洗切花销」），K10 |
 * | `shufflePerRound` | 1 | §2.5 每回合限 1 次 [ASSUMED，旋钮 shufflePerRound] |
 * | `handLimit` | 10 | §2.4 手牌（待部署区）10 格 = GEO.HAND_SIZE / economy.benchSize |
 * | `overflowToGrave` | true | §2.4 爆牌惩罚：整备结束时 `resolveTemp` 的卡**送墓**，不回池不给资金 |
 * | `emptyDeckReshufflesGrave` | true | §2.6 牌库空、墓地非空 ⇒ 墓地全部洗回牌库再抽；两者都空 ⇒ 本回合不抽、不判负 |
 * | `tokenCap` | 3 | §3.3 同场召唤物**投影**上限（每次现扫棋盘，不做计数器）[ASSUMED，旋钮 tokenCap] |
 * | `reviveCap` | 2 | §4.4 同场苏生单位**投影**上限 [ASSUMED，旋钮 reviveCap] |
 * | `reviveHpRatio` | 0.5 | §4.4 苏生 50% HP [ASSUMED，旋钮 reviveHpRatio] |
 */
export const DUEL_RULES = Object.freeze({
  openingDraw: 4,
  drawPerRound: 1,
  extraDrawCost: 5,
  extraDrawPerRound: 1,
  shuffleCost: 1,
  shufflePerRound: 1,
  handLimit: GEO.HAND_SIZE,
  overflowToGrave: true,
  emptyDeckReshufflesGrave: true,
  tokenCap: 3,
  reviveCap: 2,
  yanTurnCap: 4,
  ammoTurnCap: 5,
  ammoCarryCap: 2,
  freezeCap: 3,
  materialCap: 4,
  materialTurnAddCap: 2,
  reviveHpRatio: 0.5,
});

export const DUEL_COUNTER_CAPS = Object.freeze({ yan: 10, ammo: 5 });

/** Canonical duel grave events. More specific legacy labels remain display details. */
export const DUEL_GRAVE_REASONS = Object.freeze({
  EFFECT: 'effect', COST: 'cost', SACRIFICE: 'sacrifice',
  SOLD: 'sold', RETIRE: 'retire', OVERFLOW: 'overflow', DETACH: 'detach',
});

/**
 * The FREE draws of a round entering 整备 (GDD §2.1 / F1): R1 draws the opening 4, every later round exactly 1. The
 * paid 额外抽 (`extraDrawCost`) is NOT part of this number — it is settled in PREP, one per round at most, and it comes
 * out of the same 牌库顶.
 *
 * Formula F1: 累计 = 4 + (R − 1) without extra draws; with them, 4 + (R − 1) + extras.
 * @param {number} round the round (1-based)
 * @returns {number} 0 for a non-positive round (nothing is drawn before R1)
 */
export function duelDrawCount(round) {
  const r = Number.isFinite(round) ? Math.trunc(round) : 0;
  if (r <= 0) return 0;
  return r === 1 ? DUEL_RULES.openingDraw : DUEL_RULES.drawPerRound;
}

/**
 * The 手牌上限 of a room: the engine's bench width when the caller knows it (a mode record may widen the bench —
 * `economy.benchSize`, 炸惊's 20), else the K table's 10. The engine's real capacity IS `ps.hand.length`, so this
 * function must not invent a second one: it reports, it does not enforce (§2.4: 爆牌 is "手牌有空位 → 进手牌；满 →
 * 临时整备区", which the engine's `stow` already does).
 * @param {number} [benchSize] the room's bench width (`gd.benchSize`)
 * @returns {number}
 */
export function handLimitOf(benchSize) {
  return Number.isInteger(benchSize) && benchSize > 0 ? benchSize : DUEL_RULES.handLimit;
}

/**
 * 通常召唤次数上限 of round `round` (GDD §3.2 / K17 / J2): one per round from R1, and nothing before
 * R1. **No 曲线上限** — J2 rejects `min(8, 1 + R)`; the only other bound is the engine's `deployCap` (8).
 *
 * One copy for both sides: `PlayerDuel.normalSummonLimit` delegates here (the server's gate) and the client reads the same
 * number when it renders the summon counter, so the two can never drift.
 * @param {number} round the round (1-based)
 * @returns {number} 0 for a non-positive round
 */
export function normalSummonLimit(round) {
  const r = Number.isFinite(round) ? Math.trunc(round) : 0;
  return r >= 1 ? 1 : 0;
}
