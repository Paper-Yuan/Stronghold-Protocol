// test/match/duel-deck.test.js — 决斗模拟 M1a: the deck (卡组与虚拟牌库).
//
// Sources: handoff/ygo-mode/M1-PLAN.md §2 (M1a) and handoff/ygo-mode/gdd/deck-summon.md §1 (构筑规则 + the L1–L9 table of
// §1.6) / §2 (抽牌). What this suite pins:
//   * all nine build-time rules L1–L9: one legal deck that passes, one deck that breaks exactly that rule and gets its
//     GDD error code (40 / 39 / 61 张, 0 / 18 字段, 异字段卡, 超配额, 干员占比, 未知 id, 阿戈尔单字段);
//   * 自由构筑 (owner 2026-12-12, handoff/duel-fusion/rules.md「统一裁定」): 大盟约数量不限 (L2 上限 = 字段表长 17)
//     且无逐字段税 (L5 不再要求每个声明字段带本家魔陷);
//   * buildDeckForSeat is DETERMINISTIC: same seed (and fields) → the same deck, twice; a different seed → another deck;
//   * the GDD acceptance items M1-PLAN §2 owes (A3/A4/A6), tested through the REAL chain buildDeckForSeat → validateDeck:
//     a built 40- and 60-card deck pass while 39/61 answer DECK_SIZE, the build is reproducible byte for byte, and
//     every single field reaches 40 cards with or without staples; a reduced pool still reports DECK_SIZE;
//   * the deck order convention: index 0 = 牌库顶 (deckTop reads from 0);
//   * the private view: a duel room carries `duel: { top, size, total, grave }` with top.length ≤ 5, and an official room
//     has NO `duel` key at all (the byte-identical-official requirement);
//   * A27: nothing outside data/duelx/ moved in the working tree.
//
// Run: node --test test/match/duel-deck.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nonDuelData } from '../helpers/nonDuelData.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DUEL_DIFFICULTY } from '../../shared/duel-constants.js';
import { Lobby } from '../../server/lobby.js';
import { SessionRegistry } from '../../server/net.js';
import { getData } from '../../server/data.js';
import { loadDuelx, resetDuelx } from '../../server/duelx/index.js';
import {
  DECK_CODES, DECK_SIZE_MAX, DECK_SIZE_MIN, DECK_TOP_PREVIEW, EQUIP_TOTAL_CAP, FIELD_TABLE, SPELL_COPY_CAP,
  CORE_FIELD_TABLE, CORE_TIER_COPY_CAP, EQUIP_COPY_CAP, TIER_COPY_CAP, isCoreField, isField,
  STAPLE_COPY_CAP, STAPLE_TOTAL_CAP, buildDeckForSeat, validateDeck,
} from '../../server/duelx/deck.js';
import { makeMatch } from './harness.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const beforeDuel = nonDuelData(ROOT);

resetDuelx();
const data = loadDuelx();
const staples = Object.keys(data.items).filter((id) => data.items[id].staple === true).sort();
const withoutStaples = {
  ...data,
  items: Object.fromEntries(Object.entries(data.items).filter(([, rec]) => rec.staple !== true)),
};
const smallFields = { egirShip: 25, iberiaShip: 24, ursusShip: 24, lethaniaShip: 24 };

/** The two fields every hand-built deck below declares (a single-field pair would trip the small rosters' ceilings). */
const FIELDS = Object.freeze(['yanShip', 'skillfulShip']);

/** Every 干员 of `fields`, sorted (a deterministic candidate list). */
function chessPool(fields) {
  return Object.keys(data.chess)
    .filter((id) => (data.chess[id].bonds || []).some((bond) => fields.includes(bond)))
    .sort();
}

/** Every 魔陷 of one field, sorted. */
function spellsOf(field) {
  return Object.keys(data.items)
    .filter((id) => (data.items[id].itemType === 'SPELL' || data.items[id].itemType === 'TRAP') && data.items[id].field === field)
    .sort();
}

/** Every 装备 of the 泛用 pool, sorted. */
function equipPool() {
  return Object.keys(data.items).filter((id) => data.items[id].spellType === 'EQUIP'
    && !data.items[id].field && data.items[id].isGolden !== true).sort();
}

/**
 * The legal reference deck: exactly 40 cards — 18 operators (two above L7's floor of 16, so a case that swaps ONE
 * operator out still satisfies L7 and can reach the rule it is really testing), 16 魔陷 (both fields present, 2 copies
 * each) and 6 装备 (3 ids × 2). Every rule L1–L9 passes; each negative case changes ONE thing.
 */
function referenceDeck() {
  const chess = chessPool(FIELDS).slice(0, 18);
  const spellKinds = [...spellsOf(FIELDS[0]), ...spellsOf(FIELDS[1])];
  const spells = [...spellKinds, ...spellKinds].slice(0, 16);
  const equips = [...equipPool().slice(0, 3), ...equipPool().slice(0, 3)];
  return [...chess, ...spells, ...equips];
}

/** The reference deck with `index` replaced by `id` (same length). */
function swapped(deck, index, id) {
  const out = deck.slice();
  out[index] = id;
  return out;
}

// ---- L1–L9: one legal deck, one deck per rule that breaks exactly that rule -----------------------------------------

test('L1 张数区间: 40 legal, 39 and 61 are DECK_SIZE', () => {
  const deck = referenceDeck();
  assert.equal(deck.length, DECK_SIZE_MIN);
  assert.deepEqual(validateDeck(deck, FIELDS, data), { ok: true, code: null, detail: '' });
  assert.equal(validateDeck(deck.slice(1), FIELDS, data).code, DECK_CODES.SIZE, '39 张');
  const long = [...deck];
  while (long.length <= DECK_SIZE_MAX) long.push(deck[0]);
  assert.equal(long.length, DECK_SIZE_MAX + 1);
  assert.equal(validateDeck(long, FIELDS, data).code, DECK_CODES.SIZE, '61 张');
  // the builder's own decks sit inside the band too
  const built = buildDeckForSeat(3, FIELDS, data);
  assert.equal(built.ok, true);
  assert.ok(built.deck.length >= DECK_SIZE_MIN && built.deck.length <= DECK_SIZE_MAX, `built ${built.deck.length}`);
});

test('L2 字段数 0–17 且合法: 0 / 1 / 2 / 3 / 17 fields legal, 18 / an unknown id / a duplicate are DECK_FIELDS', () => {
  const deck = referenceDeck();
  // a single-field deck is the builder's own output for that one field (every card of the reference deck belongs to both)
  const single = buildDeckForSeat(11, [FIELDS[0]], data);
  assert.equal(single.ok, true, single.code);
  assert.equal(validateDeck(single.deck, [FIELDS[0]], data).ok, true, '1 field');
  assert.equal(validateDeck(deck, [], data).ok, true, '0 fields');
  assert.equal(validateDeck(deck, [...FIELDS], data).ok, true, '2 fields');
  // 大盟约数量不限：第三个字段只多一个可匹配的标签，卡组里的卡不必属于它（也没有「逐字段税」，见 L5）
  assert.equal(validateDeck(deck, [...FIELDS, 'steadShip'], data).ok, true, '3 fields');
  assert.equal(validateDeck(deck, [...FIELD_TABLE], data).ok, true, 'all 17 fields');
  assert.equal(validateDeck(deck, [...FIELD_TABLE, 'emptyShip'], data).code, DECK_CODES.FIELDS, '18 fields');
  assert.equal(validateDeck(deck, ['notAField'], data).code, DECK_CODES.FIELDS, 'unknown field');
  assert.equal(validateDeck(deck, ['yanShip', 'yanShip'], data).code, DECK_CODES.FIELDS, 'duplicate field');
  assert.equal(FIELD_TABLE.length, 17);
});

test('L3 完全放开字段限制: cross-field operators and spells are allowed', () => {
  const deck = referenceDeck();
  assert.equal(validateDeck(deck, FIELDS, data).ok, true);
  const off = Object.keys(data.chess)
    .filter((id) => !(data.chess[id].bonds || []).some((bond) => FIELDS.includes(bond)))
    .filter((id) => (data.chess[id].bonds || []).some((bond) => isField(bond)))
    .sort()[0];
  assert.ok(off, 'the pool has an operator outside the two fields');
  assert.equal(validateDeck(swapped(deck, 0, off), FIELDS, data).ok, true);
  const equipment = deck.find((id) => data.items[id]?.itemType === 'EQUIP');
  assert.deepEqual(data.items[equipment].bonds, [], '泛用装备魔法无字段');
});

test('L3 放开字段限制后，所有合法卡种均放行，仅 MAGIC 非卡组卡被拒绝', () => {
  const deck = referenceDeck();
  assert.equal(staples.length, 16);
  for (const id of staples) assert.equal(validateDeck(swapped(deck, 0, id), FIELDS, data).ok, true, id);
  const magic = Object.keys(data.items).find((id) => data.items[id].itemType === 'MAGIC');
  assert.ok(magic);
  assert.equal(validateDeck(swapped(deck, 0, magic), FIELDS, data).code, DECK_CODES.OFF_FIELD);
  const id = staples[0];
  const altered = { ...data, items: { ...data.items, [id]: { ...data.items[id], itemType: 'MAGIC' } } };
  assert.equal(validateDeck(swapped(deck, 0, id), FIELDS, altered).code, DECK_CODES.OFF_FIELD);
});

test('L4 全部 17 字段逐阶校验，核心与小盟约双字段按核心上限', () => {
  assert.deepEqual(CORE_TIER_COPY_CAP, [3, 3, 3, 2, 2, 1]);
  assert.deepEqual(TIER_COPY_CAP, [2, 2, 2, 2, 2, 2]);
  assert.equal(CORE_FIELD_TABLE.length, 11);
  assert.equal(SPELL_COPY_CAP, 2);
  assert.equal(STAPLE_COPY_CAP, 2);
  assert.equal(EQUIP_COPY_CAP, 2);
  for (const field of FIELD_TABLE) {
    const core = data.bonds[field].isCore === true;
    assert.equal(isCoreField(field), core);
    const fields = [field];
    const base = buildDeckForSeat(3, fields, data).deck;
    assert.equal(base.length, 40);
    // Synthetic ids cover tiers absent from a field. Only the small field is declared for mixed operators.
    for (const bonds of core ? [[field]] : [[field], [field, 'ursusShip']]) {
      const caps = core || bonds.length > 1 ? CORE_TIER_COPY_CAP : TIER_COPY_CAP;
      for (const [i, cap] of caps.entries()) {
        const id = 'probe';
        const src = { ...data, chess: { ...data.chess, [id]: { bonds, tier: i + 1, baseId: id } } };
        const full = [...base, ...Array(cap).fill(id)];
        const label = `${bonds.join('+')} tier ${i + 1}`;
        assert.equal(validateDeck(full, fields, src).ok, true, label);
        assert.equal(validateDeck([...full, id], fields, src).code, DECK_CODES.COPY_CAP, label);
      }
    }
  }
});

test('L4 仅声明灵巧时，双标签小满仍按炎二阶限三张', () => {
  const fields = ['skillfulShip'];
  const id = 'p2:char_4122_grabds';
  assert.ok(['yanShip', ...fields].every((f) => data.chess[id].bonds.includes(f)));
  const deck = buildDeckForSeat(3, fields, data).deck.filter((x) => x !== id);
  deck.push(id, id, id);
  assert.ok(validateDeck(deck, fields, data).ok);
  assert.equal(validateDeck([...deck, id], fields, data).code, DECK_CODES.COPY_CAP);
});

test('L5 魔陷池: 无逐字段税 —— 声明字段可以不带本家魔陷，只查全卡组 ≥3 张', () => {
  const deck = referenceDeck();
  assert.equal(validateDeck(deck, FIELDS, data).ok, true);
  const base = [...chessPool(FIELDS).slice(0, 31), ...equipPool().slice(0, 6)];
  assert.equal(base.length, 37);
  // (a) 声明两个字段、魔陷只带炎的：合法（owner 2026-12-12「无逐字段税」，handoff/duel-fusion/rules.md）
  const onlyYan = [...base, ...spellsOf('yanShip').slice(0, 3)];
  assert.equal(onlyYan.length, 40);
  assert.equal(validateDeck(onlyYan, FIELDS, data).ok, true, 'skillfulShip brings no 本家魔陷');
  // (b) 全卡组只有 2 张魔陷（装备也没带）→ 仍是 SPELL_POOL
  const twoDeck = [...chessPool(FIELDS).slice(0, 38), ...spellsOf(FIELDS[0]).slice(0, 2)];
  assert.equal(twoDeck.length, 40);
  assert.equal(twoDeck.filter((id) => data.items[id]?.cardClass).length, 2);
  assert.equal(validateDeck(twoDeck, FIELDS, data).code, DECK_CODES.SPELL_POOL, '2 魔陷 in the whole deck');
});

test('L5 泛用魔陷单独满足下限；16 种各 2 张没有合计上限，同名第 3 张仍是 STAPLE_CAP', () => {
  const base = [...chessPool(FIELDS).slice(0, 31), ...equipPool().slice(0, 6)];
  const fill = (ids) => [...base, ...ids];
  assert.equal(validateDeck(fill(staples.slice(0, 3)), FIELDS, data).ok, true, '0 本家魔陷 + 3 泛用');
  assert.equal(validateDeck(fill([staples[0], staples[0], staples[0]]), FIELDS, data).code, DECK_CODES.STAPLE);
  // 16 种各带 2 张 = 32 张：STAPLE_TOTAL_CAP 是 Infinity，规则里没有「32」这个数
  const wide = [...chessPool(FIELDS).slice(0, 28), ...staples.flatMap((id) => [id, id])];
  assert.equal(wide.length, DECK_SIZE_MAX);
  assert.equal(validateDeck(wide, FIELDS, data).ok, true, '32 泛用');
});

test('L6 字段魔陷两张合法，第三张拒绝', () => {
  const deck = referenceDeck();
  const yan = spellsOf('yanShip')[0];
  assert.equal(deck.filter((id) => id === yan).length, 2);
  assert.ok(validateDeck(deck, FIELDS, data).ok);
  assert.equal(validateDeck([...deck, yan], FIELDS, data).code, DECK_CODES.SPELL_COPY);
});

test('L6 泛用魔陷同名 2、合计 7 可用，单卡第 3 张触发 STAPLE_CAP', () => {
  assert.equal(STAPLE_COPY_CAP, 2);
  assert.equal(STAPLE_TOTAL_CAP, Infinity);
  assert.equal(DECK_CODES.STAPLE, 'STAPLE_CAP');
  const [a, b, c, d] = staples;
  // Keep L7 satisfied even with seven extra spells (20 operators in 49 cards).
  const base = [...referenceDeck(), ...chessPool(FIELDS).slice(18, 20)];
  const six = [...base, a, a, b, b, c, c];
  assert.deepEqual(validateDeck(six, FIELDS, data), { ok: true, code: null, detail: '' });
  for (const id of [a, staples.at(-1)]) {
    assert.equal(validateDeck([...base, id, id, id], FIELDS, data).code, DECK_CODES.STAPLE);
  }
  assert.equal(validateDeck([...six, d], FIELDS, data).ok, true);
});

test('L7 干员占比 ≥40%: 12 operators in 40 cards is CHESS_RATIO', () => {
  const deck = referenceDeck();
  assert.equal(validateDeck(deck, FIELDS, data).ok, true);
  const thin = [
    ...chessPool(FIELDS).slice(0, 12),
    ...[spellsOf('yanShip').slice(0, 4), spellsOf('skillfulShip')].flat().flatMap((id) => [id, id]),
    ...staples.slice(0, 3).flatMap((id) => [id, id]),
    ...equipPool().slice(0, EQUIP_TOTAL_CAP),
  ];
  assert.equal(thin.length, 40);
  assert.equal(thin.filter((id) => data.chess[id]).length, 12);
  const verdict = validateDeck(thin, FIELDS, data);
  assert.equal(verdict.code, DECK_CODES.CHESS_RATIO);
  assert.match(verdict.detail, /16/, 'the detail names the minimum 16');
});

test('L8 装备配额: a 7th 装备 or a 3rd copy of one is EQUIP_CAP', () => {
  const deck = referenceDeck();
  assert.equal(validateDeck(deck, FIELDS, data).ok, true);
  const pool = equipPool();
  const extra = [...deck];
  const extraIndex = extra.findIndex((id) => data.chess[id]);
  extra[extraIndex] = pool[EQUIP_TOTAL_CAP];
  assert.equal(extra.length, 40);
  assert.equal(extra.filter((id) => data.items[id]?.itemType === 'EQUIP').length, EQUIP_TOTAL_CAP + 1);
  assert.equal(validateDeck(extra, FIELDS, data).code, DECK_CODES.EQUIP, `${EQUIP_TOTAL_CAP + 1} 装备`);
  // 3 copies of one id (the pool's first two are already ×2 in the reference deck)
  const tripled = deck.slice();
  const target = pool[0];
  let n = 0;
  for (let i = 0; i < tripled.length && n < 1; i++) {
    if (data.chess[tripled[i]]) {
      tripled[i] = target;
      n += 1;
    }
  }
  assert.equal(validateDeck(tripled, FIELDS, data).code, DECK_CODES.EQUIP, 'same 装备 ×3');
});

test('L9 卡 id 存在性: an id that resolves nowhere is UNKNOWN_CARD', () => {
  const deck = referenceDeck();
  assert.equal(validateDeck(deck, FIELDS, data).ok, true);
  assert.equal(validateDeck(swapped(deck, 0, 'p9:char_nobody'), FIELDS, data).code, DECK_CODES.UNKNOWN);
  assert.equal(validateDeck(swapped(deck, 0, 'duelx:spell_nobody_1'), FIELDS, data).code, DECK_CODES.UNKNOWN);
});

test('裁减池无法达到 40 张时保留 DECK_SIZE', () => {
  const chess = Object.fromEntries(chessPool(['egirShip']).slice(0, 7).map((id) => [id, data.chess[id]]));
  const reduced = { ...withoutStaples, chess };
  const built = buildDeckForSeat(0, ['egirShip'], reduced);
  assert.ok(built.size < DECK_SIZE_MIN);
  assert.equal(built.code, DECK_CODES.SIZE);
  assert.equal(validateDeck(built.deck, built.fields, reduced).code, DECK_CODES.SIZE);
});

// ---- A3 / A4 / A6: the GDD acceptance items M1-PLAN §2 owes ---------------------------------------------------------
//
// Added after the M1a 玩法审查 (handoff/ygo-mode/reviews/gameplay-M1a.md, 须补 ②): the suite covered L1–L9 but none of the
// higher-order acceptance items the plan names. These three go through the REAL chain (`buildDeckForSeat` → `validateDeck`)
// instead of a hand-built list, so a builder and a validator that agree with each other but disagree with the plan (the
// 40- and 60-card ends, single-field capacity) fail here.

/** The first seed (0…`limit`) whose auto build deals exactly `want` cards from `fields`. */
function seedForSize(want, fields = FIELDS, limit = 200) {
  for (let seed = 0; seed < limit; seed++) {
    const built = buildDeckForSeat(seed, fields, data);
    if (built.deck.length === want) return { seed, built };
  }
  throw new Error(`no seed < ${limit} builds a ${want}-card deck from ${fields.join('+')}`);
}

test('A3 张数区间: a BUILT 40- and 60-card deck pass end to end; 39 and 61 answer DECK_SIZE', () => {
  // both ends of the band, through the builder (not hand-written): the seeds are found, never hard-coded, so a data or
  // builder change that moves the size draw fails on the property, not on a stale literal
  const forty = seedForSize(DECK_SIZE_MIN);
  const sixty = seedForSize(DECK_SIZE_MAX);
  for (const [end, { seed, built }] of [[DECK_SIZE_MIN, forty], [DECK_SIZE_MAX, sixty]]) {
    assert.equal(built.size, end);
    assert.equal(built.deck.length, end);
    assert.equal(built.ok, true, `${end} 张: ${built.code} (seed ${seed})`);
    assert.equal(built.code, null);
    assert.ok(built.deck.some((id) => data.items[id]?.staple === true), 'the pair also draws staples');
    assert.deepEqual(validateDeck(built.deck, built.fields, data), { ok: true, code: null, detail: '' },
      `${end} 张 passes the full chain (seed ${seed})`);
    for (const id of built.deck) assert.ok(data.chess[id] || data.items[id], `${id} resolves in the pool`);
  }
  // one card short of the band: the builder's own 40, minus one
  const short = forty.built.deck.slice(1);
  assert.equal(short.length, DECK_SIZE_MIN - 1);
  const shortVerdict = validateDeck(short, forty.built.fields, data);
  assert.equal(shortVerdict.code, DECK_CODES.SIZE, '39 张');
  assert.match(shortVerdict.detail, /39 cards/);
  // one card over: the builder's own 60, plus a copy of its 牌库顶
  const long = [...sixty.built.deck, sixty.built.deck[0]];
  assert.equal(long.length, DECK_SIZE_MAX + 1);
  const longVerdict = validateDeck(long, sixty.built.fields, data);
  assert.equal(longVerdict.code, DECK_CODES.SIZE, '61 张');
  assert.match(longVerdict.detail, /61 cards/);
});

test('A4 建库确定性 (GDD §1.8 表): the same seed and fields give the same deck byte for byte, another seed another deck', () => {
  // the same call twice — every field alone, and a sample of pairs, over a spread of seeds
  const pairs = [[FIELDS[0]], [FIELDS[1]], [...FIELDS], ['steadShip', 'arcaneShip']];
  for (const fields of pairs) {
    for (const seed of [0, 1, 5, 20261212, 4294967295]) {
      const a = buildDeckForSeat(seed, fields, data);
      const b = buildDeckForSeat(seed, fields, data);
      assert.equal(JSON.stringify(a.deck), JSON.stringify(b.deck), `${fields.join('+')} seed ${seed}: byte for byte`);
      assert.deepEqual(a.fields, b.fields);
      assert.equal(a.ok, b.ok);
    }
  }
  // All 17 single fields reach the legal band with staples.
  for (const field of FIELD_TABLE) {
    const a = buildDeckForSeat(77, [field], data);
    const b = buildDeckForSeat(77, [field], data);
    assert.equal(a.size, b.size, `${field}: one size`);
    assert.ok(a.size <= DECK_SIZE_MAX, `${field}: ${a.size} ≤ ${DECK_SIZE_MAX}`);
    assert.ok(a.size >= DECK_SIZE_MIN, `${field}: ${a.size} reaches the band`);
    assert.equal(a.ok, true, a.detail);
  }
  // another seed is another deck (not just another size): twelve seeds, twelve distinct orders
  const orders = new Set();
  const sizes = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const built = buildDeckForSeat(seed, FIELDS, data);
    orders.add(JSON.stringify(built.deck));
    sizes.add(built.size);
  }
  assert.equal(orders.size, 12, 'twelve seeds, twelve decks');
  assert.notDeepEqual(buildDeckForSeat(1, FIELDS, data).deck, buildDeckForSeat(2, FIELDS, data).deck, 'seed 1 vs 2');
  assert.notDeepEqual(buildDeckForSeat(1, FIELDS, data).deck, buildDeckForSeat(1, ['steadShip', 'arcaneShip'], data).deck,
    'the same seed with another field pair is another deck');
});

test('A6 全量池 17 个单字段逐一构筑 40–44 张', () => {
  for (let size = 40; size <= 44; size++) {
    const { seed } = seedForSize(size);
    for (const field of FIELD_TABLE) {
      const built = buildDeckForSeat(seed, [field], data);
      assert.equal(built.ok, true, `${field} ${size}: ${built.detail}`);
      assert.equal(built.deck.length, Math.min(size, (smallFields[field] ?? 60) + 24));
      assert.equal(validateDeck(built.deck, [field], data).ok, true);
      const generic = built.deck.filter((id) => data.items[id]?.staple === true);
      assert.ok(generic.length > 0 && generic.length <= STAPLE_TOTAL_CAP);
      for (const id of new Set(generic)) assert.ok(generic.filter((x) => x === id).length <= STAPLE_COPY_CAP);
    }
  }
});

test('A6 单字段容量不足 40 时拒绝构筑，干员容量按所有实际盟约就高计算', () => {
  const { seed } = seedForSize(DECK_SIZE_MAX);
  for (const field of FIELD_TABLE) {
    const capacity = chessPool([field]).reduce((sum, id) => {
      const rec = data.chess[id];
      const core = rec.bonds.some((bond) => data.bonds[bond]?.isCore === true);
      return sum + (core ? CORE_TIER_COPY_CAP : TIER_COPY_CAP)[rec.tier - 1];
    }, 0);
    if (Object.hasOwn(smallFields, field)) assert.equal(capacity, smallFields[field], field);
    for (const src of [withoutStaples, data]) {
      const built = buildDeckForSeat(seed, [field], src);
      const max = Math.min(60, capacity + (data.bonds[field].isCore ? 14 : 8) + 6 + (src === data ? staples.length * 2 : 0));
      if (max < 40) {
        assert.equal(built.code, DECK_CODES.SIZE);
        continue;
      }
      assert.equal(built.size, max, field);
      assert.equal(built.ok, true, built.detail);
      assert.equal(validateDeck(built.deck, [field], src).ok, true);
    }
  }
});

test('A6 泛用池只剩 1–3 种时，阿戈尔容量按每种两张递增', () => {
  const { seed } = seedForSize(DECK_SIZE_MAX);
  for (const n of [1, 2, 3]) {
    const items = { ...withoutStaples.items };
    for (const id of staples.slice(0, n)) items[id] = data.items[id];
    const partial = { ...data, items };
    const built = buildDeckForSeat(seed, ['egirShip'], partial);
    assert.equal(built.ok, true, built.detail);
    assert.equal(built.size, 45 + n * STAPLE_COPY_CAP);
    for (const id of staples.slice(0, n)) assert.equal(built.deck.filter((x) => x === id).length, STAPLE_COPY_CAP);
  }
});

test('A6 阿戈尔双字段合法；2026-12-18 解禁后协防等无大盟约字段干员按泛用合法，emptyShip 仍不可声明', () => {
  for (const other of ['skillfulShip', 'preciShip', 'yanShip']) {
    const both = buildDeckForSeat(5, ['egirShip', other], data);
    assert.equal(both.ok, true, `阿戈尔+${other}: ${both.code}`);
    assert.ok(both.deck.length >= DECK_SIZE_MIN && both.deck.length <= DECK_SIZE_MAX, `阿戈尔+${other}: ${both.deck.length} 张`);
    assert.deepEqual(validateDeck(both.deck, both.fields, data), { ok: true, code: null, detail: '' });
  }
  // GDD A6 已被业主 2026-12-18 裁决作废：兜底【协防】等「没有任何大盟约字段」的干员现在按泛用组件进卡组（L3 豁免）。
  // 仍然成立的是 L2 —— emptyShip 不是可声明的字段。
  const fallbackOnly = Object.keys(data.chess)
    .filter((id) => Array.isArray(data.chess[id].bonds) && data.chess[id].bonds.length === 1 && data.chess[id].bonds[0] === 'emptyShip');
  assert.equal(fallbackOnly.length, 5, 'the pool has 5 协防-only operators');
  const deck = referenceDeck();
  assert.equal(validateDeck(deck, FIELDS, data).ok, true);
  for (const id of fallbackOnly) assert.equal(validateDeck(swapped(deck, 0, id), FIELDS, data).ok, true, id);
  assert.equal(validateDeck(deck, ['emptyShip'], data).code, DECK_CODES.FIELDS, '协防 is not a declarable field');
  assert.equal(validateDeck(deck, [FIELDS[0], 'emptyShip'], data).code, DECK_CODES.FIELDS);
  // 全部 32 名无大盟约字段干员都按泛用合法，并且照常计入 L7 的 40%
  const unaligned = Object.keys(data.chess).filter((id) => !(data.chess[id].bonds || []).some((bond) => isField(bond)));
  assert.equal(unaligned.length, 32);
  for (const id of unaligned) assert.equal(validateDeck(swapped(deck, 0, id), FIELDS, data).ok, true, id);
  const generics = [...unaligned.slice(0, 16), ...chessPool(FIELDS).slice(0, 21), ...spellsOf(FIELDS[0]).slice(0, 3)];
  assert.equal(generics.length, 40);
  assert.equal(validateDeck(generics, FIELDS, data).ok, true, '16 泛用干员 + 21 本家 + 3 魔陷 仍过 L7（37/40）');
});

// ---- the deterministic auto build -----------------------------------------------------------------------------------

test('buildDeckForSeat: same seed ⇒ the same deck, byte for byte', () => {
  const a = buildDeckForSeat(20261212, FIELDS, data);
  const b = buildDeckForSeat(20261212, FIELDS, data);
  assert.deepEqual(a.deck, b.deck);
  assert.deepEqual(a.fields, b.fields);
  assert.equal(a.ok, true);
  // every field pair / every field alone builds the same way twice
  for (const field of FIELD_TABLE) {
    const one = buildDeckForSeat(77, [field], data);
    const two = buildDeckForSeat(77, [field], data);
    assert.deepEqual(one.deck, two.deck, `${field}: deterministic`);
  }
});

test('buildDeckForSeat: a different seed or different fields ⇒ a different deck', () => {
  const a = buildDeckForSeat(1, FIELDS, data);
  const b = buildDeckForSeat(2, FIELDS, data);
  assert.notDeepEqual(a.deck, b.deck, 'seed 1 vs 2');
  const c = buildDeckForSeat(1, ['steadShip', 'arcaneShip'], data);
  assert.notDeepEqual(a.deck, c.deck, 'another field pair');
  assert.deepEqual(c.fields, ['steadShip', 'arcaneShip'], 'the caller\'s fields are kept');
});

test('buildDeckForSeat: no fields ⇒ two drawn from the seed, and the result is legal', () => {
  for (const seed of [1, 2, 3, 42, 12345, 4294967294]) {
    const built = buildDeckForSeat(seed, null, data);
    assert.equal(built.fields.length, 2, `seed ${seed}: two fields`);
    for (const field of built.fields) assert.ok(FIELD_TABLE.includes(field), `seed ${seed}: ${field} is a deck field`);
    assert.equal(built.ok, true, `seed ${seed}: ${built.code}`);
    assert.deepEqual(validateDeck(built.deck, built.fields, data), { ok: true, code: null, detail: '' });
    assert.ok(built.deck.length >= DECK_SIZE_MIN && built.deck.length <= DECK_SIZE_MAX);
  }
});

test('buildDeckForSeat: the deck is ids only — no pool copy is taken (K1)', () => {
  const built = buildDeckForSeat(8, FIELDS, data);
  for (const id of built.deck) assert.equal(typeof id, 'string');
  // every id resolves in the pool, and no id is a duplicated reference to a piece (a deck is a list of card ids)
  for (const id of built.deck) assert.ok(data.chess[id] || data.items[id], `${id} resolves`);
});

// ---- the private view: duel rooms only ------------------------------------------------------------------------------

test('official room: no `duel` key in priv (the official private view is unchanged)', () => {
  const h = makeMatch({ fake: true, seed: 5 });
  h.start();
  const ps = h.ps('p_0');
  assert.equal(ps.deck, null, 'no deck in an official match');
  assert.deepEqual([...ps.deckFields], []);
  assert.equal(ps.deckSize(), 0);
  assert.deepEqual(ps.deckTop(5), []);
  const priv = ps.privateView();
  assert.equal(Object.hasOwn(priv, 'duel'), false, 'priv must not grow a `duel` key');
  assert.equal(priv.duel, undefined);
  h.invariants();
  h.m.dispose();
});

test('duel room: priv.duel = { top, size, total, grave }, top ≤ 5 ids, size = 剩余张数, total = 构筑张数', () => {
  const h = makeMatch({
    mode: 'solo', difficulty: DUEL_DIFFICULTY, modeId: 'mode_single_duel', data, fake: true, seed: 5,
  });
  h.start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  const priv = ps.privateView();
  assert.ok(Object.hasOwn(priv, 'duel'), 'a duel room carries the key');
  // M1a shipped { top, size }; M1b added `total` (构筑张数) and `grave` (the 墓地区 view); M1c added `exile` (苏生离场
  // 去处), `summon` (通常召唤已用/上限) and `quota` (额外抽 / 洗切的已用/上限)
  assert.deepEqual(Object.keys(priv.duel).sort(), ['canRetire', 'counters', 'effects', 'exile', 'frozen', 'grave', 'log', 'quota', 'size', 'summon', 'top', 'total']);
  // M1c 三组新增键的初始值：R1 还没召唤过、除外区空、额度都还没用
  assert.deepEqual(priv.duel.exile, { count: 0, entries: [] });
  assert.deepEqual(priv.duel.summon, { used: 0, limit: 1 }, 'R1 通常召唤上限 1');
  assert.deepEqual(priv.duel.quota, { extraDraws: 0, extraDrawLimit: 1, shuffles: 0, shuffleLimit: 1 });
  // M1d-B: the activatable tuples. This harness match has no duel registry, so the K5 gate hides every one of them.
  assert.ok(Array.isArray(priv.duel.effects));
  assert.deepEqual(priv.duel.effects, [], "a match without the play set's registry exposes no effect");
  assert.ok(Array.isArray(priv.duel.top));
  assert.ok(priv.duel.top.length <= DECK_TOP_PREVIEW, `top ${priv.duel.top.length} ≤ ${DECK_TOP_PREVIEW}`);
  assert.equal(priv.duel.top.length, DECK_TOP_PREVIEW, 'a 40+ card deck fills the 5-slot preview');
  assert.equal(priv.duel.size, ps.deckSize());
  assert.equal(priv.duel.size, ps.deck.length);
  // two keys, two meanings: `total` is what was built (never moves), `size` is what is left (a draw shrinks it)
  assert.equal(priv.duel.total, ps.deckTotalSize());
  assert.ok(priv.duel.total >= DECK_SIZE_MIN && priv.duel.total <= DECK_SIZE_MAX, `total ${priv.duel.total}`);
  assert.ok(priv.duel.size <= priv.duel.total, `size ${priv.duel.size} ≤ total ${priv.duel.total}`);
  assert.equal(priv.duel.size, priv.duel.total - ps.round.draws, 'R1 已抽 4 张：size = total − 已抽');
  // index 0 = 牌库顶: the preview is the deck's head, in order
  assert.deepEqual(priv.duel.top, ps.deck.slice(0, DECK_TOP_PREVIEW));
  for (const id of priv.duel.top) assert.equal(typeof id, 'string', 'ids only — no card views');
  // 通常召唤额度：R1 起每回合一次
  assert.equal(ps.normalSummonLimit(1), 1);
  assert.equal(ps.normalSummonLimit(2), 1);
  assert.equal(ps.normalSummonLimit(15), 1);
  // the frame stays JSON-safe and the engine stays consistent with a deck in place
  h.invariants();
  h.m.dispose();
});

test('duel room: a seat-deck the lobby passes through is used when L1–L9 accept it, else the auto build takes over', () => {
  const built = buildDeckForSeat(99, FIELDS, data);
  assert.equal(built.ok, true);
  const seats = [
    { seat: 0, playerId: 'p_0', name: 'P0', isBot: false, connected: true },
    { seat: 1, playerId: 'p_1', name: 'P1', isBot: false, connected: true, deck: built.deck, deckFields: [...FIELDS] },
    // an ILLEGAL deck (3 cards) must never stop the match: it is refused and replaced by the auto build
    { seat: 2, playerId: 'p_2', name: 'P2', isBot: false, connected: true, deck: built.deck.slice(0, 3), deckFields: [...FIELDS] },
  ];
  const h = makeMatch({
    seats, difficulty: DUEL_DIFFICULTY, modeId: 'mode_multi_duel', data, fake: true, seed: 5,
  });
  h.start();
  const passed = h.ps('p_1');
  assert.deepEqual(passed.deck, built.deck, 'the accepted deck is the seat\'s own, in its order');
  assert.deepEqual([...passed.deckFields], [...FIELDS]);
  assert.equal(passed.deckRejected, null);
  const auto = h.ps('p_0');
  assert.notDeepEqual(auto.deck, built.deck, 'a seat without a deck gets the auto build');
  assert.equal(auto.deckTop(5).length, DECK_TOP_PREVIEW);
  const refused = h.ps('p_2');
  assert.equal(refused.deckRejected, DECK_CODES.SIZE, 'the rejected deck\'s code is kept, not thrown');
  assert.notDeepEqual(refused.deck, built.deck.slice(0, 3), 'the illegal deck is not used');
  assert.ok(refused.deck.length >= DECK_SIZE_MIN, 'the auto build replaced it');
  h.m.dispose();
});

test('自由构筑：三字段卡组（其中一个只投干员）走通 build → validate → 开局，字段不被截成两个', () => {
  // 业主 2026-12-12 口径：大盟约数量不限、无逐字段税。第三个字段「坚守」只多一个可匹配标签，卡组里可以一张它的
  // 本家魔陷都没有 —— 这正是 handoff/duel-field-plan.md「现行规则与规划的差异」点名要放开的那一条。
  const three = Object.freeze([...FIELDS, 'steadShip']);
  const built = buildDeckForSeat(20261212, [...three], data);
  assert.equal(built.ok, true, built.detail);
  assert.deepEqual([...built.fields], [...three], 'the builder keeps all three declarations');
  assert.ok(built.deck.length >= DECK_SIZE_MIN && built.deck.length <= DECK_SIZE_MAX, `${built.deck.length} 张`);
  assert.deepEqual(validateDeck(built.deck, [...three], data), { ok: true, code: null, detail: '' });
  // 「其中一个只投干员」的手工牌表：坚守声明在案，但一张坚守魔陷都不带 —— 逐字段税已取消，照样合法
  const onlyOperators = [...chessPool(FIELDS).slice(0, 31), ...equipPool().slice(0, 6), ...spellsOf('yanShip').slice(0, 3)];
  assert.equal(onlyOperators.length, DECK_SIZE_MIN);
  assert.deepEqual(onlyOperators.filter((id) => data.items[id]?.field === 'steadShip'), []);
  assert.equal(validateDeck(onlyOperators, [...three], data).ok, true, '第三个字段只投干员');
  // 提交 → 开局：seat.deckFields 带三个字段，initDeck 原样接受（不截断、不回落自动构筑）
  const seats = [
    { seat: 0, playerId: 'p_0', name: 'P0', isBot: false, connected: true },
    { seat: 1, playerId: 'p_1', name: 'P1', isBot: false, connected: true, deck: built.deck, deckFields: [...three] },
  ];
  const h = makeMatch({ seats, difficulty: DUEL_DIFFICULTY, modeId: 'mode_multi_duel', data, fake: true, seed: 9 });
  h.start();
  const ps = h.ps('p_1');
  assert.deepEqual(ps.deck, built.deck);
  assert.deepEqual([...ps.deckFields], [...three]);
  assert.equal(ps.deckRejected, null);
  h.invariants();
  h.m.dispose();
});

// ---- the lobby passthrough (M1a: `seat.deck` / `seat.deckFields`, gated on the room) --------------------------------

/** A Match stand-in that records the options the lobby handed it (nothing of the engine runs). */
class RecordingMatch {
  static seen = [];
  constructor(opts) { this.opts = opts; RecordingMatch.seen.push(opts); }
  start() {}
  dispose() {}
}

/** A silent log, and a recording one (the lobby's `warn` is where a refused passthrough leaves its trace). */
const QUIET_LOG = { info() {}, warn() {}, error() {}, debug() {} };
function recordingLog() {
  const warnings = [];
  return { warnings, log: { info() {}, warn(m) { warnings.push(String(m)); }, error() {}, debug() {} } };
}

/** A Lobby with one player and that player's session (the pattern of test/lobby-duel-room.test.js). */
function lobbyHarness(log = QUIET_LOG) {
  const registry = new SessionRegistry();
  const lobby = new Lobby({
    registry, log, MatchClass: RecordingMatch, content: { cs: 'a0'.repeat(32) }, getData,
    now: () => 1_000_000, seedFn: () => 4711,
  });
  const session = registry.create('DuelHost');
  session.connected = true;
  session.disconnectedAt = null;
  session.ws = { readyState: 1, bufferedAmount: 0, send() {}, terminate() {} };
  return { lobby, session };
}

/**
 * Store a deck where a future `room.deck` message would (照 room.setBans: the session AND its seat — `seatSettings` reads
 * the seat).
 */
function putDeck(lobby, session, deck, fields = FIELDS) {
  session.deck = deck;
  session.deckFields = [...fields];
  const seat = lobby.roomOf(session).seatOf(session.playerId);
  seat.deck = deck;
  seat.deckFields = [...fields];
}

test('lobby: a duel room hands `deck` / `deckFields` to the seat, an official room never does', () => {
  const deck = buildDeckForSeat(4, FIELDS, data).deck;
  // ---- a duel room passes the seat's deck through ----
  {
    const { lobby, session } = lobbyHarness();
    assert.deepEqual(lobby.create(session, { mode: 'solo', difficulty: DUEL_DIFFICULTY }), { ok: true });
    putDeck(lobby, session, deck);
    assert.deepEqual(lobby.start(session), { ok: true });
    const opts = RecordingMatch.seen[RecordingMatch.seen.length - 1];
    assert.equal(opts.difficulty, DUEL_DIFFICULTY);
    assert.deepEqual(opts.seats[0].deck, deck, 'the seat carries the deck, in its order');
    assert.deepEqual([...opts.seats[0].deckFields], [...FIELDS]);
  }
  // ---- an official room hands null, whatever the seat holds ----
  {
    const { lobby, session } = lobbyHarness();
    assert.deepEqual(lobby.create(session, { mode: 'solo', difficulty: 'NORMAL' }), { ok: true });
    putDeck(lobby, session, deck);
    assert.deepEqual(lobby.start(session), { ok: true });
    const opts = RecordingMatch.seen[RecordingMatch.seen.length - 1];
    assert.equal(opts.difficulty, 'NORMAL');
    assert.equal(opts.seats[0].deck, null, 'an official seat never carries a deck');
    assert.equal(opts.seats[0].deckFields, null);
  }
});

test('lobby: a seat deck past L1\'s ceiling is REFUSED and logged, never truncated (M1a 审查 未验证 2)', () => {
  // L1's ceiling itself passes — the bound is `> DECK_SIZE_MAX`, not `>=`
  const sixty = buildDeckForSeat(0, FIELDS, data).deck;
  assert.equal(sixty.length, DECK_SIZE_MAX, 'seed 0 deals a full 60');
  {
    const { lobby, session } = lobbyHarness();
    assert.deepEqual(lobby.create(session, { mode: 'solo', difficulty: DUEL_DIFFICULTY }), { ok: true });
    putDeck(lobby, session, sixty);
    assert.deepEqual(lobby.start(session), { ok: true });
    const opts = RecordingMatch.seen[RecordingMatch.seen.length - 1];
    assert.deepEqual(opts.seats[0].deck, sixty, '60 cards pass through');
    assert.equal(Object.isFrozen(opts.seats[0].deck), true, 'the seat gets a frozen copy, not the caller\'s array');
    assert.deepEqual([...opts.seats[0].deckFields], [...FIELDS]);
  }
  // 61: refused — the seat carries no deck at all (the match auto-builds), and the L1 code is logged
  for (const length of [DECK_SIZE_MAX + 1, 5000]) {
    const { warnings, log } = recordingLog();
    const { lobby, session } = lobbyHarness(log);
    assert.deepEqual(lobby.create(session, { mode: 'solo', difficulty: DUEL_DIFFICULTY }), { ok: true });
    const long = Array.from({ length }, (_, i) => sixty[i % sixty.length]);
    putDeck(lobby, session, long);
    assert.deepEqual(lobby.start(session), { ok: true }, 'a refused deck never blocks the start');
    const opts = RecordingMatch.seen[RecordingMatch.seen.length - 1];
    assert.equal(opts.seats[0].deck, null, `${length} cards: refused, not truncated to 60`);
    assert.equal(opts.seats[0].deckFields, null, 'the fields of a refused deck are not handed over either');
    const line = warnings.find((m) => m.includes(DECK_CODES.SIZE));
    assert.ok(line, `${length} cards: logged with ${DECK_CODES.SIZE} — ${JSON.stringify(warnings)}`);
    assert.match(line, new RegExp(`\\b${length} cards\\b`), 'the log names the length it refused');
    assert.match(line, new RegExp(`${DECK_SIZE_MIN}.${DECK_SIZE_MAX}`), 'and the band it was measured against');
  }
  // an official room never logs and never carries one, whatever the length
  {
    const { warnings, log } = recordingLog();
    const { lobby, session } = lobbyHarness(log);
    assert.deepEqual(lobby.create(session, { mode: 'solo', difficulty: 'NORMAL' }), { ok: true });
    putDeck(lobby, session, [...sixty, sixty[0]]);
    assert.deepEqual(lobby.start(session), { ok: true });
    const opts = RecordingMatch.seen[RecordingMatch.seen.length - 1];
    assert.equal(opts.seats[0].deck, null);
    assert.equal(opts.seats[0].deckFields, null);
    assert.deepEqual(warnings, [], 'the official path is untouched: nothing to refuse, nothing logged');
  }
});

// ---- A27: the working tree ---------------------------------------------------------------------------------------

test('A27: duel leaves every file outside data/duelx unchanged', () => {
  assert.deepEqual(nonDuelData(ROOT), beforeDuel);
});

test('留场魔法：11 单轴和 55 双轴均能确定性构筑且可携带对应场地和永续', () => {
  let checks = 0;
  for (const [i, a] of CORE_FIELD_TABLE.entries()) for (const b of CORE_FIELD_TABLE.slice(i)) {
    const fields = [...new Set([a, b])];
    const built = buildDeckForSeat(1701, fields, data);
    assert.ok(built.ok, fields.join('/'));
    assert.deepEqual(buildDeckForSeat(1701, fields, data).deck, built.deck);
    const supports = Object.values(data.items).filter((p) => fields.includes(p.field)
      && ['FIELD', 'CONTINUOUS'].includes(p.spellType)).map((p) => p.id);
    assert.equal(supports.length, fields.length * 2);
    const deck = [...built.deck];
    for (const id of supports) if (!deck.includes(id)) {
      const replace = deck.findIndex((k) => ['SPELL', 'TRAP'].includes(data.items[k]?.itemType) && !supports.includes(k));
      assert.ok(replace >= 0);
      deck[replace] = id;
    }
    assert.ok(validateDeck(deck, fields, data).ok);
    checks++;
  }
  assert.equal(checks, 66);
});
