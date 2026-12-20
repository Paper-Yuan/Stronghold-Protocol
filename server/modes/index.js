import { modeOfRoom } from '../../shared/modes/index.js';
import { defineModeAdapter } from './contract.js';
import { annihilationAdapter } from './annihilation/index.js';
import { zhajingAdapter } from './zhajing/index.js';
import { duelxAdapter } from './duelx/index.js';
import { overlimitAdapter } from './overlimit/index.js';

/** @type {Map<string, Readonly<import('./contract.js').ModeAdapter>>} */
const adapters = new Map();
registerModeAdapter(duelxAdapter);
registerModeAdapter(overlimitAdapter);
registerModeAdapter(annihilationAdapter);
registerModeAdapter(zhajingAdapter);

export function registerModeAdapter(adapter) {
  if (adapters.has(adapter.id)) throw new Error('Duplicate mode adapter: ' + adapter.id);
  adapters.set(adapter.id, defineModeAdapter(adapter));
}

export function getModeAdapter(roomOrId) {
  const id = typeof roomOrId === 'string' ? roomOrId : modeOfRoom(roomOrId)?.id;
  return adapters.get(id) ?? null;
}

export function composeRoomData(room, baseData) {
  const overlay = getModeAdapter(room)?.dataOverlay;
  return overlay ? overlay(room, baseData) : baseData;
}

export function assertRoomLock(room, action) {
  const locks = modeOfRoom(room)?.locks;
  if ((action === 'setInfinite' && locks?.allowInfinite === false) ||
      (action === 'setDifficulty' && locks?.lockDifficulty) ||
      (action === 'setVersion' && locks?.lockVersion)) {
    throw new Error('Room mode forbids ' + action);
  }
  return true;
}

export function buildMatchModeOpts(room, baseData) {
  const modeAdapter = getModeAdapter(room);
  if (!modeAdapter) return { data: baseData };
  const data = composeRoomData(room, baseData);
  const registry = modeAdapter.matchHooks?.createRegistry?.(room, data);
  return { data, modeAdapter, ...(registry ? { registry } : {}) };
}
