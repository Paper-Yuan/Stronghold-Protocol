import { t, tName } from '../../../shared/i18n.js';
// Browser mirror of server/duelx/deck.js. Keep the seeded order separate from
// deckCards.js's display order. The server revalidates every room.setDeck.
import { formatDuelEffect } from './effectText.js';
// 字段表只有一份（shared/duel-constants.js，浏览器侧是 public/shared/ 的副本）：服务端 server/duelx/fields.js 与
// 这里都 re-export 它。大盟约数量不限（业主 2026-12-12 自由构筑口径）⇒ 上限是表长 17，不是 2。
import { DUEL_CORE_FIELD_IDS, DUEL_FIELD_IDS, DUEL_MAX_DECK_FIELDS } from '../../../shared/duel-constants.js';

export const FIELD_TABLE = DUEL_FIELD_IDS;
export const CORE_FIELD_TABLE = DUEL_CORE_FIELD_IDS;
export const MAX_DECK_FIELDS = DUEL_MAX_DECK_FIELDS;
export const DECK_SIZE_MIN = 40;
export const DECK_SIZE_MAX = 60;
export const TIER_COPY_CAP = Object.freeze([2, 2, 2, 2, 2, 2]);
export const CORE_TIER_COPY_CAP = Object.freeze([3, 3, 3, 2, 2, 1]);
export const SPELL_COPY_CAP = 2;
export const STAPLE_COPY_CAP = 2;
export const STAPLE_TOTAL_CAP = Infinity;
export const EQUIP_COPY_CAP = 2;
export const EQUIP_TOTAL_CAP = 6;
export const SPELL_MIN_COPIES = 3;
export const SPELL_TARGET_SHARE = 0.25;
export const CHESS_MIN_SHARE = 0.4;
export const DECK_CODES = Object.freeze({
  SIZE: 'DECK_SIZE', FIELDS: 'DECK_FIELDS', OFF_FIELD: 'CARD_OFF_FIELD', COPY_CAP: 'CARD_COPY_CAP',
  SPELL_POOL: 'SPELL_POOL', SPELL_COPY: 'SPELL_COPY_CAP', STAPLE: 'STAPLE_CAP',
  CHESS_RATIO: 'CHESS_RATIO', EQUIP: 'EQUIP_CAP', UNKNOWN: 'UNKNOWN_CARD',
});

const isField = (f) => FIELD_TABLE.includes(f);
const fieldsOf = (rec) => Array.isArray(rec.bonds) ? rec.bonds.filter(isField) : [];
const tierOf = (rec) => Number.isInteger(rec.tier) ? Math.min(6, Math.max(1, rec.tier)) : 1;
export const isCoreField = (field) => CORE_FIELD_TABLE.includes(field);
export const copyCapOf = (rec) => (fieldsOf(rec).some(isCoreField) ? CORE_TIER_COPY_CAP : TIER_COPY_CAP)[tierOf(rec) - 1];
const normalize = (s) => s.normalize('NFKC').trim().toLowerCase();

function makeCard(id, rec, kind) {
  const fields = fieldsOf(rec);
  const coreFields = fields.filter(isCoreField);
  const minorFields = fields.filter((f) => !isCoreField(f));
  const spell = kind === 'spell' || kind === 'trap';
  const staple = spell && rec.staple === true;
  const equipSpell = rec.spellType === 'EQUIP';
  // 泛用 = 不绑定大盟约字段的卡：泛用魔陷、泛用装备魔法，以及没有大盟约字段的干员（业主 2026-12-18 解禁，
  // 服务端 L3 同一条豁免）。它们的界面上落在「泛用」这一档，可作泛用或跨字段组件。
  const generic = ((equipSpell || staple) || kind === 'chess') && !fields.length;
  const base = (!spell || equipSpell) && typeof rec.baseId === 'string' ? rec.baseId : id;
  const cap = kind === 'chess' ? copyCapOf(rec) : equipSpell ? EQUIP_COPY_CAP
    : staple ? STAPLE_COPY_CAP : spell ? SPELL_COPY_CAP : 0;
  const effects = rec.effects ?? (rec.effect ? [rec.effect] : []);
  // DUEL spells are authored separately. A matching official name may be unrelated.
  const name = spell && !equipSpell ? rec.name : tName(rec.name);
  const keywords = [id, name, rec.name, rec.appellation, rec.desc, rec.effectName, ...fields];
  if (coreFields.length) keywords.push(t('大盟约'));
  if (fields.length) keywords.push(t('盟约'));
  if (equipSpell) keywords.push(t('装备魔法'), generic ? t('泛用装备魔法') : t('盟约装备魔法'));
  for (const ef of effects) {
    const text = formatDuelEffect(ef);
    keywords.push(ef.op?.kind, ef.trigger, text.title, text.cond, text.costText, text.limitText);
  }
  return Object.freeze({
    id, rec, name, kind, base, fields: Object.freeze(fields),
    coreFields: Object.freeze(coreFields), minorFields: Object.freeze(minorFields),
    cap, spell, staple, generic, equipSpell,
    field: spell && !staple ? (isField(rec.field) ? rec.field : fields[0] ?? null) : null,
    tier: kind === 'chess' ? tierOf(rec) : rec.tier, golden: rec.isGolden === true,
    hasEffect: !!rec.equipmentKey || effects.length > 0, keywords: normalize(keywords.filter(Boolean).join(' ')),
  });
}

// Pass the result of ensureDuelPool()/duelPool(). The index owns no network or room state.
// Rebuild after a language change so effect keywords follow the active language.
export function createDeckIndex(pool) {
  if (!pool?.chess || !pool.items) throw new TypeError('Expected a loaded DUEL pool');
  const byId = new Map();
  for (const [id, rec] of Object.entries(pool.chess)) byId.set(id, makeCard(id, rec, 'chess'));
  for (const [id, rec] of Object.entries(pool.items)) {
    const type = rec.duelCardType ?? rec.itemType;
    const kind = ['SPELL', 'TRAP'].includes(type) ? type.toLowerCase() : 'other';
    byId.set(id, makeCard(id, rec, kind));
  }
  const all = [...byId.keys()].sort().map((id) => byId.get(id));
  const cards = Object.freeze(all.filter((c) => c.kind !== 'other'));
  const ids = (predicate) => Object.freeze(cards.filter(predicate).map((c) => c.id));
  const spells = new Map(FIELD_TABLE.map((f) => [f, ids((c) => c.field === f && !c.equipSpell)]));
  const fieldPool = new Map(FIELD_TABLE.map((f) => [f, ids((c) => c.field === f)]));
  return Object.freeze({
    cards, get: (id) => byId.get(id), spells: (field) => spells.get(field) ?? [],
    fieldPool: (field) => fieldPool.get(field) ?? [],
    staples: ids((c) => c.staple),
    equips: ids((c) => c.equipSpell && c.generic && !c.golden),
    equipSpells: (fields) => ids((c) => c.equipSpell && !c.golden && (c.generic || c.fields.some((f) => fields.includes(f)))),
    roster: (fields) => ids((c) => c.kind === 'chess' && c.fields.some((f) => fields.includes(f))),
  });
}

// Multiple fields use OR, different filter types use AND. "generic" is the no-大盟约 bucket: 泛用魔陷 / 泛用装备魔法 /
// 无大盟约字段的干员 (owner 2026-12-18 unlocked them, so the 泛用 filter is where they show up).
export function filterCards(index, { fields = [], kind, tier, hasEffect, keyword = '', golden } = {}) {
  const terms = normalize(keyword).split(/\s+/).filter(Boolean);
  return index.cards.filter((c) => (!fields.length || fields.some((f) => f === 'generic' ? c.generic : c.fields.includes(f)))
    && (!kind || c.kind === kind || (kind === 'equipSpell' && c.equipSpell)
      || (kind === 'fieldSpell' && c.rec.spellType === 'FIELD')
      || (kind === 'continuousSpell' && c.rec.spellType === 'CONTINUOUS')
      || (kind === 'normalSpell' && c.kind === 'spell' && !c.rec.spellType)) && (tier == null || c.tier === tier)
    && (hasEffect == null || c.hasEffect === hasEffect) && (golden == null || c.golden === golden)
    && terms.every((term) => c.keywords.includes(term)));
}

export function capacityOf(index, fields) {
  const chess = index.roster(fields).reduce((sum, id) => sum + index.get(id).cap, 0);
  const spells = fields.reduce((sum, f) => sum + SPELL_COPY_CAP * index.spells(f).length, 0);
  const staples = Math.min(STAPLE_TOTAL_CAP, STAPLE_COPY_CAP * index.staples.length);
  const equips = Math.min(EQUIP_TOTAL_CAP, EQUIP_COPY_CAP * index.equipSpells(fields).length);
  const max = Math.min(chess + spells + staples + equips, Math.floor(chess / CHESS_MIN_SHARE));
  return { chess, spells, staples, equips, max };
}

export function fitsFields(card, _fields) {
  return !!card && card.kind !== 'other';
}

const verdict = (issue) => issue ? { ok: false, code: issue.code, detail: issue.detail } : { ok: true, code: null, detail: '' };

// Retain the server's first-error order and exact technical detail for parity.
// The editor uses all issues (including on partial decks) and the structured counts.
export function diagnoseDeck(deck, fields, index) {
  const issues = [];
  const add = (code, detail, info = {}) => issues.push({ code, detail, ...info });
  const ids = Array.isArray(deck) ? deck : [];
  const n = ids.length;
  const declared = Array.isArray(fields) ? fields : [];
  if (!Array.isArray(deck)) add(DECK_CODES.SIZE, 'a deck is an array of pool ids');
  else if (n < DECK_SIZE_MIN || n > DECK_SIZE_MAX) {
    add(DECK_CODES.SIZE, `${n} cards; a deck is ${DECK_SIZE_MIN}–${DECK_SIZE_MAX}`);
  }
  const seen = new Set();
  if (declared.length > MAX_DECK_FIELDS) {
    add(DECK_CODES.FIELDS, `${declared.length} fields; a deck declares 0–${MAX_DECK_FIELDS}`);
  }
  for (const f of declared) {
    if (!isField(f)) add(DECK_CODES.FIELDS, `${String(f)} is not a deck field`, { field: f });
    else if (seen.has(f)) add(DECK_CODES.FIELDS, `${f} is declared twice`, { field: f });
    else seen.add(f);
  }
  const kinds = { chess: 0, spell: 0, trap: 0, other: 0, unknown: 0 };
  const curve = [0, 0, 0, 0, 0, 0];
  const counts = new Map();
  const groups = { chess: new Map(), spell: new Map(), equip: new Map() };
  const fieldKinds = new Map([...seen].map((f) => [f, new Set()]));
  const unknown = [];
  let staples = 0;
  let equipSpells = 0;
  for (const id of ids) {
    counts.set(id, (counts.get(id) || 0) + 1);
    const c = index.get(id);
    if (!c) { unknown.push(id); kinds.unknown++; continue; }
    kinds[c.kind]++;
    if (!fitsFields(c, declared)) {
      add(DECK_CODES.OFF_FIELD, `${id} is of ${c.fields.length ? c.fields.join('/') : 'no deck field'}; the deck is ${[...seen].join('+')}`, { id });
    }
    if (c.kind === 'other') continue;
    if (c.kind === 'chess') curve[c.tier - 1]++;
    if (c.staple) staples++;
    if (c.equipSpell) equipSpells++;
    if (c.spell) fieldKinds.get(c.field)?.add(id);
    const group = groups[c.equipSpell ? 'equip' : c.spell ? 'spell' : c.kind];
    if (!group.has(c.base)) group.set(c.base, { card: c, count: 0 });
    group.get(c.base).count++;
  }
  for (const [base, { card, count }] of groups.chess) {
    if (count > card.cap) add(DECK_CODES.COPY_CAP, `${base} ×${count}; its tier allows ${card.cap}`, { id: card.id, count, cap: card.cap });
  }
  const spells = kinds.spell + kinds.trap;
  // 无逐字段税（handoff/duel-fusion/rules.md「统一裁定」）：声明了字段不等于要带它的本家魔陷，只剩全卡组的张数下限。
  if (spells < SPELL_MIN_COPIES) add(DECK_CODES.SPELL_POOL, `${spells} 魔陷; a deck holds at least ${SPELL_MIN_COPIES}`);
  for (const [id, { card, count }] of groups.spell) {
    if (count <= card.cap) continue;
    const info = { id, count, cap: card.cap };
    if (card.staple) add(DECK_CODES.STAPLE, `${id} ×${count}; a staple may be held ${card.cap} times`, info);
    else add(DECK_CODES.SPELL_COPY, `${id} ×${count}; a 魔陷 may be held ${card.cap} times`, info);
  }
  const chessMin = Math.ceil(n * CHESS_MIN_SHARE);
  if (kinds.chess < chessMin) {
    add(DECK_CODES.CHESS_RATIO, `${kinds.chess} operators; ${n} cards need at least ${chessMin} (${Math.round(CHESS_MIN_SHARE * 100)}%)`, { min: chessMin });
  }
  for (const [base, { card, count }] of groups.equip) {
    if (count > card.cap) add(DECK_CODES.EQUIP, `${base} ×${count}; an 装备 may be held ${card.cap} times`, { id: card.id, count, cap: card.cap });
  }
  if (equipSpells > EQUIP_TOTAL_CAP) add(DECK_CODES.EQUIP, `${equipSpells} 装备; a deck holds at most ${EQUIP_TOTAL_CAP}`, { count: equipSpells, cap: EQUIP_TOTAL_CAP });
  for (const id of unknown) add(DECK_CODES.UNKNOWN, `${String(id)} resolves to no 干员 / 魔陷 / 装备 in this data set`, { id });

  function cardStatus(id) {
    const card = index.get(id);
    const entry = card && groups[card.equipSpell ? 'equip' : card.spell ? 'spell' : card.kind]?.get(card.base);
    const count = entry?.count ?? 0;
    const cap = entry?.card.cap ?? card?.cap ?? 0;
    const quota = card?.staple ? STAPLE_TOTAL_CAP - staples : card?.equipSpell ? EQUIP_TOTAL_CAP - equipSpells : DECK_SIZE_MAX;
    const eligible = fitsFields(card, declared);
    const remaining = eligible ? Math.max(0, Math.min(cap - count, quota, DECK_SIZE_MAX - n)) : 0;
    return { eligible, count, cap, remaining };
  }
  return { ...verdict(issues[0]), issues, size: n, kinds, curve, counts, fieldKinds, spells, staples, equipSpells, chessMin, cardStatus };
}

export function validateDeck(deck, fields, index) {
  return verdict(diagnoseDeck(deck, fields, index).issues[0]);
}

// Keep wire-compatible English diagnostics out of the rendered interface.
export function deckHint(issue, index) {
  if (!issue?.code) return '';
  if (issue.id && issue.cap) return t('「{name}」最多放入 {cap} 张', { name: index.get(issue.id).name, cap: issue.cap });
  switch (issue.code) {
    case DECK_CODES.SIZE: return t('主卡组需要 40–60 张卡');
    case DECK_CODES.FIELDS: return t('请至少选择 1 个字段');
    case DECK_CODES.OFF_FIELD: return t('「{name}」不属于所选字段', { name: index.get(issue.id).name });
    case DECK_CODES.SPELL_POOL: return t('魔法与陷阱合计至少 3 张');
    case DECK_CODES.EQUIP: return t('装备魔法合计最多 6 张');
    case DECK_CODES.CHESS_RATIO: return t('干员占比至少 40%');
    default: return t('卡池中没有这张卡');
  }
}
