// Boundary checker: fixture rules, plus the real tree's current violation list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findSpecifiers, scan } from '../tools/check-imports.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'sp-imp-'));
  for (const [rel, body] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, body);
  }
  return root;
}

test('comments are not imports, and a multiline import is', () => {
  const specs = findSpecifiers(`
    // import fs from 'node:fs'
    /* require('node:path') */
    import {
      a,
      b,
    } from './tier1.js';
    export function fromThing() { return 1; }
  `);
  assert.deepEqual(specs.map((s) => s.spec), ['./tier1.js']);
});

test('core code uses the mode host and adapters cannot import each other', () => {
  const root = fixture({
    'server/lobby.js': "import './modes/index.js'; import './modes/duelx/index.js';",
    'server/match/Match.js': "export * from '../modes/annihilation/index.js';",
    'server/sim/Battle.js': "import('../modes/zhajing/index.js');",
    'shared/constants.js': "import '../server/modes/overlimit/index.js';",
    'server/modes/index.js': "import './duelx/index.js';",
    'server/modes/duelx/index.js': "import './deck.js'; import '../overlimit/index.js';",
  });
  try {
    const { violations } = scan(root);
    assert.deepEqual(violations.map(v => v.file).sort(), [
      'server/lobby.js', 'server/match/Match.js', 'server/modes/duelx/index.js',
      'server/sim/Battle.js', 'shared/constants.js',
    ]);
    assert.ok(violations.every(v => v.code === 'direct-mode-import'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sim and match rules on a fixture tree', () => {
  const root = fixture({
    'server/sim/clean.js': `
      // import fs from 'node:fs'
      import { a } from './other.js';
      export function load() { return 1; }
      export { a };
    `,
    'server/sim/bad.js': `
      import '../match/Match.js';
      import '../lobby.js';
      import '../index.js';
      import '../net.js';
      import '../../public/js/main.js';
      import fs from 'node:fs';
      import 'fs';
      export { z } from '../match/board.js';
      const p = await import('node:path');
    `,
    'server/match/ok.js': `
      import '../sim/rng.js';
      import 'node:fs';
      import '../data.js';
    `,
    'server/match/bad.js': `
      import '../../public/js/main.js';
      import 'node:http';
      import 'ws';
      import '../net.js';
      import '../index.js';
    `,
  });
  try {
    const keys = scan(root).violations.map((v) => `${v.file} ${v.spec} ${v.code}`).sort();
    assert.deepEqual(keys, [
      'server/match/bad.js ../../public/js/main.js match-client',
      'server/match/bad.js ../index.js match-http',
      'server/match/bad.js ../net.js match-http',
      'server/match/bad.js node:http match-http',
      'server/match/bad.js ws match-http',
      'server/sim/bad.js ../../public/js/main.js sim-client',
      'server/sim/bad.js ../index.js sim-entry',
      'server/sim/bad.js ../lobby.js sim-lobby',
      'server/sim/bad.js ../match/Match.js sim-match',
      'server/sim/bad.js ../match/board.js sim-match',
      'server/sim/bad.js ../net.js sim-http',
      'server/sim/bad.js fs sim-node',
      'server/sim/bad.js node:fs sim-node',
      'server/sim/bad.js node:path sim-node',
    ]);
    assert.equal(scan(root).notes.length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('this repo: the import gate reads zero violations — server/sim/nodeData.js is the only Node-only adapter', () => {
  const { violations, notes } = scan(ROOT);
  // nodeData.js is the Node-only data adapter (DESIGN §14): static.js omits it from the served /sim/ tree, so its
  // node:fs / node:path / node:url and its server/data.js import are notes, not violations (Lead's ruling 2026-12-05).
  assert.deepEqual(violations.map((v) => `${v.file}:${v.line}: ${v.spec} [${v.code}]`), []);
  for (const spec of ['node:fs', 'node:path', 'node:url']) {
    assert.ok(notes.some((n) => n.file === 'server/sim/nodeData.js' && n.spec === spec), `${spec} is a note`);
  }
  assert.ok(notes.some((n) => n.file === 'server/sim/nodeData.js' && n.resolved === 'server/data.js'));
  // every note belongs to the Node-only adapter or to the Node data loader — nothing else crosses the boundary
  assert.ok(notes.every((n) => (n.file === 'server/sim/nodeData.js') || n.resolved === 'server/data.js'));
});

test('the CLI lists hits and fails only with --strict', () => {
  const loose = spawnSync(process.execPath, ['tools/check-imports.mjs'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(loose.status, 0);
  assert.match(loose.stdout, /no import-boundary violations/);
  assert.match(loose.stdout, /server\/sim\/nodeData\.js:11: node:fs -> node:fs/);
  // the repository itself is clean, so --strict (exit 1 on a violation) also exits 0 here
  const strict = spawnSync(process.execPath, ['tools/check-imports.mjs', '--strict'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(strict.status, 0);
  assert.match(strict.stdout, /no import-boundary violations/);
});
