// test/content/op-tocka.test.js — the 自选 operator kit of 冻河 (char_4244_tocka, 6★ 辅助·游击手; kit
// server/sim/content/kits/ops/op-tocka.js), fielded the production way (a DIY slot + its `diy` pick) in its normal
// (E2 Lv1, skill rank 4) and elite (E2 Lv60, rank 7) forms. Every number is read back from data/backups.json.
//
// The 触发型效果 (plan ①) is what this file is about, item by item:
//   * the mark is an ordinary buff and its payload rides `data` — `makeBuff` copies `data`, and a field like `effect`
//     is dropped (that was the bug: `'effect' in buff === false`, so no payload ever reached `fireMark`);
//   * each mark is wired to the engine hook its text names — S1 "受到攻击时" (`damaged`), S2 "技能可开启时" (`spGain` +
//     ready), S3 the holder's next normal attack (`attack`) — and removes itself when it fires;
//   * the payoff of each chain: S1 barrier + attacker stun (+ T1's SP and heal), S2's attack-speed window, S3's ATK
//     window, and T2's next-normal-attack splash.
// Run: node --test test/content/op-tocka.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeBattle, enemyRec, chessRec, checkInvariants } from '../helpers/battleHarness.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8'));
const BACKUPS = load('backups');
const TOCKA = 'char_4244_tocka';
const FORMS = BACKUPS.units[TOCKA].forms;
const SLOT = { 5: 'chess_char_5_diy1_a', 6: 'chess_char_6_diy1_a' };
const S1 = 'skchr_tocka_1', S2 = 'skchr_tocka_2', S3 = 'skchr_tocka_3';
const MARK = 'tocka:mark';

const formOf = (tier, elite) => FORMS[elite ? (tier === 5 ? '2/60/7/1' : '2/60/7/3') : '2/1/4/0'];
const skillOf = (tier, elite, id) => formOf(tier, elite).skills.find((s) => s.skillId === id);
const talentOf = (tier, elite) => formOf(tier, elite).talents;
const approx = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);
const done = (h) => {
  checkInvariants(h.b);
  assert.equal(h.b.errors.length, 0, JSON.stringify(h.b.errors[0]));
};

const ENEMIES = {
  // a target dummy in her range: no DEF / RES, never moves, 1e9 HP
  enemy_dummy: enemyRec({ key: 'enemy_dummy', hp: 1e9, speed: 0, mass: 0 }),
  // an attacker that reaches a unit one tile away (`rangeRadius` 1 + the ally collider 0.25), a hit every 1.5 s
  enemy_biter: enemyRec({ key: 'enemy_biter', hp: 1e9, atk: 300, speed: 0, range: 1, bat: 1.5, mass: 0 }),
};

/** A plain ally: 20 000 HP so it survives the biter, ATK 1 so it kills nothing, one selectable skill at 10 SP. */
const allyRec = () => chessRec({
  id: 'test_ally_a', name: 'ally', profession: 'WARRIOR',
  stats: { maxHp: 20000, atk: 1, def: 0, res: 0, bat: 1.2, blockCnt: 1 },
  rangeGrid: [[0, 0], [0, 1]],
});

/**
 * A battle with 冻河 as uid 1 at (row, col) facing RIGHT, plus `others`, against `enemies`.
 * `skill` = the 自选 pick's skill index (0 → S1, 1 → S2, 2 → S3).
 */
function field({ tier = 5, elite = false, skill = 0, row = 10, col = 5, others = [], enemies = [], timeLimit = 120, setup } = {}) {
  const h = makeBattle({
    defs: { chess: { test_ally_a: allyRec() }, enemies: ENEMIES },
    timeLimit, autoFinish: false, seed: 7, captureNoisy: true,
    flags: { dpPerSec: 0, dpMax: 999 },
    hooks: ['damaged', 'heal', 'spGain', 'attack', 'skillStart', 'skillEnd', 'statusApplied', 'kill'],
    units: [{ uid: 1, diy: { slot: SLOT[tier], charId: TOCKA, skillIndex: skill }, elite, row, col }, ...others],
    enemies, setup,
  });
  h.step();
  return { h, u: h.unit(1) };
}

test('the kit is hers: 自选 pick, all three skills authored, the trait read as the 触发型效果 mark', () => {
  for (const [tier, elite] of [[5, false], [6, false], [5, true], [6, true]]) {
    for (const skill of [0, 1, 2]) {
      const { h, u } = field({ tier, elite, skill });
      assert.deepEqual([u.def.charId, u.skill.id, !!u.kit.generic, u.kit.skillSource],
        [TOCKA, formOf(tier, elite).skills[skill].skillId, false, 'skills'], `T${tier} ${elite ? 'elite' : 'normal'} S${skill + 1}`);
      assert.equal(u.s.atk, formOf(tier, elite).stats.atk, `T${tier}: ATK from the form`);
      done(h);
    }
  }
});

test('方案 ①: the mark is an ordinary buff whose payload rides `data` — `makeBuff` keeps `data`, drops `effect` (the bug)', () => {
  const { h, u } = field({ skill: 0, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }] });
  const ally = h.unit(2);
  assert.ok(u.skill.activate('test', { free: true }), 'S1 cast');
  const buff = ally.findBuff(MARK);
  assert.ok(buff, 'the ally in range carries the mark');
  assert.equal('effect' in buff, false, 'a non-whitelisted field would have been dropped by makeBuff');
  assert.equal(buff.data.kind, 'shield', 'the payload rides `data`');
  approx(buff.data.scale, skillOf(5, false, S1).bb.shield_atk_scale, 'shield_atk_scale in the payload');
  assert.ok(buff.persist && buff.visible, 'the mark is a persistent, visible buff');
  done(h);
});

test('S1 一无所有之人: 受到攻击时 fires it — barrier = shield_atk_scale × her ATK, the attacker stunned `stun` s, and the mark removes itself', () => {
  const sk = skillOf(5, false, S1);
  const { h, u } = field({
    skill: 0, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }],
    enemies: [{ key: 'enemy_biter', time: 0.2, pos: [10, 7] }],
  });
  const ally = h.unit(2);
  const atk = u.s.atk;
  assert.ok(u.skill.activate('test', { free: true }), 'S1 cast');
  assert.ok(ally.findBuff(MARK), 'the ally carries the mark');
  assert.ok(h.runUntil(() => !!ally.findBuff('tocka:shield'), 10), 'an enemy attack on the holder fired the mark');
  assert.equal(ally.findBuff(MARK), null, '触发后自解除: the mark removed itself');
  approx(ally.findBuff('tocka:shield').shield, atk * sk.bb.shield_atk_scale, '屏障 = shield_atk_scale × her ATK', 0.02);
  const foe = h.b.enemies.find((e) => e.defId === 'enemy_biter' && e.alive);
  assert.ok(foe, 'the attacker is on the field');
  const stun = foe.findBuff('stun');
  assert.ok(stun, 'the attacker is stunned');
  approx(stun.timeLeft, sk.bb.stun, '晕眩 `stun` s', 0.05);
  // the barrier decays over shield_time (a later S1 cast may replace it with a fresh one — here 冻河's SP refills)
  const full = ally.findBuff('tocka:shield').shield;
  h.run(5);
  const later = ally.findBuff('tocka:shield');
  assert.ok(later && later.shield < full, `the barrier decays (${later ? later.shield : 0} < ${full})`);
  done(h);
});

test('T1 夜的哑然: a mark of hers firing gives her `sp` SP and heals the most hurt ally in her range for `heal_scale` × ATK', () => {
  const t1 = talentOf(5, false)[0];
  const { h, u } = field({
    skill: 0, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }],
    enemies: [{ key: 'enemy_biter', time: 0.2, pos: [10, 7] }],
  });
  const ally = h.unit(2);
  const spBefore = u.skill.sp;
  assert.ok(u.skill.activate('test', { free: true }), 'S1 cast');
  assert.ok(h.runUntil(() => !!ally.findBuff('tocka:shield'), 10), 'the mark fired');
  // +sp SP (reason 'talent'; no timed skill is running, so the gift lands)
  const gift = h.hooksOf('spGain').filter((c) => c.unit === u && c.reason === 'talent' && c.amount === t1.bb.sp);
  assert.equal(gift.length, 1, 'one SP gift for the fire');
  assert.ok(u.skill.sp >= Math.min(u.skill.spCost, spBefore + t1.bb.sp) - 1e-9, `the SP landed: ${u.skill.sp} / ${spBefore} + ${t1.bb.sp}`);
  // the heal: her ATK × heal_scale, on the hurt ally of her range
  const heals = h.hooksOf('heal').filter((c) => c.source === u && c.target === ally);
  assert.equal(heals.length, 1, 'one heal for the fire');
  approx(heals[0].amount, u.s.atk * t1.bb.heal_scale, '治疗 heal_scale × ATK');
  done(h);
});

test('T2 雪的印痕: after a mark of hers fires, her NEXT normal attack splashes, gives 20 % 虚弱 and 80 % ATK/s arts — on the real attack', () => {
  const t2 = talentOf(5, false)[1];
  const dur = t2.bb['attack@t2_buff_duration'], scale = t2.bb['attack@t2_magic_atk_scale'], weak = Math.abs(t2.bb['attack@t2_atk']);
  const { h, u } = field({
    skill: 0,
    others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }],
    // the biter fires the mark on the ally; the dummy stands in her range, a second one next to it takes the splash
    enemies: [{ key: 'enemy_biter', time: 0.2, pos: [10, 7] }, { key: 'enemy_dummy', time: 0.1, pos: [11, 8] }, { key: 'enemy_dummy', time: 0.1, pos: [11, 9] }],
  });
  const ally = h.unit(2);
  assert.ok(u.skill.activate('test', { free: true }), 'S1 cast');
  assert.ok(h.runUntil(() => !!ally.findBuff('tocka:shield'), 10), 'the mark fired');
  assert.equal(u.mem.tockaTrace, true, 'her next normal attack is armed');
  const splashes = () => h.hooksOf('damaged').filter((c) => c.source === u && c.dmg && c.dmg.isSplash && (c.dmg.tags || []).includes('tocka:trace'));
  const dots = () => h.hooksOf('damaged').filter((c) => c.source === u && c.dmg && (c.dmg.tags || []).includes('tocka:trace') && c.type === 'arts');
  assert.ok(h.runUntil(() => splashes().length > 0, 12), 'the next normal attack splashed');
  assert.equal(u.mem.tockaTrace, false, 'one attack only');
  approx(splashes()[0].amount, u.s.atk, '范围伤害 carries her ATK', 0.02);
  // 虚弱 lands on what the attack itself hit (the splash victims only take the area damage)
  const victim = h.b.enemies.find((e) => e.findBuff('weaken'));
  assert.ok(victim, '20 % 虚弱 on the attack\'s target');
  const weaken = victim.findBuff('weaken');
  approx(weaken.data.value, weak, 'the weaken value', 1e-9);
  assert.ok(weaken.mods && weaken.mods.atkMul < 1, '虚弱 lowers the target\'s ATK (ba.weaken)');
  assert.ok(h.runUntil(() => dots().length > 0, 2), '80 % ATK as arts every second');
  approx(dots()[0].amount, u.s.atk * scale, 'the DoT amount', 0.02);
  assert.ok(victim.findBuff('tocka:trace:dot'), 'the DoT buff runs for the talent duration');
  const dot = victim.findBuff('tocka:trace:dot');
  assert.ok(dot.timeLeft > dur - 2 && dot.timeLeft <= dur, `t2_buff_duration (${dot.timeLeft})`);
  done(h);
});

test('S2 意欲呼啸之心: 技能可开启时 fires the mark — +attack_speed for buff_duration s and the holder\'s skill turns 自动开启 meanwhile', () => {
  const sk = skillOf(5, false, S2);
  const { h, u } = field({ skill: 1, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }] });
  const ally = h.unit(2);
  assert.ok(u.skill.activate('test', { free: true }), 'S2 cast');
  const buff = ally.findBuff(MARK);
  assert.ok(buff, 'the ally carries the mark (not 冻河 herself)');
  assert.equal(buff.data.kind, 'aspd');
  const baseAspd = ally.s.aspd, baseRule = ally.skill.rule;
  assert.ok(!ally.skill.ready, 'the holder\'s skill is not ready yet');
  ally.skill.gainSp(999, 'test');
  h.step(); // "技能可开启时" is read on the tick hook (spGain fires before the SP lands)
  assert.equal(ally.findBuff(MARK), null, 'the ready skill fired the mark (自解除)');
  const win = ally.findBuff('tocka:aspd');
  assert.ok(win, 'the attack-speed window is on the holder');
  approx(win.duration, sk.bb.buff_duration, 'buff_duration');
  approx(ally.s.aspd, baseAspd + sk.bb.attack_speed, '攻击速度 +attack_speed');
  assert.equal(ally.skill.rule, 'SP_FULL', '期间技能变为自动开启: the data rule becomes SP_FULL');
  // the window ends: the attack-speed buff goes and the data's rule comes back
  h.run(sk.bb.buff_duration + 0.2);
  assert.equal(ally.findBuff('tocka:aspd'), null, 'the window ended');
  approx(ally.s.aspd, baseAspd, 'attack speed back');
  assert.equal(ally.skill.rule, baseRule, 'the skill rule is restored');
  done(h);
});

test('S3 踽踽独行之春: the mark goes to the ally with the highest SP ratio, its fire gives the ATK window (+bonus_init_atk, decaying) to holder and 冻河, and an existing mark is fired instead', () => {
  const sk = skillOf(5, false, S3);
  const { h, u } = field({
    skill: 2,
    others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }, { uid: 3, chessId: 'test_ally_a', row: 10, col: 4 }],
    enemies: [{ key: 'enemy_dummy', time: 0.1, pos: [10, 7] }],
  });
  const a = h.unit(2), b = h.unit(3);
  assert.ok(u.skill.activate('test', { free: true }), 'S3 cast');
  approx(u.s.aspd, formOf(5, false).stats.aspd + sk.bb.attack_speed, '+attack_speed while it runs');
  // "立刻对范围内另一名干员施加触发型效果": the other ally in range with the highest SP ratio (equal here: deploy order)
  const holder = [a, b].find((x) => x.findBuff(MARK));
  assert.ok(holder, 'a mark on another ally in range');
  assert.equal(holder.findBuff(MARK).data.kind, 'atim');
  // "开启技能时自身和冻河攻击力+bonus_init_atk（在 bonus_duration 秒内衰减）"
  const own = u.findBuff('tocka:atk:value');
  assert.ok(own, '冻河 carries the ATK window');
  approx(own.mods.atkPct, sk.bb.bonus_init_atk, 'bonus_init_atk (rank 4)');
  // the holder's next normal attack fires the mark: both get the window
  assert.ok(h.runUntil(() => !!holder.findBuff('tocka:atk:value'), 30), 'the next normal attack fired the mark');
  assert.equal(holder.findBuff(MARK), null, '自解除');
  approx(holder.findBuff('tocka:atk:value').mods.atkPct, sk.bb.bonus_init_atk, 'the holder\'s ATK window', 0.02);
  // the decay: bonus_atk_dec_per_sec every second
  h.run(5);
  const after = holder.findBuff('tocka:atk:value');
  approx(after ? after.mods.atkPct : 0, Math.max(0, sk.bb.bonus_init_atk - sk.bb.bonus_atk_dec_per_sec * 5), 'the window decays per second', 0.02);
  done(h);
});

test('S3: a mark that is already held is fired instead of a new one being placed ("已存在时改为将其触发")', () => {
  const { h, u } = field({ skill: 2, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }] });
  const ally = h.unit(2);
  assert.ok(u.skill.activate('test', { free: true }), 'S3 cast');
  assert.equal(ally.findBuff(MARK).data.kind, 'atim', 'the mark went to the ally');
  assert.equal(ally.findBuff('tocka:atk:value'), null, 'no window on the holder yet (on 冻河 only)');
  u.skill.end('test'); // the second cast of the same duration skill needs the first one closed
  assert.ok(u.skill.activate('test', { free: true }), 'S3 cast again');
  assert.equal(ally.findBuff(MARK), null, 'the existing mark was fired, not replaced');
  assert.ok(ally.findBuff('tocka:atk:value'), 'the fire gave the holder the ATK window');
  done(h);
});

test('S2: the 自动开启 rule comes back when the window is removed by another effect and when the holder leaves the field', () => {
  const { h, u } = field({ skill: 1, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }] });
  const ally = h.unit(2);
  const baseRule = ally.skill.rule, baseGrid = ally.skill.triggerGrid;
  assert.ok(u.skill.activate('test', { free: true }), 'S2 cast');
  ally.skill.gainSp(999, 'test');
  h.step();
  assert.equal(ally.skill.rule, 'SP_FULL', 'the window is on');
  h.b.removeBuff(ally, 'tocka:aspd');
  assert.equal(ally.skill.rule, baseRule, 'an outside removal restores the data rule');
  // a knock-out inside the window wipes the buff without `onRemove` (battle/deploy.js) — the rule comes back anyway
  assert.ok(u.skill.activate('test', { free: true }), 'S2 cast again');
  h.step();
  assert.equal(ally.skill.rule, 'SP_FULL', 'the second window is on');
  h.b.retreat(ally);
  assert.equal(ally.skill.rule, baseRule, 'leaving the field restores the data rule');
  assert.equal(ally.skill.triggerGrid, baseGrid, 'and its trigger grid');
  done(h);
});

test('the elite form reads its own blackboards (rank 7: barrier 190 %, +35 attack speed, +90 % ATK window)', () => {
  const s1 = skillOf(6, true, S1), s2 = skillOf(6, true, S2), s3 = skillOf(6, true, S3);
  const { h, u } = field({ tier: 6, elite: true, skill: 0, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }] });
  const ally = h.unit(2);
  assert.ok(u.skill.activate('test', { free: true }));
  approx(ally.findBuff(MARK).data.scale, s1.bb.shield_atk_scale, 'rank 7 shield_atk_scale');
  h.run(1);
  h.b.removeBuff(ally, MARK);
  done(h);
  const s2run = field({ tier: 6, elite: true, skill: 1, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }] });
  assert.ok(s2run.u.skill.activate('test', { free: true }));
  const b = s2run.h.unit(2);
  b.skill.gainSp(999, 'test');
  s2run.h.step();
  approx(b.findBuff('tocka:aspd').duration, s2.bb.buff_duration, 'rank 7 buff_duration');
  approx(b.s.aspd, allyRec().stats.aspd + s2.bb.attack_speed, 'rank 7 attack_speed');
  done(s2run.h);
  const s3run = field({ tier: 6, elite: true, skill: 2, others: [{ uid: 2, chessId: 'test_ally_a', row: 10, col: 6 }] });
  assert.ok(s3run.u.skill.activate('test', { free: true }));
  approx(s3run.u.findBuff('tocka:atk:value').mods.atkPct, s3.bb.bonus_init_atk, 'rank 7 bonus_init_atk');
  done(s3run.h);
});
