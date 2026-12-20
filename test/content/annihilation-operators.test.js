import { composeRoomData } from '../../server/modes/index.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getData } from '../../server/data.js';
import { makeBattle } from '../helpers/battleHarness.js';
import { kitOf } from '../../server/sim/content/index.js';
import { effectiveProfile } from '../../server/sim/ai.js';

const roster = Object.values(composeRoomData({ difficulty: 'ANNIHILATION' }, getData()).chess).filter(c => c.annihilation);
const enemy = 'enemy_1006_shield_3';

test('湮灭专属干员覆盖普通与金色形态', () => {
  assert.equal(roster.length, 26);
  assert.equal(new Set(roster.map(c => c.charId)).size, 13);
});

for (const c of roster) {
  test('湮灭专属技能 ' + c.name + ' ' + c.chessId, () => {
    const units = [{ uid: 1, chessId: c.chessId, row: 9, col: 2 }];
    if (['char_4179_monstr', 'char_003_kalts'].includes(c.charId)) {
      units.push({ uid: 2, kind: 'token', tokenId: c.tokens[0], ownerUid: 1, row: 9, col: 3 });
    }
    const h = makeBattle({
      modeId: c.isGolden ? 'mode_multi_annihilation' : 'mode_single_annihilation',
      units,
      enemies: [{ key: enemy, time: 0, routeIndex: 0 }],
      flags: { startOpCooldown: 0 }, autoFinish: false,
    });
    h.run(0.1);
    const u = h.unit(c.chessId);
    const e = h.enemy(enemy);
    assert.equal(kitOf(u.def), undefined);
    assert.equal(kitOf(u.def, undefined, { zhajing: true }), undefined);
    assert.equal(typeof kitOf(u.def, undefined, { annihilation: true }), 'function');
    assert.ok(u.kit.skill);
    assert.notEqual(u.kit.skillSource, 'generic');
    if (c.charId === 'char_003_kalts') {
      assert.ok(!u.s.flags.noSp);
      assert.equal(u.skill.gainSp(1, 'bond'), 1);
    }
    if (c.charId === 'char_4132_ascln') {
      for (const n of [1, 2, 3, 3]) {
        h.b.dealDamage({ source: u, target: e, amount: 100, type: 'true', isAttack: true, canDodge: false });
        const buff = e.findBuff('ascln:dread#' + u.id);
        assert.equal(buff.data.n, n);
        assert.equal(buff.mods.moveMul, 1 - Math.abs(c.talents[0].bb.move_speed) * n);
      }
    }
    if (c.charId === 'char_260_durnar') {
      const t = c.talents[0].bb;
      assert.deepEqual(u.findBuff('durnar:guard').mods, { atkPct: t.atk, defPct: t.def });
      assert.ok(u.skill.activate('manual', { free: true }));
      assert.equal(effectiveProfile(u).dmgType, 'arts');
      assert.equal(effectiveProfile(u).hitAllBlocked, true);
    }
    if (c.charId === 'char_002_amiya') {
      const before = u.skill.spTotal;
      h.b.emit('attack', { attacker: u, targets: [e] });
      assert.equal(u.skill.spTotal, before + 3);
      h.b.dealDamage({ source: u, target: e, amount: e.hp * 2, type: 'true', canDodge: false });
      assert.equal(u.skill.spTotal, before + 13);
      assert.ok(u.skill.activate('manual', { free: true }));
      assert.equal(effectiveProfile(u).dmgType, 'true');
      u.skill.end('duration');
      assert.equal(u.deployed, false);
    }
    if (!['char_260_durnar', 'char_002_amiya'].includes(c.charId)) {
      if (c.charId === 'char_290_vigna') assert.equal(u.kit.skill.mods.atkPct, c.skill.bb.atk);
      else assert.equal(u.kit.skillSource, 'skills');
      if (!u.skill.active) assert.ok(u.skill.activate('manual', { free: true }));
    }
    h.run(35);
    assert.equal(h.b.errorCount, 0);
  });
}
