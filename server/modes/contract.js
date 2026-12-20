import { getMode } from '../../shared/modes/index.js';

/**
 * @typedef {{ id: string, manifest: Readonly<import('../../shared/modes/manifest.js').ModeManifest>,
 *   dataOverlay?: (room: any, baseData: any) => any, roomRules?: object,
 *   matchHooks?: { createRegistry?: (room: any, data: any) => any, [key: string]: any },
 *   simHooks?: object, clientUI?: object }} ModeAdapter
 */

/** @param {ModeAdapter} adapter */
export function defineModeAdapter(adapter) {
  if (!adapter?.manifest || adapter.manifest !== getMode(adapter.id)) throw new Error('Unknown mode manifest');
  for (const fn of [adapter.dataOverlay, adapter.matchHooks?.createRegistry]) {
    if (fn !== undefined && typeof fn !== 'function') throw new TypeError('Invalid mode hook');
  }
  return Object.freeze(adapter);
}
