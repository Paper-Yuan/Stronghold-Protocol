// test/render/vfx-chen3wave.test.js — 赤刃明霄陈 S3 赤霄·天喟 的龙剑气走官方链路: the sim's `chen3Wave` events (its position
// and heading every 0.12 s, server/sim/content/kits/ops/op-chen3.js) start `projectile_chr_chen3_s3`'s flying effect —
// chen3_skill_03_trail_01, the red dragon — through FxWiring.ownTrail (SIM_FX_OFFICIAL): one looping instance per wave,
// crossed from event to event at the projectile's `_speed`, turned to the heading, and stopped with the caster's skill.
// render/fx 'qi' stays the procedural fallback (kinds.js) for a machine without the official effects.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { FxWiring, SIM_FX_OFFICIAL } from '../../public/js/render/vfx/wiring.js';
import { FX_KINDS, fxSpec } from '../../public/js/render/fx/kinds.js';
import { UF } from '../../shared/constants.js';

const DRAGON = 'chen3_skill_03_trail_01';
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

/** A wiring on a fake official-effect system that records every spawn / place (the real one is WebGL). */
function harness({ active = true, known = true } = {}) {
  const spawned = [];
  const defs = { [DRAGON]: { key: DRAGON } };
  const ofx = {
    active, time: 0, timers: [], effects: [], dropped: 0,
    lib: {
      has: (k) => known && k in defs, def: (k) => defs[k] || null, defs: new Map(),
      index: async () => ({ units: {}, projectiles: {}, skills: {}, generic: {}, prefabs: {} }), preload: async (k) => k.length,
    },
    spawn(key, place, opts) {
      const h = {
        key, opts, alive: true, stopped: 0, places: [], yaw: place && place.yaw, pos: place && place.pos ? place.pos.slice() : null,
        place(o) { if (o && o.pos) h.pos = o.pos.slice(); if (o && typeof o.yaw === 'number') h.yaw = o.yaw; h.places.push({ pos: h.pos, yaw: h.yaw }); return h; },
        stop() { h.alive = false; h.stopped++; }, kill() { h.alive = false; },
      };
      spawned.push(h);
      return h;
    },
  };
  const views = new Map();
  const w = new FxWiring(ofx, { speed: () => 10, record: () => null, view: (id) => views.get(id) || null });
  return { w, ofx, spawned, views };
}

/** The caster's view: `flags` carries UF.SKILL while the skill runs (the sim's own flag). */
const caster = (id = 7, flags = UF.SKILL) => ({ id, x: 3, y: 10, z: 0, alive: true, flags, isEnemy: false, info: { id, spine: 'char_t', defId: 'char_t', side: 'ally', kind: 'op' } });
/** One sim event of the wave: its position, the previous point and its heading (dr rows, dc cols). */
const wave = (w, id, x, y, fromX, fromY, dr = 0, dc = 1) => w.simFx('chen3Wave', x, y, { x, y, fromX, fromY, dr, dc, id, skill: 'chen3:wave' });

describe('陈 S3 龙剑气: the official flying dragon stands for the sim wave', () => {
  test('the kind is bound to projectile_chr_chen3_s3\'s flying effect, and kinds.js keeps its procedural fallback', () => {
    assert.equal(SIM_FX_OFFICIAL.chen3wave, DRAGON);
    assert.equal(FX_KINDS.chen3Wave.a, 'qi', 'the fallback blade is still mapped (official effects off / assets missing)');
    assert.equal(fxSpec('chen3Wave').pt, true);
  });

  test('the first event starts the dragon once, at the wave, looped and turned onto its heading', () => {
    const { w, ofx, spawned, views } = harness();
    views.set(7, caster(7));
    assert.equal(wave(w, 7, 8, 10, 7.8, 10, 0, 1), true, 'the official layer stands for the event');
    assert.equal(spawned.length, 1, 'one instance');
    const h = spawned[0];
    assert.equal(h.key, DRAGON);
    assert.deepEqual(h.pos, [8 - 10, 10 - 9, 0], 'the board frame of render/vfx/pluginPlayer.js');
    assert.equal(h.opts.loop, true, 'a looping prefab (its dragon body is a trail: it keeps playing while it flies)');
    assert.equal(h.opts.important, true);
    near(h.yaw, Math.PI, 1e-9, 'facing right: the art faces −x at yaw 0');
    // a second event moves that same instance (never a second dragon): the front is crossed between the ticks
    ofx.time = 0.12;
    wave(w, 7, 8.2, 10, 8, 10, 0, 1);
    assert.equal(spawned.length, 1);
    ofx.time = 0.20;
    w.tick();
    const moving = h.pos[0] + 10;
    assert.ok(moving > 8 && moving < 8.2, `the dragon is on its way to the new front (${moving.toFixed(3)})`);
    ofx.time = 0.12 + 0.2 / 1.5;                 // the crossing over: 0.2 tile at 1.5 tiles/s
    w.tick();
    near(h.pos[0] + 10, 8.2, 1e-6, 'arrived at the front the sim named');
  });

  test('the heading turns the dragon: right π, up π/2, left 0, down −π/2', () => {
    const { w, spawned, views } = harness();
    views.set(7, caster(7));
    wave(w, 7, 8, 10, 7.8, 10, 0, 1);
    const h = spawned[0];
    const yawFor = (dr, dc) => { wave(w, 7, 8, 10, 7.8, 10, dr, dc); return h.yaw; };
    near(yawFor(0, 1), Math.PI, 1e-9, 'right');
    near(yawFor(1, 0), Math.PI / 2, 1e-9, 'up (+row)');
    near(yawFor(0, -1), 0, 1e-9, 'left');
    near(Math.abs(yawFor(-1, 0)), Math.PI / 2, 1e-9, 'down');
  });

  test('the dragon crosses a gap over the gap the effect clock measured, so the head rides the front', () => {
    const { w, ofx, spawned, views } = harness();
    views.set(7, caster(7));
    wave(w, 7, 8, 10, 8, 10, 0, 1);             // spawned at the wave's place
    ofx.time = 0.06;                            // the effects' clock is not the sim's: 0.06 s for the wave's 0.12 s
    wave(w, 7, 8.18, 10, 8, 10, 0, 1);          // the wave moved 0.18 tile in those 0.12 battle s (1.5 tiles/s)
    const t = [...w.arkTrails.values()][0];
    near(t.dur, 0.06, 1e-9, 'the crossing takes exactly the clock gap between the two events');
    near(t.from.x, 8, 1e-9, 'from where it was');
    near(t.to.x, 8.18, 1e-9, 'to the front the sim named');
    assert.equal(spawned.length, 1);
    ofx.time = 0.12;                            // the next event's moment: it is there
    w.tick();
    near(spawned[0].pos[0] + 10, 8.18, 1e-6, 'arrived with the next event, not a tile behind');
  });

  test('a stall between two events (a load, a frozen tab) does not leave the dragon tiles behind', () => {
    const { w, ofx, spawned, views } = harness();
    views.set(7, caster(7));
    wave(w, 7, 8, 10, 8, 10, 0, 1);
    ofx.time = 3;                               // 3 s of effects' clock: the dragon was left far behind
    wave(w, 7, 11, 10, 10.8, 10, 0, 1);
    const t = [...w.arkTrails.values()][0];
    near(t.from.x, 11, 1e-9, 'it lands on the event\'s place instead of crossing 3 tiles');
    near(t.dur, 0.3, 1e-9, 'the crossing is capped (never a long catch-up)');
    w.tick();
    near(spawned[0].pos[0] + 10, 11, 1e-6, 'on the front');
  });

  test('the dragon stops with the caster\'s skill (the wave is the skill\'s own probe), not before', () => {
    const { w, ofx, spawned, views } = harness();
    const v = caster(7);
    views.set(7, v);
    wave(w, 7, 8, 10, 7.8, 10);
    ofx.time = 0.2;
    w.tick();
    assert.equal(spawned[0].alive, true, 'still flying while the skill runs');
    v.flags = 0;                                 // the skill ended
    w.tick();
    assert.equal(spawned[0].alive, false, 'the dragon goes with the skill');
    assert.equal(w.arkTrails.size, 0, 'the slot is released for a re-cast');
    // a view that left the field takes it too
    const h2 = harness();
    h2.views.set(7, caster(7));
    wave(h2.w, 7, 8, 10, 7.8, 10);
    h2.views.delete(7);
    h2.w.tick();
    assert.equal(h2.spawned[0].alive, false);
  });

  test('without the official effects (off, or the prefab absent) the event falls through to the procedural \'qi\'', () => {
    for (const opts of [{ active: false }, { known: false }]) {
      const { w, spawned, views } = harness(opts);
      views.set(7, caster(7));
      assert.equal(wave(w, 7, 8, 10, 7.8, 10), false, `${JSON.stringify(opts)}: not drawn officially`);
      assert.equal(spawned.length, 0);
      assert.equal(w.arkTrails.size, 0, 'no slot left behind');
    }
  });

  test('a junk event never throws and never leaves a dragon without a place', () => {
    const { w, spawned, views } = harness();
    views.set(7, caster(7));
    w.simFx('chen3Wave', NaN, NaN, { id: 7, dr: 1, dc: 0 });
    assert.equal(spawned.length, 0, 'no position, no spawn');
    wave(w, 7, 8, 10, 8, 10, 0, 0);              // a wave boxed in: no heading — the last one stays
    assert.equal(spawned.length, 1);
    near(spawned[0].yaw, 0, 1e-9, 'no heading: the art\'s own');
    w.simFx('chen3Wave', 8, 10, null);
    w.simFx('chen3Wave', 8, 10, { id: 7 });
    assert.equal(spawned.length, 1, 'the same instance, no duplicate');
  });
});
