// server/duelx/index.js — 决斗模拟's merged data pool (data/duelx/), loaded on demand.
//
// Modular by contract: importing this module has no side effects (no file is read, no singleton is built, nothing in
// server/data.js is touched). A caller that wants a pool match does exactly one thing at match creation:
//
//     const data = dataForRoom(room, this.dataFor(room));       // server/lobby.js startMatch, one line
//
// `isDuelRoom` is true only for the duel rooms M1 registers (`difficulty: 'DUEL'` / `modeId: 'mode_{single,multi}_duel'`,
// set by server/lobby.js `create`), and false for every official room — so the line above is a no-op for them, which is
// what keeps the official data byte-identical and golden unmoved. The pool is read by duel rooms only: `loadDuelx()`
// merges it over getData() when such a match is created, and the browser reads the same two of its files for the deck
// top (ui/duelx/deckCards.js).
//
// The pool is data/duelx/ (tools/build-duelx.mjs; docs/DATA.md "决斗模拟合并池"), a 11-file subset, not a complete data
// directory: loadDuelx() composes it over the process-wide official data (getData()), so the keys the pool does not own
// (bands, choices, …) are the official ones and GameData falls back exactly as for any other match. Its
// config.json carries the mode's own two rows (mode_single_duel / mode_multi_duel — server/duelx/merge.js
// duelModeRecords), which is why the lobby's version lookups — they read official version directories — never see them.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepFreeze, getData, loadData } from '../data.js';
import { DUELX_ROOM_MODE, isDuelRoom } from '../../shared/duelxMode.js';
import { DUELX_FILES } from './merge.js';
import { createRegistry } from '../match/effectsMeta.js';
import { registerDuelMeta } from './meta.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The pool directory (inside data/, a subdirectory, so server/data.js loadData never reads it). */
export const DUELX_DIR = path.join(ROOT, 'data', 'duelx');

// The room mode that plays the pool, and the predicate itself: both live in shared/duelxMode.js so the client gate and
// this one cannot drift (the client cannot import server/). M1 registers the mode (lobby entry + the two config.modes
// rows inside the pool + this header), and a room becomes a duel room when the lobby stamps `mode` to
// DUELX_ROOM_MODE, `duelx: true`, or the M1 shape (`difficulty: 'DUEL'` / `modeId: 'mode_{single,multi}_duel'`).
// Re-exported under their old names — every call site (`dataForRoom` below, test/duelx.test.js) keeps working unchanged.
export { DUELX_ROOM_MODE, isDuelRoom };

/** Where the merged pool lives. @returns {string} */
export function duelxDataPath() {
  return DUELX_DIR;
}

// (isDuelRoom's body lives in shared/duelxMode.js — see the re-export above.)

/** @type {Readonly<Record<string, any>> | null} */
let cached = null;

/**
 * The pool's data object: the official data with its DUEL tables replaced by the merged ones, deep-frozen and cached.
 * Never replaces or mutates the official singleton (getData()).
 * @returns {Readonly<Record<string, any>>}
 */
export function loadDuelx() {
  if (cached) return cached;
  const pool = loadData(DUELX_DIR, { expected: DUELX_FILES });
  const missing = DUELX_FILES.filter((name) => !Object.hasOwn(pool, name));
  if (missing.length) {
    throw new Error(`duelx: ${DUELX_DIR} is missing ${missing.map((n) => `${n}.json`).join(', ')} — run: node tools/build-duelx.mjs`);
  }
  const base = getData();
  cached = deepFreeze({
    ...base,
    ...Object.fromEntries(DUELX_FILES.map((name) => [name, pool[name]])),
  });
  return cached;
}

/** Drop the cache so the next loadDuelx() reloads (tests / a rebuilt pool). */
export function resetDuelx() {
  cached = null;
}

/**
 * The data a room's match should be created with — the single expression a match-creation hook needs.
 * @param {{ mode?: unknown, duelx?: unknown } | null | undefined} room
 * @param {Readonly<Record<string, any>>} official the data the caller would use without the pool
 * @returns {Readonly<Record<string, any>>}
 */
export function dataForRoom(room, official) {
  return isDuelRoom(room) ? loadDuelx() : official;
}

/**
 * The meta registry a room's match should run with — `null` for every official room, so the lobby adds no key to its opts
 * and the official match keeps `getDefaultRegistry()` (M1-PLAN §3 M1d, pitfall ③「registry 单例污染」).
 *
 * A duel room gets a FRESH `createRegistry()` per call (built-ins + content, exactly what the singleton would hold) with
 * `registerDuelMeta` layered on top. Never `getDefaultRegistry()` itself: registering there would leak `effect:duelx.*`
 * into every official room of the process, and the registry would then be shared state between matches — the limit
 * bookkeeping in server/duelx/meta.js is per registry, i.e. per match, on purpose.
 * @param {{ mode?: unknown, duelx?: unknown, difficulty?: unknown, modeId?: unknown } | null | undefined} room
 * @returns {import('../match/effectsMeta.js').MetaRegistry | null}
 */
export function duelRegistryFor(room) {
  if (!isDuelRoom(room)) return null;
  const reg = createRegistry();
  registerDuelMeta(reg, loadDuelx());
  return reg;
}
