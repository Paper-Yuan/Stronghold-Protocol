// Ratchet guard: public/index.html render-blocking stylesheets may shrink over
// time, but must not grow silently beyond the recorded baseline.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');

// Baseline measured 2026-12-20: 39 blocking local <link rel="stylesheet">, 2,181,163 bytes (2,130.0 KB).
// Only lower these ceilings when stylesheets are merged, removed, or deferred.
const MAX_BLOCKING_STYLESHEETS = 39;
const MAX_BLOCKING_CSS_BYTES = 2_181_163;

function readBlockingStylesheets(html) {
  const tags = html.match(/<link\b[^>]*>/gi) || [];
  const hrefs = [];
  for (const tag of tags) {
    if (!/\brel\s*=\s*['"]stylesheet['"]/i.test(tag)) continue;
    if (/\bmedia\s*=\s*['"]print['"]/i.test(tag)) continue;
    const m = tag.match(/\bhref\s*=\s*['"]([^'"]+)['"]/i);
    if (!m) continue;
    const href = m[1];
    if (/^https?:\/\//i.test(href)) continue;
    hrefs.push(href);
  }
  return hrefs;
}

test('public/index.html blocking stylesheet count and bytes stay within ratchet budget', () => {
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  const hrefs = readBlockingStylesheets(html);
  const missing = [];
  let totalBytes = 0;

  for (const href of hrefs) {
    const file = path.join(PUBLIC_DIR, href.replace(/^\//, ''));
    if (!fs.existsSync(file)) {
      missing.push(href);
      continue;
    }
    totalBytes += fs.statSync(file).size;
  }

  assert.deepEqual(missing, [], `missing blocking stylesheet(s): ${missing.join(', ')}`);
  assert.ok(
    hrefs.length <= MAX_BLOCKING_STYLESHEETS,
    `blocking stylesheet count ${hrefs.length} exceeds ratchet ceiling ${MAX_BLOCKING_STYLESHEETS}`
  );
  assert.ok(
    totalBytes <= MAX_BLOCKING_CSS_BYTES,
    `blocking CSS size ${totalBytes} bytes (${(totalBytes / 1024).toFixed(1)} KB) exceeds ratchet ceiling ${MAX_BLOCKING_CSS_BYTES} bytes (${(MAX_BLOCKING_CSS_BYTES / 1024).toFixed(1)} KB)`
  );
});
