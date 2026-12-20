import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle } from '../helpers/battleHarness.js';
import { makeMatch, annihilationData } from './harness.js';
const DATA = annihilationData();
import { collectViolations } from '../../server/match/invariants.js';
import { GameData } from '../../server/match/gamedata.js';
import { commitBattleLayerGains } from '../../server/match/match/common.js';

const bond = 'yanShip';

test('endless layers cross 999 in prep, battle and settlement without invalidating the match', () => {
  const h = makeMatch({ mode: 'solo', difficulty: 'ANNIHILATION', erosion: 6, seed: 7, fake: true }).start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  ps.layers[bond] = 999;
  assert.equal(ps.addLayers(bond, 1), 1);
  const { b } = makeBattle({
    units: [], enemies: [], seed: 7, autoFinish: false,
    bonds: { [bond]: { count: 0, active: true, tier: 1, layers: ps.layers[bond] } },
    flags: { layerGainsEnabled: true, ...h.m.gd.annihilationFlags('normal', 1) },
  });
  assert.equal(b.addLayers('p1', bond, 10000), 10000);
  assert.equal(b.getPlayer('p1').bonds[bond].layers, 11000);
  commitBattleLayerGains(h.m.gd, ps, b._pp('p1').layerGains, () => {});
  assert.equal(ps.layers[bond], 11000);
  const invalid = () => collectViolations(h.m).some((v) => v.includes(bond + ' layers'));
  assert.equal(invalid(), false);
  for (const bad of [-1, Infinity, NaN]) {
    ps.layers[bond] = bad;
    assert.equal(invalid(), true);
  }
  h.dispose?.();
});

test('only endless fields carry the opt-out, including direct GameData without an adapter', () => {
  for (const erosion of [1, 2, 3, 4, 5, 6]) {
    const gd = new GameData(DATA, 'mode_multi_annihilation', { erosion });
    for (const kind of ['normal', 'unite', 'boss', 'hidden']) {
      const flags = gd.annihilationFlags(kind, 14);
      assert.equal(flags.bondLayerUncapped, erosion === 6 ? true : undefined);
    }
  }
});
