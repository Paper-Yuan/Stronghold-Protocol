import { createHash } from 'node:crypto';
import { applyModeDelta, MODE_DELTA } from '../shared/modes/delta.js';

const hash = text => createHash('sha256').update(text).digest('hex');
const record = value => value && typeof value === 'object' && !Array.isArray(value);

function difference(base, full) {
  if (base === full) return undefined;
  if (!record(base) || !record(full)) {
    return JSON.stringify(base) === JSON.stringify(full) ? undefined : full;
  }
  const patch = {};
  for (const [key, value] of Object.entries(full)) {
    if (key === '$order' || key === '__proto__') throw new Error('Reserved mode key: ' + key);
    const change = difference(base[key], value);
    if (change !== undefined) patch[key] = change;
  }
  const keys = Object.keys(full);
  if (JSON.stringify(Object.keys({ ...base, ...patch })) !== JSON.stringify(keys)) patch.$order = keys;
  return Object.keys(patch).length ? patch : undefined;
}

export function encodeTable(base, text) {
  if (!base) return text;
  const delta = { format: MODE_DELTA, sha256: hash(text), patch: difference(base, JSON.parse(text)) ?? {} };
  if (JSON.stringify(applyModeDelta(base, delta)) !== text) throw new Error('Mode delta round trip failed');
  return JSON.stringify(delta);
}

export function decodeTable(base, delta) {
  const full = applyModeDelta(base, delta);
  if (hash(JSON.stringify(full)) !== delta.sha256) throw new Error('Mode table changed. Run npm run build:modes');
  return full;
}
