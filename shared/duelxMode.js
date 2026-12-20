// shared/duelxMode.js — 决斗模拟 (DUEL) 的房间判据，服务端与客户端共用一份。
//
// Why this file exists: the client cannot import `server/` (test/client-static.test.js:1256 forbids bare
// specifiers, and the browser never loads server code), but the client must decide whether to draw the duel
// bar from the SAME predicate the server uses to pick the pool — two copies would drift (08-client-regression.md
// §零泄漏). So the one implementation lives here, with no side effects (its only import is the play set's constants
// module, shared/duel-constants.js), and `server/duelx/index.js` re-exports it under its old name (`isDuelRoom`,
// `DUELX_ROOM_MODE`).
//
// Shape (照 shared/zhajing-constants.js 的形制): a duel room is marked by `difficulty` or `modeId` —
// `difficulty: 'DUEL'`, `modeId: 'mode_single_duel' | 'mode_multi_duel'`. DUEL is deliberately NOT a member of
// shared/constants.js `DIFFICULTIES` (that list draws the official four difficulty cards on the room page).
//
// The M0 server markers are still recognised: `duelx: true` and `mode: 'duel'`. Nothing in this build sets them
// (server/duelx/index.js:8-10) and test/duelx.test.js pins them, so dropping them here would turn the M0 data
// hook into silence. They are server-side only — a `m.public` never carries them.

// The values themselves live in shared/duel-constants.js (the play set's own constants module, 照
// shared/zhajing-constants.js): this file is the ROOM predicate and imports them, so the difficulty, the two mode ids and
// the predicate are one copy. Re-exported here because this is the module the client and server/duelx/ have always read.
import { DUEL_DIFFICULTY, DUEL_MODE_IDS, isDuelMode } from './duel-constants.js';

export { DUEL_DIFFICULTY, DUEL_MODE_IDS };

/** M0 的服务端房间标记（`room.mode`）；客户端永不携带，见文件头。 */
export const DUELX_ROOM_MODE = 'duel';

/**
 * Whether a modeId belongs to 决斗模拟 (the play set's own name: shared/duel-constants.js isDuelMode).
 * @param {unknown} modeId e.g. 'mode_multi_duel'
 * @returns {boolean}
 */
export const isDuelModeId = isDuelMode;

/**
 * Whether a room plays 决斗模拟. Pure and total: anything that is not a room object, any official room mode and
 * any explicit false stays official.
 *
 * The client calls it with `m.public` (which carries `difficulty` / `modeId`, game.js:513 的 same shape as
 * isZhajingRoom); the server calls it with the lobby `room` (which carries `mode` / `duelx`).
 * @param {{ difficulty?: unknown, modeId?: unknown, mode?: unknown, duelx?: unknown } | null | undefined} room
 * @returns {boolean}
 */
export function isDuelRoom(room) {
  if (!room || typeof room !== 'object' || Array.isArray(room)) return false;
  if (room.duelx === true) return true;
  if (room.difficulty === DUEL_DIFFICULTY) return true;
  if (room.mode === DUELX_ROOM_MODE) return true;
  return isDuelModeId(room.modeId);
}
