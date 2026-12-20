// Generated tables add or override fields. Arrays are atomic. Preserve the
// original insertion order where a new key belongs between official keys.
export const MODE_DELTA = 'mode-delta-v1';

export function applyModeDelta(base, delta) {
  if (delta?.format !== MODE_DELTA || !delta.patch || !base) throw new Error('Invalid mode delta or missing base table');
  function merge(original, patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch;
    if (!original || typeof original !== 'object' || Array.isArray(original)) return patch;
    const out = { ...original };
    for (const [key, value] of Object.entries(patch)) {
      if (key === '$order') continue;
      if (key === '__proto__') throw new Error('Invalid mode key');
      out[key] = merge(Object.hasOwn(original, key) ? original[key] : undefined, value);
    }
    if (!Object.hasOwn(patch, '$order')) return out;
    const order = patch.$order;
    if (order.length !== Object.keys(out).length || new Set(order).size !== order.length ||
        order.some(key => !Object.hasOwn(out, key))) throw new Error('Mode delta key order differs from base');
    return Object.fromEntries(order.map(key => [key, out[key]]));
  }
  return merge(base, delta.patch);
}
