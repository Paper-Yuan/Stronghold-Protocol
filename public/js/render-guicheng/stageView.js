// render/stageView.js — the stage the client DRAWS and PLACES on.
//
// The projection itself lives in shared/regions.js (`stageForField`), because the server's prep mapping needs exactly the
// same one (`server/match/board.js buildDeployMap`): a 第三期 composite map (36 × 55, `regions`) is presented as the
// player's own region translated into the canonical 19 × 21 field layout — its deployable band on `GEO.FIELD` (rows 9–12,
// columns centred), every cell outside it the official empty cell (drawn nowhere). A 19 × 21 stage passes through
// untouched (the same object). This module only re-exports it under the renderer's name.
export { stageForField, stageForField as stageForView, playerRegionOf as playerRegion } from '/client-shared/regions.js';
import { isCompositeStage, regionsOf, stageForField } from '/client-shared/regions.js';

/**
 * The stage the renderer should draw, from the three facts it has:
 *   `stageRect`  the battle's arena rect (`m.field.stageRect`, 第三期) — the match decides which region(s) the field is
 *                (one player's region, the boss region, two regions' union) and the client takes exactly that cut;
 *   `battle`     in a battle the board MUST share the sim's coordinates: the sim runs `cropStage(stageRect)`, so without a
 *                `stageRect` a composite stage uses the same seat projection as prep and a normal battle (the field
 *                on board rows 9–12);
 *   `seat`       whose field: the prep projection and the no-rect crop both use the player's own region, never "the
 *                lowest seat" (a co-op seat 1 would otherwise see seat 0's half).
 *
 * A 19 × 21 stage without regions is returned as it is, whatever the arguments.
 */
export function stageForViewAt(stage, { seat = null, stageRect = null, battle: _battle = false } = {}) {
  if (!stage) return stage;
  const rect = Array.isArray(stageRect) && stageRect.length >= 4 ? stageRect.slice(0, 4) : null;
  // A 第三期 field is ONE projection, in both modes: the player's region projected into the 19 × 21 field layout
  // (board rows 9–12, everything the client already assumes). This is what the sim runs for a normal field too
  // (server/match uses shared/regions.js stageForField), so the board, the units, the camera and the hit tests share one
  // coordinate system — a second (cropped 7 × 20) board was tried and produced offset units and a blank prep board.
  if (isCompositeStage(stage)) {
    const region = rect && regionsOf(stage)?.find(entry => entry.role === 'player'
      && Array.isArray(entry.rect) && rect.every((value, i) => value === entry.rect[i]));
    // A server-selected single-player region always uses the full board projection, even
    // when the viewer's seat is different. A boss field or a union stays a literal crop.
    const wide = !!rect && !region;
    if (wide) {
      const cropped = stageForField(stage, seat, { rect });
      return { ...cropped, sceneFrame: { rect, dx: -rect[2], dy: -rect[0] } };
    }
    const projected = stageForField(stage, seat, { sceneFrame: true, regionId: region?.id });
    if (_battle || projected.rows.length !== 19) return projected;
    // The official player region has a marked separator between the two preview lanes.
    // Read it from the projected tiles so every seat uses its own gates.
    const row = projected.rows.findIndex(line =>
      [...line].some(glyph => projected.tiles[glyph]?.bb?.previewNotAlloed));
    if (row < 1 || row + 2 >= projected.rows.length) return projected;
    const columns = [...projected.rows[row]].flatMap((glyph, col) =>
      projected.tiles[glyph]?.bb?.previewNotAlloed ? [col] : []);
    return { ...projected, previewPen: true,
      config: { ...projected.config, enemy_place_rect: `((${row - 2},${columns[0]}),(${row + 2},${columns.at(-1)}))` } };
  }
  return stageForField(stage, seat);
}

