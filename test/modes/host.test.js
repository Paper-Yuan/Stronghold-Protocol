import test from 'node:test';
import assert from 'node:assert/strict';
import { getData, getVersionData } from '../../server/data.js';
import { getDefaultRegistry } from '../../server/match/effectsMeta.js';
import { VERSIONS } from '../../shared/versions.js';
import { assertRoomLock, buildMatchModeOpts, composeRoomData, getModeAdapter } from '../../server/modes/index.js';

test('official rooms keep the exact data reference and do not override registry options', () => {
  const room = { mode: 'solo', difficulty: 'ABYSS' };
  const base = Object.freeze({});
  assert.equal(getModeAdapter(room), null);
  assert.equal(composeRoomData(room, base), base);
  assert.deepEqual(buildMatchModeOpts(room, base), { data: base });
  assert.equal(assertRoomLock(room, 'setInfinite'), true);
});

test('difficulty locks apply even to a forged infinite room before adapters load', () => {
  for (const difficulty of ['DUEL', 'ANNIHILATION', 'ZHAJING']) {
    for (const mode of ['solo', 'solo_infinite', 'coop_infinite']) {
      assert.throws(() => assertRoomLock({ difficulty, mode }, 'setInfinite'), /setInfinite/);
    }
  }
});

test('only fixed card pools lock difficulty, independently of version locks', () => {
  for (const mode of ['solo', 'coop', 'solo_infinite']) {
    for (const difficulty of ['DUEL', 'ZHAJING']) {
      assert.throws(() => assertRoomLock({ mode, difficulty }, 'setDifficulty'), /setDifficulty/);
    }
    for (const difficulty of ['ANNIHILATION', 'ABYSS']) {
      assert.equal(assertRoomLock({ mode, difficulty }, 'setDifficulty'), true);
    }
  }
});

test('duel rooms share only their immutable pool, never the default registry', () => {
  const base = getData();
  const registry = getDefaultRegistry();
  const room = { mode: 'solo', difficulty: 'DUEL' };
  const a = buildMatchModeOpts(room, base);
  const b = buildMatchModeOpts(room, base);
  assert.equal(a.modeAdapter.id, 'duelx');
  assert.notEqual(a.data, base);
  assert.equal(a.data, b.data);
  assert.ok(Object.isFrozen(a.data));
  assert.notEqual(a.registry, registry);
  assert.notEqual(a.registry, b.registry);
  assert.equal(getDefaultRegistry(), registry);
  assert.equal(getData(), base);
  assert.ok(!base.config.modes.mode_single_duel);
  assert.throws(() => assertRoomLock(room, 'setVersion'), /setVersion/);
});

test('overlimit uses both affix tables from the selected version and refuses partial data', () => {
  const adapter = getModeAdapter('overlimit');
  for (const { id } of VERSIONS) {
    const room = { mode: 'solo_infinite', version: id };
    const data = getVersionData(id);
    assert.equal(composeRoomData(room, data), data);
    assert.equal(adapter.roomRules.supportsVersion(id, data), true);
    for (const key of ['relicsOverlimit', 'relicsOverlimitNegative']) {
      const missing = { ...data, [key]: undefined };
      assert.equal(adapter.roomRules.supportsVersion(id, missing), false);
      assert.throws(() => composeRoomData(room, missing), /Incompatible overlimit/);
    }
  }
});

test('annihilation is loaded only for its rooms, including both party sizes', () => {
  const base = getData();
  const ann = composeRoomData({ mode: 'solo', difficulty: 'ANNIHILATION' }, base);
  const zj = composeRoomData({ difficulty: 'ZHAJING' }, base);
  assert.equal(composeRoomData({ mode: 'coop', difficulty: 'ANNIHILATION' }, base), ann);
  assert.equal(composeRoomData({ difficulty: 'ANNIHILATION' }, ann), ann);
  assert.equal(ann.stages, base.stages);
  assert.ok(Object.isFrozen(ann) && Object.isFrozen(ann.chess));
  assert.equal(Object.keys(base.config.modes).length, 9);
  for (const src of [base, zj]) {
    assert.equal(src.relics, undefined);
    assert.equal(src.config.modes.mode_single_annihilation, undefined);
    assert.equal(src.choices.schedule.mode_multi_annihilation, undefined);
    assert.equal(src.bonds.rhodesShip, undefined);
    assert.ok(!Object.values(src.chess).some(c => c.annihilation || c.annBonds));
    assert.ok(!Object.values(src.bosses).some(b => b.bloodPoint?.ANNIHILATION));
    assert.ok(!Object.values(src.effects).some(e => e.annOnly));
  }
  assert.ok(ann.bonds.rhodesShip && ann.bonds.kazdelShip);
  assert.ok(ann.config.modes.mode_multi_annihilation && ann.choices.schedule.mode_single_annihilation);
  assert.equal(ann.config.modes.mode_single_zhajing, undefined);
  assert.equal(Object.values(ann.chess).filter(c => c.annihilation).length, 26);
  assert.equal(Object.keys(ann.relics.relics).length, 87);
});

test('browser room, loadout and combat switch overlays without replacing the official store', async () => {
  const { readFileSync } = await import('node:fs');
  const { createDataStore } = await import('../../public/js/data.js');
  const { loadBrowserSim } = await import('../../public/js/battle/simLoader.js');
  const fetch = async url => ({ ok: true, json: async () =>
    JSON.parse(readFileSync(new URL('../..' + url, import.meta.url), 'utf8')) });
  const store = createDataStore({ fetch });
  await store.loadAll('config', 'chess', 'bonds', 'items');
  const base = store.get('chess');
  const pending = store.showAnnihilation('room', true);
  store.showAnnihilation('room', false);
  const savedChess = await store.annihilationChess();
  assert.equal(Object.values(savedChess).filter(c => c.annihilation).length, 26);
  await pending;
  assert.equal(store.get('chess'), base);
  await store.showAnnihilation('room', true);
  assert.ok(store.lookup('bonds', 'rhodesShip'));
  assert.equal(store.getRaw('chess'), base);
  await store.showZhajing('loadout', true);
  assert.ok(store.get('config').modes.mode_single_zhajing);
  assert.equal(store.lookup('bonds', 'rhodesShip'), null);
  store.showZhajing('loadout', false);
  assert.ok(store.get('config').modes.mode_single_annihilation);
  const ann = composeRoomData({ difficulty: 'ANNIHILATION' }, getData());
  const opts = { base: new URL('../../server/sim/', import.meta.url).href, fetchFn: fetch,
    reuse: name => store.getRaw(name), reuseOwner: () => null };
  const sim = await loadBrowserSim({ ...opts, annihilation: true });
  for (const key of ['chess', 'bonds', 'items', 'effects', 'garrisons']) {
    assert.deepEqual(sim.raw[key], ann[key]);
    assert.deepEqual(store.get(key), ann[key]);
  }
  store.showAnnihilation('room', false);
  assert.equal(store.get('chess'), base);
  assert.equal((await loadBrowserSim(opts)).raw.bonds.rhodesShip, undefined);
});

test('mode deltas preserve order and array replacement, detect drift and leave the base intact', async () => {
  const { encodeTable, decodeTable } = await import('../../tools/mode-delta.mjs');
  const base = { unchanged: { hp: 10 }, unit: { id: 1, tags: ['a', 'b'] } };
  const before = JSON.stringify(base);
  const full = JSON.stringify({ ...base, unit: { id: 1, added: true, tags: ['c'] } });
  const delta = JSON.parse(encodeTable(base, full));
  assert.equal(delta.patch.unchanged, undefined);
  const composed = decodeTable(base, delta);
  assert.equal(JSON.stringify(composed), full);
  assert.equal(composed.unchanged, base.unchanged);
  assert.equal(JSON.stringify(base), before);
  assert.throws(() => decodeTable({ ...base, unchanged: { hp: 11 } }, delta), /changed/);
  delta.patch.unit.added = false;
  assert.throws(() => decodeTable(base, delta), /changed/);
});
