import { applyModeDelta } from '../../../shared/modes/delta.js';
import { join } from 'node:path';
import { DATA_DIR, loadData, deepFreeze } from '../../data.js';
import { ANNIHILATION_TABLES } from '../../../shared/modes/annihilation.js';
import { getMode } from '../../../shared/modes/index.js';
import { EROSION_MAX, EROSION_ENDLESS } from '../../../shared/annihilation-constants.js';
import { defineModeAdapter } from '../contract.js';

const manifest = getMode('annihilation');

const overlays = new WeakMap();
function dataOverlay(room, base) {
  if (base?.config?.modes?.mode_single_annihilation) return base;
  if (overlays.has(base)) return overlays.get(base);
  const pack = loadData(join(DATA_DIR, 'modes', manifest.id), { expected: ANNIHILATION_TABLES });
  const data = { ...base };
  for (const key of ANNIHILATION_TABLES) {
    if (!pack[key]) throw new Error('Missing annihilation table: ' + key);
    data[key] = key === 'relics' ? pack[key]
      : deepFreeze(applyModeDelta(base[key], pack[key]));
  }
  overlays.set(base, Object.freeze(data));
  return data;
}

export const annihilationAdapter = defineModeAdapter({
  id: manifest.id,
  manifest,
  dataOverlay,
  roomRules: Object.freeze({ ...manifest.locks, maxErosion: EROSION_MAX, endlessErosion: EROSION_ENDLESS }),
  matchHooks: Object.freeze({
    bossHiddenPairs: (gd) => gd.bossHiddenPairs(),
    enemyScale: (gd, round) => gd.enemyScale(round),
  }),
  simHooks: Object.freeze({
    battleFlags: (gd, kind, round) => gd.annihilationFlags(kind, round),
  }),
});
