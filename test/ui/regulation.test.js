// 规程 (act3autochess) on the page — ui/regulation.js's pure model, against the wire shapes the server publishes
// (server/lobby.js ladderMode / setMode, server/match/match/views.js diyCheck + bondChoice, shared/diyBring.js).
// The screens (lobby 选择规程模式, room's ⚙ row, CUSTOM_CHECK, the briefing's 核心盟约二选一) only draw what this file
// derives; nothing here is upstream 0.4.x's 规程 lobby.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isRegulationVersion, regulationModes, regulationModeById, isLaddered, ladderModeId,
  diyCheckOf, diyTiers, diyBringRows, toggleDiyBring, diyBringWire, bondChoiceOf, bondChoiceRows,
} from '../../public/js/ui/regulation.js';

// 规程's solo ladder as a built config lists it: 规程等级 1–20 (one mode per difficulty at its floor) and 极速模拟,
// whose difficulty is FAST — not one of DIFFICULTIES, which is what makes the room mode `laddered`.
const CONFIG = {
  modes: {
    mode_single_lv1: { modeId: 'mode_single_lv1', type: 'SINGLE', difficulty: 'FUNNY', name: '规程等级1', code: 'RG-01', sortId: 1, lastRound: 10, desc: '第一级', effectDescList: ['·敌人较弱', ' 奖励较少'] },
    mode_single_lv5: { modeId: 'mode_single_lv5', type: 'SINGLE', difficulty: 'NORMAL', name: '规程等级5', code: 'RG-05', sortId: 2, lastRound: 12, desc: '第五级' },
    mode_single_lv9: { modeId: 'mode_single_lv9', type: 'SINGLE', difficulty: 'HARD', name: '规程等级9', code: 'RG-09', sortId: 3, lastRound: 14 },
    mode_single_fast: { modeId: 'mode_single_fast', type: 'SINGLE', difficulty: 'FAST', name: '极速模拟', code: 'RG-FAST', sortId: 4 },
    mode_multi_funny: { modeId: 'mode_multi_funny', type: 'MULTI', difficulty: 'FUNNY', name: '标准模拟', code: 'AC-1', sortId: 1, lastRound: 14 },
    mode_training_1: { modeId: 'mode_training_1', type: 'LOCAL', difficulty: 'TRAINING', name: '入门协议', sortId: 0 },
  },
};
const REG_CONFIG = { timers: { enterSteps: [{ step: 'INFO_CHECK', time: 25 }, { step: 'CUSTOM_CHECK', time: 30 }] }, diyBringLimits: { 5: 2, 6: 2 } };
const DATA = { chess: {
  s5a: { tier: 5, name: '甲' }, s5b: { tier: 5, name: '乙' }, s5c: { tier: 5, name: '丙' },
  s6a: { tier: 6, name: '丁' }, s6b: { tier: 6, name: '戊' },
} };
const ROSTER = { diy: {
  s5a: { charId: 'char_1' }, s5b: { charId: 'char_2' }, s5c: { charId: 'char_3' },
  s6a: { charId: 'char_4' }, s6b: { charId: 'char_5' },
}, diyBanned: ['s5b'] };
const tierOf = (id) => DATA.chess[id]?.tier ?? null;

test('regulationModes: a room mode\'s official modes in the data\'s order (sortId), SINGLE / MULTI only', () => {
  const solo = regulationModes(CONFIG, 'solo');
  assert.deepEqual(solo.map((m) => m.id), ['mode_single_lv1', 'mode_single_lv5', 'mode_single_lv9', 'mode_single_fast']);
  assert.deepEqual(solo.map((m) => m.difficulty), ['FUNNY', 'NORMAL', 'HARD', 'FAST']);
  assert.equal(solo[0].name, '规程等级1');
  assert.equal(solo[0].code, 'RG-01');
  assert.equal(solo[0].lastRound, 10);
  assert.equal(solo[3].lastRound, null, 'a mode without lastRound reads null, never a fake 0');
  // a LOCAL mode (入门协议) is neither SINGLE nor MULTI: never offered as a room mode
  assert.deepEqual(regulationModes(CONFIG, 'coop').map((m) => m.id), ['mode_multi_funny']);
  // the effects are stripped of the leading · / space exactly as lobby difficultyInfo does
  assert.deepEqual(solo[0].effects, ['敌人较弱', '奖励较少']);
  assert.deepEqual(regulationModes(null, 'solo'), [], 'no config: nothing is invented');
  assert.deepEqual(regulationModes({ modes: [] }, 'solo'), [], 'an array is not a mode map');
  assert.equal(regulationModeById(solo, 'mode_single_fast').name, '极速模拟');
  assert.equal(regulationModeById(solo, 'mode_multi_funny'), null, 'another room mode\'s mode is not this one\'s');
});

test('isLaddered: 规程\'s solo plays more modes than one per difficulty; co-op does not', () => {
  assert.equal(isLaddered(CONFIG, 'solo'), true);
  assert.equal(isLaddered(CONFIG, 'coop'), false);
  assert.equal(isLaddered(null, 'solo'), false, 'no data on screen: not laddered');
});

test('ladderModeId: the server\'s ladderMode — asked, else the first mode of the difficulty, else the nearest official one', () => {
  const solo = regulationModes(CONFIG, 'solo');
  assert.equal(ladderModeId(solo, 'FUNNY'), 'mode_single_lv1');
  assert.equal(ladderModeId(solo, 'NORMAL'), 'mode_single_lv5');
  assert.equal(ladderModeId(solo, 'HARD'), 'mode_single_lv9');
  assert.equal(ladderModeId(solo, 'ABYSS'), 'mode_single_lv9', 'a difficulty with no mode → the highest offered one below it (fallbackDifficulty\'s rule)');
  assert.equal(ladderModeId(solo, 'FUNNY', 'mode_single_fast'), 'mode_single_fast', 'the asked mode wins');
  assert.equal(ladderModeId(solo, 'FUNNY', 'mode_multi_funny'), 'mode_single_lv1', 'a mode the version lacks → the fallback');
  assert.equal(ladderModeId([], 'FUNNY'), null);
  // A difficulty no mode of this room mode carries must never land on list[0]: on 规程's solo that is 极速模拟 (sortId
  // 10, the data's own order) — the lobby's virtual 超限 INFINITE used to create a 9-round speed run by accident.
  for (const d of ['INFINITE', 'ZZZ', '', null, undefined]) {
    assert.equal(ladderModeId(solo, d), 'mode_single_lv1', `difficulty ${String(d)} falls back to the lowest offered, not list[0]`);
  }
  // with every official difficulty offered, a known one is exact and an unknown one takes the lowest
  const full = regulationModes({ modes: Object.fromEntries(['FUNNY', 'NORMAL', 'HARD', 'ABYSS'].map((d, i) => [`m_${d}`, { modeId: `m_${d}`, type: 'SINGLE', difficulty: d, name: d, sortId: i + 1 }])) }, 'solo');
  assert.equal(ladderModeId(full, 'ABYSS'), 'm_ABYSS');
  assert.equal(ladderModeId(full, 'NORMAL'), 'm_NORMAL');
  assert.equal(ladderModeId(full, 'ZZZ'), 'm_FUNNY');
});

test('isRegulationVersion: only the registry\'s 规程 family', () => {
  assert.equal(isRegulationVersion('act2autochess'), false);
  assert.equal(isRegulationVersion('act1autochess@V1_1'), false);
  assert.equal(isRegulationVersion('nope'), false);
  assert.equal(isRegulationVersion(null), false);
});

test('diyCheckOf: the 选择自编 step only when the phase and both server gates agree', () => {
  const pub = { phase: 'CUSTOM_CHECK', diyCheck: { limits: { 5: 2, 6: 2 }, picks: { p0: ['s5a'], p1: null }, untimed: false } };
  const step = diyCheckOf(pub, { diyBring: null }, REG_CONFIG);
  assert.ok(step, 'the step is read');
  assert.deepEqual(step.limits, { 5: 2, 6: 2 });
  assert.deepEqual(step.picks, { p0: ['s5a'], p1: null }, 'a seat that has not confirmed stays null');
  assert.equal(step.untimed, false);
  assert.equal(step.confirmed, false, 'm.private.diyBring null = not confirmed yet');
  assert.equal(diyCheckOf(pub, { diyBring: [] }, REG_CONFIG).confirmed, true, 'an empty array is a confirmation (禁用自选)');
  assert.equal(diyCheckOf(pub, { diyBring: ['s5a'] }, REG_CONFIG).confirmed, true);
  assert.equal(diyCheckOf({ ...pub, phase: 'PREP' }, {}, REG_CONFIG), null, 'another phase: no step');
  assert.equal(diyCheckOf({ ...pub, phase: 'BATTLE_CHECK' }, {}, REG_CONFIG), null);
  // the two server gates (shared/diyBring.js diyBringLimitsOf): the enter step AND the limit map
  assert.equal(diyCheckOf(pub, {}, { timers: { enterSteps: [{ step: 'INFO_CHECK' }] }, diyBringLimits: { 5: 2 } }), null, 'no CUSTOM_CHECK enter step');
  assert.equal(diyCheckOf(pub, {}, { timers: { enterSteps: [{ step: 'CUSTOM_CHECK' }] } }), null, 'no diyBringLimits');
  assert.equal(diyCheckOf(pub, {}, null), null, 'no config at all');
  // a frame without diyCheck still reads the step from the config (the limits are the server\'s own)
  const bare = diyCheckOf({ phase: 'CUSTOM_CHECK' }, {}, REG_CONFIG);
  assert.deepEqual(bare.limits, { 5: 2, 6: 2 });
  assert.deepEqual(bare.picks, {});
  assert.equal(bare.untimed, false);
  // junk in picks is dropped, never thrown on
  const junk = diyCheckOf({ phase: 'CUSTOM_CHECK', diyCheck: { picks: { p0: ['s5a', 7, null], p1: 'nope' } } }, {}, REG_CONFIG);
  assert.deepEqual(junk.picks, { p0: ['s5a'], p1: null });
});

test('diyTiers: the tiers of the step, ascending (规程: Ⅴ then Ⅵ)', () => {
  assert.deepEqual(diyTiers({ 6: 2, 5: 2 }), [5, 6]);
  assert.deepEqual(diyTiers({ 5: 2 }), [5]);
  assert.deepEqual(diyTiers(null), []);
  assert.deepEqual(diyTiers({}), []);
});

test('diyBringRows: one row per slotted slot, with its tier, ban and pick state', () => {
  const rows = diyBringRows(ROSTER, DATA, { picked: ['s5a', 's6b'], limits: { 5: 2, 6: 2 } });
  assert.equal(rows.length, 5, 'every slot of the roster, in its data order');
  assert.deepEqual(rows.map((r) => r.slotId), ['s5a', 's5b', 's5c', 's6a', 's6b']);
  assert.deepEqual(rows.map((r) => r.tier), [5, 5, 5, 6, 6]);
  assert.deepEqual(rows.map((r) => r.name), ['甲', '乙', '丙', '丁', '戊']);
  assert.deepEqual(rows.map((r) => r.charId), ['char_1', 'char_2', 'char_3', 'char_4', 'char_5']);
  // the ban is the server\'s (m.private.diyBanned), never derived here
  assert.deepEqual(rows.map((r) => r.banned), [false, true, false, false, false]);
  assert.deepEqual(rows.map((r) => r.picked), [true, false, false, false, true]);
  assert.deepEqual(rows.map((r) => r.cap), [2, 2, 2, 2, 2]);
  // an empty selection is 禁用自选: every row unpicked
  assert.deepEqual(diyBringRows(ROSTER, DATA, { picked: [], limits: { 5: 2, 6: 2 } }).map((r) => r.picked), [false, false, false, false, false]);
  // nothing to draw
  assert.deepEqual(diyBringRows({ diy: {} }, DATA), [], 'an empty roster');
  assert.deepEqual(diyBringRows(null, DATA), [], 'no private view');
  assert.deepEqual(diyBringRows(ROSTER, DATA, { picked: ['nope'] }).map((r) => r.picked), [false, false, false, false, false], 'a pick of a slot that is not in the roster lights nothing');
  // a slot the data does not name keeps its row (tier null, cap null) so the page can still show the operator
  const orphan = diyBringRows({ diy: { x: { charId: 'c' } } }, DATA, { limits: { 5: 2 } });
  assert.equal(orphan.length, 1);
  assert.equal(orphan[0].tier, null);
  assert.equal(orphan[0].cap, null);
  assert.equal(orphan[0].record, null);
  assert.equal(orphan[0].name, 'c', 'falls back to the charId');
  // the same holds with no data at all: the roster is the server's, so its slots are never dropped
  assert.deepEqual(diyBringRows({ diy: { s5a: { charId: 'c' } } }, null).map((r) => r.slotId), ['s5a']);
  // a malformed pick is skipped rather than thrown on
  assert.deepEqual(diyBringRows({ diy: { s5a: { charId: 'c' }, bad: null, bad2: 'x', bad3: {} } }, DATA).map((r) => r.slotId), ['s5a']);
});

test('toggleDiyBring: add, remove, never a banned slot, never over a tier\'s cap (FIFO swap)', () => {
  const ctx = { banned: ['s5b'], tierOf, limits: { 5: 2, 6: 2 } };
  // add / remove
  assert.deepEqual(toggleDiyBring([], 's5a', ctx), ['s5a']);
  assert.deepEqual(toggleDiyBring(['s5a'], 's5a', ctx), [], 'tapping a picked slot removes it');
  assert.deepEqual(toggleDiyBring(['s5a', 's6a'], 's6a', ctx), ['s5a'], 'removal works on any tier');
  // a banned slot can never enter, whatever the list holds
  assert.deepEqual(toggleDiyBring([], 's5b', ctx), []);
  assert.deepEqual(toggleDiyBring(['s5a'], 's5b', ctx), ['s5a']);
  // under the cap: appended, the other tiers untouched
  assert.deepEqual(toggleDiyBring(['s5a'], 's5c', ctx), ['s5a', 's5c']);
  assert.deepEqual(toggleDiyBring(['s5a', 's6a'], 's5c', ctx), ['s5a', 's6a', 's5c'], 'tier 6 keeps its pick');
  // a full tier swaps its OLDEST pick for the new one (the server has no order of its own)
  assert.deepEqual(toggleDiyBring(['s5a', 's5c', 's6a'], 's5b', { ...ctx, banned: [] }), ['s5c', 's6a', 's5b']);
  assert.deepEqual(toggleDiyBring(['s5c', 's5a', 's6a'], 's5b', { ...ctx, banned: [] }), ['s5a', 's6a', 's5b'], 'FIFO: s5c was picked first');
  // the input list is never changed
  const before = ['s5a', 's5c'];
  toggleDiyBring(before, 's6a', ctx);
  assert.deepEqual(before, ['s5a', 's5c']);
  // a cap of 0 and an unknown tier can never be picked
  assert.deepEqual(toggleDiyBring([], 's5a', { ...ctx, limits: { 5: 0 } }), []);
  assert.deepEqual(toggleDiyBring([], 'zzz', ctx), [], 'a slot of no tier');
  // junk in the current list is dropped rather than carried
  assert.deepEqual(toggleDiyBring(['s5a', 7, null], 's6a', ctx), ['s5a', 's6a']);
});

test('diyBringWire: what g.diyBring carries — ids only, at most DIY_LIMITS.slots', () => {
  assert.deepEqual(diyBringWire(['s5a', 's6a']), ['s5a', 's6a']);
  assert.deepEqual(diyBringWire([]), [], 'an empty list is 禁用自选');
  assert.deepEqual(diyBringWire(['a', 7, null, undefined]), ['a'], 'junk is dropped, never sent');
  assert.deepEqual(diyBringWire(null), []);
  assert.deepEqual(diyBringWire('nope'), []);
  assert.equal(diyBringWire(Array.from({ length: 20 }, (_, i) => `s${i}`)).length, 12, 'capped at the wire\'s own limit');
});

test('bondChoiceOf: solo 规程\'s two core groups, switchable only during INFO_CHECK', () => {
  const open = bondChoiceOf({ phase: 'INFO_CHECK', setupRevision: 7, bondChoice: { groups: [['b1', 'b2'], ['b3']], picked: 0 } });
  assert.deepEqual(open.groups, [{ idx: 0, bondIds: ['b1', 'b2'] }, { idx: 1, bondIds: ['b3'] }]);
  assert.equal(open.picked, 0);
  assert.equal(open.revision, 7, 'the setupRevision g.bondGroup must carry');
  assert.equal(open.locked, false, 'INFO_CHECK: the player may still switch');
  // unsettled (the server\'s opening state): both groups open, neither lit
  assert.equal(bondChoiceOf({ phase: 'INFO_CHECK', bondChoice: { groups: [['b1'], ['b2']], picked: null } }).picked, null);
  // after the briefing the group is kept (the server refuses a switch: pickBondGroup → WRONG_PHASE)
  assert.equal(bondChoiceOf({ phase: 'BAND_DRAFT', bondChoice: { groups: [['b1'], ['b2']], picked: 1 } }).locked, true);
  assert.equal(bondChoiceOf({ phase: 'CUSTOM_CHECK', bondChoice: { groups: [['b1'], ['b2']], picked: 1 } }).locked, true);
  // a match without the choice (every 盟约 version, and a 规程 room that is not solo)
  assert.equal(bondChoiceOf({ phase: 'INFO_CHECK' }), null);
  assert.equal(bondChoiceOf({ phase: 'INFO_CHECK', bondChoice: null }), null);
  assert.equal(bondChoiceOf(null), null);
  assert.equal(bondChoiceOf({ phase: 'INFO_CHECK', bondChoice: { groups: [['b1']] } }), null, 'one group is not a choice');
  assert.equal(bondChoiceOf({ phase: 'INFO_CHECK', bondChoice: { groups: [['b1'], ['b2'], ['b3']] } }), null, 'three is not two');
  assert.equal(bondChoiceOf({ phase: 'INFO_CHECK', bondChoice: { groups: [[], []] } }), null, 'two empty groups');
  // junk is dropped, an out-of-range pick reads as unsettled
  const junk = bondChoiceOf({ phase: 'INFO_CHECK', setupRevision: 'x', bondChoice: { groups: [['b1', 7], 'nope'], picked: 5 } });
  assert.deepEqual(junk.groups[0].bondIds, ['b1']);
  assert.deepEqual(junk.groups[1].bondIds, []);
  assert.equal(junk.picked, null);
  assert.equal(junk.revision, 0);
});

test('bondChoiceRows: the bond records of each group, unknown ids kept', () => {
  const choice = bondChoiceOf({ phase: 'INFO_CHECK', bondChoice: { groups: [['b1', 'b2'], ['b3']], picked: 0 } });
  const rows = bondChoiceRows(choice, [{ bondId: 'b1', name: '一', thresholds: [2, 4] }, { bondId: 'b3', name: '三' }]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].bonds.map((b) => b.name), ['一', 'b2'], 'an id the data lacks still has a row');
  assert.deepEqual(rows[1].bonds.map((b) => b.name), ['三']);
  assert.equal(rows[0].idx, 0);
  assert.equal(rows[1].idx, 1);
  assert.deepEqual(bondChoiceRows(null, []), []);
  assert.deepEqual(bondChoiceRows(choice, null).map((g) => g.bonds.length), [2, 1], 'no bond table: the ids still count');
});
