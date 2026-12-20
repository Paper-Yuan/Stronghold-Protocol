import { isInfiniteMode } from '../infiniteMode.js';
import { versionById } from '../versions.js';
import { MODE_MANIFESTS } from './manifest.js';

export * from './manifest.js';

const byId = new Map(MODE_MANIFESTS.map((m) => [m.id, m]));
const byDifficulty = new Map(MODE_MANIFESTS.filter((m) => m.difficulty).map((m) => [m.difficulty, m]));

export const getMode = (id) => byId.get(id) ?? null;
export const modeOfDifficulty = (difficulty) => byDifficulty.get(difficulty) ?? null;

// Check difficulty first so combining DUEL with solo_infinite cannot bypass a lock.
export function modeOfRoom(room) {
  return modeOfDifficulty(room?.difficulty) ?? (isInfiniteMode(room?.mode) ? getMode('overlimit') : null);
}

export function modeSupportsVersion(modeId, versionId, data = null) {
  const mode = getMode(modeId);
  if (!mode || !versionById(versionId)) return false;
  if (mode.locks.pinVersion) return versionId === mode.locks.pinVersion;
  return data ? Boolean(data.relicsOverlimit && data.relicsOverlimitNegative)
    : true;
}

/** welcome.versions advertises installed packs. DUEL has a separate pool and no config rows. */
export function listPlaySetsForVersion(versionId, config, data = null, installed = []) {
  const rows = config?.modes ?? {};
  return MODE_MANIFESTS.filter(({ id, difficulty }) => {
    if (!modeSupportsVersion(id, versionId, data)) return false;
    if (!difficulty || installed.includes(id)) return true;
    const suffix = difficulty.toLowerCase();
    return Boolean(rows['mode_single_' + suffix] || rows['mode_multi_' + suffix]);
  }).map((m) => m.id);
}
