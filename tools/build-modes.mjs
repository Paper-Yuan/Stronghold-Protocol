import { decodeTable } from './mode-delta.mjs';
// Build installed overlays, or verify the exact bytes without writing to disk.
import { ANNIHILATION_TABLES } from '../shared/modes/annihilation.js';
import { removeAnnihilation } from './annihilation-overlay.mjs';
import { duelPeriodItems } from './duel-period-items.mjs';
import { removeZhajing, ZHAJING_TABLES } from './zhajing-overlay.mjs';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { VERSIONS } from '../shared/versions.js';
import { DUELX_FILES, DUELX_PERIODS, ENCOUNTER_FILES, mergeDuelx } from '../server/duelx/merge.js';

const data = join(import.meta.dirname, '..', 'data');
const read = (dir, table) => JSON.parse(readFileSync(join(data, dir, table + '.json'), 'utf8'));

function readMode(id, key) {
  const table = read('modes/' + id, key);
  return ['relics', 'jibianBonds', 'zjDefaultLoadout'].includes(key) ? table : decodeTable(read('', key), table);
}

function writeConfig(dir, config) {
  const path = join(data, dir, 'config.json');
  const tmp = path + '.tmp-' + process.pid;
  writeFileSync(tmp, JSON.stringify(config));
  renameSync(tmp, path);
}

// Offline migration for old covenant snapshots. Only the two injected rows
// depend on research 15. All other records come from the pinned version build.
function backfillVersions() {
  for (const { dir, family, id } of VERSIONS) {
    if (!dir || family !== 'covenant') continue;
    const config = read(dir, 'config');
    if (config.version.id !== id) throw new Error('Wrong version: ' + id);
    for (const key of ['mode_single_annihilation', 'mode_multi_annihilation']) {
      if (!config.modes[key]) continue;
      if (config.modes[key].difficulty !== 'ANNIHILATION') throw new Error(id + ': unexpected ' + key);
      delete config.modes[key];
    }
    writeConfig(dir, config);
  }
}

function checkDuelx() {
  const dirs = { p1: 'versions/act1autochess', p2: '', p3: 'versions/act3autochess-v3_1_1' };
  const periods = {};
  for (const period of DUELX_PERIODS) {
    const keys = ['chess', 'items', 'bonds', 'garrisons', 'tokens', 'backups'];
    if (period === 'p3') keys.push('config', ...ENCOUNTER_FILES);
    periods[period] = Object.fromEntries(keys.map((k) => [k, read(dirs[period], k)]));
  }
  periods.p2.items = duelPeriodItems(periods.p2.items);
  const expected = mergeDuelx({ periods, baseConfig: read('', 'config') });
  for (const key of DUELX_FILES) {
    const file = join(data, 'duelx', key + '.json');
    if (readFileSync(file, 'utf8') !== JSON.stringify(expected[key])) throw new Error(file + ' drifted. Run npm run build:modes');
  }
  console.log('duelx overlay matches all three periods and data/config.json');
}

function checkAnnihilation() {
  const full = Object.fromEntries(ANNIHILATION_TABLES.map(k => [k, readMode('annihilation', k)]));
  const mods = read('../docs/research', '20-annihilation-mods');
  for (const [table, records] of Object.entries({ chess: mods.chess, bonds: mods.bonds, items: mods.items.records, garrisons: mods.garrisons })) {
    for (const id of Object.keys(records)) if (!full[table][id]) throw new Error('Missing annihilation ' + table + '/' + id);
  }
  for (const key of ['mode_single_annihilation', 'mode_multi_annihilation']) {
    if (full.config.modes[key]?.difficulty !== 'ANNIHILATION' || !full.choices.schedule[key]) throw new Error('Invalid annihilation mode: ' + key);
  }
  if (JSON.stringify(full.relics) !== JSON.stringify(read('../docs/research', '16-annihilation-relics'))) throw new Error('Annihilation relic drift');
  removeAnnihilation(full, mods);
  for (const [key, projected] of Object.entries(full)) {
    if (JSON.stringify(projected) !== readFileSync(join(data, key + '.json'), 'utf8')) throw new Error('Annihilation overlay drift: ' + key);
  }
  console.log('annihilation overlay matches base data');
}

function checkZhajing() {
  const full = Object.fromEntries(ZHAJING_TABLES.map((k) => [k, readMode('zhajing', k)]));
  const content = read('../docs/research', '18-zhaijing-content');
  for (const table of ['chess', 'items', 'bands', 'bonds', 'garrisons']) {
    for (const id of Object.keys(content[table])) {
      if (!full[table][id]) throw new Error('Missing Zhajing ' + table + '/' + id);
    }
  }
  for (const key of ['mode_single_zhajing', 'mode_multi_zhajing']) {
    if (full.config.modes[key]?.difficulty !== 'ZHAJING') throw new Error('Invalid Zhajing mode: ' + key);
  }
  removeZhajing(full, content);
  for (const [key, projected] of Object.entries(full)) {
    if (JSON.stringify(projected) !== readFileSync(join(data, key + '.json'), 'utf8')) {
      throw new Error('Zhajing overlay drifted from data/' + key + '.json. Run npm run build:modes');
    }
  }
  console.log('zhajing overlay matches base data');
}

const args = process.argv.slice(2);
if (!args.length) {
  await import('./build-data.mjs');
  if (!process.exitCode) await import('./build-duelx.mjs');
}
else if (args.length === 1 && args[0] === '--check') { checkAnnihilation(); checkZhajing(); checkDuelx(); }
else if (args.length === 1 && args[0] === '--backfill-versions') backfillVersions();
else throw new Error('usage: node tools/build-modes.mjs [--check | --backfill-versions]');
