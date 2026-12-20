import { applyModeDelta } from '../../../shared/modes/delta.js';
import { join } from 'node:path';
import { getMode } from '../../../shared/modes/index.js';
import { DATA_DIR, loadData, deepFreeze } from '../../data.js';
import { install, registerMeta } from '../../sim/content/jibian.js';
import { defineModeAdapter } from '../contract.js';

const manifest = getMode('zhajing');
const tables = ['config', 'chess', 'bands', 'bonds', 'items', 'garrisons', 'backups', 'jibianBonds', 'zjDefaultLoadout'];
const overlays = new WeakMap();

function dataOverlay(room, base) {
  if (base?.config?.modes?.mode_single_zhajing) return base;
  if (overlays.has(base)) return overlays.get(base);
  const pack = loadData(join(DATA_DIR, 'modes', manifest.id), { expected: tables });
  const data = { ...base };
  for (const table of tables) {
    if (!pack[table]) throw new Error('Missing zhajing table: ' + table);
    data[table] = ['jibianBonds', 'zjDefaultLoadout'].includes(table) ? pack[table]
      : deepFreeze(applyModeDelta(base[table], pack[table]));
  }
  overlays.set(base, Object.freeze(data));
  return data;
}

export const zhajingAdapter = defineModeAdapter({
  id: manifest.id,
  manifest,
  dataOverlay,
  roomRules: manifest.locks,
  // GameData consumes the selected mode's economy and additive enemy resistance.
  matchHooks: Object.freeze({
    registerMeta,
    leftoverFundsKept: (gd) => gd.leftoverFundsKept,
    interest: (gd) => gd.interest,
    enemyScale: (gd, ...args) => gd.enemyScale(...args),
    battleFlags: (gd) => gd.zhajingFlags(),
  }),
  simHooks: Object.freeze({ install }),
  clientUI: Object.freeze({ module: 'public/js/ui/jibian.js' }),
});
