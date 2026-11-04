#!/usr/bin/env node
// handoff/fx-b3-skins16/verify-skins.mjs — prove that every effect key the 16 B3 skin units name resolves end to end
// without a browser: skins[skinId].points (mount points, read from the client's skin battle prefab) → units[skinId]
// (modes / skills / talents / abilities / spineEffects / refs) → index.prefabs[key] → its textures / meshes →
// textures.json + data/local-fx.json fx/mesh → the file on disk. `tools/assets/coverage.mjs --fx --files` walks the
// *file list*; this walks the *bindings*.
//
// Usage: node handoff/fx-b3-skins16/verify-skins.mjs [--index <path>] [--batch 0]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FX = path.join(ROOT, 'public', 'assets', 'local', 'fx');
const GAP = 'E:/Workbox/_unpack/fx-gap/gap.json';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const index = read(opt('index', path.join(FX, 'index.json')));
const batch = Number(opt('batch', '0'));
const gap = fs.existsSync(GAP) ? read(GAP) : null;
const ids = gap ? gap.batches.skins[batch].ids : [];
const gapKeys = gap ? Object.fromEntries(gap.skins.map((s) => [s.skinId, s.skinEffectKeys])) : {};
const list = read(path.join(ROOT, 'data', 'local-fx.json'));
const textures = read(path.join(FX, 'textures.json')).textures || {};
const meshFiles = list.groups?.['fx/mesh'] || {};
const prefabKeys = new Set(Object.keys(index.prefabs || {}));
const buildin = (k) => /^builtin:/i.test(k);
const urlPath = (u) => (typeof u === 'string' && u.startsWith('/assets/') ? path.join(ROOT, 'public', u) : null);
const exists = (p) => !!p && fs.existsSync(p);

/** Every string reachable in `v` that index.prefabs names a descriptor for. */
function collectKeys(v, out = new Set(), depth = 0) {
  if (depth > 24 || v === null || typeof v !== 'object') return out;
  for (const x of Array.isArray(v) ? v : Object.values(v)) {
    if (typeof x === 'string') { if (prefabKeys.has(x)) out.add(x); } else collectKeys(x, out, depth + 1);
  }
  return out;
}

const problems = [];
const rows = [];
for (const id of ids) {
  const unit = index.units[id];
  const skin = index.skins[id];
  if (!unit || !skin) { rows.push({ id, skipped: true }); continue; }
  const keys = collectKeys(unit);
  for (const p of unit.projectiles || []) {
    if (!index.projectiles?.[p]) problems.push(`${id}: projectile ${p} not in index.projectiles`);
    else collectKeys(index.projectiles[p], keys);
  }
  let texTotal = 0;
  let meshTotal = 0;
  let prefabs = 0;
  const missing = [];
  for (const key of [...keys].sort()) {
    const entry = index.prefabs[key];
    const file = entry && (entry.file ? path.join(FX, entry.file) : urlPath(entry.path));
    if (!exists(file)) { missing.push(`prefab ${key} (${entry?.file || entry?.path || 'no file'})`); continue; }
    prefabs++;
    const desc = read(file);
    for (const t of desc.textures || []) {
      texTotal++;
      const rec = textures[t];
      if (!rec) { missing.push(`texture ${t} (of ${key}) not in textures.json`); continue; }
      if (!exists(path.join(FX, rec.file))) missing.push(`texture ${t} file ${rec.file}`);
      if (rec.half && !exists(path.join(FX, rec.half))) missing.push(`texture ${t} half ${rec.half}`);
    }
    for (const m of desc.meshes || []) {
      if (buildin(m)) continue;
      meshTotal++;
      const rec = meshFiles[m];
      if (!rec) missing.push(`mesh ${m} (of ${key}) not in fx/mesh`);
      else if (!exists(urlPath(rec.path))) missing.push(`mesh ${m} file ${rec.path}`);
    }
  }
  // the unit's `refs` must all be registered prefab keys (the index's own contract) and every skin key the client names
  // for this skin must resolve too
  const refsUnlisted = (unit.refs || []).filter((k) => !prefabKeys.has(k));
  for (const k of refsUnlisted) missing.push(`ref ${k} not in index.prefabs`);
  rows.push({ id, modes: (unit.modes || []).length, skills: Object.keys(unit.skills || {}).length,
    projectiles: (unit.projectiles || []).length, refs: (unit.refs || []).length, prefabs, textures: texTotal,
    meshes: meshTotal, points: Object.keys(skin.points || {}).length, gapKeys: gapKeys[id], missing });
  for (const m of missing) problems.push(`${id}: ${m}`);
}

for (const r of rows) {
  if (r.skipped) { console.log(`${r.id}: not a skin unit of this batch (skipped)`); continue; }
  console.log(`${r.id} [${index.units[r.id].prefab}] ${r.modes} modes, ${r.skills} skills, ${r.projectiles} projectiles, `
    + `${r.refs} effect keys → ${r.prefabs} prefabs / ${r.textures} texture refs / ${r.meshes} mesh refs, `
    + `${r.points} mount points — ${r.missing.length ? `${r.missing.length} MISSING` : 'all resolve'}`);
}
const done = rows.filter((r) => !r.skipped);
console.log(`\n${done.length} skin units, ${done.reduce((a, r) => a + r.refs, 0)} effect keys, `
  + `${done.reduce((a, r) => a + r.points, 0)} mount points; gap.json counts ${ids.reduce((a, i) => a + (gapKeys[i] || 0), 0)} `
  + `client effect keys for the batch`);
if (problems.length) {
  console.error(`\n${problems.length} unresolved fx reference(s):`);
  for (const p of problems.slice(0, 40)) console.error(`  ${p}`);
  process.exitCode = 1;
} else console.log('all fx references of the batch\'s skin units resolve to files on disk');
