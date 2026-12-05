// test/content/op-dminon.test.js — the 自选 operator kit of 国度 (char_4246_dminon, 6★ 特种·伏击客; kit
// server/sim/content/kits/ops/op-dminon.js), fielded the production way (a DIY slot + its `diy` pick, simdata getChess):
// the 国度 as her live attack range, and the two rules this round wired in —
//   S1 停步 "每个敌人首次踏上“国度”时会停顿<sluggish>秒" — the engine's catalogue status `sluggish` (−80 % move speed),
//      one application per enemy per use, the length from the skill's blackboard (3 s at rank 4, 4 s at rank 7);
//   S2 受戮 "使“国度”上的敌人无法闪避物理和法术攻击" — `dmg.dodgeMode = 'ignore'` (the engine's 无视闪避 channel) for
//      every physical / arts instance aimed at an enemy whose body is on the 国度 while the skill runs.
// Every number is read back from data/backups.json (the form of that slot status).
// Run: node --test test/content/op-dminon.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeBattle, enemyRec, checkInvariants } from '../helpers/battleHarness.js';
import { OPERATOR_KITS, KITS } from '../../server/sim/content/kits/index.js';
import { COLS } from '../../server/sim/constants.js';

const BACKUPS = JSON.parse(readFileSync(new URL('../../data/backups.json', import.meta.url), 'utf8'));
const DMINON = 'char_4246_dminon';
const FORMS = BACKUPS.units[DMINON].forms;
const NORMAL = FORMS['2/1/4/0'], ELITE = FORMS['2/60/7/1'];
const S1 = 'skchr_dminon_1', S2 = 'skchr_dminon_2';
/** The unit form of a slot (tier 5 normal / elite; v79 ships no module for her, so the two elite forms are identical). */
const formOf = (elite) => (elite ? ELITE : NORMAL);
const skillOf = (elite, id) => formOf(elite).skills.find((s) => s.skillId === id);
const approx = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);
const dummy = (key, o = {}) => enemyRec({ key, hp: 1e9, speed: 0, mass: 0, ...o });
const ENEMIES = {
  enemy_dummy: dummy('enemy_dummy'),
  enemy_walk: enemyRec({ key: 'enemy_walk', hp: 1e9, speed: 0.6, mass: 0 }),
};

/** A battle with 国度 as uid 1 at (row, col) facing RIGHT, plus `others`. */
function field({ elite = false, skill = 0, row = 10, col = 5, others = [], enemies = [], seed = 5, timeLimit = 60 } = {}) {
  const h = makeBattle({
    defs: { enemies: ENEMIES }, timeLimit, autoFinish: false, seed,
    flags: { dpPerSec: 0, dpMax: 999 }, hooks: ['statusApplied', 'dodge', 'damaged', 'skillStart', 'skillEnd'],
    captureNoisy: true,
    units: [{ uid: 1, diy: { slot: 5, charId: DMINON, skillIndex: skill, uniEquipId: null }, elite, row, col }, ...others],
    enemies,
  });
  h.step();
  return { h, u: h.unit(1) };
}
const stops = (h, e) => h.hooksOf('statusApplied').filter((c) => c.status === 'sluggish' && c.target === e);
function done(h) {
  checkInvariants(h.b);
  assert.equal(h.b.errors.length, 0, JSON.stringify(h.b.errors[0]));
}

test('国度: the kit is registered and 停步 carries the blackboard length at every form (3 s at rank 4, 4 s at rank 7)', () => {
  assert.equal(OPERATOR_KITS[DMINON], KITS[DMINON]);
  assert.deepEqual([skillOf(false, S1).bb.sluggish, skillOf(true, S1).bb.sluggish], [3, 4]);
  assert.deepEqual([skillOf(false, S1).bb.attack_speed, skillOf(true, S1).bb.attack_speed], [58, 70]);
  // the 国度 is her own attack range, and the skill's own grid is the widened one (受戮: y-3)
  assert.equal(skillOf(false, S2).rangeId, 'y-3');
  for (const elite of [false, true]) {
    const { h, u } = field({ elite, skill: 0 });
    assert.deepEqual([u.def.charId, u.skill.id, u.liveRangeGrid], [DMINON, S1, formOf(elite).rangeGrid], `elite=${elite}`);
    done(h);
  }
});

test('S1 停步: every enemy is 停顿 (the engine `sluggish`, −80 % move speed) the first time its body is on the 国度 — once per use, the length from the blackboard', () => {
  for (const elite of [false, true]) {
    const slug = skillOf(elite, S1).bb.sluggish;
    const { h, u } = field({ elite, skill: 0, timeLimit: 40 });
    // A: already standing in the 国度 when the skill starts (the cast needs a target of its range)
    const a = h.spawn('enemy_dummy', { pos: [10, 7] });
    const base = a.s.moveSpeed;
    u.skill.gainSp(999);
    assert.ok(h.runUntil(() => u.skill.active, 2), `elite=${elite}: 停步 casts with an enemy in the 国度`);
    assert.ok(h.runUntil(() => a.findBuff('sluggish'), 1), `elite=${elite}: A is 停顿 at once`);
    approx(stops(h, a)[0].duration, slug, `elite=${elite}: 停顿 ${slug} s from the blackboard`);
    approx(a.s.moveSpeed, base * 0.2, `elite=${elite}: −80 % move speed`);
    // B: walks into the 国度 later (route 0 starts at (9,10) and runs to (9,2)); it is 停顿 when it arrives
    const b = h.spawn('enemy_walk', { pos: [9, 9] });
    assert.ok(h.runUntil(() => b.findBuff('sluggish'), 10), `elite=${elite}: B is 停顿 on stepping into the 国度`);
    approx(stops(h, b)[0].duration, slug, `elite=${elite}: B gets the same ${slug} s`);
    // "首次": the buff wears off while both stand there and is never re-applied during this use
    h.run(slug + 2);
    assert.equal(a.findBuff('sluggish'), null, `elite=${elite}: A's 停顿 ran out`);
    assert.equal(b.findBuff('sluggish'), null, `elite=${elite}: B's 停顿 ran out`);
    assert.deepEqual([stops(h, a).length, stops(h, b).length], [1, 1], `elite=${elite}: one 停顿 per enemy per use`);
    done(h);
  }
});

test('S2 受戮: a physical / arts instance on a 国度 enemy is not dodged while the skill runs (an enemy off it still dodges), and the dodge comes back when it ends', () => {
  const { h, u } = field({ skill: 1, timeLimit: 60 });
  assert.equal(u.skill.id, S2);
  const e = h.spawn('enemy_dummy', { pos: [10, 7] });
  const full = { key: 'test:evade', mods: { dodgePhys: 1, dodgeArts: 1 }, persist: true };
  h.b.addBuff(e, full);
  const hit = (target, amount, type = 'phys') => h.b.dealDamage({ source: u, target, amount, type, isAttack: true });
  // before 受戮: a 100 % dodge refuses everything
  let hp = e.hp;
  hit(e, 100);
  assert.equal(e.hp, hp, 'the 100 % dodge holds before the skill');
  hit(e, 50, 'arts');
  assert.equal(e.hp, hp, 'arts too');
  u.skill.gainSp(999);
  assert.ok(h.runUntil(() => u.skill.active, 3), '受戮 casts with an enemy in its range');
  // on the 国度: both damage types land
  hp = e.hp;
  hit(e, 100);
  approx(hp - e.hp, 100, 'physical instance on a 国度 enemy');
  hp = e.hp;
  hit(e, 50, 'arts');
  approx(hp - e.hp, 50, 'arts instance on a 国度 enemy');
  assert.ok(u.rangeKeySet.has(10 * COLS + 7) && !u.rangeKeySet.has(12 * COLS + 2), 'the widened 国度 while the skill runs');
  // off the 国度 (outside the skill's y-3 grid): the same dodge still applies
  const far = h.spawn('enemy_dummy', { pos: [12, 2] });
  h.b.addBuff(far, full);
  hp = far.hp;
  hit(far, 100);
  assert.equal(far.hp, hp, 'an enemy off the 国度 still dodges');
  // the skill ends: the 国度 shrinks back and the dodge works again
  assert.ok(h.runUntil(() => !u.skill.active, 30), '受戮 runs out');
  hp = e.hp;
  hit(e, 100);
  assert.equal(e.hp, hp, 'dodgeable again once the skill ends');
  done(h);
});

test('S2 受戮: 无法闪避 covers no other damage type — true damage never dodgeable, and an enemy dodge buff is left in place (only the roll is refused)', () => {
  const { h, u } = field({ skill: 1 });
  const e = h.spawn('enemy_dummy', { pos: [10, 7] });
  const buff = { key: 'test:evade', mods: { dodgePhys: 1, dodgeArts: 1 }, persist: true };
  h.b.addBuff(e, buff);
  u.skill.gainSp(999);
  assert.ok(h.runUntil(() => u.skill.active, 3), '受戮 casts');
  const hp = e.hp;
  h.b.dealDamage({ source: u, target: e, amount: 100, type: 'true', isAttack: true });
  approx(hp - e.hp, 100, 'true damage lands with or without the skill');
  assert.deepEqual(e.findBuff('test:evade')?.mods, { dodgePhys: 1, dodgeArts: 1 }, 'the enemy keeps its own dodge source');
  done(h);
});
