// server/duelx/fields.js — 决斗模拟's 17 deck fields (the `bondId`s a deck may declare), one copy.
//
// Source: handoff/ygo-mode/gdd/deck-summon.md §1.8 (the measured capacity table — member counts and per-field 干员卡上限
// were re-measured against data/duelx/chess.json when M1a landed). A deck declares ONE OR MORE of these (L2): the
// owner's 2026-12-12 free-construction ruling (handoff/duel-fusion/rules.md「统一裁定」) removed the old two-field
// ceiling and the per-field 魔陷 tax — 大盟约数量不限，无逐字段税.
//
// A deck declares a subset of bonds. Exclude fallback 协防 and bonds outside the playable roster.
//
// A LEAF module on purpose: deck.js (validation + the auto build) and spellCards.js (the 魔陷 roster) both read it, and
// merge.js imports the roster. Keeping the field list here makes that import graph acyclic (no leaf → merge → deck cycle).
//
// The list itself is NOT defined here: shared/duel-constants.js DUEL_FIELD_IDS is the single source (the protocol's
// room.setDeck ceiling and the browser mirror read the same array), and this module re-exports it under the name the
// rest of server/duelx uses.

import { DUEL_CORE_FIELD_IDS, DUEL_FIELD_IDS } from '../../shared/duel-constants.js';

/** Stable declaration order, with new fields appended (shared/duel-constants.js DUEL_FIELD_IDS). */
export const FIELD_TABLE = DUEL_FIELD_IDS;

/** The 11 国家大盟约 — the fields whose 干员 take the core copy caps (L4) and whose 魔陷 carry a 场地 + 永续. */
export const CORE_FIELD_TABLE = DUEL_CORE_FIELD_IDS;
const coreFields = new Set(CORE_FIELD_TABLE);

/** @param {unknown} v */
export function isCoreField(v) {
  return typeof v === 'string' && coreFields.has(v);
}

/** The display name of each field (data/duelx/bonds.json `name` — test/match/duel-deck.test.js pins the agreement). */
export const FIELD_NAMES = Object.freeze({
  skillfulShip: '灵巧',
  preciShip: '精准',
  yanShip: '炎',
  steadShip: '坚守',
  victoriaShip: '维多利亚',
  arcaneShip: '奥术',
  swiftShip: '迅捷',
  sargonShip: '萨尔贡',
  siracusaShip: '叙拉古',
  raidShip: '突袭',
  kjeragShip: '谢拉格',
  kazimierzShip: '卡西米尔',
  lateranoShip: '拉特兰',
  egirShip: '阿戈尔',
  iberiaShip: '伊比利亚',
  ursusShip: '乌萨斯',
  lethaniaShip: '莱塔尼亚',
});

/**
 * Whether a value is one of the 17 deck fields.
 * @param {unknown} v a candidate bondId
 * @returns {boolean}
 */
export function isField(v) {
  return typeof v === 'string' && FIELD_TABLE.includes(v);
}
