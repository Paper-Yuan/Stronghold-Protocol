import { GLYPH as glyphs, TILEKEY_GLYPH as keys } from '../../style.js';
export * from '../../style.js';

export const GLYPH = Object.freeze({
  ...glyphs,
  G: { mat: 'road', h: null },
  u: { mat: 'road', h: null },
});
export const TILEKEY_GLYPH = Object.freeze({
  ...keys,
  tile_duel_grassland: 'G', tile_speedup: 'u', tile_acbag: 'A', tile_acempty: 'X',
});
