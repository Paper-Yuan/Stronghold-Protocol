// test/match/band-skill.test.js — 协议 2b (handoff/repo-isomerpoi/PROTOCOL-2B.md): the 规程 strategy's active skill uses
// isomerpoi's `g.bandSkill { uid? | slot? | row?+col? }` intent and broadcasts `m.bandSkill { playerId, seq, round,
// effectId, bandId, target }`. The execution core is this repository's own (`useCommand` → bandCommandEffects + the
// act3 data's `aceffect_band_*`); the legacy `g.command` keeps working over the same state (removal needs the Lead's
// approval once the client switch is done).
//
// Fixtures (data/versions/act3autochess-v3_1_1/bands.json): band_price (NO_TARGET, ROUND_RESET ×1), band_survive
// (COMMON_CHESS), band_transfer (SHOP_SLOT, ×2), band_dance (MAP_TILE), band_jenga (COOLDOWN), band_closeout
// (NO_TARGET, cost 9), band_protect (NO_TARGET, a second use for the seq test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch, give } from './harness.js';
import { loadData, versionDataDir } from '../../server/data.js';
import { bandSkillView, syncCommand } from '../../server/match/bandCommands.js';
import { validateC2S } from '../../shared/protocol.js';

// makeMatch's `data` is the raw bundle (harness DATA = getData()), not a simulation DataSource.
const ACT3 = loadData(versionDataDir('act3autochess@V3_1_1'), { log: { info() {}, warn() {}, error() {} } });

function setup(t, bandId, opts = {}) {
  const seats = [
    { seat: 0, playerId: 'p_0', name: 'P', isBot: false, connected: true },
    { seat: 1, playerId: 'ai_0', name: 'AI', isBot: true, connected: true },
  ];
  const h = makeMatch({ mode: 'coop', difficulty: 'HARD', test: true, seed: 7, data: ACT3, seats, fake: true, botRehearsal: 0 });
  t.after(() => h.m.dispose());
  // the strategy draft must pick a band that exists in act3 data (harness drive's default band does not)
  h.start().toPrep(1, { band: bandId });
  const m = h.m, ps = m.order[0];
  ps.bandId = bandId;
  ps.funds = opts.funds ?? 20;
  ps.shop.slots = [];
  ps.shop.frozen = false;
  ps.commandMarks = [];
  if (opts.init !== false) syncCommand(ps);
  return { m, ps, h };
}

const sends = (h) => h.bc.filter((x) => x.t === 'm.bandSkill');

test('NO_TARGET: g.bandSkill {} uses the skill, broadcasts m.bandSkill with target null, then ALREADY', (t) => {
  const { m, ps, h } = setup(t, 'band_price');
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill' }), { ok: true });
  const [bc] = sends(h);
  assert.deepEqual(bc, { t: 'm.bandSkill', playerId: 'p_0', seq: 1, round: m.round, effectId: 'aceffect_band_73', bandId: 'band_price', target: null });
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill' }), { error: 'ALREADY', detail: 'exhausted' });
  const view = bandSkillView(ps);
  assert.equal(view.targets.uids, undefined);
  assert.deepEqual(view.targets, {}, 'NO_TARGET: no target list');
  assert.equal(view.seq, 1);
  assert.equal(view.usable, false);
  assert.equal(view.reason, 'exhausted');
});

test('COMMON_CHESS: only { uid } is accepted; a shop slot, an empty frame or a foreign uid is BAD_TARGET', (t) => {
  const { m, ps, h } = setup(t, 'band_survive');
  const piece = give(m, ps, m.gd.visibleChess[0], 'board', [10, 3]);
  assert.equal(bandSkillView(ps).targets.uids.includes(piece.uid), true);
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill', slot: 0 }), { error: 'BAD_TARGET', detail: 'target kind' });
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill' }), { error: 'BAD_TARGET', detail: 'target kind' });
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill', uid: 999999 }), { error: 'BAD_TARGET' });
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill', uid: piece.uid }), { ok: true });
  assert.deepEqual(sends(h).at(-1).target, { uid: piece.uid });
});

test('SHOP_SLOT: both entry points share one use counter (no double spend), seq stays monotone across them', (t) => {
  const { m, ps, h } = setup(t, 'band_transfer');
  const chess = m.gd.visibleChess[0];
  ps.shop.slots = [{ id: chess, kind: 'chess', basePrice: 3, frozen: false, sold: false },
    { id: chess, kind: 'chess', basePrice: 3, frozen: false, sold: false }];
  assert.deepEqual(bandSkillView(ps).targets.slots, [0, 1]);
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill', slot: 0 }), { ok: true });
  // the legacy intent still works over the very same state
  assert.deepEqual(m.handle('p_0', { t: 'g.command', effectId: 'aceffect_band_92', target: { slot: 1 } }), { ok: true });
  assert.deepEqual(sends(h).map((x) => [x.seq, x.target]), [[1, { slot: 0 }], [2, { slot: 1 }]]);
  assert.equal(bandSkillView(ps).usesLeft, 0, 'two ROUND_RESET uses spent, not four');
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill', slot: 0 }), { error: 'ALREADY', detail: 'exhausted' });
  assert.deepEqual(m.handle('p_0', { t: 'g.command', effectId: 'aceffect_band_92', target: { slot: 0 } }), { error: 'BAD_TARGET', detail: 'exhausted' });
});

test('MAP_TILE: the server target list is the whitelist; a tile off it is BAD_TARGET and an out-of-bounds frame is BAD_MSG', (t) => {
  const { m, ps, h } = setup(t, 'band_dance');
  const tiles = bandSkillView(ps).targets.tiles;
  assert.ok(tiles.length > 0);
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill', row: 0, col: 0 }), { error: 'BAD_TARGET' });
  assert.equal(validateC2S({ t: 'g.bandSkill', row: 999, col: 0 }), 'bad field row', 'the protocol bound refuses the frame (the net layer answers BAD_MSG)');
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill', ...tiles[0] }), { ok: true });
  assert.deepEqual(sends(h).at(-1).target, tiles[0]);
});

test('COOLDOWN → RATE and NO_FUNDS → funds (iso codes on the new intent only)', (t) => {
  const clock = setup(t, 'band_treasure');
  const tiles = bandSkillView(clock.ps).targets.tiles;
  assert.ok(tiles.length > 0);
  assert.deepEqual(clock.m.handle('p_0', { t: 'g.bandSkill', ...tiles[0] }), { ok: true });
  assert.deepEqual(clock.m.handle('p_0', { t: 'g.bandSkill', ...tiles[0] }), { error: 'RATE', detail: 'cooldown' });
  const poor = setup(t, 'band_closeout', { funds: 0 });
  assert.deepEqual(poor.m.handle('p_0', { t: 'g.bandSkill' }), { error: 'NO_FUNDS', detail: 'funds' });
  assert.equal(bandSkillView(poor.ps).usable, false);
  assert.equal(bandSkillView(poor.ps).reason, 'funds');
});

test('seq is the player\'s monotone use counter: it survives a strategy swap and a round change; m.private.bandSkill mirrors the state', (t) => {
  const { m, ps, h } = setup(t, 'band_price');
  assert.equal(bandSkillView(ps).levels, 1);
  assert.equal(bandSkillView(ps).seq, 0);
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill' }), { ok: true });
  m.round = 2;
  ps.bandId = 'band_high';
  syncCommand(ps);
  ps.funds = 20;
  assert.deepEqual(m.handle('p_0', { t: 'g.bandSkill' }), { ok: true });
  const [first, second] = sends(h);
  assert.deepEqual([first.seq, first.round], [1, 1]);
  assert.deepEqual([second.seq, second.round], [2, 2]);
  const priv = ps.privateView();
  assert.equal(priv.bandSkill.seq, 2, 'the snapshot carries the same counter');
  assert.equal(priv.bandSkill.bandId, 'band_high');
  assert.equal(priv.bandSkill.effectId, 'aceffect_band_106');
  assert.deepEqual(Object.keys(priv.bandSkill.targets), [], 'a NO_TARGET skill lists no target');
  // the legacy view is still delivered beside it (transition)
  assert.equal(priv.command.effectId, 'aceffect_band_106');
});
