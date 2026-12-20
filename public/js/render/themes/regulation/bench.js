import { GUICHENG_HAND_SIZE, guichengBossHandIndex } from '/client-shared/guichengBench.js';
import { GEO } from '/client-shared/constants.js';

const MAIN_SLOTS = 10;
const EXTRA_WIDTH = 3;

/** The snow field's native hand starts one column farther right. */
export function benchStart(stage) {
  const row = stage?.rows?.[GEO.HAND_ROW];
  if (!row) return 0;
  const legend = stage.tiles || stage.legend || {};
  const start = [...row].findIndex(glyph => legend[glyph]?.tileKey === 'tile_achand');
  return Math.max(0, start);
}

function extraColumn(index, size) {
  const count = size - MAIN_SLOTS;
  if (count <= 4) return index - MAIN_SLOTS;
  // The fifth added slot sits on the left. All five fit beside the equipment band.
  const order = index === size - 1 ? 0 : index - MAIN_SLOTS + 1;
  return order * EXTRA_WIDTH / (count - 1);
}

/** Logical hand / equipment coordinates to the normal field's native bench. */
export function prepBenchTile(stage, row, col, size) {
  const start = benchStart(stage);
  if (row === GEO.HAND_ROW) {
    return col < MAIN_SLOTS ? { row, col: start + col }
      : { row: GEO.TEMP_ROW, col: start + extraColumn(col, size) };
  }
  return { row, col: row === GEO.TEMP_ROW ? start + col : col };
}

/** Resolve compressed slot centres using the point on the same tile-top plane. */
export function pickBenchSlot(stage, tile, size) {
  const start = benchStart(stage);
  const x = tile.x - start;
  if (tile.row === GEO.HAND_ROW && x >= -0.5 && x < MAIN_SLOTS - 0.5) {
    return { row: GEO.HAND_ROW, col: Math.round(x) };
  }
  if (tile.row !== GEO.TEMP_ROW) return null;
  const count = Math.max(0, size - MAIN_SLOTS);
  const spacing = count > 4 ? EXTRA_WIDTH / (count - 1) : 1;
  for (let index = MAIN_SLOTS; index < size; index++) {
    if (Math.abs(x - extraColumn(index, size)) <= spacing / 2 + 1e-8) return { row: GEO.HAND_ROW, col: index };
  }
  if (x >= GEO.TEMP_C0 - 0.5 && x < GEO.TEMP_C0 + GEO.TEMP_SIZE - 0.5) {
    return { row: GEO.TEMP_ROW, col: Math.round(x) };
  }
  return null;
}


/** Each half has ten columns. Regular overflow and temporary storage share the upper row. */
export function bossBenchPosition(row, col, size = GUICHENG_HAND_SIZE) {
  const extra = Math.max(0, size - MAIN_SLOTS);
  if (row === GEO.HAND_ROW && col >= MAIN_SLOTS) return { row: GEO.TEMP_ROW, col: col - MAIN_SLOTS };
  if (row === GEO.TEMP_ROW) return { row, col: col + Math.max(0, extra - GEO.TEMP_C0) };
  return { row, col };
}

export function bossBenchTile(xf, row, col, size = GUICHENG_HAND_SIZE) {
  const pad = bossBenchPosition(row, col, size);
  return xf.toDisp(pad.row, pad.col);
}

export function pickBossNative(xf, tile, size) {
  if (!tile) return null;
  const pad = xf.toBoard(tile.row, tile.col);
  if (!pad) return null;
  if (pad.row === GEO.HAND_ROW) return pad.col < Math.min(size, MAIN_SLOTS) ? pad : null;
  if (pad.row !== GEO.TEMP_ROW) return pad;
  if (pad.col < size - MAIN_SLOTS) return { row: GEO.HAND_ROW, col: MAIN_SLOTS + pad.col };
  const start = bossBenchPosition(GEO.TEMP_ROW, GEO.TEMP_C0, size).col;
  const idx = pad.col - start;
  return idx >= 0 && idx < GEO.TEMP_SIZE ? { row: GEO.TEMP_ROW, col: GEO.TEMP_C0 + idx } : null;
}

/** 0.3.3 sends the watched player's hand as fractional columns on the lower row. */
export function bossScoutBenchUnit(unit, xf) {
  if (!xf || (unit?.area !== 'hand' && unit?.area !== 'temp') || !Number.isFinite(unit.x)) return unit;
  const row = unit.area === 'hand' ? GEO.HAND_ROW : GEO.TEMP_ROW;
  const origin = xf.toDisp(row, 0);
  const distance = xf.mirror ? origin.col - unit.x : unit.x - origin.col;
  if (unit.y !== origin.row || distance < 0 || distance >= MAIN_SLOTS) return unit;
  const idx = row === GEO.HAND_ROW ? guichengBossHandIndex(distance) : distance;
  const pad = bossBenchTile(xf, row, idx);
  return { ...unit, x: pad.col, y: pad.row };
}
