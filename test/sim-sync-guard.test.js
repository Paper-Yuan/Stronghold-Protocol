// Guard: public/sim/ must stay an exact mirror of server/sim/ (.js only,
// excluding nodeData.js, and with simdata.js transformed by patchSimData).
// Run `node tools/sync-static-web.mjs` if this fails after editing server/sim/.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchSimData } from '../tools/sync-static-web.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_SIM = path.join(ROOT, 'server', 'sim');
const PUBLIC_SIM = path.join(ROOT, 'public', 'sim');

function walkJs(dir) {
  const out = new Map();
  if (!fs.existsSync(dir)) return out;
  const visit = (cur) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (path.extname(entry.name).toLowerCase() === '.js') {
        const rel = path.relative(dir, full).split(path.sep).join('/');
        out.set(rel, full);
      }
    }
  };
  visit(dir);
  return out;
}

test('public/sim mirrors server/sim without drift or orphan .js files', () => {
  const serverFiles = walkJs(SERVER_SIM);
  const publicFiles = walkJs(PUBLIC_SIM);

  const missingInPublic = [];
  const drifted = [];
  for (const [rel, srcPath] of serverFiles) {
    if (path.posix.basename(rel).toLowerCase() === 'nodedata.js') continue;
    const dstPath = publicFiles.get(rel);
    if (!dstPath) {
      missingInPublic.push(rel);
      continue;
    }
    if (rel === 'simdata.js') {
      const expected = patchSimData(fs.readFileSync(srcPath, 'utf8'));
      const actual = fs.readFileSync(dstPath, 'utf8');
      if (actual !== expected) drifted.push(`${rel} (patched mismatch)`);
    } else {
      const expected = fs.readFileSync(srcPath);
      const actual = fs.readFileSync(dstPath);
      if (!expected.equals(actual)) drifted.push(rel);
    }
  }

  const orphansInPublic = [];
  for (const rel of publicFiles.keys()) {
    if (path.posix.basename(rel).toLowerCase() === 'nodedata.js') {
      orphansInPublic.push(`${rel} (excluded by sync-static-web)`);
    } else if (!serverFiles.has(rel)) {
      orphansInPublic.push(rel);
    }
  }

  assert.deepEqual(missingInPublic, [], `missing in public/sim (run node tools/sync-static-web.mjs): ${missingInPublic.join(', ')}`);
  assert.deepEqual(orphansInPublic, [], `stale orphan(s) in public/sim not present in server/sim: ${orphansInPublic.join(', ')}`);
  assert.deepEqual(drifted, [], `drifted file(s) between server/sim and public/sim (run node tools/sync-static-web.mjs): ${drifted.join(', ')}`);
});
