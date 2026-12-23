// test/duelx.test.js — 决斗模拟's merged pool (data/duelx/, M0): the merge口径, reference closure, the config.version
// trap, and the guarantee that the official data is untouched.
//
// The pool is a derived table: this suite rebuilds it in memory from the three built periods with
// server/duelx/merge.js and compares the result with the committed files byte for byte, so a stale data/duelx/ (after
// regenerating a period, or after a rule change) fails here instead of in a match. Nothing in the suite writes a file.
//
// Run: node --test test/duelx.test.js (build the pool first with `node tools/build-duelx.mjs`).

import { test } from 'node:test';
import { spellFixture } from './helpers/duelSpells.js';
import { operatorFixture } from './helpers/duelOperators.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DUELX_FILES, DUELX_PERIODS, canonicalOperators, isPooledOperator, mergeDuelx } from '../server/duelx/merge.js';
import { spellTrapRecords } from '../server/duelx/spellCards.js';
import { CORE_FIELD_TABLE, FIELD_TABLE, FIELD_NAMES } from '../server/duelx/fields.js';
import { isShopItem } from '../server/sim/simdata.js';
import { getData } from '../server/data.js';
import { DUELX_DIR, DUELX_ROOM_MODE, dataForRoom, duelRegistryFor, duelxDataPath, isDuelRoom, loadDuelx, resetDuelx } from '../server/duelx/index.js';
import { OPERATOR_COMBAT_EFFECTS, OPERATOR_PREP_EFFECTS, allDuelEffects, effectsForChess, spellEffectFor, spellEffectsFor, validateDuelEffect } from '../server/duelx/effects.js';
import { duelPeriodItems } from '../tools/duel-period-items.mjs';
import { MetaRegistry, createRegistry, getDefaultRegistry } from '../server/match/effectsMeta.js';
import { DUEL_MODE_IDS } from '../shared/duel-constants.js';
import { GameData, itemKey } from '../server/match/gamedata.js';
import { setGameData } from '../server/sim/content/support/index.js';
import { hasBattleEffect } from '../server/sim/content/items/battle.js';
import { setupMatchWaves, buildNormalWave, buildBossWave } from '../server/match/waves.js';
import { createRng } from '../server/sim/rng.js';
import { bossPoolHp, hiddenEligible } from '../server/match/finalAssault.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const OUT = join(DATA, 'duelx');

/** A period directory under data/ (第二期 is the top level itself). */
const PERIOD_DIR = Object.freeze({
  p1: join(DATA, 'versions', 'act1autochess'),
  p2: DATA,
  p3: join(DATA, 'versions', 'act3autochess-v3_1_1'),
});

/** The period tables the merge reads, parsed once for the whole file. */
const PERIODS = Object.fromEntries(DUELX_PERIODS.map((period) => {
  const dir = PERIOD_DIR[period];
  const read = (name) => {
    const file = join(dir, `${name}.json`);
    assert.ok(existsSync(file), `${file} is missing — build this period with tools/build-data.mjs`);
    return JSON.parse(readFileSync(file, 'utf8'));
  };
  const encounters = period === 'p3' ? Object.fromEntries(['bosses', 'enemies', 'stages', 'waves', 'factions', 'config'].map((k) => [k, read(k)])) : {};
  return [period, { ...encounters, chess: read('chess'), items: period === 'p2' ? duelPeriodItems(read('items')) : read('items'), bonds: read('bonds'), garrisons: read('garrisons'), tokens: read('tokens'), backups: read('backups') }];
}));
const BASE_CONFIG = JSON.parse(readFileSync(join(DATA, 'config.json'), 'utf8'));
const MERGED = mergeDuelx({ periods: PERIODS, baseConfig: BASE_CONFIG });
const POOL = Object.fromEntries(DUELX_FILES.map((name) => {
  const file = join(OUT, `${name}.json`);
  assert.ok(existsSync(file), `${file} is missing — run: node tools/build-duelx.mjs`);
  return [name, JSON.parse(readFileSync(file, 'utf8'))];
}));
const { chess: poolChess, items: poolItems, bonds: poolBonds, garrisons: poolGarrisons, tokens: poolTokens, config: poolConfig } = POOL;
/** 决斗模拟's 魔陷 roster (server/duelx/spellCards.js) — the records applyDuelContent appends to items.json. */
const SPELLS = spellTrapRecords();

/** Every pool key, sorted. */
const chessKeys = Object.keys(poolChess);

// ---- the pool files are what the rules produce ----------------------------------------------------------------

test('data/duelx holds exactly the generated pool files and nothing else', () => {
  const names = readdirSync(OUT).filter((n) => n.endsWith('.json')).sort();
  assert.deepEqual(names, DUELX_FILES.map((f) => `${f}.json`).sort());
  // No stray temp file from an interrupted atomic write.
  assert.deepEqual(readdirSync(OUT).filter((n) => !n.endsWith('.json')), []);
});

test('every pool file is byte-identical to a fresh merge (idempotent, no drift)', () => {
  for (const name of DUELX_FILES) {
    const committed = readFileSync(join(OUT, `${name}.json`), 'utf8');
    assert.equal(JSON.stringify(MERGED[name]), committed, `data/duelx/${name}.json is stale — run: node tools/build-duelx.mjs`);
  }
});

test('operators: 219 charIds, one record each, canonical p3 144 / p2 51 / p1 24', () => {
  assert.equal(chessKeys.length, 219);
  assert.deepEqual(MERGED.stats.canonical, { p3: 144, p2: 51, p1: 24 });
  const charIds = new Set();
  for (const key of chessKeys) {
    const [, charId] = key.split(':');
    assert.ok(/^p[123]$/.test(key.split(':')[0]), `${key}: key is p{n}:{charId}`);
    assert.equal(poolChess[key].charId, charId, `${key}: record charId matches its key`);
    assert.equal(poolChess[key].chessId, key, `${key}: the record names itself by its pool key`);
    assert.equal(poolChess[key].baseId, key, `${key}: a pooled record is its own base`);
    assert.equal(poolChess[key].isGolden, false, `${key}: no elite half in the pool`);
    assert.equal(poolChess[key].isDiy, false, `${key}: no 自选 record in the pool`);
    assert.ok(!/^chess_(?:ann|jibian|zj)_/.test(String(poolChess[key].chessId)), `${key}: no play-set copy`);
    assert.ok(Number.isFinite(poolChess[key].tier), `${key}: tier`);
    assert.ok(charIds.add(charId), `${charId} appears once`);
  }
});

test('operators: the same-period tie-break picks the higher tier', () => {
  // 第二期 puts 8 charIds on two chess slots (M0-SPEC §3.1); only the ones whose canonical period is 第二期 matter to the
  // pool — the others are overridden by 第三期 — so three records are decided by the tie-break.
  assert.equal(MERGED.stats.sameCharMultiSlot, 8);
  const cases = [['p2:char_1026_gvial2', 5], ['p2:char_128_plosis', 5], ['p2:char_4196_reckpr', 5]];
  for (const [key, tier] of cases) {
    assert.equal(poolChess[key]?.chessId, key);
    assert.equal(poolChess[key].tier, tier, `${key}: tier`);
    // the record really is the higher-tier slot the period offers
    const slots = Object.values(PERIODS.p2.chess).filter((r) => r.charId === key.split(':')[1] && isPooledOperator(r));
    assert.equal(slots.length, 2, `${key}: two slots in 第二期`);
    assert.ok(slots.every((r) => r.tier <= tier), `${key}: no slot is higher than ${tier}`);
    assert.ok(slots.some((r) => r.tier === tier), `${key}: the highest tier is the one the pool took`);
  }
});

test('operators: a later period wins over an earlier one, an earlier one fills the gap', () => {
  const canonical = canonicalOperators(PERIODS);
  const p3Chars = new Set(Object.values(PERIODS.p3.chess).filter((r) => isPooledOperator(r)).map((r) => r.charId));
  const p2Chars = new Set(Object.values(PERIODS.p2.chess).filter((r) => isPooledOperator(r)).map((r) => r.charId));
  for (const { charId, period } of canonical.values()) {
    if (p3Chars.has(charId)) assert.equal(period, 'p3', `${charId}: 第三期 has it, so 第三期 supplies it`);
    else if (p2Chars.has(charId)) assert.equal(period, 'p2', `${charId}: only 第二期 has it`);
    else assert.equal(period, 'p1', `${charId}: only 第一期 has it`);
  }
  // a 第一期-only operator really carries 第一期 content
  const p1Only = [...canonical.values()].filter((c) => c.period === 'p1');
  assert.equal(p1Only.length, 24);
  for (const { charId, record } of p1Only) {
    assert.equal(poolChess[`p1:${charId}`].name, record.name);
    assert.ok(!p2Chars.has(charId) && !p3Chars.has(charId), `${charId}: no pooled record in a later period`);
  }
});

// ---- items ------------------------------------------------------------------------------------------------------

test('items: 100 unique equip spells, six non-deck Arts and the authored spell roster', () => {
  const perPeriod = Object.fromEntries(DUELX_PERIODS.map((p) => [p, Object.keys(PERIODS[p].items).length]));
  assert.deepEqual(perPeriod, { p1: 90, p2: 133, p3: 117 });
  // + 决斗模拟's own 魔陷 roster, which applyDuelContent() appends (M1a; the next test checks it record by record)
  assert.equal(Object.keys(poolItems).length, 100 + 6 + Object.keys(SPELLS).length);
  assert.equal(Object.keys(SPELLS).length, 117);
  for (const [key, rec] of Object.entries(poolItems)) {
    if (key.startsWith('duelx:')) continue;
    const [period, itemId] = key.split(':');
    assert.ok(DUELX_PERIODS.includes(period), `${key}: period`);
    assert.equal(rec.id, key, `${key}: the record names itself by its pool key`);
    if (rec.equipmentKey) continue;
    assert.equal(BASE_PERIOD_ITEM(period, itemId)?.name, rec.name, `${key}: same record as its period`);
  }
});

test('装备魔法只保留每个名称的首个非精锐版本及装配条件，无旧整备或战斗效果', (t) => {
  const first = new Map();
  let elite = 0, duplicates = 0;
  for (const period of DUELX_PERIODS) {
    for (const id of Object.keys(PERIODS[period].items).sort()) {
      const src = BASE_PERIOD_ITEM(period, id);
      if (src.itemType !== 'EQUIP') continue;
      if (src.isGolden) { elite++; continue; }
      const name = src.name.trim();
      if (first.has(name)) { duplicates++; continue; }
      first.set(name, period + ':' + id);
    }
  }
  assert.deepEqual([elite, duplicates, first.size], [154, 80, 100]);
  const cards = Object.values(poolItems).filter((c) => c.itemType === 'EQUIP');
  assert.equal(cards.length, first.size);
  assert.equal(new Set(cards.filter((c) => c.equipmentKey).map((c) => c.equipmentKey)).size, 100);
  assert.equal(new Set(cards.map((c) => c.name)).size, first.size);
  assert.equal(cards.filter((c) => c.field === null).length, 68);
  assert.deepEqual(new Set(cards.map((c) => c.field).filter(Boolean)), new Set(FIELD_TABLE));
  const registry = duelRegistryFor({ difficulty: 'DUEL', modeId: 'mode_single_duel' });
  setGameData(loadDuelx());
  t.after(() => setGameData(null));
  for (const c of cards) {
    assert.equal(c.id, first.get(BASE_PERIOD_ITEM(...c.id.split(':')).name.trim()));
    const src = BASE_PERIOD_ITEM(...c.id.split(':'));
    const field = [src.requiresBondId, src.giveBondId].find((f) => FIELD_TABLE.includes(f)) ?? null;
    assert.equal(c.field, field);
    assert.deepEqual(c.bonds, field ? [field] : []);
    assert.equal(c.requiresBondId, src.requiresBondId ?? null);
    assert.deepEqual([c.duelCardType, c.spellType, c.kind], ['SPELL', 'EQUIP', 'passive']);
    assert.deepEqual([c.isGolden, c.mergeable, c.canGiveBond, c.giveBondId], [false, false, false, null]);
    assert.deepEqual([c.desc, c.descRaw, c.buffs, c.effects], [c.equipmentKey ? c.desc : '', c.equipmentKey ? c.desc : '', [], []]);
    if (c.equipmentKey) assert.match(c.desc, /①：/);
    for (const key of ['effect', 'effectId', 'effectRef', 'goldenId', 'fuseWith', 'fuseResult', 'upgradeChessId']) {
      assert.ok(!Object.hasOwn(c, key), c.id + '.' + key);
    }
    assert.equal(isShopItem(c), false);
    assert.equal(registry.has('item:' + itemKey(c.id)), false, c.name);
    assert.equal(hasBattleEffect(c), false, c.name);
  }
});

test('魔陷: 101 field cards and 16 staples share the six item safety flags', () => {
  const ids = Object.keys(poolItems).filter((id) => id.startsWith('duelx:')).sort();
  assert.deepEqual(ids, Object.keys(SPELLS).sort(), 'the pool holds exactly the roster of server/duelx/spellCards.js');
  const perField = new Map();
  for (const id of ids) {
    const rec = poolItems[id];
    const authored = SPELLS[id];
    assert.equal(rec.name, authored.name, `${id}: the pool holds the roster's record`);
    assert.equal(rec.baseId, id, `${id}: its own base`);
    assert.ok(rec.itemType === 'SPELL' || rec.itemType === 'TRAP', `${id}: itemType SPELL|TRAP (${rec.itemType})`);
    // the six flags: without them the engine reads a 魔陷 as equipment / a fusable copy (M1-PLAN §2「魔陷记录形态」)
    assert.equal(rec.mergeable, false, `${id}: mergeable`);
    assert.equal(rec.shopExcluded, true, `${id}: shopExcluded`);
    assert.equal(rec.canGiveBond, false, `${id}: canGiveBond`);
    assert.equal(rec.requiresBondId, null, `${id}: requiresBondId`);
    assert.deepEqual(rec.buffs, [], `${id}: buffs`);
    assert.equal(isShopItem(rec), false, `${id}: isShopItem (sim/simdata.js) never sells it`);
    // No elite half. Only the field roster contributes to field membership.
    assert.equal(rec.isGolden, false);
    assert.equal(rec.goldenId, null);
    if (rec.staple === true) {
      assert.match(id, /^duelx:staple_([1-9]|1[0-6])$/);
      assert.equal(rec.field, null);
      assert.deepEqual(rec.bonds, []);
    } else {
      assert.ok(rec.field);
      assert.deepEqual(rec.bonds, [rec.field]);
      perField.set(rec.field, (perField.get(rec.field) || 0) + 1);
    }
    if (['normalSpell', 'placeSpell'].includes(rec.effect?.op.kind)) {
      assert.equal(rec.itemType, 'SPELL');
      assert.deepEqual(spellEffectFor(id), rec.effect);
      assert.equal(rec.desc, rec.effect.op.text);
      continue;
    }
    if (rec.effect?.op.kind === 'setTrap') {
      assert.equal(rec.itemType, 'TRAP');
      assert.equal(rec.desc, rec.descRaw);
      assert.ok(rec.desc.endsWith(rec.effect.op.text));
      assert.deepEqual(spellEffectFor(id), rec.effect);
      assert.deepEqual(rec.effects, [validateDuelEffect(rec.effect)]);
      continue;
    }
    assert.deepEqual([rec.desc, rec.descRaw, rec.costText], ['', '', ''], id);
    assert.deepEqual([rec.effect, rec.effectId, rec.effectName], [null, null, null], id);
    assert.deepEqual(rec.effects, []);
    assert.equal(spellEffectFor(authored), null);
    assert.equal(spellEffectFor(id), null);
    assert.ok(Object.isFrozen(spellEffectsFor(id)));
    assert.deepEqual(spellEffectsFor(id), []);
    assert.deepEqual(allDuelEffects({}, { [id]: rec }), []);
  }
  assert.equal(perField.size, 17);
  assert.deepEqual([...perField.keys()].sort(), [...FIELD_TABLE].sort());
  for (const [field, n] of perField) assert.equal(n, CORE_FIELD_TABLE.includes(field) ? 7 : 4, field);
});

test('核心字段与合并池中有干员的核心盟约一致，末三字段完成定名', () => {
  const core = Object.keys(poolBonds).filter((id) => poolBonds[id].isCore === true && poolBonds[id].members.length);
  assert.equal(CORE_FIELD_TABLE.length, 11);
  assert.deepEqual([...CORE_FIELD_TABLE].sort(), core.sort());
  for (const field of ['ursusShip', 'lethaniaShip']) {
    assert.equal(FIELD_NAMES[field], poolBonds[field].name);
    const cards = Object.values(SPELLS).filter((rec) => rec.field === field);
    assert.deepEqual(cards.map((rec) => rec.cardClass), ['search', 'revive', 'continuous', 'trap', 'field', 'trap', 'trap']);
    assert.ok(cards.slice(0, 2).every((rec) => rec.effect.op.kind === 'normalSpell'));
  }
});

const historicalItems = spellFixture(poolItems);

test('历史样例 D1c 76 张卡全部定名，51 张字段魔法 62 条效果，11 组跨区共享', () => {
  const cards = Object.values(historicalItems).filter((r) => r.id.startsWith('duelx:'));
  const magic = cards.filter((c) => c.itemType === 'SPELL' && !c.staple);
  assert.equal(magic.length, 51);
  assert.equal(magic.flatMap((c) => c.effects).length, 62);
  assert.equal(cards.filter((c) => c.effects.length === 2).length, 11);
  assert.equal(new Set(cards.flatMap((c) => c.effects.map((e) => e.id))).size, 87);
  for (const c of cards) {
    assert.doesNotMatch(c.name + c.desc, /PLACEHOLDER|伊比利亚魔陷|炼金槽/);
    for (const ef of c.effects) {
      assert.equal(ef.limit.scope, 'cardName');
      assert.deepEqual(validateDuelEffect(ef), ef);
    }
    if (c.effects.length === 2) {
      const [front, back] = c.effects;
      assert.deepEqual(front.regions, ['hand']);
      assert.deepEqual(back.regions, ['grave']);
      assert.ok(back.cost.banishSelf);
      assert.ok(front.limit.sharedGroup);
      assert.deepEqual(back.limit, front.limit);
      assert.equal(front.limit.per, 'turn');
      assert.equal(front.limit.n, 1);
    }
  }
});

test('历史样例 D1b 20 张陷阱与 5 张泛用魔法均走卡名限次，设置费用与时机符合卡种', () => {
  const cards = Object.values(historicalItems).filter((r) => r.itemType === 'TRAP' || r.staple);
  assert.equal(cards.length, 25);
  assert.equal(cards.filter((c) => c.itemType === 'TRAP').length, 20);
  assert.equal(poolItems['duelx:trap_iberiaShip_4'].name, '消失的航迹');
  assert.equal(poolItems['duelx:trap_ursusShip_4'].name, '最后的军旗');
  assert.equal(poolItems['duelx:trap_lethaniaShip_4'].name, '末乐章');
  for (const c of cards) {
    assert.doesNotMatch(c.name + c.desc, /PLACEHOLDER/);
    assert.equal(c.desc, c.descRaw);
    assert.equal(c.desc, '');
    const ef = validateDuelEffect(c.effect);
    const game = /^duelx:staple_[2568]$/.test(c.id);
    assert.deepEqual(ef.limit, { scope: 'cardName', per: game ? 'game' : 'turn', n: 1 });
    if (c.itemType !== 'TRAP') continue;
    assert.equal(ef.phase, 'combat');
    assert.equal(ef.trigger, { exitZone: 'onExitWarning', trapLethal: 'onBeforeLethalDamage', trapLeak: 'onBeforeLeak' }[ef.op.kind]);
    assert.deepEqual(ef.cost, c.id === 'duelx:staple_8' ? { funds: 1, discard: 1 } : { funds: c.id === 'duelx:staple_7' ? 1 : 2 });
  }
});

test('泛用魔陷按编号追加，all 仅供 buffAtk 使用', () => {
  const ids = Array.from({ length: 8 }, (_, i) => `duelx:staple_${i + 1}`);
  assert.deepEqual(Object.keys(historicalItems).slice(-8), ids);
  const names = ['战术整备', '紧急再部署', '增援许可', '战略撤离', '总攻指令', '源石警戒装置', '迟滞防线', '饱和拦截'];
  const kinds = ['draw', 'revive', 'grantExtraNormal', 'bounceHand', 'buffAtk', 'trapLeak', 'trapLeak', 'trapLeak'];
  ids.forEach((id, i) => {
    const rec = historicalItems[id];
    assert.equal(rec.staple, true);
    assert.equal(rec.name, names[i]);
    assert.equal(rec.itemType, i < 5 ? 'SPELL' : 'TRAP');
    assert.equal(rec.effect.op.kind, kinds[i]);
    assert.equal(rec.effect.condition, null);
    assert.equal(rec.effect.phase, i < 4 ? 'prep' : 'combat');
    assert.equal(rec.effect.trigger, i < 5 ? 'onActivate' : 'onBeforeLeak');
    const ef = { ...rec.effect, op: { ...rec.effect.op, field: 'all' } };
    if (i === 4) assert.deepEqual(validateDuelEffect(ef), rec.effect);
    else assert.throws(() => validateDuelEffect(ef), /op\.field/);
  });
  assert.throws(() => spellEffectFor({ staple: true, id: 'duelx:staple_17' }), /unknown spell/);
});

test('历史测试样例：炎 21 名、32 条卡名限次效果，仅余为决斗限次，成长永续独立', () => {
  const yan = Object.values(operatorFixture(poolChess)).filter((c) => c.bonds.includes('yanShip'));
  const effects = yan.flatMap((c) => c.effects);
  assert.equal(yan.length, 21);
  assert.equal(effects.length, 32);
  for (const c of yan) {
    assert.ok(c.effects.length > 0, c.name);
    for (const ef of c.effects) {
      validateDuelEffect(ef);
      assert.equal(ef.phase, 'prep');
      assert.equal(ef.limit.scope, 'cardName');
      assert.equal(ef.limit.per, c.name === '余' ? 'game' : 'turn');
      assert.equal(ef.limit.n, 1);
    }
  }
  const growth = effects.filter((ef) => ef.limit.passive);
  assert.equal(growth.length, 3);
  assert.ok(growth.every((ef) => ef.op.cap === 5 && ef.op.key === 'veteran'));
});

test('DUEL 219 张干员卡效果与设计册登记一致，保留各期原生技能与天赋，使用精二满级满信赖满潜属性', () => {
  const canonical = canonicalOperators(PERIODS);
  assert.equal(chessKeys.length, 219);
  const authored = Object.values(OPERATOR_PREP_EFFECTS).flat();
  assert.equal(Object.keys(OPERATOR_PREP_EFFECTS).length, 219);
  assert.equal(authored.length, 267);
  assert.deepEqual(Object.keys(OPERATOR_COMBAT_EFFECTS), []);
  for (const key of chessKeys) {
    const rec = poolChess[key];
    const { period, record } = canonical.get(rec.charId);
    assert.equal(rec.sourcePeriod, period);
    assert.deepEqual(rec.effects, effectsForChess(key), key);
    for (const ef of rec.effects) {
      assert.equal(ef.limit.scope, 'cardName');
      assert.ok(rec.duelText.includes(ef.op.text));
    }
    assert.ok(rec.stats.maxHp > 0 && rec.stats.atk > 0 && rec.stats.bat > 0, key);
    assert.equal(Object.keys(rec.stats).length, 16);
    assert.equal(rec.potDown, undefined);
    if (rec.name === '煌') assert.deepEqual([rec.stats.maxHp, rec.stats.atk, rec.stats.def], [2821, 853, 415]);
    if (rec.name === '阿米娅') assert.equal(rec.stats.res, 28);
    for (const field of ['skills', 'skill', 'talents', 'trait', 'bonds', 'garrisonIds', 'tokens']) {
      assert.deepEqual(rec[field], record[field], key + '.' + field);
    }
  }
  assert.equal(MERGED.stats.effects, 117 + authored.length);
  assert.equal(MERGED.stats.spells, 117);
  const spells = allDuelEffects({}, poolItems);
  assert.equal(spells.length, 117);
  assert.deepEqual(allDuelEffects(poolChess, poolItems), allDuelEffects());
  const registry = duelRegistryFor({ difficulty: 'DUEL' });
  assert.equal(registry.keys().filter((key) => key.startsWith('effect:duelx.op_')).length, authored.length);
});

test('历史测试样例：四种战斗触发、整备效果及每人最多四条的契约仍可独立验证', () => {
  const fixtures = operatorFixture(poolChess);
  const all = allDuelEffects(fixtures, {});
  assert.equal(all.length, 78);
  assert.equal(Object.values(fixtures).filter((c) => c.effects.length).length, 62);
  const triggers = new Set();
  for (const c of Object.values(fixtures)) {
    assert.ok(c.effects.length <= 4);
    for (const ef of c.effects) {
      assert.equal(ef.phase, ['aura', 'onDeploy', 'onDown', 'onKill'].includes(ef.trigger) ? 'combat' : 'prep');
      if (ef.phase === 'combat') triggers.add(ef.trigger);
    }
  }
  assert.deepEqual([...triggers].sort(), ['aura', 'onDeploy', 'onDown', 'onKill']);
  assert.equal(new Set(all.map((ef) => ef.id)).size, all.length);
});

test('M1d-A: effect ids are unique and every one registers on a real MetaRegistry (KEY_RE)', () => {
  const all = allDuelEffects({}, historicalItems);
  assert.equal(all.length, 87);
  const ids = all.map((ef) => ef.id);
  assert.equal(new Set(ids).size, ids.length, 'no two tuples share an id');
  const reg = new MetaRegistry();
  for (const ef of all) assert.doesNotThrow(() => reg.effect(ef.id, { duelxEffect: ef }), `${ef.id}: KEY_RE accepts it`);
  assert.equal(reg.keys().filter((k) => k.startsWith('effect:duelx.')).length, ids.length);
  // the merge is idempotent: feeding the pool back through the same rules writes the same bytes
  assert.deepEqual(mergeDuelx({ periods: PERIODS, baseConfig: BASE_CONFIG }), MERGED, 'mergeDuelx is deterministic');
});

/** The item record `itemId` of `period` (test helper). */
function BASE_PERIOD_ITEM(period, itemId) {
  return PERIODS[period]?.items?.[itemId] || null;
}

test('items: every item-to-item reference stays inside the pool', () => {
  const refFields = ['baseId', 'goldenId', 'upgradeChessId', 'fuseWith', 'fuseResult'];
  let refs = 0;
  for (const [key, rec] of Object.entries(poolItems)) {
    for (const field of refFields) {
      const target = rec[field];
      if (target == null) continue;
      assert.equal(typeof target, 'string', `${key}.${field}`);
      assert.ok(Object.hasOwn(poolItems, target), `${key}.${field} → ${target} is not in the pool`);
      refs += 1;
    }
  }
  assert.equal(refs, Object.keys(poolItems).length, `the item table carries its self-references (${refs})`);
});

// ---- bonds ------------------------------------------------------------------------------------------------------

test('bonds: union of the three tables by bondId, members recomputed from the pool', () => {
  const union = new Set();
  for (const p of DUELX_PERIODS) for (const id of Object.keys(PERIODS[p].bonds)) union.add(id);
  assert.deepEqual(Object.keys(poolBonds).sort(), [...union].sort());
  const referenced = new Set();
  for (const key of chessKeys) for (const id of poolChess[key].bonds || []) referenced.add(id);
  assert.equal(referenced.size, 26);
  for (const id of referenced) assert.ok(Object.hasOwn(poolBonds, id), `bond ${id} is referenced but missing`);
  for (const [id, rec] of Object.entries(poolBonds)) {
    assert.equal(rec.bondId, id);
    assert.ok(Array.isArray(rec.members) && Array.isArray(rec.visibleMembers), `${id}: member indexes are arrays`);
    for (const key of rec.members) assert.ok(Object.hasOwn(poolChess, key), `${id}.members → ${key} is not in the pool`);
    for (const key of rec.visibleMembers) assert.ok(rec.members.includes(key), `${id}.visibleMembers ⊆ members`);
    assert.equal(rec.members.length, rec.members.filter((k) => poolChess[k].bonds.includes(id)).length, `${id}: every member lists the bond`);
  }
});

// ---- reference closure: garrisons / tokens ----------------------------------------------------------------------

test('garrisons: every garrison a pooled operator names exists (182 ids)', () => {
  const ids = new Set();
  for (const key of chessKeys) for (const id of poolChess[key].garrisonIds || []) ids.add(id);
  assert.equal(ids.size, 182);
  assert.deepEqual(Object.keys(poolGarrisons).sort(), [...ids].sort(), 'garrisons.json holds exactly the referenced ids');
  for (const [id, rec] of Object.entries(poolGarrisons)) assert.equal(rec.garrisonId, id, `${id}: record id`);
});

test('tokens: every token a pooled operator names exists (38 ids)', () => {
  const ids = new Set();
  for (const key of chessKeys) for (const id of poolChess[key].tokens || []) ids.add(id);
  assert.equal(ids.size, 38);
  assert.ok(ids.has('token_10065_demetr_dmtpos'), 'Demetr S3 token is part of the merged pool');
  assert.deepEqual(Object.keys(poolTokens).sort(), [...ids].sort());
  for (const [id, rec] of Object.entries(poolTokens)) assert.equal(rec.tokenId, id, `${id}: record id`);
});

test('closure telemetry: the merge reports no unresolved reference', () => {
  // mergeDuelx throws instead of writing a dangling reference, so reaching here means 0 unresolved for both tables.
  assert.equal(MERGED.stats.garrisons, 182);
  assert.equal(MERGED.stats.tokens, 38);
  assert.equal(mergeDuelx({ periods: PERIODS, baseConfig: BASE_CONFIG }).stats.tokens, 38);
});

// ---- config: the version trap ------------------------------------------------------------------------------------

test('config: no version key (Match.js:333-335 would throw a RangeError)', () => {
  assert.equal(Object.hasOwn(poolConfig, 'version'), false);
  assert.equal(poolConfig.version, undefined);
  assert.equal(Object.hasOwn(MERGED.config, 'version'), false);
});

test('config: everything else is the default data/config.json, plus the two duel mode records', () => {
  const { version: _v, ...rest } = BASE_CONFIG;
  const { modes: baseModes, ...restWithoutModes } = rest;
  const { modes: poolModes, ...poolWithoutModes } = poolConfig;
  assert.deepEqual(poolWithoutModes, restWithoutModes);
  assert.ok(poolModes && typeof poolModes === 'object', 'modes survive');
  // every official record is byte-for-byte what data/config.json holds …
  for (const id of Object.keys(baseModes)) assert.deepEqual(poolModes[id], baseModes[id], id);
  // … and the only additions are the duel ones (nothing official gained or lost a row)
  assert.deepEqual(Object.keys(poolModes).filter((id) => !Object.hasOwn(baseModes, id)).sort(), [...DUEL_MODE_IDS].sort());
  assert.ok(poolConfig.economy && typeof poolConfig.economy === 'object', 'economy survives');
});

// ---- 决斗模拟's mode records: the 15-round skeleton (R14 Final Assault + R15 Hidden Core) ---------------------------

test('modes: mode_single_duel / mode_multi_duel are copies of the third period HARD records', () => {
  // The copy口径: same fields, same values, three deliberate changes and nothing invented.
  const pairs = [['mode_single_duel', 'mode_single_14'], ['mode_multi_duel', 'mode_multi_hard']];
  for (const [duelId, officialId] of pairs) {
    const duel = poolConfig.modes[duelId];
    const official = PERIODS.p3.config.modes[officialId];
    assert.ok(duel, `${duelId} exists`);
    assert.equal(duel.modeId, duelId);
    assert.equal(duel.difficulty, 'DUEL');
    assert.equal(duel.type, official.type, `${duelId}: type`);
    // the whole official record survives except modeId / difficulty, and except what the duel record adds itself
    const { modeId: _m, difficulty: _d, hiddenCore: _h, ...officialRest } = official;
    const { modeId: _m2, difficulty: _d2, hiddenCore: _h2, ...duelRest } = duel;
    assert.deepEqual(duelRest, officialRest, `${duelId}: everything but modeId / difficulty / hiddenCore is the official ${officialId}`);
    // 湮灭-only blocks never come along
    for (const field of ['annihilation', 'annRules', 'annMods', 'generation', 'featureList']) {
      assert.equal(Object.hasOwn(duel, field), false, `${duelId}: no ${field}`);
    }
  }
});

test('DUEL browser: preview and combat use the generated encounters, leaving restores official lookups', async () => {
  const { createDataStore } = await import('../public/js/data.js');
  const { loadBrowserSim } = await import('../public/js/battle/simLoader.js');
  const fetch = async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(join(ROOT, url), 'utf8')) });
  const store = createDataStore({ fetch });
  const tables = await store.loadDuelEncounter();
  await store.loadAll(Object.keys(tables));
  const before = store.get('bosses');
  store.showDuelEncounter(tables);
  for (const name of Object.keys(tables)) assert.deepEqual(store.get(name), POOL[name]);
  assert.equal(store.getRaw('bosses'), before);
  const id = poolConfig.modes.mode_multi_duel.stages[0];
  assert.deepEqual(store.lookup('stages', id), POOL.stages[id]);
  const sim = await loadBrowserSim({ base: new URL('../server/sim/', import.meta.url).href, duel: true,
    fetchFn: fetch, reuse: (name) => store.getRaw(name), reuseOwner: () => null });
  for (const name of ['enemies', 'waves', 'stages']) assert.deepEqual(sim.raw[name], POOL[name]);
  store.showDuelEncounter(null);
  assert.equal(store.get('bosses'), before);
  assert.equal(store.lookup('stages', id), null);
});

test('DUEL: seeded encounters and shared HP match third-period HARD through the hidden core', () => {
  for (const [id, source] of [['mode_single_duel', 'mode_single_14'], ['mode_multi_duel', 'mode_multi_hard']]) {
    const gd = new GameData(loadDuelx(), id);
    const ref = new GameData(PERIODS.p3, source);
    assert.equal(hiddenEligible(gd, { layerSum: 0, teamLp: 2 }), true);
    for (let seed = 14621; seed < 14645; seed++) {
      const setup = setupMatchWaves(gd, createRng(seed));
      assert.deepEqual(setup, setupMatchWaves(ref, createRng(seed)));
      for (let r = 1; r <= 15; r++) {
        const bossId = r === 14 ? setup.bossId : setup.hiddenBossId;
        const wave = (game) => r < 14
          ? buildNormalWave(game, createRng(seed + 100 * r), setup, r)
          : buildBossWave(game, createRng(seed + 100 * r), setup, r, { bossId, solo: game.isSolo });
        assert.deepEqual(gd.enemyScale(r), ref.enemyScale(r));
        const actual = wave(gd);
        assert.ok(actual.spawns.length);
        assert.deepEqual(actual, wave(ref));
        if (r >= 14) for (const players of gd.isSolo ? [1] : [1, 2, 3, 4]) {
          assert.equal(bossPoolHp(gd, bossId, players, r), bossPoolHp(ref, bossId, players, r));
        }
      }
    }
  }
});

test('modes: 15 rounds — R13 ordinary, R14 boss, R15 hidden (PLAN §0.2 keep-list #1)', () => {
  for (const [modeId, roundCount] of [['mode_single_duel', 15], ['mode_multi_duel', 15]]) {
    const rec = poolConfig.modes[modeId];
    // official parity: the record's lastRound is the last announced round (14); R15 is the Hidden Core on top of it.
    assert.equal(rec.lastRound, 14, `${modeId}: lastRound`);
    assert.equal(rec.bossRound, 14, `${modeId}: bossRound`);
    assert.equal(rec.hiddenRound, 15, `${modeId}: hiddenRound`);
    assert.deepEqual(Object.keys(rec.rounds).map(Number).sort((a, b) => a - b),
      Array.from({ length: roundCount }, (_, i) => i + 1), `${modeId}: rounds 1..${roundCount}`);
    assert.equal(rec.rounds['14'].isBoss, true, `${modeId}: R14 is the Final Assault`);
    assert.equal(rec.rounds['15'].isHidden, true, `${modeId}: R15 is the Hidden Core`);
    assert.equal(rec.rounds['15'].isBoss, true, `${modeId}: R15 closes the run`);
    assert.ok(rec.rounds['15'].bossTemplates && Object.keys(rec.rounds['15'].bossTemplates).length > 0, `${modeId}: R15 has its leaders`);
    assert.ok(rec.hiddenBossWeights && Object.keys(rec.hiddenBossWeights).length > 0, `${modeId}: hidden weights`);
    // shop / income / scale are the official ones, not a fallback
    assert.equal(rec.maxShopLevel, BASE_CONFIG.modes[modeId === 'mode_single_duel' ? 'mode_single_normal' : 'mode_multi_normal'].maxShopLevel);
    assert.ok(rec.shopSlots && rec.shopSlots['6'] && rec.upgradePrices.length > 0, `${modeId}: shop`);
    assert.ok(rec.enemyScale && rec.enemyScale['15'], `${modeId}: enemy scale runs to R15`);
  }
});

test('modes: hiddenCore admits DUEL, so R15 can actually open after a won R14', () => {
  // finalAssault.js:147-152 gates the Hidden Core on hiddenCore.difficulties; without DUEL the run ends at R14.
  for (const modeId of ['mode_single_duel', 'mode_multi_duel']) {
    const hc = poolConfig.modes[modeId].hiddenCore;
    assert.ok(hc, `${modeId}: carries its own hiddenCore`);
    assert.ok(hc.difficulties.includes('DUEL'), `${modeId}: DUEL is admitted`);
    const { difficulties: _dd, ...rest } = hc;
    const { difficulties: _bd, ...base } = BASE_CONFIG.hiddenCore;
    assert.deepEqual(rest, { ...base, single: -1, multi: -1 }, `${modeId}: no bond layer requirement`);
    // No bond layers, team LP > 1
    const gd = new GameData(loadDuelx(), modeId);
    const threshold = gd.isSolo ? hc.single : hc.multi;
    assert.equal(hiddenEligible(gd, { layerSum: threshold + 1, teamLp: 2 }), true, `${modeId}: R15 opens above the threshold`);
    assert.equal(hiddenEligible(gd, { layerSum: threshold, teamLp: 2 }), false, `${modeId}: not at the threshold`);
    assert.equal(hiddenEligible(gd, { layerSum: threshold + 1, teamLp: 1 }), false, `${modeId}: team LP 1 is excluded`);
  }
});

test('DUEL keeps deck fields but excludes official bond rules for both room types', () => {
  for (const modeId of DUEL_MODE_IDS) {
    const gd = new GameData(loadDuelx(), modeId);
    assert.deepEqual(gd.bondIds, []);
    assert.equal(gd.modeInactiveBonds.size, 0);
    assert.ok(!gd.bond('yanShip'));
    assert.ok(gd.raw.bonds.yanShip);
    assert.equal(gd.bandAllowed('band_bldsk'), false);
    assert.equal(gd.bandAllowed('band_clementia'), false);
    assert.ok(gd.bandAllowed('band_emperor'));
    assert.ok(gd.bandAllowed(gd.bandDraft.timeoutBandId));
  }
  const official = new GameData(getData(), 'mode_single_normal');
  assert.ok(official.bondIds.length > 0);
  assert.ok(official.bandAllowed('band_bldsk'));
  assert.ok(official.bond(official.bondIds[0]));
});

test('GameData: a duel room reads the official skeleton (lastRound 14 / bossRound 14 / hiddenRound 15)', () => {
  // The defect this guards: no mode record ⇒ lastRound 14, hiddenRound null, bossRounds [] hiddenRounds [].
  resetDuelx();
  const pool = loadDuelx();
  for (const modeId of ['mode_single_duel', 'mode_multi_duel']) {
    const gd = new GameData(pool, modeId);
    assert.equal(gd.difficulty, 'DUEL', `${modeId}: difficulty`);
    assert.equal(gd.lastRound, 14, `${modeId}: lastRound`);
    assert.equal(gd.bossRound, 14, `${modeId}: bossRound`);
    assert.equal(gd.hiddenRound, 15, `${modeId}: hiddenRound`);
    assert.deepEqual(gd.bossRounds(), [14], `${modeId}: bossRounds`);
    assert.deepEqual(gd.hiddenRounds(), [15], `${modeId}: hiddenRounds`);
    assert.equal(gd.isSolo, modeId === 'mode_single_duel', `${modeId}: isSolo`);
    // no annihilation / 炸惊 path was switched on by the new record
    assert.equal(gd.annihilation, null, `${modeId}: annihilation stays off`);
    assert.equal(gd.zhajing, false, `${modeId}: zhajing stays off`);
    // the round table is the official one, R14 boss + R15 hidden
    assert.equal(Object.keys(gd.mode.rounds).length, 15, `${modeId}: 15 rounds`);
    assert.ok(gd.roundCfg(15)?.isHidden, `${modeId}: roundCfg(15) is the Hidden Core`);
  }
});

test('GameData: the official 险境模拟 still reads hiddenRound 15 (nothing official moved)', () => {
  const gd = new GameData(getData(), 'mode_single_normal');
  assert.equal(gd.lastRound, 14);
  assert.equal(gd.bossRound, 14);
  assert.equal(gd.hiddenRound, 15);
  assert.deepEqual(gd.bossRounds(), [14]);
  assert.deepEqual(gd.hiddenRounds(), [15]);
  assert.ok(!gd.hiddenCore.difficulties.includes('DUEL'), 'the official data never learns about DUEL');
});

// ---- the official data is untouched ------------------------------------------------------------------------------

test('official data: the pool is a new object; getData() is not replaced or mutated', () => {
  const before = getData();
  const chessBefore = before.chess;
  const keysBefore = Object.keys(before).sort();
  resetDuelx();
  const pool = loadDuelx();
  assert.notEqual(pool, before, 'a pool match gets its own data object');
  assert.notEqual(pool.chess, chessBefore, 'its chess table is the pool, not the official one');
  assert.equal(getData(), before, 'getData() still returns the official singleton');
  assert.equal(getData().chess, chessBefore, 'the official chess table is the same object');
  assert.deepEqual(Object.keys(getData()).sort(), keysBefore, 'no key was added to the official data');
  assert.ok(Object.isFrozen(getData()), 'official data stays frozen');
  // the composite carries the official tables the pool does not own, so GameData finds stages/waves/…
  for (const name of ['bands', 'effects', 'choices', 'assets', 'backups']) {
    assert.equal(pool[name], before[name], `${name} comes from the official data`);
  }
  assert.equal(pool.config.version, undefined);
  assert.equal(typeof duelxDataPath(), 'string');
  assert.ok(duelxDataPath().endsWith(join('data', 'duelx')) || duelxDataPath().endsWith('data\\duelx'));
});

test('official data: nothing named duelx is a top-level data file', () => {
  const top = readdirSync(DATA, { withFileTypes: true });
  assert.deepEqual(top.filter((d) => d.isFile() && /duelx/i.test(d.name)), [], 'no data/duelx.json and no other top-level pool file');
  const dir = top.find((d) => d.name === 'duelx');
  assert.ok(dir?.isDirectory(), 'data/duelx is a subdirectory');
  assert.equal(join(DATA, 'duelx'), DUELX_DIR, 'server/duelx reads that directory');
  // a subdirectory never reaches loadData (top level only) nor the content hash (identity.js, isFile only)
  assert.ok(!Object.hasOwn(getData(), 'duelx'), 'the official data has no duelx key');
});

test('official data: data/versions/ holds only the four official versions', () => {
  assert.deepEqual(readdirSync(join(DATA, 'versions')).sort(), ['act1autochess', 'act1autochess-v1_1', 'act2autochess-v2_1', 'act3autochess-v3_1_1']);
});

test('size: the pool stays under the 4 MB budget and outside the 9 MB official gate', () => {
  const sizes = Object.fromEntries(DUELX_FILES.map((name) => [name, statSync(join(OUT, `${name}.json`)).size]));
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  assert.ok(total < 4 * 1024 * 1024, `data/duelx is ${total} B (< 4 MB)`);
  // The 15 files test/data.test.js weighs do not include the pool: the gate is the top level only.
  const FILES = ['config', 'chess', 'bonds', 'garrisons', 'items', 'bands', 'effects', 'choices', 'enemies', 'factions', 'waves', 'stages', 'bosses', 'tokens', 'backups'];
  const official = FILES.reduce((n, f) => n + statSync(join(DATA, `${f}.json`)).size, 0);
  assert.ok(official < 9 * 1024 * 1024, `official data is ${official} B (< 9 MB)`);
});

// ---- the module gate ---------------------------------------------------------------------------------------------

test('isDuelRoom: false for every ordinary room, true only for the pool marker', () => {
  assert.equal(isDuelRoom(null), false);
  assert.equal(isDuelRoom(undefined), false);
  assert.equal(isDuelRoom({}), false);
  assert.equal(isDuelRoom('duel'), false);
  assert.equal(isDuelRoom({ mode: 'solo' }), false);
  assert.equal(isDuelRoom({ mode: 'coop' }), false);
  assert.equal(isDuelRoom({ mode: 'solo_infinite' }), false);
  assert.equal(isDuelRoom({ mode: 'coop_infinite' }), false);
  assert.equal(isDuelRoom({ mode: 'solo', duelx: false }), false);
  assert.equal(isDuelRoom({ mode: DUELX_ROOM_MODE }), true);
  assert.equal(isDuelRoom({ mode: 'solo', duelx: true }), true);
});

test('dataForRoom: the official data unless the room is a duel room', () => {
  const official = { config: {}, chess: {} };
  assert.equal(dataForRoom({ mode: 'solo' }, official), official);
  assert.equal(dataForRoom({}, official), official);
  const pool = dataForRoom({ mode: DUELX_ROOM_MODE }, official);
  assert.notEqual(pool, official);
  assert.equal(pool.config.version, undefined);
  assert.equal(loadDuelx(), pool, 'the pool is cached');
});

test('装备清空只作用于 DUEL，官方卡池、属性和精锐记录不受跨房切换影响', (t) => {
  const official = getData();
  const before = JSON.stringify(official.items);
  t.after(() => setGameData(null));
  for (const modeId of ['mode_single_normal', 'mode_single_duel', 'mode_multi_duel', 'mode_multi_normal']) {
    const d = dataForRoom({ modeId }, official);
    setGameData(d);
    const duel = DUEL_MODE_IDS.includes(modeId);
    assert.equal(d === official, !duel);
    const hammer = d.items[(duel ? 'p3:' : '') + 'chess_item_1_01_e_a'];
    assert.equal(hammer.name, duel ? '维式重锤的荣光' : '维式重锤');
    assert.equal(hasBattleEffect(hammer), !duel);
    assert.equal(hammer.buffs.length > 0, !duel);
    assert.equal(!!hammer.giveBondId, !duel);
    assert.equal(Object.values(d.items).some((r) => r.isGolden), !duel);
  }
  assert.equal(JSON.stringify(official.items), before);
});

test('loadDuelx: no side effects on import, the pool is frozen', () => {
  resetDuelx();
  const pool = loadDuelx();
  assert.ok(Object.isFrozen(pool) && Object.isFrozen(pool.chess) && Object.isFrozen(pool.chess[chessKeys[0]]));
  assert.throws(() => { pool.chess[chessKeys[0]].name = 'x'; }, TypeError);
});

// ---- M1d-A: the per-match registry, and the singleton it must never touch ------------------------------------------

test('K5: a duel room gets its own trap registry, the process singleton gets none', () => {
  const room = { difficulty: 'DUEL', modeId: 'mode_single_duel' };
  const duelReg = duelRegistryFor(room);
  assert.ok(duelReg, 'a duel room has a registry');
  const duelKeys = duelReg.keys().filter((k) => k.startsWith('effect:duelx.'));
  assert.equal(duelKeys.length, 384);
  assert.equal(duelKeys.length, allDuelEffects(poolChess, poolItems).length, 'every tuple is registered');
  // M1d-B: the global dispatch channel is gone — the interpreter in player/duel.js is the one executor
  assert.equal(duelReg.has('global:duelx:hooks'), false, 'no duplicate dispatch channel on the room registry');

  // the singleton is untouched: nothing of the play set leaked into the registry every official match shares
  const def = getDefaultRegistry();
  assert.notEqual(duelReg, def, 'a duel room never plays on the process-wide singleton');
  assert.equal(def.keys().filter((k) => k.includes('duelx')).length, 0, 'getDefaultRegistry() holds no duelx key');
  assert.equal(def.keys().filter((k) => k.startsWith('global:duelx')).length, 0);

  // official rooms get null, so the lobby adds no `registry` key to their opts
  assert.equal(duelRegistryFor({ difficulty: 'NORMAL' }), null);
  assert.equal(duelRegistryFor(null), null);
  // two duel rooms never share one registry (the limit bookkeeping is per registry, i.e. per match)
  assert.notEqual(duelRegistryFor(room), duelReg);
  // a fresh registry is the ordinary built-ins + content plus the play set — never a cut-down one
  assert.ok(createRegistry().keys().length > 0);
});

test('DUEL 设计册逐卡对照 343 张，核对 267 条干员效果的区域和限次', () => {
  const source = readFileSync(join(ROOT, 'handoff/duel-fusion/series.html'), 'utf8');
  const { cards } = JSON.parse(source.split('id="data">')[1].split('</script>')[0]);
  assert.equal(cards.length, 343);
  const matched = new Set();
  for (const [name, type, , desc, id] of cards) {
    if (type.includes('阶干员')) {
      const x = poolChess[id];
      assert.equal(x.name, name);
      assert.equal(x.duelText, desc, name);
      assert.deepEqual(x.effects.map((ef) => ef.op.text), desc.split(/[①②③④]：/).slice(1), name);
      for (const ef of x.effects) {
        assert.equal(ef.limit.per, desc.includes('1场决斗') ? 'game' : 'turn', name);
        assert.equal(ef.limit.n, name === '缄默德克萨斯' && ef.op.number === 2 ? 2 : 1);
        assert.equal(ef.regions.length, 1);
      }
      matched.add(id);
    } else {
      const x = Object.values(poolItems).find((v) => v.name === name && v.desc === desc)
        ?? Object.values(poolItems).find((v) => v.name === name && v.desc);
      assert.ok(x && (x.effect || x.equipmentKey), name);
      matched.add(x.id);
    }
  }
  assert.equal(matched.size, 343);
});
