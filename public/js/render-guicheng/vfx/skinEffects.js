// Appearance data is shared by the two Guicheng rulesets. The catalogue contains bindings and URLs only.
export const catalogUrl = '/js/render-guicheng/vfx/skin-effects-d78c55fe8bcc6744.json';
let pending;
export function loadSkinCatalog(fetcher = globalThis.fetch) {
  if (!pending) {
    pending = fetcher(catalogUrl).then(r => {
      if (!r.ok) throw new Error('skin effect catalogue ' + r.status);
      return r.json();
    }).catch(() => { pending = null; return null; });
  }
  return pending;
}

export function installSkinCatalog(index, library, catalog) {
  if (!index || !catalog) return index;
  const result = { ...index, appearances: catalog.appearances };
  for (const [table, extra] of Object.entries(catalog.index)) {
    result[table] = { ...extra, ...index[table] };
  }
  const groups = { ...library.groups };
  for (const [name, extra] of Object.entries(catalog.groups)) {
    groups[name] = { ...extra, ...groups[name] };
  }
  library.groups = groups;
  library.skinTextures = catalog.textures;
  library.skinHalfPaths = catalog.halfPaths;
  return result;
}

export function appearanceFor(index, info, unitKey) {
  if (typeof info?.skin !== 'string' || !unitKey || unitKey.startsWith('plugin:')) return null;
  const p = index?.appearances?.[info.skin.toLowerCase()];
  return p && (p.owner === unitKey || p.unit === unitKey || index.units[unitKey]?.skin === p.owner) ? p : null;
}

export function costumeUnitKey(index, info, charId) {
  if (typeof info?.skin !== 'string' || !charId) return null;
  const id = info.skin.toLowerCase();
  if (id.split('@', 1)[0] !== charId) return null;
  if (index?.units?.[id]) return id;
  return null;
}

const mountedUnits = new WeakMap();
export function unitWithMounts(unit, profile) {
  if (!unit || !profile?.mount || profile.mount === unit.skin) return unit;
  let mounted = mountedUnits.get(profile);
  if (mounted?.base !== unit) {
    mounted = { base: unit, view: { ...unit, skin: profile.mount } };
    mountedUnits.set(profile, mounted);
  }
  return mounted.view;
}

export function effectKey(profile, key) {
  return typeof key === 'string' ? profile?.effects?.[key.toLowerCase()] || key : key;
}
