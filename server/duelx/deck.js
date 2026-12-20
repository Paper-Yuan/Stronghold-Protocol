// server/duelx/deck.js — 决斗模拟's deck: the build-time validation (L1–L9) and the deterministic auto build.
//
// Sources: handoff/ygo-mode/gdd/deck-summon.md §1 (构筑规则 + the L1–L9 table of §1.6) and §2.1–§2.7 (抽牌), and
// handoff/ygo-mode/M1-PLAN.md §0 K1 / §2 (M1a): a deck is an ORDERED list of pool ids, and nothing here takes a copy
// from the pool. The pool's copies are taken when a card is drawn or summoned (M1b/M1c) — K1: 牌库与墓地都不持有份数,
// so a virtual id list cannot break the pool equation `left + Σheld == cap` (server/match/invariants.js:239).
//
// ---------------------------------------------------------------------------------------------------------------------
// 牌库顺序（一次定死，全仓唯一，别处不得再约定）：
//   index 0          = 牌库顶（接下来会抽到的那张）
//   index length - 1 = 牌库底
// 抽牌 = 从 index 0 取（M1b 用 shift()）；牌库顶预览 = slice(0, 5)。ps.deck、buildDeckForSeat 的返回值、
// m.private.duel.top 三处都是这一个约定。
// ---------------------------------------------------------------------------------------------------------------------
//
// Pure by contract (except for reading the frozen pool when `data` is omitted): same (seed, fields, data) → the same
// deck, byte for byte. Randomness comes ONLY from server/sim/rng.js (mulberry32 + deriveSeed) — never Math.random, never
// Date — so a replay and a second server build agree (M1-PLAN §6 「确定性四律」① ②).

import { createRng, deriveSeed } from '../sim/rng.js';
import { FIELD_TABLE, isCoreField, isField } from './fields.js';
import { loadDuelx } from './index.js';

// The field list is part of the deck contract (L2), so this module re-exports it: a caller that validates a deck needs
// the same 17 ids it was validated against.
export { FIELD_TABLE, FIELD_NAMES, CORE_FIELD_TABLE, isCoreField, isField } from './fields.js';

/** L1: the legal size band (业主已定 40–60, GDD §1.1). */
export const DECK_SIZE_MIN = 40;
export const DECK_SIZE_MAX = 60;

/** L2's ceiling: 大盟约数量不限 (owner 2026-12-12) — a deck may declare every field in the table. */
export const MAX_DECK_FIELDS = FIELD_TABLE.length;

/** 牌库顶可见张数 (GDD §2.5: the 5-slot 牌库顶预览). */
export const DECK_TOP_PREVIEW = 5;

/** L4: tier − 1 indexes the copy caps. Any core bond takes precedence over minor bonds. */
export const TIER_COPY_CAP = Object.freeze([2, 2, 2, 2, 2, 2]);
export const CORE_TIER_COPY_CAP = Object.freeze([3, 3, 3, 2, 2, 1]);

/** L6: 字段魔陷同名上限 (GDD §1.4)，泛用魔陷另计同名与总量。 */
export const SPELL_COPY_CAP = 2;
export const STAPLE_COPY_CAP = 2;
export const STAPLE_TOTAL_CAP = Infinity;

/** L5: 全卡组魔陷张数下限（含装备魔法）。 */
export const SPELL_MIN_COPIES = 3;

/**
 * The share of the deck the auto build spends on 魔陷 (L5's floor is 3 copies; a deck of only operators and equipment
 * plays no 墓地 interaction, while a deck that is half 魔陷 cannot fill the board). 25% leaves the operators well above
 * L7's 40% floor: a 40-card deck gets 24 operators + 10 魔陷 + 6 装备, a 60-card one 39 + 15 + 6.
 */
export const SPELL_TARGET_SHARE = 0.25;

/** L8: 盟约与泛用装备魔法合计 ≤6，同名 ≤2，独立于泛用魔陷配额。 */
export const EQUIP_COPY_CAP = 2;
export const EQUIP_TOTAL_CAP = 6;

/** L7: 干员卡占比下限 40% (GDD §1.1). */
export const CHESS_MIN_SHARE = 0.4;

/**
 * The error codes of GDD §1.6, in L1→L9 order. A caller never invents one: `validateDeck` answers with one of these or
 * `ok: true`.
 */
export const DECK_CODES = Object.freeze({
  SIZE: 'DECK_SIZE',
  FIELDS: 'DECK_FIELDS',
  OFF_FIELD: 'CARD_OFF_FIELD',
  COPY_CAP: 'CARD_COPY_CAP',
  SPELL_POOL: 'SPELL_POOL',
  SPELL_COPY: 'SPELL_COPY_CAP',
  STAPLE: 'STAPLE_CAP',
  CHESS_RATIO: 'CHESS_RATIO',
  EQUIP: 'EQUIP_CAP',
  UNKNOWN: 'UNKNOWN_CARD',
});

/** The card kinds a deck may hold (GDD §1.1: 干员 / 魔法陷阱 / 装备魔法). */
const KIND = Object.freeze({ CHESS: 'chess', SPELL: 'spell', TRAP: 'trap', EQUIP: 'equip', OTHER: 'other' });

/**
 * The kind of an item record: SPELL / TRAP (the 魔陷 roster, server/duelx/spellCards.js) or EQUIP; anything else is an
 * item that never enters a deck (a `MAGIC` record — those are 特质/机变 cards of the official mode).
 * @param {any} rec an item record
 * @returns {string}
 */
function itemKind(rec) {
  const type = rec && rec.itemType;
  if (type === 'SPELL') return KIND.SPELL;
  if (type === 'TRAP') return KIND.TRAP;
  if (type === 'EQUIP') return KIND.EQUIP;
  return KIND.OTHER;
}

/** @type {WeakMap<object, Map<string, { kind: string, rec: any }>>} */
const INDEX_CACHE = new WeakMap();

/**
 * The id → card index of a data set, cached per data object (a pure memo: no I/O, no clock).
 * @param {Record<string, any>} data a game data object ({ chess, items }) — GameData's `raw`, or loadDuelx()
 * @returns {Map<string, { kind: string, rec: any }>}
 */
function cardIndex(data) {
  if (!data || typeof data !== 'object' || !data.chess || !data.items) {
    throw new TypeError('deck: data with { chess, items } is required (GameData.raw / loadDuelx())');
  }
  let index = INDEX_CACHE.get(data);
  if (index) return index;
  index = new Map();
  for (const id of Object.keys(data.chess)) index.set(id, { kind: KIND.CHESS, rec: data.chess[id] });
  for (const id of Object.keys(data.items)) index.set(id, { kind: itemKind(data.items[id]), rec: data.items[id] });
  INDEX_CACHE.set(data, index);
  return index;
}

/**
 * The 1–6 tier of a chess record, clamped (`TIER_COPY_CAP`'s index).
 * @param {any} rec
 * @returns {number}
 */
function tierOf(rec) {
  const tier = Number.isInteger(rec && rec.tier) ? rec.tier : 1;
  return Math.min(TIER_COPY_CAP.length, Math.max(1, tier));
}

/**
 * 同名上限 of a chess record (L4).
 * @param {any} rec a chess record
 * @returns {number}
 */
function copyCapOf(rec) {
  return (isCoreOperator(rec) ? CORE_TIER_COPY_CAP : TIER_COPY_CAP)[tierOf(rec) - 1];
}

/** @param {any} rec */
function isCoreOperator(rec) {
  return fieldsOf(rec).some(isCoreField);
}

/**
 * The deck fields a record declares: `card.bonds ∩ FIELD_TABLE` (GDD §1.2). Equipment carries no `bonds` — it is the
 * 泛用 pool of GDD §1.4, so it declares none and L3 exempts it.
 * @param {any} rec a chess or item record
 * @returns {string[]}
 */
function fieldsOf(rec) {
  const bonds = rec && Array.isArray(rec.bonds) ? rec.bonds : null;
  if (!bonds) return [];
  return bonds.filter(isField);
}

/** @param {{ kind: string, rec: any }} card */
function isStapleSpell(card) {
  return (card.kind === KIND.SPELL || card.kind === KIND.TRAP) && card.rec.staple === true;
}

/**
 * Only field cards count towards a declared field's spell requirement.
 * @param {any} rec a spell / trap record
 * @returns {string|null}
 */
function spellFieldOf(rec) {
  if (rec?.staple === true) return null;
  if (rec && isField(rec.field)) return rec.field;
  const own = fieldsOf(rec);
  return own.length ? own[0] : null;
}

// ---- L1–L9 validation ---------------------------------------------------------------------------------------------

/**
 * Validate a deck against L1–L9 (GDD §1.6). The first rule that fails answers; a legal deck answers `ok: true` with
 * `code: null`. Unknown ids are L9's business, not L3's: a card that resolves nowhere cannot be field-checked, so L3
 * skips it and L9 reports it.
 *
 * @param {string[]} deck the ordered pool ids (index 0 = 牌库顶)
 * @param {string[]} fields the declared deck fields (1..FIELD_TABLE.length bondIds of server/duelx/fields.js)
 * @param {Record<string, any>} [data] the game data ({ chess, items }); omitted ⇒ the merged pool (loadDuelx())
 * @returns {{ ok: boolean, code: string|null, detail: string }}
 */
export function validateDeck(deck, fields, data = null) {
  const src = data || loadDuelx();
  const index = cardIndex(src);
  /** @param {string} code @param {string} detail */
  const bad = (code, detail) => ({ ok: false, code, detail });

  // L1 张数区间
  if (!Array.isArray(deck)) return bad(DECK_CODES.SIZE, 'a deck is an array of pool ids');
  const n = deck.length;
  if (n < DECK_SIZE_MIN || n > DECK_SIZE_MAX) {
    return bad(DECK_CODES.SIZE, `${n} cards; a deck is ${DECK_SIZE_MIN}–${DECK_SIZE_MAX}`);
  }

  // L2 字段数 / 字段合法 / 无重复. 放开字段限制：允许不声明字段（0–17），仅校验传入字段名合法且不重复。
  const declared = Array.isArray(fields) ? fields : [];
  if (declared.length > FIELD_TABLE.length) {
    return bad(DECK_CODES.FIELDS, `${declared.length} fields; a deck declares 0–${FIELD_TABLE.length}`);
  }
  const seen = new Set();
  for (const field of declared) {
    if (!isField(field)) return bad(DECK_CODES.FIELDS, `${String(field)} is not a deck field`);
    if (seen.has(field)) return bad(DECK_CODES.FIELDS, `${field} is declared twice`);
    seen.add(field);
  }

  // L3 完全放开字段限制：卡组内所有合法卡种（干员 / 魔陷 / 装备魔法）均可跨字段混编，仅拒绝非卡组卡（MAGIC 等）。
  for (const id of deck) {
    const card = index.get(id);
    if (!card) continue;
    if (card.kind === KIND.OTHER) {
      const own = fieldsOf(card.rec);
      return bad(DECK_CODES.OFF_FIELD, `${id} is of ${own.length ? own.join('/') : 'no deck field'}; the deck is ${[...seen].join('+')}`);
    }
  }

  // L4 同名按阶上限（键 = baseId）
  /** @type {Map<string, { count: number, rec: any }>} */
  const perBase = new Map();
  for (const id of deck) {
    const card = index.get(id);
    if (!card || card.kind !== KIND.CHESS) continue;
    const base = typeof card.rec.baseId === 'string' ? card.rec.baseId : id;
    const entry = perBase.get(base);
    if (entry) entry.count += 1;
    else perBase.set(base, { count: 1, rec: card.rec });
  }
  for (const [base, entry] of perBase) {
    const cap = copyCapOf(entry.rec);
    if (entry.count > cap) return bad(DECK_CODES.COPY_CAP, `${base} ×${entry.count}; its tier allows ${cap}`);
  }

  // L5 魔陷总张数下限. 「无逐字段税」（handoff/duel-fusion/rules.md「统一裁定」）: a declared field does NOT have to
  // bring its own 魔陷, so the old per-field "at least 1 kind" rule is gone; only the deck-wide floor remains. Equip
  // spells count towards it (L8 caps them separately).
  /** @type {Map<string, number>} */
  const perSpell = new Map();
  let spells = 0;
  for (const id of deck) {
    const card = index.get(id);
    if (!card || ![KIND.SPELL, KIND.TRAP, KIND.EQUIP].includes(card.kind)) continue;
    spells += 1;
    // Equip spells count towards L5, but their shared baseId quota is enforced by L8.
    if (card.kind !== KIND.EQUIP) perSpell.set(id, (perSpell.get(id) || 0) + 1);
  }
  if (spells < SPELL_MIN_COPIES) return bad(DECK_CODES.SPELL_POOL, `${spells} 魔陷; a deck holds at least ${SPELL_MIN_COPIES}`);
  // L6 字段魔陷与泛用魔陷分开限量。
  for (const [id, count] of perSpell) {
    if (isStapleSpell(index.get(id))) {
      if (count > STAPLE_COPY_CAP) return bad(DECK_CODES.STAPLE, `${id} ×${count}; a staple may be held ${STAPLE_COPY_CAP} times`);
    } else if (count > SPELL_COPY_CAP) {
      return bad(DECK_CODES.SPELL_COPY, `${id} ×${count}; a 魔陷 may be held ${SPELL_COPY_CAP} times`);
    }
  }

  // L7 干员卡占比
  let chess = 0;
  for (const id of deck) if (index.get(id)?.kind === KIND.CHESS) chess += 1;
  const chessMin = Math.ceil(n * CHESS_MIN_SHARE);
  if (chess < chessMin) return bad(DECK_CODES.CHESS_RATIO, `${chess} operators; ${n} cards need at least ${chessMin} (${Math.round(CHESS_MIN_SHARE * 100)}%)`);

  // L8 装备配额
  /** @type {Map<string, number>} */
  const perEquip = new Map();
  let equips = 0;
  for (const id of deck) {
    const card = index.get(id);
    if (!card || card.kind !== KIND.EQUIP) continue;
    equips += 1;
    const base = typeof card.rec.baseId === 'string' ? card.rec.baseId : id;
    perEquip.set(base, (perEquip.get(base) || 0) + 1);
  }
  for (const [base, count] of perEquip) {
    if (count > EQUIP_COPY_CAP) return bad(DECK_CODES.EQUIP, `${base} ×${count}; an 装备 may be held ${EQUIP_COPY_CAP} times`);
  }
  if (equips > EQUIP_TOTAL_CAP) return bad(DECK_CODES.EQUIP, `${equips} 装备; a deck holds at most ${EQUIP_TOTAL_CAP}`);

  // L9 卡 id 存在性
  for (const id of deck) {
    if (!index.has(id)) return bad(DECK_CODES.UNKNOWN, `${String(id)} resolves to no 干员 / 魔陷 / 装备 in this data set`);
  }

  return { ok: true, code: null, detail: '' };
}

// ---- the deterministic auto build ---------------------------------------------------------------------------------

/**
 * The 魔陷 ids of one field, sorted (the pool size L5's upper bound reads, and the build's draw list).
 * @param {Map<string, { kind: string, rec: any }>} index
 * @param {string} field
 * @param {boolean} [includeEquip] L5 counts equip spells, the builder draws them separately.
 * @returns {string[]}
 */
function spellPoolOf(index, field, includeEquip = false) {
  const out = [];
  for (const [id, card] of index) {
    if (card.kind !== KIND.SPELL && card.kind !== KIND.TRAP && !(includeEquip && card.kind === KIND.EQUIP)) continue;
    if (spellFieldOf(card.rec) === field) out.push(id);
  }
  return out.sort();
}

/** @param {Map<string, { kind: string, rec: any }>} index */
function stapleSpellPoolOf(index) {
  const out = [];
  for (const [id, card] of index) if (isStapleSpell(card)) out.push(id);
  return out.sort();
}

/**
 * The 干员 the given fields may hold, sorted by id (a deterministic candidate order).
 * @param {Map<string, { kind: string, rec: any }>} index
 * @param {string[]} fields
 * @returns {string[]}
 */
function chessRosterOf(index, fields) {
  const set = new Set(fields);
  const out = [];
  for (const [id, card] of index) {
    if (card.kind !== KIND.CHESS) continue;
    if (fieldsOf(card.rec).some((field) => set.has(field))) out.push(id);
  }
  return out.sort();
}

/**
 * Non-elite generic and matching field equip spells, sorted by id.
 * @param {Map<string, { kind: string, rec: any }>} index
 * @param {string[]} fields
 * @returns {string[]}
 */
function equipPoolOf(index, fields) {
  const out = [];
  for (const [id, card] of index) {
    if (card.kind !== KIND.EQUIP || card.rec.isGolden === true) continue;
    const field = spellFieldOf(card.rec);
    if (!field || fields.includes(field)) out.push(id);
  }
  return out.sort();
}

/**
 * The ceiling for the size draw. Both fields share one staple quota and one equipment quota.
 * @param {Map<string, { kind: string, rec: any }>} index
 * @param {string[]} fields
 * @returns {{ chess: number, spells: number, staples: number, equips: number, max: number }}
 */
function capacityOf(index, fields) {
  const roster = chessRosterOf(index, fields);
  let chess = 0;
  for (const id of roster) chess += copyCapOf(index.get(id).rec);
  let spells = 0;
  for (const field of fields) spells += SPELL_COPY_CAP * spellPoolOf(index, field).length;
  const staples = Math.min(STAPLE_TOTAL_CAP, STAPLE_COPY_CAP * stapleSpellPoolOf(index).length);
  const equips = Math.min(EQUIP_TOTAL_CAP, EQUIP_COPY_CAP * equipPoolOf(index, fields).length);
  // L7: chess ≥ 40% of the deck.
  const max = Math.min(chess + spells + staples + equips, Math.floor(chess / CHESS_MIN_SHARE));
  return { chess, spells, staples, equips, max };
}

/**
 * The fields the auto build declares when the caller names none. The auto build still declares exactly TWO (the band
 * the pre-free-construction decks used, and the pair that keeps a 40–60 deck honest); a caller may hand it more.
 * Deterministic (one rng, one shuffle).
 * @param {() => number} rng
 * @param {Map<string, { kind: string, rec: any }>} index
 * @returns {string[]}
 */
function pickFields(rng, index) {
  const order = rng.shuffle([...FIELD_TABLE]);
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      if (capacityOf(index, [order[i], order[j]]).max >= DECK_SIZE_MIN) return [order[i], order[j]];
    }
  }
  // Nothing is constructible (only possible with a data set that has no 魔陷 at all): keep the first pair so validation
  // reports the real reason (SPELL_POOL) instead of the builder guessing.
  return order.slice(0, 2);
}

/**
 * 决斗模拟's deterministic auto build — the stand-in for a construction UI (M1a: there is none yet). Same seed, same
 * fields and same data produce the SAME ordered deck; the order is shuffled with its own derived stream, so the deck is
 * not grouped by kind.
 *
 * Composition (GDD §1.1/§1.3/§1.4, all inside the L1–L9 bounds by construction):
 *   size     drawn from the seed in 40–60, clamped to what the fields can actually hold (capacityOf)
 *   operators 副本 filled to each record's 阶 cap, in a seeded order (so a seed picks WHICH low-tier cards fill up)
 *   spells  ~25% of the deck (SPELL_TARGET_SHARE), field cards interleaved first, then staples
 *   equips  the 泛用 pool, 2 copies each, at most 6
 *
 * @param {number} seed uint32 (finals: deriveSeed(matchSeed, `duel:deck:${playerId}:0`) — M1-PLAN §6)
 * @param {string[]|null} [fields] the declared fields (1..17); null/empty ⇒ two drawn from the seed
 * @param {Record<string, any>} [data] the game data ({ chess, items }); omitted ⇒ the merged pool (loadDuelx())
 * @returns {{ ok: boolean, deck: string[], fields: string[], size: number, code: string|null, detail: string }}
 */
export function buildDeckForSeat(seed, fields = null, data = null) {
  const src = data || loadDuelx();
  const index = cardIndex(src);

  // Fields: the caller's (illegal ones are kept so the caller sees the real code from validateDeck), else two drawn.
  // The slice is a bound, not a rule: L2 owns the ceiling and FIELD_TABLE.length IS that ceiling.
  const declared = Array.isArray(fields) ? fields.filter((f) => typeof f === 'string').slice(0, FIELD_TABLE.length) : [];
  const useFields = declared.length ? declared : pickFields(createRng(deriveSeed(seed, 'duel:deck:fields')), index);

  const capacity = capacityOf(index, useFields);
  const wanted = DECK_SIZE_MIN + createRng(deriveSeed(seed, 'duel:deck:size')).int(DECK_SIZE_MAX - DECK_SIZE_MIN + 1);
  const size = capacity.max >= DECK_SIZE_MIN ? Math.min(wanted, DECK_SIZE_MAX, capacity.max) : DECK_SIZE_MIN;

  // Composition: operators keep their 40% floor, the 魔陷 take ~25%, the 装备 the rest (≤6).
  const chessMin = Math.ceil(size * CHESS_MIN_SHARE);
  const equipsTarget = Math.min(capacity.equips, Math.max(0, Math.min(EQUIP_TOTAL_CAP, size - chessMin - SPELL_MIN_COPIES)));
  const spellsWanted = Math.max(SPELL_MIN_COPIES, Math.round(size * SPELL_TARGET_SHARE));
  const spellBudget = Math.min(spellsWanted, size - equipsTarget - chessMin);
  // [ASSUMED] 约四分之一的魔陷名额给泛用，先为每个声明字段预留一张本家魔陷。Many fields can exceed the spell budget,
  // so the per-field reservation is clamped to 0 here (it is a build preference, not L5: the rule has no per-field tax).
  const staplesWanted = Math.min(capacity.staples, Math.floor(spellBudget / 4), Math.max(0, spellBudget - useFields.length));
  let spellsTarget = Math.min(capacity.spells, spellBudget - staplesWanted);
  let staplesTarget = Math.min(capacity.staples, spellBudget - spellsTarget);
  let chessTarget = size - equipsTarget - spellsTarget - staplesTarget;
  let equipsFinal = equipsTarget;
  // 小字段的干员缺口按本家魔陷、泛用魔陷、装备的顺序补齐。
  if (chessTarget > capacity.chess) {
    const short = chessTarget - capacity.chess;
    chessTarget = capacity.chess;
    const moreSpells = Math.min(short, capacity.spells - spellsTarget);
    spellsTarget += moreSpells;
    const moreStaples = Math.min(short - moreSpells, capacity.staples - staplesTarget);
    staplesTarget += moreStaples;
    equipsFinal += Math.min(short - moreSpells - moreStaples, capacity.equips - equipsTarget);
  }

  /** @type {string[]} */
  const deck = [];

  // operators: a seeded order, each id taken up to its 阶 cap
  const rngChess = createRng(deriveSeed(seed, 'duel:deck:chess'));
  for (const id of rngChess.shuffle(chessRosterOf(index, useFields))) {
    if (deck.length >= chessTarget) break;
    const take = Math.min(copyCapOf(index.get(id).rec), chessTarget - deck.length);
    for (let i = 0; i < take; i++) deck.push(id);
  }

  // 魔陷: field-interleaved so both fields are represented, 2 copies each at most
  const rngSpells = createRng(deriveSeed(seed, 'duel:deck:spells'));
  /** @type {string[][]} */
  const perField = useFields.map((field) => rngSpells.shuffle(spellPoolOf(index, field)));
  /** @type {string[]} */
  const spellSlots = [];
  for (let round = 0; ; round++) {
    let added = false;
    for (const list of perField) {
      if (round < list.length) {
        spellSlots.push(list[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  // Fill one copy of each kind before taking a second. The first pass covers every declared field.
  const rngStaples = createRng(deriveSeed(seed, 'duel:deck:staples'));
  const stapleSlots = rngStaples.shuffle(stapleSpellPoolOf(index));
  for (let i = 0; i < spellsTarget; i++) {
    deck.push(spellSlots[i % spellSlots.length]);
  }
  for (let i = 0; i < staplesTarget; i++) {
    deck.push(stapleSlots[i % stapleSlots.length]);
  }

  // 装备魔法：泛用与已声明盟约共用上限。
  const rngEquip = createRng(deriveSeed(seed, 'duel:deck:equip'));
  let equipsLeft = equipsFinal;
  for (const id of rngEquip.shuffle(equipPoolOf(index, useFields))) {
    if (equipsLeft <= 0) break;
    const take = Math.min(EQUIP_COPY_CAP, equipsLeft);
    for (let i = 0; i < take; i++) deck.push(id);
    equipsLeft -= take;
  }

  // The order is the deck (index 0 = 牌库顶): one seeded Fisher–Yates over the finished list.
  const ordered = createRng(deriveSeed(seed, 'duel:deck:order')).shuffle(deck);
  const verdict = validateDeck(ordered, useFields, src);
  return {
    ok: verdict.ok,
    deck: ordered,
    fields: [...useFields],
    size: ordered.length,
    code: verdict.code,
    detail: verdict.detail,
  };
}
