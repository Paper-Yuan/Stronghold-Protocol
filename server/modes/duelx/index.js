import { getMode } from '../../../shared/modes/index.js';
import { dataForRoom, duelRegistryFor } from '../../duelx/index.js';
import { defineModeAdapter } from '../contract.js';

const manifest = getMode('duelx');

export const duelxAdapter = defineModeAdapter({
  id: manifest.id,
  manifest,
  dataOverlay: dataForRoom,
  roomRules: manifest.locks,
  // duelRegistryFor creates a registry and installs registerDuelMeta once per match.
  matchHooks: Object.freeze({ createRegistry: duelRegistryFor }),
  clientUI: Object.freeze({ directory: 'public/js/ui/duelx/' }),
});
