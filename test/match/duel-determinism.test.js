// test/match/duel-determinism.test.js — 决斗模拟 M1a's determinism guard (M1-PLAN §6 「确定性四律」① ②, and the M1a
// 玩法审查's 须补 ①: handoff/ygo-mode/reviews/gameplay-M1a.md).
//
// Why a file of its own: the two determinism guards the repo already has cover `server/sim` ONLY — test/sim/detmath.test.js
// (its `Math.random` / clock scan, :129-142) and ESLint's `files: ['server/sim/**']` block (the approximated Math
// functions) — while M1a's code lives in `server/duelx/` and `server/match/`. Nothing stopped a `Date.now()` from landing
// in the deck builder and making two servers deal different decks from one seed.
//
// What it pins:
//   1. no `Math.random`, `Date`, `performance.now` or `hrtime` in the five M1a files, and the only random source of the
//      two modules that randomize is `server/sim/rng.js` (no `node:crypto`, no second rng);
//   2. `buildDeckForSeat(seed, fields, data)` is the SAME deck byte for byte on a second call — and in a SECOND PROCESS,
//      because that is where a cache (INDEX_CACHE, the pool cache) could be the thing making the two agree;
//   3. same seed ⇒ same deck, different seed ⇒ different deck.
//
// The whole file is scanned, never a "changed hunk": a hunk scan needs `git diff` (absent in a tarball, and M1a's files are
// untracked today, so `git diff` shows nothing at all for them) and goes blind as soon as the hunks move. All five files
// are clean today, so the stricter rule costs nothing and a later hunk cannot slip past it.
//
// COMMENTS ARE MASKED BEFORE THE SCAN, with the repo's own masker (tools/check-imports.mjs) rather than a regex: deck.js's
// header PROMISES `never Math.random, never Date`, and a naive grep flags the promise instead of a violation. The masker
// keeps string literals, which is deliberate — a `'Math.random'` in a string is no clock, but flagging it costs nothing
// and nobody writes one.
//
// Run: node --test test/match/duel-determinism.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { maskComments } from '../../tools/check-imports.mjs';
import { FIELD_TABLE, buildDeckForSeat } from '../../server/duelx/deck.js';
import { loadDuelx, resetDuelx } from '../../server/duelx/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

resetDuelx();
const data = loadDuelx();

/** M1a files including every method table extracted from the player installer. */
const M1A_FILES = Object.freeze([
  'server/duelx/fields.js',
  'server/duelx/spellCards.js',
  'server/duelx/deck.js',
  'server/match/player/duel.js',
  ...readdirSync(join(ROOT, 'server/match/player/duel')).filter(f => f.endsWith('.js'))
    .map(f => 'server/match/player/duel/' + f),
  'server/match/PlayerState.js',
]);

/**
 * The forbidden tokens, in the order they matter. `\bDate\b` alone covers `Date.now()`, `new Date()` and `Date.parse()`;
 * the named patterns stay separate so a failure names the token a reader expects instead of "Date".
 */
const FORBIDDEN = Object.freeze([
  [/\bMath\s*\.\s*random\b/, 'Math.random'],
  [/\bDate\s*\.\s*now\b/, 'Date.now'],
  [/\bnew\s+Date\b/, 'new Date'],
  [/\bDate\b/, 'Date'],
  [/\bperformance\s*\.\s*now\b/, 'performance.now'],
  [/\bhrtime\b/, 'hrtime'],
]);

/** @param {string} source JS source text @returns {string[]} the forbidden tokens it really calls (comments masked) */
function violationsOf(source) {
  const code = maskComments(source);
  const found = [];
  for (const [re, label] of FORBIDDEN) if (re.test(code)) found.push(label);
  return found;
}

/** sha256 of a deck, in the deck's order (the "byte for byte" witness). @param {string[]} deck @returns {string} */
function sha(deck) {
  return createHash('sha256').update(JSON.stringify(deck)).digest('hex');
}

const FIELDS = Object.freeze(['yanShip', 'skillfulShip']);

// ---- the guard itself: it must catch a call, not a promise ----------------------------------------------------------

test('the scanner: a real clock call is caught, the same words in a comment are not', () => {
  // the violations, one call each
  assert.deepEqual(violationsOf('const x = Math.random();'), ['Math.random']);
  assert.deepEqual(violationsOf('const t = Date.now();'), ['Date.now', 'Date']);
  assert.deepEqual(violationsOf('const d = new Date(0);'), ['new Date', 'Date']);
  assert.deepEqual(violationsOf('const n = performance.now();'), ['performance.now']);
  assert.deepEqual(violationsOf('const h = process.hrtime();'), ['hrtime']);
  assert.deepEqual(violationsOf('const c = Date();'), ['Date'], 'the bare call is a clock too');
  // …and the decoys: prose in both comment forms, and the substrings a case-insensitive grep flags by accident
  assert.deepEqual(violationsOf('// never Math.random, never Date\n/* nor new Date */'), [], 'the promise itself is not a call');
  assert.deepEqual(violationsOf('const candidate = 1; const validate = 2;'), [], '"candidate" / "validate" are not Date');
  // a trailing comment after code must not hide the code before it
  assert.deepEqual(violationsOf('const x = Math.random(); // Math.random'), ['Math.random']);
});

test('the five M1a files call no clock and no Math.random (comments masked, whole file)', () => {
  const bad = [];
  for (const rel of M1A_FILES) {
    const source = readFileSync(join(ROOT, rel), 'utf8');
    assert.ok(source.length > 500, `${rel} is a real source file`);
    for (const token of violationsOf(source)) bad.push(`${rel}: ${token}`);
  }
  assert.deepEqual(bad, [], 'M1-PLAN §6 「确定性四律」①: randomness comes from server/sim/rng.js and nothing else');
  // the masker really is doing work on deck.js: its header names Math.random in prose
  assert.ok(readFileSync(join(ROOT, 'server/duelx/deck.js'), 'utf8').includes('Math.random'),
    'deck.js documents the ban in a comment — the scan above had to mask it');
});

test('the two randomizing modules take their stream from server/sim/rng.js only', () => {
  const randoms = [
    ['server/duelx/deck.js', "from '../sim/rng.js'"],
    ['server/match/player/duel/deck.js', "from '../../../sim/rng.js'"],
  ];
  for (const [rel, specifier] of randoms) {
    const code = maskComments(readFileSync(join(ROOT, rel), 'utf8'));
    assert.ok(code.includes(specifier), `${rel} imports ${specifier}`);
    assert.match(code, /\bcreateRng\b/, `${rel} builds its stream with createRng`);
    assert.match(code, /\bderiveSeed\b/, `${rel} derives its stream from the seed`);
    assert.equal(/\bnode:crypto\b/.test(code), false, `${rel} imports no second rng`);
  }
});

// ---- buildDeckForSeat: one seed, one deck ---------------------------------------------------------------------------

test('buildDeckForSeat: the same (seed, fields, data) twice ⇒ the same deck, byte for byte', () => {
  for (const seed of [0, 1, 3, 5, 20261212, 4294967295]) {
    const a = buildDeckForSeat(seed, FIELDS, data);
    const b = buildDeckForSeat(seed, FIELDS, data);
    assert.notEqual(a.deck, b.deck, `seed ${seed}: a fresh array, not the same reference`);
    assert.deepEqual(a.deck, b.deck, `seed ${seed}: the same order`);
    assert.equal(sha(a.deck), sha(b.deck), `seed ${seed}: the same bytes`);
    assert.deepEqual(a.fields, b.fields, `seed ${seed}: the same fields`);
    assert.equal(a.size, b.size);
    assert.equal(a.ok, b.ok);
    // the drawn-field path (fields omitted) is deterministic too
    const c = buildDeckForSeat(seed, null, data);
    const d = buildDeckForSeat(seed, null, data);
    assert.deepEqual(c.fields, d.fields, `seed ${seed}: the same drawn fields`);
    assert.equal(sha(c.deck), sha(d.deck), `seed ${seed}: the same drawn-field deck`);
  }
});

test('buildDeckForSeat: the same deck in a SECOND process (no cache, no module state)', () => {
  const seeds = [0, 3, 5, 20261212];
  const here = seeds.map((seed) => sha(buildDeckForSeat(seed, FIELDS, data).deck));
  const script = [
    "import { createHash } from 'node:crypto';",
    "import { resetDuelx, loadDuelx } from './server/duelx/index.js';",
    "import { buildDeckForSeat } from './server/duelx/deck.js';",
    'resetDuelx();',
    'const data = loadDuelx();',
    `const seeds = ${JSON.stringify(seeds)};`,
    "const sha = (deck) => createHash('sha256').update(JSON.stringify(deck)).digest('hex');",
    "process.stdout.write(JSON.stringify(seeds.map((seed) => sha(buildDeckForSeat(seed, ['yanShip', 'skillfulShip'], data).deck))));",
  ].join('\n');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: ROOT, encoding: 'utf8', timeout: 120_000,
  });
  assert.deepEqual(JSON.parse(out), here, 'a second server build deals the same decks from the same seeds');
});

test('buildDeckForSeat: another seed is another deck', () => {
  assert.notDeepEqual(buildDeckForSeat(1, FIELDS, data).deck, buildDeckForSeat(2, FIELDS, data).deck, 'seed 1 vs 2');
  const seen = new Set();
  for (let seed = 1; seed <= 12; seed++) seen.add(sha(buildDeckForSeat(seed, FIELDS, data).deck));
  assert.equal(seen.size, 12, 'twelve seeds, twelve decks');
  // every field builds from its own seed without throwing (a single field is the small-roster path: 阿戈尔 answers
  // DECK_SIZE, which is a verdict, not a crash)
  for (const field of FIELD_TABLE) {
    const a = buildDeckForSeat(77, [field], data);
    const b = buildDeckForSeat(77, [field], data);
    assert.equal(sha(a.deck), sha(b.deck), `${field}: deterministic`);
  }
});
