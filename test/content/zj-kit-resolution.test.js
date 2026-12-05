// test/content/zj-kit-resolution.test.js — 炸惊模拟 (拓展玩法模式 ZHAJING) records whose OWN id is no kit key: which kit
// they run, and what that does to their 索敌 (`test/content/zj-kit-resolution.test.js`).
//
// data/chess.json's 炸惊 roster is plain `chess_zj_*` records (`zhajing: true`, `visible: false`) generated from the
// official chess records. Only 9 of them have a `kits/ops/chess_zj_*` file; the rest are one of two shapes:
//   * 22 owned-6★ operators whose body IS the operator (chess_zj_12_a = 凯尔希·思衡托 char_1052_kalts2): their kit is the
//     自选 `ops/op-<codename>.js` registered under the charId (OPERATOR_KITS) — content/index.js zhajingKitKey;
//   * ~111 operators whose hand-authored kit hangs on the `chess_char_<tier>_<n>` record the 炸惊 record was generated
//     from (chess_zj_01_a 能天使 → chess_char_3_01): `def.kitSiblingId`, simdata DataSource.kitSiblingIdOf —
//     content/index.js zhajingAliasKitKey.
// Both tiers are the pack's 0.3.1 `kitOf` (modref/v2.1/server/sim/content/index.js:95-105). Without them the whole
// roster ran the generic kit: no talents, no authored skills, and no operator targeting — the owner's report of
// 2026-11-01 「天猫索敌逻辑不对」 was 凯尔希·思衡托 shooting nobody instead of the enemy with the least remaining path.
//
// Every number below is read from the record / the kit source, never invented.
// Run: node --test test/content/zj-kit-resolution.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeBattle, enemyRec, checkInvariants } from '../helpers/battleHarness.js';
import { KITS, OPERATOR_KITS, ZHAJING_KITS, ZHAJING_KIT_FILES } from '../../server/sim/content/kits/index.js';
import { officialKitKey } from '../../server/sim/content/index.js';
import { getDefaultSource } from '../../server/sim/simdata.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CHESS = JSON.parse(readFileSync(join(ROOT, 'data/chess.json'), 'utf8'));
const DATA = getDefaultSource();
const ZJ12 = 'chess_zj_12_a';
const KALTS2 = 'char_1052_kalts2';
const S2 = 'skchr_kalts2_2';
/** The 炸惊 chess ids that have a hand-authored kit of their own (kits/index.js ZHAJING_KIT_FILES). */
const OWN_KIT_IDS = ZHAJING_KIT_FILES.map((f) => `${f.replace(/^chess_zj_/, 'chess_zj_').replace(/-[a-z0-9]+\.js$/, '')}_a`);
const BAG = 'zj_bag';
const bag = (o = {}) => enemyRec({ key: BAG, hp: 1e6, def: 0, res: 0, atk: 0, speed: 0.001, ...o });

/** Her at (10,8) — y-6 covers rows 8–12 × cols 7–10 —, an injured ally at (11,8), two stationary bags at (9,7)/(9,10). */
function field({ kits, content = 'full', ally = true } = {}) {
  const units = [{ chessId: ZJ12, row: 10, col: 8 }];
  if (ally) units.push({ chessId: 'chess_char_1_01_a', row: 11, col: 8 });
  const h = makeBattle({
    modeId: 'mode_single_zhajing',
    units,
    defs: { enemies: { [BAG]: bag() } },
    // 3 tiles apart, so S2's 1.5 burst reaches only its own target: the pick below is the TARGETING, not the radius
    enemies: [{ key: BAG, time: 0, pos: [9, 7], tag: 'near' }, { key: BAG, time: 0, pos: [9, 10], tag: 'far' }],
    kits,
    content,
    seed: 7,
  });
  const u = h.unit(ZJ12);
  const hits = [];
  h.b.on('damaged', (c) => { if (c.source === u && c.target && c.target.side === 'enemy') hits.push({ tag: c.target.tag, amount: c.amount, t: h.b.time }); });
  h.run(0.1);   // both bags deployed, her range up
  if (ally) {
    const a = h.unit('chess_char_1_01_a');
    h.b.dealDamage(null, a, { amount: a.s.maxHp * 0.5, type: 'true' });
  }
  h.run(0.1);
  return { h, u, hits, near: h.enemies().find((e) => e.tag === 'near'), far: h.enemies().find((e) => e.tag === 'far') };
}

// ---------------------------------------------------------------------------------------------------------------
// (a) the kit key: 凯尔希·思衡托 runs op-kalts2, not the generic kit
// ---------------------------------------------------------------------------------------------------------------
test('chess_zj_12_a / _b resolve to the 凯尔希·思衡托 自选 kit (char_1052_kalts2), not the generic kit', () => {
  for (const id of [ZJ12, 'chess_zj_12_b']) {
    const def = DATA.getChess(id);
    assert.equal(def.charId, KALTS2, `${id}: charId`);
    // the record's own id is no kit key: only the charId tier can find her kit
    assert.equal(KITS[id], undefined, `${id}: not a kit key`);
    assert.equal(def.kitSiblingId, undefined, `${id}: no chess_char_* sibling (she is not a 炸惊 chess_char record)`);
    assert.equal(officialKitKey(def, undefined, { zhajing: true }), KALTS2, `${id}: resolved by charId inside a 炸惊 battle`);
    // the 炸惊 tiers are gated on the mode: an official-mode audit that fields the record synthetically keeps the by-id
    // lookup (and with it the generic kit), so the official content audits describe the official set and nothing else
    assert.equal(officialKitKey(def), null, `${id}: by-id only outside 炸惊`);
    assert.equal(KITS[KALTS2], OPERATOR_KITS[KALTS2], `${id}: kits/ops/op-kalts2.js`);
    assert.equal(typeof KITS[KALTS2], 'function', `${id}: the kit file loaded`);
  }
});

test('in a 炸惊 field she runs that kit: three authored skills, both talents, the trait, 起飞 — and the record’s own numbers', () => {
  const { h, u } = field();
  const rec = CHESS[ZJ12];
  assert.equal(u.kit.generic, undefined, 'not the generic kit');
  assert.equal(u.kit.skillSource, 'skills', 'the spec comes from the kit’s `skills`');
  assert.deepEqual(Object.keys(u.kit.skills).sort(), ['skchr_kalts2_1', 'skchr_kalts2_2', 'skchr_kalts2_3']);
  assert.equal(u.kit.talents.length, 2, '遗尘守望 + 医者丰碑');
  assert.equal(typeof u.kit.trait?.healThrough, 'function', 'her heals pass Mon3tr’s 禁疗');
  assert.equal(u.skill.id, S2, 'the record’s default skill');
  // T1 遗尘守望: max_hp / def ×1.3, block +1, 阻挡半径倍率, 起飞 — all read from the record’s talent 0 blackboard
  const t0 = rec.talents[0].bb;
  assert.deepEqual([u.base.maxHp, u.base.atk, u.base.def, u.base.blockCnt], [rec.stats.maxHp, rec.stats.atk, rec.stats.def, rec.stats.blockCnt]);
  assert.ok(Math.abs(u.s.maxHp - rec.stats.maxHp * (1 + t0.max_hp)) < 1e-6, `max HP ${u.s.maxHp} (${rec.stats.maxHp} × ${1 + t0.max_hp})`);
  assert.ok(Math.abs(u.s.def - rec.stats.def * (1 + t0.def)) < 1e-6, `DEF ${u.s.def} (${rec.stats.def} × ${1 + t0.def})`);
  assert.equal(u.s.blockCnt, rec.stats.blockCnt + t0.block_cnt);
  assert.deepEqual([u.s.flags.liftoff, u.s.flags.blockFly], [true, true], '起飞');
  assert.equal(u.s.blockRadiusScale, t0.block_radius_scale);
  assert.ok(u.findBuff('talent:kalts2:t1'), 'the talent is installed');
  checkInvariants(h.b);
});

// ---------------------------------------------------------------------------------------------------------------
// (b) 索敌: the S2 shot picks the enemy with the least remaining path, hits it for 3.1 × ATK true damage, 停顿 5 s
// ---------------------------------------------------------------------------------------------------------------
test('S2 保护性拒止: the near-goal bag is shot first for exactly 3.1 × ATK true damage and 停顿 5 s, the other one is not touched', () => {
  const { h, u, hits, near, far } = field();
  const rec = CHESS[ZJ12];
  const bb = rec.skill.bb;
  // her attack while S2 runs: ATK × (1 + bb.atk) — the record’s own numbers
  assert.ok(u.skill.activate('test', { free: true }), 'S2 cast');
  h.step();
  assert.ok(Math.abs(u.s.atk - rec.stats.atk * (1 + bb.atk)) < 1e-6, `ATK ${u.s.atk} (${rec.stats.atk} × ${1 + bb.atk})`);
  const expect = u.s.atk * bb['attack@atk_scale'];   // 3.1 × ATK, true damage, a 0-DEF / 0-RES bag
  assert.ok(h.runUntil(() => hits.length >= 1, 2), 'a first shot');
  assert.equal(hits[0].tag, 'near', 'the bag nearer to the goal is shot first (sortEnemyTargets: least remaining path)');
  assert.ok(Math.abs(hits[0].amount - expect) < 1e-6, `hit ${hits[0].amount} (expected ${expect})`);
  const slug = near.findBuff('sluggish');
  assert.ok(slug, '停顿 on the target');
  assert.ok(Math.abs(slug.timeLeft - bb['attack@sluggish']) < 0.05, `停顿 ${slug.timeLeft} s (bb ${bb['attack@sluggish']})`);
  h.run(6);
  assert.ok(hits.length >= 2, `at least two shots (got ${hits.length})`);
  assert.deepEqual(hits.map((x) => x.tag), hits.map(() => 'near'), 'every shot of the window is that same bag — never the far one');
  for (const x of hits) assert.ok(Math.abs(x.amount - expect) < 1e-6, `hit ${x.amount} (expected ${expect})`);
  assert.equal(far.hp, far.s.maxHp, 'the far bag took nothing');
  assert.ok(near.hp < near.s.maxHp);
  checkInvariants(h.b);
});

test('the counterfactual: the same field on the generic kit damages no enemy at all — it heals allies instead', () => {
  const { h, u, hits } = field({ content: 'generic' });
  const ally = h.unit('chess_char_1_01_a');
  const heals = [];
  h.b.on('heal', (c) => { if (c.source === u) heals.push(c); });
  assert.equal(u.kit.generic, true, 'the generic kit');
  assert.equal(u.kit.trait, undefined, 'no trait (no healThrough)');
  assert.equal((u.kit.talents ?? []).length, 0, 'no talents');
  assert.ok(u.skill.activate('test', { free: true }), 'S2 cast');
  h.run(6);
  assert.equal(hits.length, 0, 'the generic kit never selects an enemy with this skill');
  assert.ok(heals.length > 0, 'its ammo is spent on allies (the wrong 索敌)');
  assert.ok(ally.hp <= ally.s.maxHp + 1e-9);
  assert.equal(ally.hp, ally.s.maxHp, 'the injured ally was mended');
  checkInvariants(h.b);
});

// ---------------------------------------------------------------------------------------------------------------
// the 别名档 (last tier): the kit of the sibling `chess_char_*` record
// ---------------------------------------------------------------------------------------------------------------
test('别名档: chess_zj_01_a (能天使) takes the kit of its chess_char_3_01 sibling — and only 炸惊 records carry the field', () => {
  const def = DATA.getChess('chess_zj_01_a');
  assert.equal(def.charId, 'char_103_angel');
  assert.equal(def.kitSiblingId, 'chess_char_3_01', 'the sibling record of the same character');
  assert.equal(officialKitKey(def, undefined, { zhajing: true }), 'chess_char_3_01_a', 'the registered key of that sibling');
  assert.equal(KITS[def.kitSiblingId + '_a'], KITS.chess_char_3_01_a);
  // other records keep their def byte for byte (no new field)
  for (const id of ['chess_char_3_01_a', 'chess_char_3_01_b', 'chess_char_9_18_a', 'chess_char_5_diy1_a']) {
    assert.equal(DATA.getChess(id).kitSiblingId, undefined, `${id}: no kitSiblingId`);
  }
  const h = makeBattle({ modeId: 'mode_single_zhajing', units: [{ chessId: 'chess_zj_01_a', row: 10, col: 5 }], enemies: [{ key: BAG, time: 0 }], defs: { enemies: { [BAG]: bag() } }, seed: 3 });
  const u = h.unit('chess_zj_01_a');
  assert.equal(u.kit.generic, undefined, 'the tier kit of the sibling, not the generic kit');
  assert.ok(u.kit.talents.length > 0, 'its talents are installed');
});

// ---------------------------------------------------------------------------------------------------------------
// (c) nothing else moved
// ---------------------------------------------------------------------------------------------------------------
test('the 9 hand-authored 炸惊 kits keep their own key (the by-id tier still wins), and official records resolve as before', () => {
  assert.equal(OWN_KIT_IDS.length, 9);
  for (const id of OWN_KIT_IDS) {
    assert.equal(KITS[id], ZHAJING_KITS[id], `${id}: in the merged registry`);
    assert.equal(officialKitKey(DATA.getChess(id)), id, `${id}: resolved by its own id, not by charId / 别名`);
  }
  // official chess: its own id (`_b` via its baseId)
  assert.equal(officialKitKey(DATA.getChess('chess_char_3_01_a')), 'chess_char_3_01_a');
  assert.equal(officialKitKey(DATA.getChess('chess_char_3_01_b')), 'chess_char_3_01_a');
  assert.equal(officialKitKey(DATA.getChess('chess_char_6_20_a')), 'chess_char_6_20_a');
  // hidden 盟约·干员 chess (this repository's own records, absent from the 0.3.1 pack): still the generic kit — the charId
  // tier is 炸惊-only on purpose, so their modes are untouched
  for (const id of ['chess_char_9_04_a', 'chess_char_9_18_a', 'chess_char_9_22_a']) {
    assert.equal(officialKitKey(DATA.getChess(id)), null, `${id}: generic as before`);
    assert.equal(typeof KITS[CHESS[id].charId], 'function', `${id}: its operator HAS a 自选 kit — the tier is what is gated`);
  }
  // a 自选 slot keeps its own (untouched) path
  assert.equal(officialKitKey(DATA.getChess('chess_chen3_a')), 'char_1050_chen3');
  // every 炸惊 record now has a kit inside a 炸惊 battle: no silent generic fallback left in the roster
  const generic = Object.keys(CHESS).filter((id) => id.startsWith('chess_zj_')).filter((id) => officialKitKey(DATA.getChess(id), undefined, { zhajing: true }) == null);
  assert.deepEqual(generic, [], 'no chess_zj_* record is left on the generic kit inside 炸惊');
});
