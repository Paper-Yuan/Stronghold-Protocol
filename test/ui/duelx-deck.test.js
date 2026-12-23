import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as server from '../../server/duelx/deck.js';
import { loadDuelx } from '../../server/duelx/index.js';
import { validateC2S } from '../../shared/protocol.js';
import { cardArt, DUEL_FIELDS } from '../../public/js/ui/duelx/deckCards.js';
import * as model from '../../public/js/ui/duelx/deckModel.js';
import { buildDeckForSeat, completeDeck } from '../../public/js/ui/duelx/deckBuild.js';

const table = (key) => JSON.parse(readFileSync(new URL('../../data/duelx/' + key + '.json', import.meta.url), 'utf8'));
const index = model.createDeckIndex({ chess: table('chess'), items: table('items') });
const data = loadDuelx();
const fields = ['yanShip', 'skillfulShip'];
const roster = index.roster(fields);
const spells = fields.flatMap((field) => index.spells(field).slice(0, 4));
const equips = index.equips.slice(0, 3);
const deck = [...roster.slice(0, 18), ...spells, ...spells, ...equips, ...equips];

function compare(ids, declared, code) {
  const expected = server.validateDeck(ids, declared, data);
  assert.equal(expected.code, code, expected.detail);
  assert.deepEqual(model.validateDeck(ids, declared, index), expected);
  const report = model.diagnoseDeck(ids, declared, index);
  for (const issue of report.issues) assert.ok(model.deckHint(issue, index));
  return report;
}

test('DUEL 客户端索引、筛选、全量配额和多字段干员同名统计', () => {
  for (const key of Object.keys(model).filter((k) => /^[A-Z_]+$/.test(k))) assert.deepEqual(model[key], server[key], key);
  assert.deepEqual(new Set(DUEL_FIELDS), new Set(model.FIELD_TABLE));
  assert.equal(index.cards.length, 367);
  // 泛用桶 = 4 泛用装备魔法 + 16 泛用魔陷 + 32 名无大盟约字段干员（69 件空白装备已剔除）
  assert.equal(model.filterCards(index, { fields: ['generic'], golden: false }).length, 52);
  const unaligned = model.filterCards(index, { fields: ['generic'], kind: 'chess', golden: false });
  assert.equal(unaligned.length, 32);
  for (const c of unaligned) {
    assert.deepEqual(c.fields, []);
    assert.equal(c.generic, true, c.id);
    assert.equal(model.fitsFields(c, fields), true, c.id);
    assert.equal(model.diagnoseDeck([], fields, index).cardStatus(c.id).eligible, true, c.id);
  }
  assert.equal(model.filterCards(index, { kind: 'chess', hasEffect: true }).length, 219);
  assert.equal(model.filterCards(index, { kind: 'chess', hasEffect: false }).length, 0);
  assert.equal(model.filterCards(index, { kind: 'trap', fields: ['generic'] }).length, 6);
  assert.equal(model.filterCards(index, { kind: 'spell', fields: ['yanShip'], keyword: ' 岁序旧约 ' }).length, 1);
  assert.deepEqual(model.filterCards(index, { keyword: 'reorderTOP' }), []);
  assert.equal(model.filterCards(index, { hasEffect: false }).length, 0);
  for (const field of model.FIELD_TABLE) {
    assert.equal(model.filterCards(index, { fields: [field] }).filter((c) => c.spell && !c.equipSpell).length, server.CORE_FIELD_TABLE.includes(field) ? 7 : 4);
    for (let tier = 1; tier <= 6; tier++) {
      const rows = model.filterCards(index, { fields: [field], tier, kind: 'chess' });
      for (const c of rows) {
        assert.equal(c.tier, tier);
        assert.ok(c.fields.includes(field));
        const core = c.fields.some((f) => server.CORE_FIELD_TABLE.includes(f));
        assert.equal(c.cap, (core ? server.CORE_TIER_COPY_CAP : server.TIER_COPY_CAP)[tier - 1]);
      }
    }
  }
  const report = compare(deck, fields, null);
  assert.equal(report.curve.reduce((a, b) => a + b), 18);
  assert.equal(report.spells, 22);
  assert.equal(report.equipSpells, 6);
  assert.equal(report.fieldKinds.get(fields[0]).size, 4);
  assert.equal(report.cardStatus(equips[0]).remaining, 0);
  const mixed = index.get('p2:char_4122_grabds');
  assert.equal(model.diagnoseDeck([mixed.id], ['skillfulShip'], index).cardStatus(mixed.id).remaining, 2);
});

test('装备魔法属于魔法，各盟约受 L3 限制并计入本家，泛用只补总数，原装配类型保留', () => {
  const all = model.filterCards(index, { kind: 'equipSpell' });
  assert.equal(all.length, 31);
  assert.equal(model.filterCards(index, { kind: 'equipSpell', hasEffect: true }).length, 31);
  assert.equal(model.filterCards(index, { kind: 'spell' }).length, 31 + 72);
  assert.equal(model.filterCards(index, { kind: 'normalSpell' }).length, 50);
  for (const kind of ['continuousSpell', 'fieldSpell']) assert.equal(model.filterCards(index, { kind }).length, 11);
  assert.ok(all.every((c) => c.kind === 'spell' && c.rec.itemType === 'EQUIP' && c.rec.duelCardType === 'SPELL'));
  assert.ok(!index.cards.some((c) => c.kind === 'equip'));
  assert.equal(all.filter((c) => c.generic).length, 4);
  for (const f of model.FIELD_TABLE) {
    const rows = model.filterCards(index, { fields: [f], kind: 'equipSpell', golden: false });
    assert.ok(rows.length > 0, f);
    for (const c of rows) {
      assert.equal(c.field, f);
      assert.deepEqual(c.rec.bonds, [f]);
      assert.ok(index.equipSpells([f]).includes(c.id));
      assert.equal(model.fitsFields(c, fields), true);
    }
  }
  const [yan, skill] = fields.map((f) => model.filterCards(index, { fields: [f], kind: 'equipSpell', golden: false })[0].id);
  const base = [...roster.slice(0, 19), ...roster.slice(0, 18)];
  const ok = compare([...base, yan, skill, equips[0]], fields, null);
  assert.equal(ok.kinds.spell, 3);
  assert.equal(ok.equipSpells, 3);
  assert.equal(ok.staples, 0);
  // 无逐字段税：只带一个字段的装备魔法 + 3 张装备也算「魔陷 ≥3」，不再要求第二个字段的本家魔陷
  compare([...base, yan, ...equips.slice(0, 2)], fields, null);
  compare([...base, yan, skill, all.find((c) => c.field === 'egirShip').id], fields, null);
});

test('DUEL L1–L9 逐项对拍错误优先级、精确 detail、配额边界和短卡组诊断', () => {
  const c = server.DECK_CODES;
  compare(null, fields, c.SIZE);
  compare(deck.slice(1), fields, c.SIZE);
  compare([...deck, ...deck.slice(0, 21)], fields, c.SIZE);
  compare(deck, [], null);
  for (const invalid of [['emptyShip'], [fields[0], fields[0]], [...server.FIELD_TABLE, 'raidShip']]) compare(deck, invalid, c.FIELDS);
  const replace = (...ids) => [...ids, ...deck.slice(ids.length)];
  const magic = Object.keys(data.items).find((id) => data.items[id].itemType === 'MAGIC');
  compare(replace(magic), fields, c.OFF_FIELD);
  compare(replace('missing', magic), fields, c.OFF_FIELD);
  compare(replace('missing'), fields, c.UNKNOWN);
  for (const id of roster) {
    const count = index.get(id).cap;
    const base = [...roster.filter((v) => v !== id).slice(0, 18), ...deck.slice(18)];
    for (const n of [count, count + 1]) compare([...Array(n).fill(id), ...base.slice(n)], fields, n === count ? null : c.COPY_CAP);
  }
  compare(replace(spells[0]), fields, c.SPELL_COPY);
  const staples = index.staples.slice(0, 3);
  compare([...roster.slice(0, 18), ...staples, ...staples, index.staples[3], ...deck.slice(25)], fields, null);
  compare(replace(...Array(3).fill(staples[0])), fields, c.STAPLE);
  compare([...roster.slice(0, 18), ...staples, ...staples, ...deck.slice(24)], fields, null);
  // 第三个字段/无本家魔陷都合法（大盟约数量不限 + 无逐字段税）
  compare([...roster.slice(0, 18), ...roster.slice(0, 16), ...staples, ...staples], fields, null);
  compare([...roster.slice(0, 20), ...roster.slice(0, 18), spells[0], spells[4]], fields, c.SPELL_POOL);
  compare([...roster.slice(0, 12), ...staples, ...staples, ...deck.slice(18)], fields, c.CHESS_RATIO);
  compare(replace(index.equipSpells(fields).find((id) => !equips.includes(id))), fields, c.EQUIP);
  assert.equal(index.cards.some((v) => v.golden && v.equipSpell), false);
  const triple = [...deck];
  triple[triple.length - 1] = equips[0];
  compare(triple, fields, c.EQUIP);
  const short = compare([magic, 'missing', ...Array(3).fill(spells[0])], fields, c.SIZE);
  // SPELL_POOL 的「无本家魔陷」分支已随逐字段税一起下线（上面的 compare 钉的是张数下限）
  for (const code of [c.OFF_FIELD, c.UNKNOWN, c.SPELL_COPY, c.CHESS_RATIO]) assert.ok(short.issues.some((v) => v.code === code));
});

test('DUEL 全 17 单字段与 136 双字段逐张对拍，补全保留草稿顺序并通过服务端和协议', () => {
  const all = server.FIELD_TABLE;
  const sets = all.flatMap((f, i) => [[f], ...all.slice(i + 1).map((g) => [f, g])]);
  assert.equal(sets.length, 153);
  for (const declared of [null, ...sets]) {
    for (const seed of [0, 8, 0xffffffff]) {
      const actual = buildDeckForSeat(seed, declared, index);
      assert.deepEqual(actual, server.buildDeckForSeat(seed, declared, data));
      compare(actual.deck, actual.fields, null);
      assert.equal(validateC2S({ t: 'room.setDeck', deck: actual.deck, fields: actual.fields }), null);
    }
    if (!declared) continue;
    const draft = Object.freeze(buildDeckForSeat(42, declared, index).deck.slice(0, 17));
    const max = Math.min(60, model.capacityOf(index, declared).max);
    for (const size of [40, max]) {
      const built = completeDeck(11, declared, draft, index, size);
      assert.ok(built.ok, built.detail);
      assert.deepEqual(built, completeDeck(11, declared, draft, index, size));
      assert.equal(built.size, size);
      assert.deepEqual(built.deck.slice(0, draft.length), draft);
      compare(built.deck, declared, null);
    }
  }
});

test('DUEL 补全不覆盖非法草稿，容量不足、缺本家（已不违法）和已合法卡组均有明确结果', () => {
  const bad = [...deck, spells[0]];
  const rejected = completeDeck(5, fields, bad, index);
  assert.equal(rejected.code, server.DECK_CODES.SPELL_COPY);
  assert.deepEqual(rejected.deck, bad);
  assert.deepEqual(completeDeck(5, fields, deck, index).deck, deck);
  const missing = [...roster.slice(0, 18), ...roster.slice(0, 18), ...index.staples.slice(0, 4)];
  const fixed = completeDeck(5, fields, missing, index);
  // 4 张泛用魔陷已满足「魔陷 ≥3」，没有逐字段税要补 —— 40 张原样通过
  assert.equal(fixed.size, server.DECK_SIZE_MIN);
  compare(fixed.deck, fields, null);
  const full = completeDeck(5, ['iberiaShip'], [], index, 60);
  assert.equal(full.deck.length, 60);
  compare(full.deck, ['iberiaShip'], null);
  const small = { chess: {}, items: data.items };
  const reduced = model.createDeckIndex(small);
  assert.deepEqual(buildDeckForSeat(8, fields, reduced), server.buildDeckForSeat(8, fields, small));
});

test('full card art uses the pool ID and leaves portrait fallback available', () => {
  for (const [key, kind] of [['chess', 'chess'], ['items', 'item']]) {
    const [id, rec] = Object.entries(table(key))[0];
    const assets = { duelCards: { [id]: '/cards/test.webp' } };
    assert.deepEqual(cardArt(rec, kind, assets), { src: '/cards/test.webp', via: 'fullCard' });
    assert.notEqual(cardArt(rec, kind, {}).via, 'fullCard');
  }
});
