// The browser's /sim/rng.js is the same deterministic implementation used by the server.
import { createRng, deriveSeed } from '../../../sim/rng.js';
import {
  FIELD_TABLE, DECK_CODES, DECK_SIZE_MIN, DECK_SIZE_MAX, CHESS_MIN_SHARE, EQUIP_COPY_CAP,
  MAX_DECK_FIELDS, SPELL_MIN_COPIES, SPELL_TARGET_SHARE, capacityOf, diagnoseDeck, validateDeck,
} from './deckModel.js';

const stream = (seed, key) => createRng(deriveSeed(seed, 'duel:deck:' + key));

function pickFields(seed, index) {
  const fields = stream(seed, 'fields').shuffle([...FIELD_TABLE]);
  for (let i = 0; i < fields.length; i++) {
    for (const second of fields.slice(i + 1)) {
      const pair = [fields[i], second];
      if (capacityOf(index, pair).max >= DECK_SIZE_MIN) return pair;
    }
  }
  return fields.slice(0, 2);
}

function result(deck, fields, index) {
  return { ...validateDeck(deck, fields, index), deck, fields: [...fields], size: deck.length };
}

// Keep the server's category budgets, independent random streams and insertion order.
export function buildDeckForSeat(seed, fields, index) {
  // 大盟约数量不限：上限就是字段表长；L2 才是规则的归属，这里的 slice 只防越界。
  const declared = Array.isArray(fields) ? fields.filter((f) => typeof f === 'string').slice(0, MAX_DECK_FIELDS) : [];
  const use = declared.length ? declared : pickFields(seed, index);
  const cap = capacityOf(index, use);
  const wanted = DECK_SIZE_MIN + stream(seed, 'size').int(DECK_SIZE_MAX - DECK_SIZE_MIN + 1);
  const size = Math.max(DECK_SIZE_MIN, Math.min(wanted, cap.max));
  const nonChess = size - Math.ceil(size * CHESS_MIN_SHARE);
  const equips = Math.min(cap.equips, nonChess - SPELL_MIN_COPIES);
  const budget = Math.min(Math.max(SPELL_MIN_COPIES, Math.round(size * SPELL_TARGET_SHARE)), nonChess - equips);
  // 字段多到超过魔陷预算时，这个「每字段先留一张本家魔陷」的偏好夹到 0 —— 它是构筑偏好，不是 L5 的税。
  const reserve = Math.min(cap.staples, Math.floor(budget / 4), Math.max(0, budget - use.length));
  let spells = Math.min(cap.spells, budget - reserve);
  let staples = Math.min(cap.staples, budget - spells);
  const chess = Math.min(cap.chess, size - equips - spells - staples);
  const slots = size - equips - chess;
  spells = Math.min(cap.spells, slots - staples);
  staples = Math.min(cap.staples, slots - spells);

  const deck = [];
  for (const id of stream(seed, 'chess').shuffle([...index.roster(use)])) {
    if (deck.length >= chess) break;
    const count = Math.min(index.get(id).cap, chess - deck.length);
    for (let i = 0; i < count; i++) deck.push(id);
  }
  const rng = stream(seed, 'spells');
  const lists = use.map((f) => rng.shuffle([...index.spells(f)]));
  const rotation = [];
  for (let i = 0; lists.some((list) => i < list.length); i++) {
    for (const list of lists) if (i < list.length) rotation.push(list[i]);
  }
  const generic = stream(seed, 'staples').shuffle([...index.staples]);
  for (let i = 0; i < spells; i++) deck.push(rotation[i % rotation.length]);
  for (let i = 0; i < staples; i++) deck.push(generic[i % generic.length]);
  let left = Math.min(cap.equips, size - deck.length);
  for (const id of stream(seed, 'equip').shuffle([...index.equipSpells(use)])) {
    if (!left) break;
    const count = Math.min(EQUIP_COPY_CAP, left);
    for (let i = 0; i < count; i++) deck.push(id);
    left -= count;
  }
  return result(stream(seed, 'order').shuffle(deck), use, index);
}

// Append only. Without a target, stop at the first legal size. Failed attempts never
// replace or trim a draft, even if the requested target is above a small field's capacity.
export function completeDeck(seed, fields, draft, index, target = null) {
  const report = diagnoseDeck(draft, fields, index);
  const original = Array.isArray(draft) ? [...draft] : [];
  const declared = Array.isArray(fields) ? fields : [];
  const fail = (issue) => ({ ok: false, code: issue.code, detail: issue.detail, deck: original, fields: [...declared], size: original.length });
  const blocking = report.issues.find(({ code }) => ![DECK_CODES.SIZE, DECK_CODES.SPELL_POOL, DECK_CODES.CHESS_RATIO].includes(code));
  if (blocking) return fail(blocking);
  if (!Array.isArray(draft) || original.length > DECK_SIZE_MAX) return fail(report);
  if (target != null && (!Number.isInteger(target) || target < Math.max(original.length, DECK_SIZE_MIN) || target > DECK_SIZE_MAX)) {
    return fail({ code: DECK_CODES.SIZE, detail: 'invalid completion size' });
  }
  if (report.ok && (target == null || target === original.length)) return result(original, fields, index);
  const deck = [...original];
  const sample = buildDeckForSeat(seed, fields, index);
  const rest = stream(seed, 'complete').shuffle(index.cards.filter((c) => !c.golden && report.cardStatus(c.id).eligible).map((c) => c.id));
  const order = [...new Set([...sample.deck, ...rest])];
  const max = target ?? DECK_SIZE_MAX;
  let current = report;
  function append(predicate) {
    if (deck.length >= max) return false;
    const id = order.find((key) => current.cardStatus(key).remaining > 0 && predicate(index.get(key)));
    if (!id) return false;
    deck.push(id);
    current = diagnoseDeck(deck, fields, index);
    return true;
  }
  // 无逐字段税：补全不再为每个声明字段硬塞一张本家魔陷，只保证全卡组 ≥3 张魔陷（下面那一循环）。
  while (current.spells < SPELL_MIN_COPIES) {
    if (!append((card) => card.spell)) return fail(current.issues.find((i) => i.code === DECK_CODES.SPELL_POOL));
  }
  const size = target ?? Math.max(DECK_SIZE_MIN, deck.length);
  while (current.kinds.chess < Math.ceil(Math.max(size, deck.length) * CHESS_MIN_SHARE)) {
    if (!append((card) => card.kind === 'chess')) return fail({ code: DECK_CODES.CHESS_RATIO, detail: 'insufficient operator capacity' });
  }
  while (deck.length < size) {
    if (!append(() => true)) return fail({ code: DECK_CODES.SIZE, detail: 'insufficient capacity' });
  }
  return current.ok ? result(deck, fields, index) : fail(current);
}
