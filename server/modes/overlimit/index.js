import { getMode, modeSupportsVersion } from '../../../shared/modes/index.js';
import { DEFAULT_VERSION } from '../../../shared/versions.js';
import { defineModeAdapter } from '../contract.js';

const manifest = getMode('overlimit');
const requiredTables = Object.freeze(['relicsOverlimit', 'relicsOverlimitNegative']);

function supportsVersion(version, data) {
  return modeSupportsVersion(manifest.id, version, data);
}

export const overlimitAdapter = defineModeAdapter({
  id: manifest.id,
  manifest,
  roomRules: Object.freeze({ ...manifest.locks, supportsVersion }),
  // Both tables ship with each version. Never substitute a different season's
  // affixes or store the players' draft state on the shared data object.
  dataOverlay(room, data) {
    const version = room.version ?? data?.config?.version?.id ?? DEFAULT_VERSION;
    if (!data || !supportsVersion(version, data)) throw new Error('Incompatible overlimit data: ' + version);
    return data;
  },
  matchHooks: Object.freeze({ requiredTables }),
});
