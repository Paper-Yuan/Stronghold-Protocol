// 规程 指令链 on the page — ui/commandModel.js's pure model, against the wire shapes the server publishes
// (server/match/bandCommands.js commandView / commandTargets / commandDraftView; server/match/player/views.js:137).
// The panel (ui/commandPanel.js) only draws what this derives; every rule, every legal target and every cap is the
// server's. Both keys exist only in a 规程 match, so the covenant cases at the end pin that nothing is drawn there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  commandOf, commandEntry, commandMessage, isCommandTarget, commandDraftOf, commandChoiceMessage, tempRow, tempDropTarget,
  commandAimKind, commandAimTargets, commandAimOpen, commandAimResolve, commandAimMessage,
} from '../../public/js/ui/commandModel.js';

// commandView as the server builds it (bandCommands.js:167) — a real 规程 row, read off a live match.
const view = (over = {}) => ({
  effectId: 'aceffect_band_101', bandId: 'band_survive', iconId: 'icon_survive',
  type: 'ACTIVE', baseCost: 0, currentCost: 0, availType: 'ROUND_RESET',
  usesLeft: 1, cooldown: 0, reason: null, usable: true,
  unlockType: 'band_skill_load', unlockParam: [], next: null,
  targetType: 'NO_TARGET', targetFilterType: null, targetTip: null,
  desc: '【百炼】\n主动：…', descRaw: '【百炼】\n<@autochess.dgreen>主动</>：…',
  targets: [{}],
  ...over,
});
const priv = (command, extra = {}) => ({ playerId: 'p0', alive: true, ready: false, ...(command ? { command } : {}), ...extra });

test('commandOf / commandEntry: the server\'s commandView, read as published; null without a command', () => {
  const c = view();
  assert.equal(commandOf(priv(c)), c, 'the view object itself is handed on, not a copy');
  assert.equal(commandOf(priv(null)), null, 'a 盟约 private view has no command');
  assert.equal(commandOf({}), null);
  assert.equal(commandOf(null), null);
  assert.equal(commandOf(priv({ effectId: 7 })), null, 'a malformed command is not one');
  const e = commandEntry(priv(c));
  assert.equal(e.effectId, 'aceffect_band_101');
  assert.equal(e.bandId, 'band_survive');
  assert.equal(e.iconId, 'icon_survive');
  assert.equal(e.type, 'ACTIVE');
  assert.equal(e.state, null, 'reason null = usable');
  assert.equal(e.usable, true);
  assert.equal(e.cost, 0);
  assert.equal(e.usesLeft, 1);
  assert.equal(e.cooldown, 0);
  assert.equal(e.needsTarget, false, 'NO_TARGET needs none');
  assert.equal(e.targetCount, 1);
  assert.equal(e.targetType, 'NO_TARGET');
  assert.equal(commandEntry(priv(null)), null);
});

test('commandEntry: every server reason is carried through as the state; usable is the server\'s own flag', () => {
  for (const reason of ['locked', 'passive', 'cooldown', 'exhausted', 'specialRecruit', 'funds']) {
    const e = commandEntry(priv(view({ reason, usable: false })));
    assert.equal(e.state, reason, reason);
    assert.equal(e.usable, false, reason);
  }
  // a usable flag the server did not set is never assumed
  assert.equal(commandEntry(priv(view({ reason: null, usable: undefined }))).usable, false);
  // a PASSIVE row: not usable, no targets
  const p = commandEntry(priv(view({ type: 'PASSIVE', reason: 'passive', usable: false, targets: [], targetType: null, usesLeft: null })));
  assert.equal(p.type, 'PASSIVE');
  assert.equal(p.state, 'passive');
  assert.equal(p.needsTarget, false);
  assert.equal(p.targetCount, 0);
  assert.equal(p.usesLeft, null, 'a PASSIVE has no use count');
});

test('commandEntry: usesLeft is null for a COOLDOWN command (the count lives in cooldown), never a fake 0', () => {
  const cd = commandEntry(priv(view({ availType: 'COOLDOWN', usesLeft: null, cooldown: 2, reason: 'cooldown', usable: false })));
  assert.equal(cd.usesLeft, null);
  assert.equal(cd.cooldown, 2);
  // ALL_LIMIT / ROUND_RESET carry the remaining count
  assert.equal(commandEntry(priv(view({ availType: 'ALL_LIMIT', usesLeft: 0 }))).usesLeft, 0);
  assert.equal(commandEntry(priv(view({ availType: 'ROUND_RESET', usesLeft: 3 }))).usesLeft, 3);
  // a non-integer usesLeft reads as null rather than NaN
  assert.equal(commandEntry(priv(view({ usesLeft: undefined }))).usesLeft, null);
  assert.equal(commandEntry(priv(view({ cooldown: undefined }))).cooldown, 0);
});

test('commandEntry: needsTarget only for an ACTIVE command that is not NO_TARGET', () => {
  for (const [targetType, targets, expected] of [
    ['NO_TARGET', [{}], false],
    ['COMMON_CHESS', [{ uid: 11 }], true],
    ['SHOP_SLOT', [{ slot: 2 }], true],
    ['MAP_TILE', [{ row: 10, col: 4 }], true],
  ]) {
    const e = commandEntry(priv(view({ targetType, targets })));
    assert.equal(e.needsTarget, expected, targetType);
    assert.equal(e.targetCount, targets.length, targetType);
  }
  // a PASSIVE / NONE row never asks for a target even if the view carries one
  assert.equal(commandEntry(priv(view({ type: 'PASSIVE', targetType: 'COMMON_CHESS', targets: [{ uid: 1 }] }))).needsTarget, false);
  assert.equal(commandEntry(priv(view({ type: 'NONE', targetType: 'COMMON_CHESS', targets: [{ uid: 1 }] }))).needsTarget, false);
});

test('isCommandTarget: only the server\'s own target shapes, matched exactly', () => {
  const targets = [{}, { uid: 11 }, { slot: 2 }, { row: 10, col: 4 }];
  assert.equal(isCommandTarget({}, targets), true);
  assert.equal(isCommandTarget({ uid: 11 }, targets), true);
  assert.equal(isCommandTarget({ slot: 2 }, targets), true);
  assert.equal(isCommandTarget({ row: 10, col: 4 }, targets), true);
  // a target the server did not list
  assert.equal(isCommandTarget({ uid: 12 }, targets), false);
  assert.equal(isCommandTarget({ slot: 3 }, targets), false);
  assert.equal(isCommandTarget({ row: 10, col: 5 }, targets), false);
  // a different shape, or an extra key, is not the same target
  assert.equal(isCommandTarget({ row: 10 }, targets), false);
  assert.equal(isCommandTarget({ uid: 11, slot: 2 }, targets), false);
  assert.equal(isCommandTarget({ uid: '11' }, targets), false, 'a string uid is not the number');
  // nothing legal at all
  assert.equal(isCommandTarget({ uid: 11 }, []), false);
  assert.equal(isCommandTarget({}, []), false);
  assert.equal(isCommandTarget(null, targets), false);
  assert.equal(isCommandTarget({ uid: 11 }, null), false);
});

test('commandMessage: a NO_TARGET command sends `{ effectId, target: {} }`; nothing else ever sends', () => {
  assert.deepEqual(commandMessage(priv(view())), { effectId: 'aceffect_band_101', target: {} });
  // a command that needs a target never fires blind
  assert.equal(commandMessage(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }] }))), null);
  // …not even when the server listed no legal target
  assert.equal(commandMessage(priv(view({ targetType: 'MAP_TILE', targets: [] }))), null);
  // not usable → null, whatever the targets say
  for (const reason of ['locked', 'passive', 'cooldown', 'exhausted', 'specialRecruit', 'funds']) {
    assert.equal(commandMessage(priv(view({ reason, usable: false }))), null, reason);
  }
  // a usable flag the server did not set is never assumed
  assert.equal(commandMessage(priv(view({ usable: undefined }))), null);
  // NO_TARGET whose targets do not carry the empty shape
  assert.equal(commandMessage(priv(view({ targetType: 'NO_TARGET', targets: [] }))), null);
  assert.equal(commandMessage(priv(view({ targetType: 'NO_TARGET', targets: [{ uid: 1 }] }))), null);
  // a PASSIVE / NONE row never sends
  assert.equal(commandMessage(priv(view({ type: 'PASSIVE', reason: 'passive', usable: false }))), null);
  assert.equal(commandMessage(priv(null)), null, 'no command: no message');
});

test('commandMessage: a chosen target is passed through only when the server listed it', () => {
  const chess = priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }, { uid: 12 }] }));
  assert.deepEqual(commandMessage(chess, { uid: 11 }), { effectId: 'aceffect_band_101', target: { uid: 11 } });
  assert.deepEqual(commandMessage(chess, { uid: 12 }), { effectId: 'aceffect_band_101', target: { uid: 12 } });
  assert.equal(commandMessage(chess, { uid: 13 }), null, 'a piece the server did not list');
  const slot = priv(view({ targetType: 'SHOP_SLOT', targets: [{ slot: 2 }] }));
  assert.deepEqual(commandMessage(slot, { slot: 2 }), { effectId: 'aceffect_band_101', target: { slot: 2 } });
  assert.equal(commandMessage(slot, { slot: 1 }), null);
  const tile = priv(view({ targetType: 'MAP_TILE', targets: [{ row: 10, col: 4 }] }));
  assert.deepEqual(commandMessage(tile, { row: 10, col: 4 }), { effectId: 'aceffect_band_101', target: { row: 10, col: 4 } });
  assert.equal(commandMessage(tile, { row: 11, col: 4 }), null);
  // a target on a command that needs none is still refused
  assert.equal(commandMessage(priv(view()), { uid: 11 }), null);
  // not usable → null even with a listed target
  assert.equal(commandMessage(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }], reason: 'funds', usable: false })), { uid: 11 }), null);
});

test('commandDraftOf: the open skill-change draft; choiceId is the draft\'s own id, not its kind', () => {
  const d = commandDraftOf(priv(null, { commandDraft: { id: 'command.42', choiceId: 'skill_change_1', cards: [
    { effectId: 'aceffect_band_101', desc: 'A', descRaw: 'A', cost: 0 },
    { effectId: 'aceffect_band_73', desc: 'B', descRaw: 'B', cost: 1 },
    { effectId: 'aceffect_band_92', desc: 'C', descRaw: 'C', cost: 0 },
  ] } }));
  assert.equal(d.id, 'command.42', 'what g.commandChoice carries');
  assert.equal(d.kind, 'skill_change_1', 'the draft\'s kind, kept apart from the id');
  assert.deepEqual(d.cards.map((c) => c.effectId), ['aceffect_band_101', 'aceffect_band_73', 'aceffect_band_92']);
  assert.deepEqual(d.cards.map((c) => c.cost), [0, 1, 0]);
  assert.deepEqual(d.cards.map((c) => c.desc), ['A', 'B', 'C']);
  // 追随者们' two-card draft
  const two = commandDraftOf(priv(null, { commandDraft: { id: 'command.43', choiceId: 'skill_change_2', cards: [
    { effectId: 'aceffect_band_96', desc: 'D', descRaw: 'D', cost: 0 }, { effectId: 'aceffect_band_99', desc: 'E', descRaw: 'E', cost: 2 },
  ] } }));
  assert.equal(two.cards.length, 2);
  assert.equal(two.id, 'command.43');
  // no draft: null (a 盟约 private view never has the key)
  assert.equal(commandDraftOf(priv(view())), null);
  assert.equal(commandDraftOf(priv(null)), null);
  assert.equal(commandDraftOf(null), null);
  assert.equal(commandDraftOf({ commandDraft: { id: 'x', cards: [] } }), null, 'an empty card list is not a draft');
  assert.equal(commandDraftOf({ commandDraft: { cards: [{ effectId: 'a' }] } }), null, 'no id: not a draft');
  // junk cards are dropped, a card without an effectId cannot be chosen
  const junk = commandDraftOf({ commandDraft: { id: 'command.9', choiceId: 'skill_change_1', cards: [
    { effectId: 'a', desc: 'A', cost: 0 }, null, { desc: 'no id' }, { effectId: 7 }, 'nope',
  ] } });
  assert.deepEqual(junk.cards.map((c) => c.effectId), ['a']);
  assert.equal(junk.cards[0].cost, 0);
});

test('commandChoiceMessage: one card of the open draft, by its index; nothing else', () => {
  const p = priv(null, { commandDraft: { id: 'command.42', choiceId: 'skill_change_1', cards: [
    { effectId: 'a1', desc: 'A', descRaw: 'A', cost: 0 },
    { effectId: 'a2', desc: 'B', descRaw: 'B', cost: 1 },
    { effectId: 'a3', desc: 'C', descRaw: 'C', cost: 0 },
  ] } });
  assert.deepEqual(commandChoiceMessage(p, 0), { choiceId: 'command.42', idx: 0 });
  assert.deepEqual(commandChoiceMessage(p, 1), { choiceId: 'command.42', idx: 1 });
  assert.deepEqual(commandChoiceMessage(p, 2), { choiceId: 'command.42', idx: 2 });
  // out of range / not an index
  assert.equal(commandChoiceMessage(p, 3), null);
  assert.equal(commandChoiceMessage(p, -1), null);
  assert.equal(commandChoiceMessage(p, 1.5), null);
  assert.equal(commandChoiceMessage(p, '1'), null);
  assert.equal(commandChoiceMessage(p, undefined), null);
  // no draft open
  assert.equal(commandChoiceMessage(priv(view()), 0), null);
  assert.equal(commandChoiceMessage(null, 0), null);
});

test('tempRow / tempDropTarget: the 装备区 row — g.move { area: \'temp\', idx } inside the row\'s own width', () => {
  const p = priv(null, { temp: [
    { uid: 1, kind: 'chess' }, null, { uid: 3, kind: 'item' }, { uid: 4, kind: 'chess' }, { uid: 5, kind: 'chess' },
  ] });
  const row = tempRow(p);
  assert.equal(row.size, 5, 'the wire bound GEO.TEMP_SIZE');
  assert.deepEqual(row.filled, [
    { idx: 0, uid: 1, kind: 'chess' }, { idx: 2, uid: 3, kind: 'item' }, { idx: 3, uid: 4, kind: 'chess' }, { idx: 4, uid: 5, kind: 'chess' },
  ], 'an empty slot is not a filled one');
  // a free slot of the row is a legal drop
  assert.deepEqual(tempDropTarget(p, 1), { area: 'temp', idx: 1 });
  // an occupied slot is refused (the server moves a piece onto a free slot)
  assert.equal(tempDropTarget(p, 0), null);
  assert.equal(tempDropTarget(p, 2), null);
  assert.equal(tempDropTarget(p, 4), null);
  // outside the row's width / not an index
  assert.equal(tempDropTarget(p, 5), null);
  assert.equal(tempDropTarget(p, 99), null);
  assert.equal(tempDropTarget(p, -1), null);
  assert.equal(tempDropTarget(p, 1.5), null);
  // an empty row: every slot is free
  const empty = priv(null, { temp: [] });
  assert.deepEqual(tempRow(empty).filled, []);
  for (let i = 0; i < 5; i++) assert.deepEqual(tempDropTarget(empty, i), { area: 'temp', idx: i });
  // no temp key at all (a 盟约 private view without the row)
  assert.deepEqual(tempRow(priv(null)).filled, []);
  assert.deepEqual(tempDropTarget(priv(null), 0), { area: 'temp', idx: 0 });
  // a narrower row (炸惊's 2x2 block): the page never asks for a slot beyond its own width
  const narrow = priv(null, { temp: [{ uid: 1, kind: 'chess' }] });
  assert.equal(tempRow(narrow, 4).size, 4);
  assert.deepEqual(tempDropTarget(narrow, 1, 4), { area: 'temp', idx: 1 });
  assert.equal(tempDropTarget(narrow, 4, 4), null);
  assert.equal(tempRow(narrow, 0).size, 5, 'a nonsense width falls back to the wire bound');
});

test('a 盟约 match draws nothing: no command key means every reader is empty', () => {
  // m.private of a covenant match: neither `command` nor `commandDraft` (server/match/player/views.js:137)
  const covenant = { playerId: 'p0', alive: true, ready: false, lp: 3, bandId: 'band_amiya', bonds: [], effects: [], temp: [] };
  assert.equal(commandOf(covenant), null);
  assert.equal(commandEntry(covenant), null);
  assert.equal(commandMessage(covenant), null);
  assert.equal(commandMessage(covenant, { uid: 1 }), null);
  assert.equal(commandDraftOf(covenant), null);
  assert.equal(commandChoiceMessage(covenant, 0), null);
  // and the same for a private view that is missing entirely (a spectator seat)
  for (const v of [null, undefined, {}]) {
    assert.equal(commandOf(v), null);
    assert.equal(commandEntry(v), null);
    assert.equal(commandMessage(v), null);
    assert.equal(commandDraftOf(v), null);
    assert.equal(commandChoiceMessage(v, 0), null);
  }
});

// ---- 指令瞄准 (g.command 的目标) --------------------------------------------------------------------------------------

test('commandAimKind: what the picker aims at, from the server\'s targetType; null when no target is asked for', () => {
  assert.equal(commandAimKind(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }] }))), 'piece');
  assert.equal(commandAimKind(priv(view({ targetType: 'SHOP_SLOT', targets: [{ slot: 2 }] }))), 'slot');
  assert.equal(commandAimKind(priv(view({ targetType: 'MAP_TILE', targets: [{ row: 10, col: 4 }] }))), 'tile');
  // NO_TARGET fires on the button itself, a PASSIVE / NONE row never aims
  assert.equal(commandAimKind(priv(view({ targetType: 'NO_TARGET', targets: [{}] }))), null);
  assert.equal(commandAimKind(priv(view({ type: 'PASSIVE', reason: 'passive', usable: false, targetType: null, targets: [] }))), null);
  assert.equal(commandAimKind(priv(view({ type: 'NONE', reason: 'locked', usable: false, targetType: null, targets: [] }))), null);
  assert.equal(commandAimKind(priv(null)), null, 'a 盟约 match never aims');
});

test('commandAimTargets: only the server\'s whitelist, and only the picker\'s own shape', () => {
  // a piece picker keeps the `{ uid }` rows and drops everything else (the server never mixes shapes; junk is not offered)
  assert.deepEqual(commandAimTargets(priv(view({ targetType: 'COMMON_CHESS', targets: [
    { uid: 11 }, { uid: 12 }, { slot: 2 }, { row: 1, col: 1 }, {}, 'junk', null, { uid: '11' },
  ] }))), [{ uid: 11 }, { uid: 12 }]);
  assert.deepEqual(commandAimTargets(priv(view({ targetType: 'SHOP_SLOT', targets: [{ slot: 2 }, { slot: 0 }, { uid: 1 }, { slot: '2' }] }))), [{ slot: 2 }, { slot: 0 }]);
  assert.deepEqual(commandAimTargets(priv(view({ targetType: 'MAP_TILE', targets: [{ row: 10, col: 4 }, { uid: 1 }, { row: 10 }, {}, { row: '10', col: 4 }] }))), [{ row: 10, col: 4 }]);
  // no target asked for / no command: nothing to aim at
  assert.deepEqual(commandAimTargets(priv(view({ targetType: 'NO_TARGET', targets: [{}] }))), []);
  assert.deepEqual(commandAimTargets(priv(view({ type: 'PASSIVE', reason: 'passive', usable: false, targets: [] }))), []);
  assert.deepEqual(commandAimTargets(priv(null)), []);
  assert.deepEqual(commandAimTargets(priv(view({ targetType: 'COMMON_CHESS', targets: null }))), [], 'a view without targets offers none');
});

test('commandAimOpen: usable, asks for a target, and the server listed at least one', () => {
  assert.equal(commandAimOpen(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }] }))), true);
  assert.equal(commandAimOpen(priv(view({ targetType: 'SHOP_SLOT', targets: [{ slot: 2 }] }))), true);
  assert.equal(commandAimOpen(priv(view({ targetType: 'MAP_TILE', targets: [{ row: 10, col: 4 }] }))), true);
  // nothing legal to aim at
  assert.equal(commandAimOpen(priv(view({ targetType: 'COMMON_CHESS', targets: [] }))), false);
  assert.equal(commandAimOpen(priv(view({ targetType: 'COMMON_CHESS', targets: [{}] }))), false, 'an empty shape is not a piece');
  // not usable, whatever the targets say
  for (const reason of ['locked', 'passive', 'cooldown', 'exhausted', 'specialRecruit', 'funds']) {
    assert.equal(commandAimOpen(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }], reason, usable: false }))), false, reason);
  }
  assert.equal(commandAimOpen(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }], usable: undefined }))), false, 'usable is never assumed');
  // no target asked for
  assert.equal(commandAimOpen(priv(view({ targetType: 'NO_TARGET', targets: [{}] }))), false);
  assert.equal(commandAimOpen(priv(null)), false);
  assert.equal(commandAimOpen(null), false);
});

test('commandAimResolve: a pick of the picker\'s own kind resolves only inside the whitelist', () => {
  const piece = priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }, { uid: 12 }] }));
  assert.deepEqual(commandAimResolve(piece, { uid: 11 }), { uid: 11 });
  assert.deepEqual(commandAimResolve(piece, { uid: 12 }), { uid: 12 });
  assert.equal(commandAimResolve(piece, { uid: 13 }), null, 'a piece the server did not list');
  assert.equal(commandAimResolve(piece, { slot: 1 }), null, 'a pick of another kind never resolves');
  assert.equal(commandAimResolve(piece, { row: 10, col: 4 }), null);
  assert.equal(commandAimResolve(piece, { uid: '11' }), null, 'a string is not the uid');
  assert.equal(commandAimResolve(piece, {}), null);
  assert.equal(commandAimResolve(piece, null), null);
  assert.equal(commandAimResolve(piece, undefined), null);
  const slot = priv(view({ targetType: 'SHOP_SLOT', targets: [{ slot: 2 }] }));
  assert.deepEqual(commandAimResolve(slot, { slot: 2 }), { slot: 2 });
  assert.equal(commandAimResolve(slot, { slot: 1 }), null);
  const tile = priv(view({ targetType: 'MAP_TILE', targets: [{ row: 10, col: 4 }] }));
  assert.deepEqual(commandAimResolve(tile, { row: 10, col: 4 }), { row: 10, col: 4 });
  assert.equal(commandAimResolve(tile, { row: 11, col: 4 }), null);
  assert.equal(commandAimResolve(tile, { row: 10, col: 5 }), null);
  // a picker that may not open resolves nothing, whatever is picked
  assert.equal(commandAimResolve(priv(view({ targetType: 'COMMON_CHESS', targets: [] })), { uid: 11 }), null);
  assert.equal(commandAimResolve(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }], reason: 'funds', usable: false })), { uid: 11 }), null);
  assert.equal(commandAimResolve(priv(null), { uid: 11 }), null, 'a 盟约 match: 0 interaction');
});

test('commandAimMessage: the wire shape of a confirmed aim; an illegal pick sends nothing', () => {
  const piece = priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }, { uid: 12 }] }));
  assert.deepEqual(commandAimMessage(piece, { uid: 12 }), { effectId: 'aceffect_band_101', target: { uid: 12 } });
  assert.equal(commandAimMessage(piece, { uid: 99 }), null, 'the server would answer BAD_TARGET; the page does not send');
  assert.equal(commandAimMessage(piece, { slot: 1 }), null);
  const slot = priv(view({ targetType: 'SHOP_SLOT', targets: [{ slot: 2 }] }));
  assert.deepEqual(commandAimMessage(slot, { slot: 2 }), { effectId: 'aceffect_band_101', target: { slot: 2 } });
  const tile = priv(view({ targetType: 'MAP_TILE', targets: [{ row: 10, col: 4 }] }));
  assert.deepEqual(commandAimMessage(tile, { row: 10, col: 4 }), { effectId: 'aceffect_band_101', target: { row: 10, col: 4 } });
  // not usable → nothing, even for a listed target
  assert.equal(commandAimMessage(priv(view({ targetType: 'COMMON_CHESS', targets: [{ uid: 11 }], reason: 'cooldown', usable: false })), { uid: 11 }), null);
  assert.equal(commandAimMessage(priv(null), { uid: 11 }), null);
});

test('a 盟约 match has no aiming at all: every reader is empty, so the screen arms nothing', () => {
  const covenant = { playerId: 'p0', alive: true, ready: false, lp: 3, bandId: 'band_amiya', bonds: [], effects: [], temp: [] };
  assert.equal(commandAimKind(covenant), null);
  assert.deepEqual(commandAimTargets(covenant), []);
  assert.equal(commandAimOpen(covenant), false);
  assert.equal(commandAimResolve(covenant, { uid: 1 }), null);
  assert.equal(commandAimResolve(covenant, { slot: 0 }), null);
  assert.equal(commandAimResolve(covenant, { row: 10, col: 4 }), null);
  assert.equal(commandAimMessage(covenant, { uid: 1 }), null);
  for (const v of [null, undefined, {}]) {
    assert.equal(commandAimKind(v), null);
    assert.deepEqual(commandAimTargets(v), []);
    assert.equal(commandAimOpen(v), false);
    assert.equal(commandAimResolve(v, { uid: 1 }), null);
    assert.equal(commandAimMessage(v, { uid: 1 }), null);
  }
});
