#!/usr/bin/env node
// tools/build-duelx.mjs — 决斗模拟's merged pool: data/duelx/ from the three already-built periods.
//
// Reads only build artifacts, writes only data/duelx/ (handoff/ygo-mode/integration/M0-SPEC.md §2):
//   第一期  data/versions/act1autochess/            (p1)
//   第二期  data/                              (p2, the default version = 第二期下半)
//   第三期  data/versions/act3autochess-v3_1_1/      (p3)
// Each period contributes chess / items / bonds / garrisons / tokens (plus backups, where the official build parks the
// tokens its tokens.json leaves out); the merge口径 lives in server/duelx/merge.js (§3). The output is
//   data/duelx/{bonds,chess,config,garrisons,items,tokens,bosses,enemies,factions,stages,waves}.json
//
// The pool's config is the default data/config.json minus `version`, plus 决斗模拟's own two `modes` records
// (mode_single_duel / mode_multi_duel — 15 rounds, R14 Final Assault, R15 Hidden Core, difficulty DUEL). They are copied
// from the official 第三期绝境 records by server/duelx/merge.js `duelModeRecords`, so the official data never carries a
// DUEL row and GameData stops falling back to 14 rounds / no hidden round (PLAN §0.2 keep-list #1).
//
// Determinism: the output depends only on the input files (stable key order, no clock, no randomness), so running this
// twice writes the same bytes. The tool also hashes every input before and after the write and refuses to report success
// if one byte of the official data moved: the pool is a pure derivative, and data/*.json + data/versions/** must stay
// byte-identical (the golden scenarios and test/data.test.js depend on it).
//
// Size: the pool is a data/ subdirectory, so it is not one of the 15 files test/data.test.js weighs against the 9 MB
// ceiling, and server/data.js loadData (top level only) and the content hash (server/plugins/identity.js) never see it.
//
// Usage: node tools/build-duelx.mjs [--quiet]

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { duelPeriodItems } from './duel-period-items.mjs';
import { ENCOUNTER_FILES, DUELX_FILES, DUELX_PERIODS, DUEL_MODE_SOURCES, mergeDuelx } from '../server/duelx/merge.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const OUT = join(DATA, 'duelx');
const USAGE = 'usage: node tools/build-duelx.mjs [--quiet]';

/** The period directories, relative to data/ ('' is data/ itself: 第二期 is the default version). */
const PERIOD_DIRS = Object.freeze({
  p1: 'versions/act1autochess',
  p2: '',
  p3: 'versions/act3autochess-v3_1_1',
});

/** The tables a period contributes (backups only as the token fallback). */
const PERIOD_FILES = Object.freeze(['chess', 'items', 'bonds', 'garrisons', 'tokens', 'backups']);

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) { console.log(USAGE); process.exit(0); }
const unknown = argv.filter((a) => a !== '--quiet');
if (unknown.length) { console.error(`build-duelx: unknown argument ${unknown[0]}\n${USAGE}`); process.exit(2); }
const QUIET = argv.includes('--quiet');

/** Print unless --quiet. */
const say = (/** @type {string} */ line = '') => { if (!QUIET) console.log(line); };

/** sha256 of a file's bytes. */
async function sha256(/** @type {string} */ file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

/** Assert a path stays inside data/duelx/ (the only directory this tool may write). */
function assertInPool(/** @type {string} */ file) {
  const rel = relative(OUT, file);
  if (rel.startsWith('..') || rel.includes(`..${sep}`)) throw new Error(`build-duelx: refusing to write ${file} (outside ${OUT})`);
}

/** Read + parse one JSON file. */
async function readJson(/** @type {string} */ file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    throw new Error(`build-duelx: cannot read ${relative(ROOT, file)} (${e.code || e.message}) — build that period first: node tools/build-data.mjs`, { cause: e });
  }
}

/**
 * Everything the merge reads, parsed. Also returns the hashes of every input file, so the caller can prove the build
 * changed nothing but data/duelx/.
 */
async function readInputs() {
  /** @type {Record<string, any>} */
  const periods = {};
  /** @type {Record<string, string>} */
  const hashes = {};
  /** @type {Record<string, number>} */
  const sizes = {};
  for (const period of DUELX_PERIODS) {
    const dir = PERIOD_DIRS[period];
    const base = dir ? join(DATA, ...dir.split('/')) : DATA;
    /** @type {Record<string, any>} */
    const tables = {};
    for (const name of period === 'p3' ? [...PERIOD_FILES, 'config', ...ENCOUNTER_FILES] : PERIOD_FILES) {
      const file = join(base, `${name}.json`);
      tables[name] = await readJson(file);
      const rel = relative(ROOT, file).split(sep).join('/');
      hashes[rel] = await sha256(file);
      const bytes = await readFile(file);
      sizes[rel] = bytes.length;
    }
    if (period === 'p2') tables.items = duelPeriodItems(tables.items);
    periods[period] = tables;
  }
  // config: the default build's (第二期下半) — the pool keeps its economy/rules and deletes version.
  const configFile = join(DATA, 'config.json');
  const baseConfig = await readJson(configFile);
  const configRel = relative(ROOT, configFile).split(sep).join('/');
  hashes[configRel] = await sha256(configFile);
  return { periods, baseConfig, hashes };
}

/** Write one file atomically (tmp + rename), exactly as tools/build-data.mjs does. */
async function writeAtomic(/** @type {string} */ file, /** @type {string} */ text) {
  assertInPool(file);
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, text);
  await rename(tmp, file);
}

const mb = (/** @type {number} */ bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
const kb = (/** @type {number} */ bytes) => `${(bytes / 1024).toFixed(1)} KiB`;

async function main() {
  const { periods, baseConfig, hashes: before } = await readInputs();
  const merged = mergeDuelx({ periods, baseConfig });

  // Serialize once (the written bytes and the reported sizes are the same string).
  /** @type {Record<string, string>} */
  const texts = {};
  for (const name of DUELX_FILES) texts[name] = JSON.stringify(merged[name]);

  await mkdir(OUT, { recursive: true });
  for (const name of DUELX_FILES) await writeAtomic(join(OUT, `${name}.json`), texts[name]);

  // The official data must not have moved: hash every input again and compare.
  const after = {};
  for (const rel of Object.keys(before)) after[rel] = await sha256(join(ROOT, ...rel.split('/')));
  const moved = Object.keys(before).filter((rel) => before[rel] !== after[rel]);
  if (moved.length) {
    console.error(`build-duelx: official data changed during the build: ${moved.join(', ')}`);
    process.exit(1);
  }

  // And the files on disk are the bytes this run produced (an idempotency check that does not need a second run).
  const reread = await readdir(OUT);
  for (const name of reread) {
    if (!name.endsWith('.json')) continue;
    const text = await readFile(join(OUT, name), 'utf8');
    const key = name.slice(0, -'.json'.length);
    if (text !== texts[key]) {
      console.error(`build-duelx: ${join('data', 'duelx', name)} does not hold the bytes this run produced`);
      process.exit(1);
    }
  }

  const sizes = Object.fromEntries(DUELX_FILES.map((name) => [name, Buffer.byteLength(texts[name])]));
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  const { stats } = merged;
  const withEffects = Object.values(merged.chess).filter((r) => Array.isArray(r.effects) && r.effects.length).length;
  say(`build-duelx: ${relative(ROOT, OUT).split(sep).join('/')} ← 第一期 + 第二期 + 第三期 (${Object.entries(PERIOD_DIRS).map(([p, d]) => `${p}=data/${d || '.'}`).join(', ')})`);
  say(`  operators  ${stats.operators} (canonical p3 ${stats.canonical.p3} / p2 ${stats.canonical.p2} / p1 ${stats.canonical.p1}; ${stats.sameCharMultiSlot} 第二期 charId had two slots, the higher tier won)`);
  say(`  items      ${stats.items} (${Object.values(merged.items).filter((it) => it.spellType === 'EQUIP').length} unique equip spells + ${stats.spells} authored spells/traps + ${Object.values(merged.items).filter((it) => it.itemType === 'MAGIC').length} Arts)`);
  say(`  spells     ${stats.spells} 魔法陷阱 appended by server/duelx/merge.js applyDuelContent (itemType SPELL/TRAP, mergeable false,`);
  say('             shopExcluded, canGiveBond false, requiresBondId null, buffs [] — K3: the item channel, no new `kind`, no spells.json)');
  say(`  effects    ${stats.effects} five-tuples (M1d): ${withEffects} operators carry 1-4, the other ${Object.keys(merged.chess).length - withEffects} carry \`effects: []\`, ${stats.spells} 魔陷 carry ${Object.values(merged.items).reduce((sum, item) => sum + (item.effects?.length ?? 0), 0)} tuples`);
  say(`  bonds      ${stats.bonds} (union by bondId; ${stats.bondsReferenced} referenced by the pool)`);
  say(`  garrisons  ${stats.garrisons} (exactly the referenced ids, closed)`);
  say(`  tokens     ${stats.tokens} (exactly the referenced ids, closed; backups.tokens consulted)`);
  say('  config     data/config.json with `version` deleted, plus modes: ' + DUEL_MODE_SOURCES.map((m) => m.modeId).join(' / '));
  say('             (copied from ' + DUEL_MODE_SOURCES.map((m) => m.source).join(' / ') + ': 15 rounds, lastRound 14, bossRound 14, hiddenRound 15, difficulty DUEL)');
  say('  files      ' + DUELX_FILES.map((n) => `${n}.json ${kb(sizes[n])}`).join(', '));
  say(`  total      ${total} B = ${mb(total)}`);
  say(`  official   ${Object.keys(before).length} input files hashed before and after: unchanged`);
  if (!QUIET) {
    say('  sha256     ' + Object.entries(before).map(([rel, h]) => `${rel} ${h.slice(0, 12)}`).join('\n             '));
  }
  say('  note       data/duelx is a subdirectory: server/data.js loadData (top level) and the content hash never read it,');
  say('             and test/data.test.js weighs only the 15 official files — the pool is outside the 9 MB gate.');
}

await main();
