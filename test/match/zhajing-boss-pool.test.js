import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { bossPoolHp } from '../../server/match/finalAssault.js';

for (const humans of [1, 2, 4, 6, 12]) {
  for (const round of [14, 15]) {
    test(`炸惊 ${humans} 人 R${round} 共享血池`, () => {
      const mode = humans === 1 ? 'solo' : 'coop';
      const h = makeMatch({ mode, humans, bots: 0, maxSeats: humans, difficulty: 'ZHAJING', seed: 7, test: true }).start();
      h.toPrep(1);
      const m = h.m;
      m.handle('p_0', { t: 'g.test', cmd: 'round', args: { round } });
      assert.ok(h.drive(() => !!m.bossPool, { maxSteps: 500 }));
      assert.equal(m.round, round);
      const expected = humans * (round === 14 ? 5e12 : 1e13);
      assert.equal(m.bossPool.maxHp, expected);
      const weights = round === 14 ? m.gd.mode.bossWeights : m.gd.mode.hiddenBossWeights;
      for (const id of Object.keys(weights)) assert.equal(bossPoolHp(m.gd, id, humans), expected);
      m.bossPool.damage('p_0', 123456);
      assert.equal(m.bossPool.hp, expected - 123456);
    });
  }
}
