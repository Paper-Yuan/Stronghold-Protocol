import { GEO } from '/client-shared/constants.js';

// The ten main pads stay in place. Use the five free positions beside the equipment row.
const FIRST_EXTRA = 10;
const EXTRA_COLS = [0, 1, 2, 3, -1];
export const GUICHENG_HAND_SIZE = FIRST_EXTRA + EXTRA_COLS.length;

export function guichengHandTile(idx) {
  return idx < FIRST_EXTRA ? { row: GEO.HAND_ROW, col: idx }
    : { row: GEO.TEMP_ROW, col: EXTRA_COLS[idx - FIRST_EXTRA] };
}

export function guichengExtraHandIndex(row, col) {
  if (row !== GEO.TEMP_ROW) return -1;
  const idx = EXTRA_COLS.indexOf(col);
  return idx < 0 ? -1 : FIRST_EXTRA + idx;
}

// The boss field has a single ten-cell bench per side. Space the extra slots on that bench.
export const guichengBossHandCol = index => index * 9 / (GUICHENG_HAND_SIZE - 1);
export const guichengBossHandIndex = col => Math.max(0, Math.min(GUICHENG_HAND_SIZE - 1,
  Math.round(col * (GUICHENG_HAND_SIZE - 1) / 9)));
