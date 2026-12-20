// server/duelx/merge.js — 决斗模拟's merged pool: the three built periods' tables → one data set.
//
// Pure by contract: it takes already-parsed JSON and returns plain objects — no fs, no clock, no randomness, no
// module-level state. tools/build-duelx.mjs (which reads the files) and test/duelx.test.js (which rebuilds the pool in
// memory and compares it byte for byte with data/duelx/) therefore run exactly the same rules. The口径 is
// handoff/ygo-mode/integration/M0-SPEC.md §3; the numbers it reproduces are the ones measured in
// handoff/ygo-mode/integration/02-data-merge.md.
//
//   operators   one record per charId: the first period of p3 → p2 → p1 that has it, and inside that period the higher
//               tier (then the lexicographically smallest chessId — 第二期 puts 8 charIds on two chess slots). Keyed
//               `p{n}:{charId}`. Only the season's own records enter: no elite half (`isGolden`), no 自选 (`isDiy`), no
//               炸惊 / 湮灭 copy (`chess_zj_*` / `chess_ann_*` / `chess_jibian_*`), and none of the imported series
//               (`identifier >= 900`: `chess_char_9_*`, `chess_chen3_*`). That filter is what yields 96 / 129 / 144
//               records for the three periods, 219 charIds and the canonical split 144 / 51 / 24.
//   items       period records, keyed `p{n}:{itemId}`. applyDuelContent keeps the six Arts and turns each distinct
//               non-elite equipment name into one blank equip spell. The official inputs are read-only.
//   bonds       the union of the three tables by bondId (p3 first). `members` / `visibleMembers` are recomputed from the
//               operators actually in the pool (each record's own `bonds` array) and hold pool keys, as docs/DATA.md §3
//               documents those two display indexes.
//   garrisons   reference-closed: exactly the ids the pooled operators name, resolved p3 → p2 → p1.
//   tokens      the same, except that a period's `backups.tokens` is consulted before the next period: the official build
//               parks there the tokens its tokens.json leaves out (第二期 14, 第三期 9 of the whole table).
//   config      the default data/config.json with `version` deleted — a `config.version` in the pool makes
//               Match.js:333-335 throw a RangeError and makes testReplay.js:19 read the pool as another official version —
//               plus 决斗模拟's own two `modes` records (mode_single_duel / mode_multi_duel), which the official data must
//               not carry (see duelModeRecords below).
//
// An id no period has is an error rather than a dangling reference: the pool is written only when it is closed.
//
//   content     决斗模拟's OWN content, on top of the merged tables (M1a; M1-PLAN §2 / §5): the 魔陷 roster of
//               server/duelx/spellCards.js is appended to `items` (itemType SPELL/TRAP — K3: the item channel, no new
//               `kind`, no new zone), and every pooled operator gets its own effects array.
//               applyDuelContent() is the step; DUELX_FILES includes the battle encounter tables.

import { OPERATOR_CARDS } from './operatorCards.js';
import { EQUIPMENT } from './equipment.js';
import { DUEL_DIFFICULTY, DUEL_MODE_IDS } from '../../shared/duel-constants.js';
import { spellTrapRecords } from './spellCards.js';
import { MAX_STATS } from './maxStats.js';
import { isField } from './fields.js';
import { OPERATOR_PREP_EFFECTS, effectsForChess, spellEffectsFor, validateDuelEffect } from './effects.js';

/** The three periods, in canonical preference order (第三期 wins, then 第二期, then 第一期). */
export const DUELX_PERIODS = Object.freeze(['p3', 'p2', 'p1']);

/** The files data/duelx/ carries (docs/DATA.md "决斗模拟合并池"). */
export const ENCOUNTER_FILES = Object.freeze(['bosses', 'enemies', 'factions', 'stages', 'waves']);
export const DUELX_FILES = Object.freeze([...ENCOUNTER_FILES, 'bonds', 'chess', 'config', 'garrisons', 'items', 'tokens']);

/** Play-set copies of an operator: 炸惊 (`chess_zj_*`), 湮灭 (`chess_ann_*`), 惊变 (`chess_jibian_*`). */
const PLAY_SET_COPY = /^chess_(?:ann|jibian|zj)_/;

/** The imported series' identifiers (900+: `chess_char_9_*`, `chess_chen3_*`) — not the season's own roster. */
const IMPORTED_IDENTIFIER = 900;

/** Item fields that name another item of the same period. */
const ITEM_REFS = Object.freeze(['baseId', 'goldenId', 'upgradeChessId', 'fuseWith', 'fuseResult']);

/**
 * Whether an official chess record belongs to the pool: the season's own, non-elite, non-自选 record.
 * @param {any} rec a chess record
 * @returns {boolean}
 */
export function isPooledOperator(rec) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.isGolden === true || rec.isDiy === true) return false;
  if (PLAY_SET_COPY.test(String(rec.chessId ?? ''))) return false;
  return (Number.isFinite(rec.identifier) ? rec.identifier : 0) < IMPORTED_IDENTIFIER;
}

/**
 * The pool key of an operator: its period and its charId (`p3:char_4207_branch`).
 * @param {string} period 'p1' | 'p2' | 'p3'
 * @param {string} charId
 * @returns {string}
 */
export function operatorKey(period, charId) {
  return `${period}:${charId}`;
}

/**
 * Same-period tie-break: the higher tier, then the lexicographically smallest chessId.
 * @param {any} a
 * @param {any} b
 * @returns {number}
 */
function samePeriodOrder(a, b) {
  const ta = Number.isFinite(a.tier) ? a.tier : 0;
  const tb = Number.isFinite(b.tier) ? b.tier : 0;
  if (ta !== tb) return tb - ta;
  const ia = String(a.chessId ?? '');
  const ib = String(b.chessId ?? '');
  return ia < ib ? -1 : ia > ib ? 1 : 0;
}

/**
 * The canonical operator of every charId any period has, in charId order.
 * @param {Record<string, { chess?: Record<string, any> }>} periods the parsed period tables
 * @returns {Map<string, { charId: string, period: string, record: any }>}
 */
export function canonicalOperators(periods) {
  /** @type {Map<string, Map<string, any[]>>} */
  const byPeriod = new Map();
  for (const period of DUELX_PERIODS) {
    const table = periods?.[period]?.chess;
    if (!table || typeof table !== 'object') throw new TypeError(`merge: period ${period} has no chess table`);
    /** @type {Map<string, any[]>} */
    const slots = new Map();
    for (const rec of Object.values(table)) {
      if (!isPooledOperator(rec) || typeof rec.charId !== 'string' || rec.charId.length === 0) continue;
      if (!slots.has(rec.charId)) slots.set(rec.charId, []);
      slots.get(rec.charId).push(rec);
    }
    byPeriod.set(period, slots);
  }
  const charIds = new Set();
  for (const slots of byPeriod.values()) for (const charId of slots.keys()) charIds.add(charId);
  /** @type {Map<string, { charId: string, period: string, record: any }>} */
  const out = new Map();
  for (const charId of [...charIds].sort()) {
    for (const period of DUELX_PERIODS) {
      const slots = byPeriod.get(period).get(charId);
      if (!slots || slots.length === 0) continue;
      const [record] = slots.slice().sort(samePeriodOrder);
      out.set(charId, { charId, period, record });
      break;
    }
  }
  return out;
}

/**
 * The record of `id` from the first period that has it (`own` first, then that period's `backups[backupKey]`).
 * @param {Record<string, any>} periods
 * @param {string} file 'garrisons' | 'tokens'
 * @param {string | null} backupKey the key under `backups` to consult, or null
 * @param {string} id
 * @returns {any | null}
 */
function resolveRecord(periods, file, backupKey, id) {
  for (const period of DUELX_PERIODS) {
    const own = periods[period]?.[file];
    if (own && typeof own === 'object' && Object.hasOwn(own, id)) return own[id];
    const backups = backupKey && periods[period]?.backups;
    const parked = backups && typeof backups === 'object' ? backups[backupKey] : null;
    if (parked && typeof parked === 'object' && Object.hasOwn(parked, id)) return parked[id];
  }
  return null;
}

/**
 * Resolve every id of `ids` (sorted insertion order) or throw naming the ones no period has.
 * @param {Record<string, any>} periods
 * @param {string} file
 * @param {string | null} backupKey
 * @param {Set<string>} ids
 * @returns {Record<string, any>}
 */
function closeReferences(periods, file, backupKey, ids) {
  /** @type {Record<string, any>} */
  const out = {};
  const missing = [];
  for (const id of [...ids].sort()) {
    const rec = resolveRecord(periods, file, backupKey, id);
    if (rec == null) missing.push(id);
    else out[id] = rec;
  }
  if (missing.length) {
    throw new Error(`merge: ${missing.length} ${file} entr${missing.length === 1 ? 'y' : 'ies'} referenced by the pool exist in no period: ${missing.slice(0, 12).join(', ')}${missing.length > 12 ? ', …' : ''}`);
  }
  return out;
}

/** The official record each duel mode is copied from: the same 第三期绝境 skeleton at the same 15-round length. */
export const DUEL_MODE_SOURCES = Object.freeze([
  Object.freeze({ modeId: 'mode_single_duel', source: 'mode_single_14' }),
  Object.freeze({ modeId: 'mode_multi_duel', source: 'mode_multi_hard' }),
]);

/** Mode-record fields only 湮灭模拟 writes: a duel record never carries them. */
const ANNIHILATION_ONLY_FIELDS = Object.freeze(['annihilation', 'annRules', 'annMods', 'generation', 'featureList']);

/**
 * 决斗模拟's `config.modes` records, derived from the official 第三期绝境 records.
 *
 * Why they exist: the pool is the duel room's data set (server/duelx/index.js), and `GameData` reads a mode record for the
 * whole round table — `lastRound` / `bossRound` / `hiddenRound` (gamedata.js:1036-1052), `roundCfg` (its `rounds`),
 * `spRounds`, the boss weights. With no record it falls back (`lastRound` → 14, `hiddenRound` → null, `bossRounds()` →
 * `[]`), which drops the run to 14 rounds and loses the R15 Hidden Core — PLAN §0.2 keep-list #1 (15 回合). The official
 * data/ must stay byte-identical, so the two records are generated here instead (data/duelx/ only).
 *
 * Shape: a plain copy of the official record — 15 rounds, `lastRound` 14 / `bossRound` 14 / `hiddenRound` 15, shop,
 * income, enemy scale, stages, boss weights — with three deliberate changes and nothing else invented:
 *   - `modeId` = the duel id, `difficulty` = DUEL (shared/duel-constants.js), so `modeIdFor`'s answer matches the record.
 *   - the 湮灭-only blocks are stripped, so a future source swap cannot leak its rules into the duel room.
 *   - `hiddenCore` (see below): the one field the copy cannot leave to inheritance.
 *
 * [ASSUMED] `hiddenCore`: the R15 round only has a purpose if the Hidden Core can open, and its real gate is
 * `finalAssault.js:147-152` — `hiddenCore.difficulties.includes(gd.difficulty)`. The pool's `config.hiddenCore` lists
 * ['NORMAL','HARD','ABYSS','ANNIHILATION','ZHAJING']: official data already appends each play set's own difficulty there
 * (湮灭 and 炸惊 did exactly that), so the duel record carries the same block with DUEL appended. Without it R14 victory
 * ends the run and R15 stays unreachable however correct `hiddenRound` is.
 *
 * @param {Record<string, any>} baseConfig the default data/config.json (parsed)
 * @returns {Record<string, any>} modeId → record, in DUEL_MODE_SOURCES order
 */
export function duelModeRecords(baseConfig) {
  const modes = baseConfig && typeof baseConfig === 'object' ? baseConfig.modes : null;
  if (!modes || typeof modes !== 'object') throw new TypeError('merge: baseConfig.modes is required to derive the duel mode records');
  const hiddenCore = baseConfig.hiddenCore && typeof baseConfig.hiddenCore === 'object' ? baseConfig.hiddenCore : null;
  const difficulties = hiddenCore && Array.isArray(hiddenCore.difficulties) ? [...hiddenCore.difficulties] : [];
  if (hiddenCore && !difficulties.includes(DUEL_DIFFICULTY)) difficulties.push(DUEL_DIFFICULTY);
  /** @type {Record<string, any>} */
  const out = {};
  for (const { modeId, source } of DUEL_MODE_SOURCES) {
    if (!DUEL_MODE_IDS.includes(modeId)) throw new TypeError(`merge: ${modeId} is not one of the duel mode ids (shared/duel-constants.js)`);
    const src = modes[source];
    if (!src || typeof src !== 'object') throw new TypeError(`merge: config.modes.${source} is missing — the duel record is a copy of it`);
    /** @type {Record<string, any>} */
    const rec = JSON.parse(JSON.stringify(src));
    rec.modeId = modeId;
    rec.difficulty = DUEL_DIFFICULTY;
    for (const field of ANNIHILATION_ONLY_FIELDS) delete rec[field];
    // The copied record's own type has to agree with its id (single rounds are not a 同盟 table and vice versa).
    const type = modeId.startsWith('mode_multi_') ? 'MULTI' : 'SINGLE';
    if (rec.type !== type) throw new TypeError(`merge: ${source} is type ${rec.type}, but ${modeId} is ${type}`);
    // DUEL has no active bond layers. A won assault still requires team LP above the original threshold.
    if (hiddenCore) rec.hiddenCore = { ...JSON.parse(JSON.stringify(hiddenCore)), single: -1, multi: -1, difficulties: [...difficulties] };
    out[modeId] = rec;
  }
  return out;
}

/**
 * 决斗模拟's own content on the merged pool (M1a — M1-PLAN §2「魔陷记录形态」and §5「生成」).
 *
 *   equip   unique non-elite names keep their art and attachment constraints. Only the DUEL pool gets blank effects.
 *   items   the 魔陷 roster of server/duelx/spellCards.js is appended. They ride the item channel (K3): `gd.item()`
 *           resolves them, `equip()` (player/items.js:40) refuses anything that is not EQUIP, `isShopItem`
 *           (sim/simdata.js:73) keeps them out of the shop and the item pool gives them no cap
 *           (gamedata.js itemPoolCopies → null for a non-shop item). An id collision would be a silent override, so it
 *           throws instead.
 *   chess   every pooled operator gets `sourcePeriod` ('p1' | 'p2' | 'p3', from its own `p{n}:{charId}` key — PLAN-OVERLAY
 *           §17 遗留⑥) and `effects`: the 0–4 validated 五元组 authored in server/duelx/effects.js (M1d-A). Present (and
 *           possibly empty) for every operator, so a reader never has to distinguish "no effects key" from "no effects".
 *   spells  keep blank cards inert; validate any authored tuples before writing the pool.
 *
 * Pure like the rest of this module: a new object in, a new object out, no clock / randomness / fs, and the same input
 * always produces the same bytes (tools/build-duelx.mjs relies on it for idempotency).
 *
 * @param {{
 *   bonds: Record<string, any>, chess: Record<string, any>, config: Record<string, any>,
 *   garrisons: Record<string, any>, items: Record<string, any>, tokens: Record<string, any>,
 *   stats: Record<string, any>,
 * }} pool the merged pool (mergeDuelx before this step)
 * @returns {typeof pool} a new pool whose items carry the 魔陷 and whose chess records carry `effects: []`
 */
export function applyDuelContent(pool) {
  if (!pool || typeof pool !== 'object') throw new TypeError('merge: applyDuelContent needs a merged pool');
  const spells = spellTrapRecords();
  /** @type {Record<string, any>} */
  const items = {};
  // mergeDuelx visits p3, p2, p1, then ascending item ID. Keep one normal printing
  // per name. Whitelist identity, art and attachment requirements only: never
  // inherit official buffs, consumption, handlers, bond grants or upgrade paths.
  const names = new Set();
  for (const [id, rec] of Object.entries(pool.items)) {
    if (rec.itemType !== 'EQUIP') { items[id] = rec; continue; }
    if (rec.isGolden) continue;
    const name = rec.name.trim();
    if (!name) throw new Error(`merge: unnamed equip spell ${id}`);
    const field = [rec.requiresBondId, rec.giveBondId].find(isField) ?? null;
    if (names.has(name)) continue;
    names.add(name);
    const rule = EQUIPMENT[id];
    items[id] = {
      id, baseId: id, name, iconId: rec.iconId, trapId: rec.trapId, tier: rec.tier,
      itemType: 'EQUIP', duelCardType: 'SPELL', spellType: 'EQUIP', field, bonds: field ? [field] : [],
      requiresBondId: rec.requiresBondId ?? null, isGolden: false, mergeable: false, shopExcluded: true,
      kind: 'passive', canGiveBond: false, giveBondId: null, buffs: [], effects: [], desc: '', descRaw: '',
      ...(rule ? { name: rule.name, equipmentKey: rule.key, desc: rule.desc, descRaw: rule.desc } : {}),
    };
  }
  let spellEffects = 0;
  for (const id of Object.keys(spells)) {
    if (Object.hasOwn(items, id)) throw new Error(`merge: ${id} is already in the item table — a 魔陷 id must not collide`);
    // M1d-A: every 魔陷 carries its validated 五元组 (server/duelx/effects.js), so the pool — not the authoring source — is
    // what the per-match registry reads at match time.
    const effects = spellEffectsFor(id).map((ef) => validateDuelEffect(ef));
    const effect = effects[0] ?? null;
    items[id] = { ...spells[id], effects, effect, effectId: effect?.id ?? null };
    spellEffects += effects.length;
  }
  // A dead authoring key would never fire and would never be noticed: refuse it at build time instead.
  for (const key of Object.keys(OPERATOR_PREP_EFFECTS)) {
    if (!Object.hasOwn(pool.chess, key)) throw new Error(`merge: effects.js authors ${key}, which is not in the merged pool`);
  }
  /** @type {Record<string, any>} */
  const chess = {};
  let chessEffects = 0;
  for (const key of Object.keys(pool.chess)) {
    const sourcePeriod = key.split(':')[0];
    if (sourcePeriod !== 'p1' && sourcePeriod !== 'p2' && sourcePeriod !== 'p3') {
      throw new Error(`merge: ${key} has no period prefix (p1|p2|p3) — sourcePeriod needs one`);
    }
    const effects = effectsForChess(key).map((ef) => validateDuelEffect(ef));
    chessEffects += effects.length;
    const text = OPERATOR_CARDS.find(([id]) => id === key)?.[1];
    chess[key] = { ...pool.chess[key], sourcePeriod, effects, ...(text ? { duelText: text } : {}) };
  }
  return {
    ...pool,
    chess,
    items,
    stats: { ...pool.stats, items: Object.keys(items).length, spells: Object.keys(spells).length, effects: chessEffects + spellEffects },
  };
}

/**
 * Build the pool. Nothing in `periods` / `baseConfig` is mutated: every record that changes is copied.
 * @param {{
 *   periods: Record<string, { chess: Record<string, any>, items?: Record<string, any>, bonds?: Record<string, any>, garrisons?: Record<string, any>, config?: Record<string, any>, bosses?: Record<string, any>, enemies?: Record<string, any>, factions?: Record<string, any>, stages?: Record<string, any>, waves?: Record<string, any>, tokens?: Record<string, any>, backups?: Record<string, any> }>,
 *   baseConfig: Record<string, any>,
 * }} input
 * @returns {{
 *   bonds: Record<string, any>, chess: Record<string, any>, config: Record<string, any>,
 *   garrisons: Record<string, any>, items: Record<string, any>, tokens: Record<string, any>,
 *   stats: { operators: number, canonical: Record<string, number>, items: number, bonds: number, bondsReferenced: number, garrisons: number, tokens: number, sameCharMultiSlot: number, spells: number, effects: number },
 * }}
 */
export function mergeDuelx({ periods, baseConfig }) {
  const operators = canonicalOperators(periods);

  /** @type {Record<string, any>} */
  const chess = {};
  const canonical = Object.fromEntries(DUELX_PERIODS.map((p) => [p, 0]));
  // How many charIds 第二期 puts on more than one chess slot (the same-period tie-break is what decides them).
  /** @type {Map<string, number>} */
  const p2Slots = new Map();
  for (const rec of Object.values(periods.p2?.chess || {})) {
    if (!isPooledOperator(rec) || typeof rec.charId !== 'string') continue;
    p2Slots.set(rec.charId, (p2Slots.get(rec.charId) || 0) + 1);
  }
  const sameCharMultiSlot = [...p2Slots.values()].filter((n) => n > 1).length;
  for (const { charId, period, record } of operators.values()) {
    const key = operatorKey(period, charId);
    // The record names itself by its pool key (GameData looks a piece up by the key it was handed: gamedata.js
    // baseIdOf/goldenIdOf read the record's own fields). The elite half is not in the pool, so goldenId /
    // upgradeChessId keep the period's own `_b` id and resolve to nothing — merging is an M1 (elite-pair) decision.
    const values = MAX_STATS[charId];
    if (!values) throw new Error('Missing DUEL max stats for ' + charId);
    const names = ['maxHp', 'atk', 'def', 'res', 'cost', 'blockCnt', 'bat', 'aspd',
      'respawnTime', 'spRecovery', 'hpRecoveryPerSec', 'moveSpeed', 'tauntLevel', 'massLevel', 'deployLimit', 'deckStack'];
    const stats = Object.fromEntries(names.map((name, i) => [name, values[i]]));
    chess[key] = { ...record, chessId: key, baseId: key, stats };
    // The old down-rank deltas reference the original mode’s reduced stats.
    delete chess[key].potDown;
    canonical[period] += 1;
  }

  /** @type {Record<string, any>} */
  const items = {};
  for (const period of DUELX_PERIODS) {
    const table = periods[period]?.items;
    if (!table || typeof table !== 'object') throw new TypeError(`merge: period ${period} has no items table`);
    for (const itemId of Object.keys(table).sort()) {
      const src = table[itemId];
      const key = `${period}:${itemId}`;
      /** @type {Record<string, any>} */
      const rec = { ...src, id: key, baseId: typeof src.baseId === 'string' ? src.baseId : null };
      for (const field of ITEM_REFS) {
        const target = src[field];
        if (typeof target === 'string' && Object.hasOwn(table, target)) rec[field] = `${period}:${target}`;
      }
      items[key] = rec;
    }
  }

  // ---- bonds: union by bondId (p3 first), members recomputed from the pool -----------------------------------------
  /** @type {Map<string, string[]>} */
  const members = new Map();
  /** @type {Map<string, string[]>} */
  const visibleMembers = new Map();
  /** @type {Set<string>} */
  const bondsReferenced = new Set();
  for (const { charId, period, record } of operators.values()) {
    const key = operatorKey(period, charId);
    const list = Array.isArray(record.bonds) ? record.bonds : [];
    for (const bondId of list) {
      if (typeof bondId !== 'string') continue;
      bondsReferenced.add(bondId);
      if (!members.has(bondId)) members.set(bondId, []);
      members.get(bondId).push(key);
      if (record.visible === true) {
        if (!visibleMembers.has(bondId)) visibleMembers.set(bondId, []);
        visibleMembers.get(bondId).push(key);
      }
    }
  }
  /** @type {Set<string>} */
  const bondIds = new Set();
  for (const period of DUELX_PERIODS) for (const bondId of Object.keys(periods[period]?.bonds || {})) bondIds.add(bondId);
  /** @type {Record<string, any>} */
  const bonds = {};
  for (const bondId of [...bondIds].sort()) {
    const period = DUELX_PERIODS.find((p) => periods[p]?.bonds && Object.hasOwn(periods[p].bonds, bondId));
    if (!period) continue;
    bonds[bondId] = {
      ...periods[period].bonds[bondId],
      members: members.get(bondId) || [],
      visibleMembers: visibleMembers.get(bondId) || [],
    };
  }

  // ---- garrisons / tokens: only the referenced ids, resolved across the three periods -----------------------------
  /** @type {Set<string>} */
  const garrisonIds = new Set();
  /** @type {Set<string>} */
  const tokenIds = new Set();
  for (const { record } of operators.values()) {
    for (const id of record.garrisonIds || []) if (typeof id === 'string') garrisonIds.add(id);
    for (const id of record.tokens || []) if (typeof id === 'string') tokenIds.add(id);
  }
  const garrisons = closeReferences(periods, 'garrisons', null, garrisonIds);
  const tokens = closeReferences(periods, 'tokens', 'tokens', tokenIds);

  // ---- config: the default data/config.json minus `version`, plus the two duel mode records -------------------------
  if (!baseConfig || typeof baseConfig !== 'object' || Array.isArray(baseConfig)) throw new TypeError('merge: baseConfig (data/config.json) is required');
  const config = JSON.parse(JSON.stringify(baseConfig));
  delete config.version;
  // Appended after the official records, in DUEL_MODE_SOURCES order: the official table stays exactly as it is.
  const duelModes = duelModeRecords(periods.p3.config);
  if (!config.modes || typeof config.modes !== 'object') throw new TypeError('merge: baseConfig.modes is not an object');
  for (const [modeId, record] of Object.entries(duelModes)) config.modes[modeId] = record;

  // ---- 决斗模拟's own content: the 魔陷 roster into `items`, `effects: []` onto every operator (applyDuelContent) ----
  const encounters = Object.fromEntries(ENCOUNTER_FILES.map((name) => [name, periods.p3[name]]));
  // The shared pool reads bloodByMode before bloodPoint[difficulty]. Never fall back to FUNNY.
  encounters.bosses = Object.fromEntries(Object.entries(periods.p3.bosses).map(([id, boss]) => {
    const bloodByMode = { ...boss.bloodByMode };
    for (const { modeId, source } of DUEL_MODE_SOURCES) {
      if (!Number.isFinite(bloodByMode[source])) throw new Error('Missing ' + source + ' HP for ' + id);
      bloodByMode[modeId] = bloodByMode[source];
    }
    return [id, { ...boss, bloodByMode }];
  }));
  return applyDuelContent({
    ...encounters,
    bonds, chess, config, garrisons, items, tokens,
    stats: {
      operators: operators.size,
      canonical,
      items: Object.keys(items).length,
      bonds: Object.keys(bonds).length,
      bondsReferenced: bondsReferenced.size,
      garrisons: Object.keys(garrisons).length,
      tokens: Object.keys(tokens).length,
      sameCharMultiSlot,
    },
  });
}
