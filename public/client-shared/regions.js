// shared/regions.js — which region of a composite stage a player fights in (第三期), shared by the browser and the
// server so the two never disagree.
//
import { GEO } from '/client-shared/constants.js';

// A 第三期 stage is one arena of 36 × 55 tiles cut into disjoint regions (`mapData.map.matrix_data`; see docs/DATA.md
// §12.1). A match never runs the arena: it runs ONE region per player, the field that player sees. The renderer crops
// the arena to that region before drawing (`public/js/render/stageView.js`), the sim runs the region's sub-stage
// (`server/sim/grid.js regionStage`) — both must pick the SAME region, or the client draws region 0 while the server
// fights in region 2. This module is the single rule they both call.
//
// The rule: the player's own region is a `role: 'player'` region whose `ownerSeat` is that player's seat; without an
// `ownerSeat` match, the lowest seated player region (a solo match has one). Regions without `regions` (every
// 第一/第二期 stage) answer `null` — those battles stay the whole 19 × 21 field.

/** The region list of a stage, whether it was normalised (`raw.regions`, server/sim/simdata.js) or as served (client). */
export function regionsOf(stage) {
  if (!stage || typeof stage !== 'object') return null;
  if (Array.isArray(stage.regions) && stage.regions.length) return stage.regions;
  if (Array.isArray(stage.raw?.regions) && stage.raw.regions.length) return stage.raw.regions;
  return null;
}

/** Is this a composite (arena) stage at all? */
export const isCompositeStage = (stage) => !!regionsOf(stage);

/** A region's rect `[r0, r1, c0, c1]` (inclusive, arena coordinates), or null. */
export function regionRectOf(stage, regionId) {
  const list = regionsOf(stage);
  if (!list || regionId == null) return null;
  const hit = list.find((r) => r && r.id === regionId) ?? list[regionId];
  return Array.isArray(hit?.rect) && hit.rect.length === 4 ? hit.rect : null;
}

/**
 * The region a player fights in: `role: 'player'` with its `ownerSeat`, else the lowest seated player region, else the
 * lowest `player` region, else the first region. `null` for a non-composite stage.
 */
export function playerRegionId(stage, seat = null) {
  const list = regionsOf(stage);
  if (!list) return null;
  const players = list.filter((r) => r && r.role === 'player');
  const pool = players.length ? players : list;
  if (seat != null) {
    const mine = pool.find((r) => r.ownerSeat === seat);
    if (mine) return mine.id;
  }
  const seated = pool.filter((r) => typeof r.ownerSeat === 'number').sort((a, b) => a.ownerSeat - b.ownerSeat);
  // Expanded co-op rooms reuse arena sections on separate battle instances.
  if (Number.isInteger(seat) && seat >= seated.length && seated.length) {
    return seated[seat % seated.length].id;
  }
  return (seated[0] ?? pool[0] ?? list[0])?.id ?? null;
}

/** `{ id, rect }` of the region a player fights in, or null. */
export function playerRegionOf(stage, seat = null) {
  const id = playerRegionId(stage, seat);
  return id == null ? null : { id, rect: regionRectOf(stage, id) };
}

/** The glyph of the official empty cell in a legend (`tile_acempty`), else '.'. */
function voidGlyph(legend) {
  for (const [g, v] of Object.entries(legend && typeof legend === 'object' ? legend : {})) {
    if (v && v.tileKey === 'tile_acempty') return g;
  }
  return '.';
}

/** A bounding box `[r0, r1, c0, c1]` of a tile list, or null. */
function bbox(tiles) {
  let b = null;
  for (const p of Array.isArray(tiles) ? tiles : []) {
    if (!Array.isArray(p) || !Number.isInteger(p[0]) || !Number.isInteger(p[1])) continue;
    b = b ? [Math.min(b[0], p[0]), Math.max(b[1], p[0]), Math.min(b[2], p[1]), Math.max(b[3], p[1])] : [p[0], p[0], p[1], p[1]];
  }
  return b;
}

/** `((r0,c0),(r1,c1))` (a level's `enemy_place_rect`) shifted by (dr, dc), or the input unchanged. */
function shiftPenRect(value, dr, dc) {
  if (typeof value !== 'string') return value;
  let n = 0;
  const out = value.replace(/-?\d+/g, (d) => String(Number(d) + (n++ % 2 === 0 ? dr : dc)));
  return n >= 4 ? out : value;
}

/**
 * The stage as a player's FIELD: the region that player fights in, translated into the canonical 19 × 21 layout so that
 * its deployable band sits on `GEO.FIELD` (rows 9–12, columns centred) and every cell outside it is the official empty
 * cell. Both the browser (`public/js/render/stageView.js`, re-exported as `stageForView`) and the server's prep mapping
 * (`server/match/board.js buildDeployMap`) draw/place on THIS projection, so the deploy map the server computes and the
 * board the client shows are the same tiles.
 *
 * A stage without `regions` (every 第一/第二期 stage) is returned AS IT IS (same reference). The translation is derived
 * from the data — `deployTiles.regions[i].melee` (else the region itself) → `GEO.FIELD` — never a fixed offset; the
 * shift is clamped so the whole region stays inside the layout. The official seven regions are all ≤ 19 × 21 and fit; a
 * region larger than the layout (none today) falls back to that region cut out at its own size, which the renderer and the
 * pointer queries size themselves from `size`.
 *
 * @param {object|null} stage a stage entry (as served, or normalised by server/sim/simdata.js)
 * @param {number|null} [seat] the player's seat: its `ownerSeat` region, else the lowest seated player region (see
 *   playerRegionId) — the same rule the match host uses to pick the region its battle runs in
 * @param {{ regionId?: number|null, sceneFrame?: boolean, rect?: number[], unionOf?: number[] }} [opts] `regionId`: force a region (spectators, tests)
 * @returns {object|null} the same stage object for a non-composite stage, else the projected field stage
 */
export function stageForField(stage, seat = null, opts = {}) {
  const all = regionsOf(stage);
  if (!stage || !all) return stage;
  // a shared (boss / 联手) battle is drawn on the union stage, never projected into the one field layout
  if (Array.isArray(opts.rect)) return unionStage(stage, opts.rect);
  if (Array.isArray(opts.unionOf)) {
    const ids = opts.unionOf.map((s0) => playerRegionId(stage, s0)).filter((v) => v != null);
    const box = unionRectOf(stage, ids);
    if (box) return unionStage(stage, box);
  }
  const id = opts.regionId ?? playerRegionId(stage, seat);
  const chosen = all.find((r) => r && r.id === id) ?? all[0];
  const rect = Array.isArray(chosen?.rect) && chosen.rect.length === 4 ? chosen.rect : null;
  if (!rect) return stage;
  const [r0, r1, c0, c1] = rect;
  const height = r1 - r0 + 1, width = c1 - c0 + 1;
  // a stage normalised by server/sim/simdata.js keeps the served entry under `raw` (no `deployTiles` / `config` on top)
  const src = stage.raw && typeof stage.raw === 'object' ? stage.raw : stage;
  const legendOf = (s) => (s && s.tiles && typeof s.tiles === 'object' ? s.tiles : s && s.legend && typeof s.legend === 'object' ? s.legend : {});
  const legend = { ...legendOf(stage), ...legendOf(src) };
  const pad = voidGlyph(legend);
  const srcRows = Array.isArray(stage.rows) && stage.rows.length ? stage.rows : (Array.isArray(src.rows) ? src.rows : []);
  const cellAt = (r, c) => {
    const line = srcRows[r];
    return typeof line === 'string' ? line[c] : Array.isArray(line) ? line[c] : undefined;
  };
  const index = all.indexOf(chosen);
  const deploySource = stage.deployTiles && typeof stage.deployTiles === 'object' ? stage.deployTiles : (src.deployTiles && typeof src.deployTiles === 'object' ? src.deployTiles : null);
  const regionDeploy = Array.isArray(deploySource?.regions) ? deploySource.regions[index] : null;
  const insideArena = (r, c) => Number.isInteger(r) && Number.isInteger(c) && r >= r0 && r <= r1 && c >= c0 && c <= c1;
  const toLocal = (p) => [p[0] - r0, p[1] - c0];
  const localDeploy = (tiles) => (Array.isArray(tiles) ? tiles.filter((p) => Array.isArray(p) && insideArena(p[0], p[1])).map(toLocal) : []);
  const band = src.workshop && chosen.role === 'player' ? [2,5,2,10] : bbox(localDeploy(regionDeploy?.melee)) || bbox(localDeploy(regionDeploy?.rangedOnly)) || [0, height - 1, 0, width - 1];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const field = GEO.FIELD;
  const dr = clamp(field.r0 - band[0], 0, GEO.ROWS - height);
  const dc = clamp(Math.round((field.c0 + field.c1) / 2 - (band[2] + band[3]) / 2), 0, GEO.COLS - width);
  const fits = height <= GEO.ROWS && width <= GEO.COLS;
  const rowsN = fits ? GEO.ROWS : height, colsN = fits ? GEO.COLS : width;
  const rows = [];
  for (let r = 0; r < rowsN; r++) {
    let line = '';
    for (let c = 0; c < colsN; c++) {
      const sr = r - dr + r0, sc = c - dc + c0;
      const g = insideArena(sr, sc) ? cellAt(sr, sc) : undefined;
      line += g ?? pad;
    }
    rows.push(line);
  }
  const shiftList = (tiles) => (Array.isArray(tiles) ? tiles.filter((p) => Array.isArray(p) && insideArena(p[0], p[1])).map((p) => { const [lr, lc] = toLocal(p); return [lr + dr, lc + dc]; }) : []);
  const deviceSource = Array.isArray(stage.devices) ? stage.devices : (Array.isArray(src.devices) ? src.devices : []);
  const devices = deviceSource.map((d) => {
    const pos = Array.isArray(d.pos) ? d.pos : (Number.isInteger(d.row) && Number.isInteger(d.col) ? [d.row, d.col] : null);
    if (!pos || !insideArena(pos[0], pos[1])) return null;
    const [lr, lc] = toLocal(pos);
    const out = { ...d, pos: [lr + dr, lc + dc] };
    if (Array.isArray(d.rangeTiles)) out.rangeTiles = shiftList(d.rangeTiles);
    if (Number.isInteger(d.row) && Number.isInteger(d.col)) { out.row = lr + dr; out.col = lc + dc; }
    return out;
  }).filter(Boolean);
  const charSource = Array.isArray(stage.mapChars) ? stage.mapChars : (Array.isArray(src.mapChars) ? src.mapChars : []);
  const mapChars = charSource.map((m) => {
    const pos = Array.isArray(m.pos) ? m.pos : null;
    if (!pos || !insideArena(pos[0], pos[1])) return null;
    const [lr, lc] = toLocal(pos);
    return { ...m, pos: [lr + dr, lc + dc] };
  }).filter(Boolean);
  const deployTiles = deploySource
    ? { ...deploySource, normal: { melee: shiftList(regionDeploy?.melee), rangedOnly: shiftList(regionDeploy?.rangedOnly), changedByDevices: shiftList(regionDeploy?.changedByDevices) } }
    : undefined;
  const configSource = stage.config && typeof stage.config === 'object' ? stage.config : (src.config && typeof src.config === 'object' ? src.config : null);
  const config = configSource ? { ...configSource, enemy_place_rect: shiftPenRect(configSource.enemy_place_rect, dr, dc) } : undefined;
  return {
    ...stage,
    region: chosen.id ?? index,
    ...(opts.sceneFrame ? { sceneFrame: { rect, dx: dc - c0, dy: dr - r0 } } : {}),
    size: [rowsN, colsN],
    rows,
    devices,
    mapChars,
    ...(deployTiles ? { deployTiles } : null),
    ...(config ? { config } : null),
    // dropped on purpose: the field is one implicit stage, so every size-aware default of the field applies
    regions: undefined,
  };
}

/** The smallest arena rect covering these regions (inclusive `[r0, r1, c0, c1]`), or null. */
export function unionRectOf(stage, ids) {
  const list = regionsOf(stage) || [];
  const picked = list.filter((r) => ids.includes(r.id));
  if (!picked.length) return null;
  let box = null;
  for (const r of picked) {
    const rect = Array.isArray(r.rect) ? r.rect : null;
    if (!rect) continue;
    box = box
      ? [Math.min(box[0], rect[0]), Math.max(box[1], rect[1]), Math.min(box[2], rect[2]), Math.max(box[3], rect[3])]
      : [rect[0], rect[1], rect[2], rect[3]];
  }
  return box;
}

/**
 * The stage a shared (boss / 联手) battle of two or more players is DRAWN on: the arena cut to `rect`, at its own size —
 * the official regions are disjoint, so their bounding box keeps the empty columns between the islands exactly as the
 * data has them (R0 + R1 of m01 → [0, 6, 0, 54], a 7 × 55 stage). No 19 × 21 projection: two fields do not fit one field,
 * and nothing of the field layout is needed here — the renderer and the camera size themselves from `stage.size`
 * (render/tiles.js stageDims, render/app.js ownStageRect). Devices, map characters and their range tiles inside the rect
 * are translated; the cells outside every region stay the official empty cell (drawn nowhere).
 *
 * The client's prep board of each player stays the per-seat field (`stageForField(stage, seat)`) — only the battle stage is
 * the union. The server crops the same rect for the two players' single battle (`server/sim/grid.js cropStage`).
 *
 * @param {object|null} stage @param {[number, number, number, number]} rect arena tiles, inclusive
 */
export function unionStage(stage, rect) {
  const all = regionsOf(stage);
  if (!stage || !all || !Array.isArray(rect) || rect.length < 4) return stage;
  const [r0, r1, c0, c1] = rect.map(Number);
  if (![r0, r1, c0, c1].every(Number.isInteger) || r0 > r1 || c0 > c1) return stage;
  const src = stage.raw && typeof stage.raw === 'object' ? stage.raw : stage;
  const srcRows = Array.isArray(stage.rows) && stage.rows.length ? stage.rows : (Array.isArray(src.rows) ? src.rows : []);
  const rows = [];
  for (let r = r0; r <= r1; r++) {
    const line = typeof srcRows[r] === 'string' ? srcRows[r] : Array.isArray(srcRows[r]) ? srcRows[r].join('') : '';
    rows.push(line.slice(c0, c1 + 1));
  }
  const inside = (r, c) => Number.isInteger(r) && Number.isInteger(c) && r >= r0 && r <= r1 && c >= c0 && c <= c1;
  const local = (r, c) => [r - r0, c - c0];
  const deviceSource = Array.isArray(stage.devices) ? stage.devices : (Array.isArray(src.devices) ? src.devices : []);
  const devices = deviceSource.map((d) => {
    const pos = Array.isArray(d.pos) ? d.pos : (Number.isInteger(d.row) && Number.isInteger(d.col) ? [d.row, d.col] : null);
    if (!pos || !inside(pos[0], pos[1])) return null;
    const [lr, lc] = local(pos[0], pos[1]);
    const out = { ...d, pos: [lr, lc] };
    if (Array.isArray(d.rangeTiles)) out.rangeTiles = d.rangeTiles.filter((q) => Array.isArray(q) && inside(q[0], q[1])).map((q) => local(q[0], q[1]));
    if (Number.isInteger(d.row) && Number.isInteger(d.col)) { out.row = lr; out.col = lc; }
    return out;
  }).filter(Boolean);
  const charSource = Array.isArray(stage.mapChars) ? stage.mapChars : (Array.isArray(src.mapChars) ? src.mapChars : []);
  const mapChars = charSource.map((m) => {
    const pos = Array.isArray(m.pos) ? m.pos : null;
    if (!pos || !inside(pos[0], pos[1])) return null;
    const [lr, lc] = local(pos[0], pos[1]);
    return { ...m, pos: [lr, lc] };
  }).filter(Boolean);
  const configSource = stage.config && typeof stage.config === 'object' ? stage.config : (src.config && typeof src.config === 'object' ? src.config : null);
  const config = configSource ? { ...configSource, enemy_place_rect: shiftPenRect(configSource.enemy_place_rect, -r0, -c0) } : undefined;
  return {
    ...stage,
    // a cut-out stage is not the arena: its id still names the arena (records, logs, the client's lookup), so this flag
    // tells the renderer to use the cropped field and its coordinate frame rather than the whole arena.
    fromRegion: true,
    size: [r1 - r0 + 1, c1 - c0 + 1],
    rows,
    devices,
    mapChars,
    ...(config ? { config } : null),
    regions: undefined,
  };
}
