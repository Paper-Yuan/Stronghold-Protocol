// server/duelx/meta.js — 决斗模拟's meta registration: the play set's 五元组 → handlers, on ONE registry instance.
//
// The rule this file exists to keep (M1-PLAN §3 M1d / handoff/ygo-mode/PLAN-OVERLAY.md §16.1, pitfall ③「registry 单例污染」):
// `getDefaultRegistry()` is the process-wide registry every official match shares. Registering `effect:duelx.*` there would
// make a duel handler visible to official rooms. So this module NEVER touches the singleton: it only takes a registry the
// caller built (`duelRegistryFor`, server/duelx/index.js) and is therefore per match. test/duelx.test.js pins both halves:
// the duel registry holds the keys, the singleton holds none.
//
// M1d-B moved the EXECUTION out of this module. Registration is all that is left:
//   * the handler under `effect:<id>` carries the tuple (`{ duelxEffect: ef }`);
//   * `PlayerState._duelRegistered` reads it back — a tuple runs only when THIS match's registry holds its key (K5), and
//   * the interpreter that reads, checks, charges and applies a tuple lives in server/match/player/duel.js, where the deck,
//     the grave, the board and the per-card `(uid, turn|game)` ledger are.
// M1d-A's `global:duelx:hooks` channel is therefore GONE: it duplicated the triggers (an `onRoundStart` tuple ran twice — once
// from the global channel, once from startDuelRound) and could not see the piece a sale had already detached.
//
// 确定性: pure registration; no clock, no Math.random (M1-PLAN §6 四律 ①).

import { allDuelEffects } from './effects.js';

/** The prefix every registered play-set effect key carries (`effect:` + `duelx.<slug>`). */
export const DUEL_EFFECT_KEY_PREFIX = 'effect:duelx.';

/**
 * Register every 决斗模拟 effect on `reg`. The caller owns the registry: this function never reaches for
 * `getDefaultRegistry()` (nor builds one), so nothing it does can reach an official room.
 * @param {{ effect: Function, global?: Function, register: Function }} reg a MetaRegistry (server/match/effectsMeta.js)
 * @param {{ chess?: Record<string, any>, items?: Record<string, any> } | null} [duelData] the merged pool; when omitted the
 *   authoring source (server/duelx/effects.js) is used, which yields the same tuples
 * @returns {typeof reg} the same registry
 */
export function registerDuelMeta(reg, duelData = null) {
  if (!reg || typeof reg.effect !== 'function') {
    throw new TypeError('duelx meta: registerDuelMeta needs a MetaRegistry instance');
  }
  const effects = allDuelEffects(duelData && duelData.chess, duelData && duelData.items);
  for (const ef of effects) {
    // The handler carries the tuple; PlayerState reads `duelxEffect` back through the match's registry. It hooks NOTHING:
    // a meta hook here would run beside the interpreter (the duplicate M1d-B removes).
    reg.effect(ef.id, { duelxEffect: ef });
  }
  return reg;
}
