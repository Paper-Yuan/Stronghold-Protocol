import { createStore, loadPref, savePref } from '../store.js';
import { sanitizeModelClarity } from '../render/modelClarity.js';
// Deliberately outside accountPrefs' settings key: a phone's rendering choice must not affect another device.
export const modelClarityStore = createStore({mode:sanitizeModelClarity(loadPref('modelClarity', 'auto'))});
export function setModelClarity(value) {
  const next = sanitizeModelClarity(value);
  savePref('modelClarity', next);
  modelClarityStore.set({mode:next});
}
