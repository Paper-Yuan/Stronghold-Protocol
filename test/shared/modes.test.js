import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTIES } from '../../shared/constants.js';
import { MODE_MANIFESTS, getMode, modeOfRoom, listPlaySetsForVersion } from '../../shared/modes/index.js';

test('frozen play sets use distinct ids and never own official difficulties', () => {
  assert.ok(Object.isFrozen(MODE_MANIFESTS));
  for (const m of MODE_MANIFESTS) {
    assert.ok(Object.isFrozen(m) && Object.isFrozen(m.locks));
    assert.equal(getMode(m.id), m);
    assert.ok(!DIFFICULTIES.includes(m.difficulty));
    if (m.difficulty) assert.equal(modeOfRoom({ difficulty: m.difficulty }), m);
  }
  for (const difficulty of DIFFICULTIES) assert.equal(modeOfRoom({ difficulty }), null);
  assert.equal(modeOfRoom({ mode: 'solo_infinite', difficulty: 'ABYSS' }), getMode('overlimit'));
});

test('version rows cannot promote a pinned play set to a different season', () => {
  const config = { modes: { mode_single_annihilation: {}, mode_multi_zhajing: {} } };
  assert.deepEqual(listPlaySetsForVersion('act1autochess', config), ['overlimit']);
  assert.deepEqual(listPlaySetsForVersion('act2autochess', config, {}), ['zhajing', 'annihilation']);
});
