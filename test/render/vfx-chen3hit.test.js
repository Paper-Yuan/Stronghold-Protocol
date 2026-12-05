// test/render/vfx-chen3hit.test.js — 赤刃明霄陈 S3 赤霄·天喟 的**命中**走官方 prefab: the sim tags each enemy the
// 龙剑气 sweeps with `battle.fx('slash', { x: e.x, y: e.y, id, n: 1, skill: 'chen3:wave' })`
// (server/sim/content/kits/ops/op-chen3.js), and fx/index.json gives `projectile_chr_chen3_s3`'s EffectBehaviour
// `_effectsWhenHit` = chen3_skill_03_hit_04 — the official hit of that projectile. FxWiring.simFx binds the tag
// (SIM_FX_OFFICIAL_HIT) to one one-shot instance at the point the sim named and stands the procedural `slash` spark
// down. 陈 S2's 无影 slash (`chen3:slash`) and the other kits' `slash` keep the procedural spark.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { FxWiring, SIM_FX_OFFICIAL_HIT } from '../../public/js/render/vfx/wiring.js';
import { FX_KINDS } from '../../public/js/render/fx/kinds.js';

const HIT = 'chen3_skill_03_hit_04';
const DRAGON = 'chen3_skill_03_trail_01';

/** A wiring on a fake official-effect system that records every spawn / place (the real one is WebGL). */
function harness({ active = true, known = true } = {}) {
  const spawned = [];
  const defs = { [HIT]: { key: HIT }, [DRAGON]: { key: DRAGON, loops: true } };
  const ofx = {
    active, time: 0, timers: [], effects: [], dropped: 0,
    lib: {
      has: (k) => known && k in defs, def: (k) => defs[k] || null, defs: new Map(),
      index: async () => ({ units: {}, projectiles: {}, skills: {}, generic: {}, prefabs: {} }), preload: async (k) => k.length,
    },
    spawn(key, place, opts) {
      const h = {
        key, opts, alive: true, stopped: 0, places: [], yaw: place && place.yaw, pos: place && place.pos ? place.pos.slice() : null,
        place(o) { if (o && o.pos) h.pos = o.pos.slice(); h.places.push({ pos: h.pos }); return h; },
        stop() { h.alive = false; h.stopped++; }, kill() { h.alive = false; },
      };
      spawned.push(h);
      return h;
    },
  };
  const w = new FxWiring(ofx, { speed: () => 10, record: () => null, view: () => null });
  return { w, ofx, spawned };
}

/** One hit event as op-chen3.js emits it for a swept enemy. */
const hit = (w, x, y, skill = 'chen3:wave') => w.simFx('slash', x, y, { x, y, id: 7, n: 1, skill });

describe('陈 S3 龙剑气命中: the official hit prefab stands for the procedural slash', () => {
  test('the skill tag is bound to the hit fx/index.json names for projectile_chr_chen3_s3, and slash keeps its fallback', () => {
    assert.equal(SIM_FX_OFFICIAL_HIT['chen3:wave'], HIT);
    assert.equal(FX_KINDS.slash.a, 'counter', 'the procedural spark is still mapped (official effects off / assets missing)');
  });

  test('a swept enemy starts one non-looping hit prefab at its own point, in the dragon\'s board frame', () => {
    const { w, spawned } = harness();
    assert.equal(hit(w, 8.4, 10.2), true, 'the official layer stands for the event (the procedural spark is skipped)');
    assert.equal(spawned.length, 1, 'one instance');
    const h = spawned[0];
    assert.equal(h.key, HIT);
    assert.deepEqual(h.pos, [8.4 - 10, 10.2 - 9, 0], 'the board frame of render/vfx/pluginPlayer.js, at the hit point');
    assert.notEqual(h.opts.loop, true, 'a one-shot: it lives and dies by its own timeline');
    assert.equal(h.opts.important, undefined, 'the hit is not an important loop (it must not bypass the tier budget)');
    assert.equal(h.yaw, 0, 'a point on the ground: the prefab keeps its own root orientation');
  });

  test('every hit is its own instance (the wave sweeps one enemy per straight run)', () => {
    const { w, spawned } = harness();
    hit(w, 8, 10);
    hit(w, 8.6, 10);
    assert.equal(spawned.length, 2);
    assert.deepEqual(spawned[1].pos, [8.6 - 10, 10 - 9, 0]);
  });

  test("other `slash` kinds keep the procedural spark: 陈 S2's 无影, and an event with no tag at all", () => {
    const { w, spawned } = harness();
    assert.equal(hit(w, 8, 10, 'chen3:slash'), false, 'S2 (chen3:slash) is not the wave hit');
    assert.equal(w.simFx('slash', 8, 10, {}), false, 'a kit slash with no tag');
    assert.equal(w.simFx('slash', 8, 10, undefined), false, 'no extra at all');
    assert.equal(spawned.length, 0, 'nothing official is drawn for them');
  });

  test('the same skill tag on the S3 start\'s `dash` or on a wave probe is not a hit (real-match regression, 2026-11-02)', () => {
    const { w, spawned } = harness();
    // op-chen3.js tags three kinds with 'chen3:wave': the start's `dash`, every `chen3Wave` probe, and the hit `slash`
    assert.equal(w.simFx('dash', 3, 9, { x: 3, y: 9, id: 7, skill: 'chen3:wave' }), false, 'the cast\'s dash is not a hit');
    assert.equal(w.simFx('chen3Wave', 3.4, 9, { x: 3.4, y: 9, fromX: 3, fromY: 9, dr: 0, dc: 1, id: 7, skill: 'chen3:wave' }), true,
      'the wave probe is the dragon\'s business, not a hit');
    assert.equal(spawned.filter((h) => h.key === HIT).length, 0, 'no hit burst at the caster\'s tile');
    assert.equal(spawned.length, 1, 'only the dragon');
  });

  test('a tag that only exists on Object.prototype binds nothing', () => {
    const { w, spawned } = harness();
    for (const tag of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      assert.equal(hit(w, 8, 10, tag), false, `${tag} is not a binding`);
    }
    assert.equal(spawned.length, 0);
  });

  test('without the official effects (off, or the prefab absent) the event falls through to the procedural slash', () => {
    for (const opts of [{ active: false }, { known: false }]) {
      const { w, spawned } = harness(opts);
      assert.equal(hit(w, 8, 10), false, `${JSON.stringify(opts)}: not drawn officially`);
      assert.equal(spawned.length, 0);
    }
  });

  test('a junk event never throws and never spawns without a place', () => {
    const { w, spawned } = harness();
    assert.equal(w.simFx('slash', NaN, 10, { skill: 'chen3:wave' }), false);
    assert.equal(w.simFx('slash', 8, undefined, { skill: 'chen3:wave' }), false);
    assert.equal(spawned.length, 0);
  });
});
