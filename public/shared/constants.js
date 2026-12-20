// Shared enums & constants (server + browser). Pure ESM, no Node APIs.

import { MODE_NAMES, MODE_COLORS } from './modes/manifest.js';
import { N_, t } from './i18n.js';

export const PROTOCOL_VERSION = 1;
/** Release version shown to players (title screen, server banner, /healthz). Kept equal to package.json "version"
 * (test/version.test.js); PROTOCOL_VERSION above is the separate wire-format number.
 * `-Yuan` is a semver prerelease tag, not a new release line: it marks the maintainer's Yuán desktop/Android build.
 * 0.4.2-Yuan carries the upstream v0.4.0–v0.4.2 engine merge and the 规程 (act3autochess@V3_1_1) integration.
 * semver.valid('0.4.2-Yuan') === '0.4.2-Yuan' (prerelease ['Yuan']), the same shape the APK bundle already uses
 * (`0.3.3-<hash>-parts3`). DEV_BUILD below stays false: this is a release build, not the public dev branch. */
export const APP_VERSION = '0.4.2-Yuan';
/** A development build (the public `dev` branch): the title screen, the boot banner and the README say so, and
 * tools/package.mjs refuses to build a release zip from it without --allow-dev. */
export const DEV_BUILD = /-dev$/.test(APP_VERSION);
/**
 * The plugin API levels this build supports (DESIGN §32, shared/plugins/manifest.js): a manifest 2 states the level it
 * is written for (`api`); a level outside min…current keeps the plugin out. The level rises when the data shapes, the
 * DSL vocabulary or the SDK a plugin relies on change incompatibly (CHANGELOG says how to migrate). Level 2 adds the
 * declarative `offers` part (docs/PLUGINS.md): a manifest that uses it states `"api": 2`, and a build that knows only
 * level 1 refuses that plugin instead of loading it without the part. [ASSUMED]
 */
export const PLUGIN_API = Object.freeze({ current: 2, min: 1 });

/** Default seat capacity of a co-op room (the official 4-player alliance). A room's own `maxSeats` may be larger. */
export const MAX_SEATS = 4;
/**
 * Hard ceiling of a room's seat capacity (房间人数 4 / 8 / 12, the owner's decision 2026-10-31). A room keeps
 * `MAX_SEATS` unless its host raises it from the room's ⚙ 同盟设置 (`room.setSeats`); `room.state.maxSeats` carries the
 * value only when it is above `MAX_SEATS`, so a default room's state stays byte-identical.
 */
export const MAX_SEATS_CAP = 12;
/**
 * The capacities a room may take (房间人数 4 / 8 / 12). Only these values are accepted by `room.setSeats`, and each is a
 * whole number of 4-doctor teams — the client draws one column/chip per team.
 */
export const ROOM_SEAT_CAPS = Object.freeze([4, 8, 12]);
/**
 * 编制 (docs/TWELVE_PLAYER_MODE.md §1): one alliance team is 4 doctors — seats 0–3 are team 0, 4–7 team 1, 8–11 team 2.
 * A 4-seat room is one team, i.e. exactly the match this repository always played.
 */
export const TEAM_SIZE = 4;
/**
 * The team a seat index fights for (0-based): floor(seat / TEAM_SIZE), clamped to 0 for a missing / negative seat.
 * @param {number} seat
 * @returns {number}
 */
export const teamIndexOf = (seat) => {
  const s = Number.isInteger(seat) && seat > 0 ? seat : 0;
  return Math.floor(s / TEAM_SIZE);
};
/**
 * How many teams a room of `maxSeats` seats fields: 4 → 1, 8 → 2, 12 → 3 (anything else falls back to one team).
 * @param {number} maxSeats
 * @returns {number}
 */
export const teamCountOf = (maxSeats) => {
  const n = Number.isInteger(maxSeats) && maxSeats > 0 ? maxSeats : MAX_SEATS;
  return Math.max(1, Math.round(n / TEAM_SIZE));
};
/**
 * Spectator seats of a co-op room (community report #26, owner's decision 2026-10-04) — a remake feature: the official
 * room has 1–4 players and no spectator seat (there only eliminated players and 联防 bystanders watch, research 09 §3.1).
 * A spectator never counts as a player, may not act, and watches like an eliminated player (server/lobby.js spectate,
 * server/match/match/watch.js addSpectator).
 */
export const MAX_SPECTATORS = 2;
/**
 * The most spectator seats one server may offer (SP_MAX_SPECTATORS / lobby option `maxSpectators`).
 * MAX_SPECTATORS stays the default. 0 is not "spectating off".
 */
export const SPECTATOR_SEATS_CAP = 8;

/**
 * A seat count the server may advertise (an integer in 1…SPECTATOR_SEATS_CAP), or null.
 * @param {unknown} n
 * @returns {number | null}
 */
export function acceptedSpectatorSeats(n) {
  const v = typeof n === 'number' ? n : NaN;
  return Number.isSafeInteger(v) && v >= 1 && v <= SPECTATOR_SEATS_CAP ? v : null;
}

/**
 * The spectator seats to show or enforce: a configured count, otherwise MAX_SPECTATORS.
 * An old server that omits the field, and an unusable value (0, junk, above the cap), both land here.
 * @param {unknown} n
 * @returns {number}
 */
export function spectatorSeatLimit(n) {
  return acceptedSpectatorSeats(n) ?? MAX_SPECTATORS;
}
/**
 * The most candidate layouts one bot prep rehearses (server/match/bot.js arrangeSteps): up to 8 of its own plus the
 * other lineups' (Final Assault damage lineups and spaced plans, co-op alternatives); a delegated rehearsal's answer
 * names one of them (protocol 'b.rehearsalResult').
 */
export const REHEARSAL_MAX_CANDIDATES = 16;
/**
 * 重刷本局 (PR #860, DESIGN §28.21 [ASSUMED]): each seat may open one setup-reroll vote per this many ms. Shared so the
 * client's refusal toast (ui/toasts.js) names the server's value (server/match/match/setupVote.js).
 */
export const SETUP_REROLL_COOLDOWN_MS = 30_000;
export const ROOM_CODE_LEN = 4;
export const NAME_MAX_LEN = 12;
/**
 * The board ceiling a 口径 may raise `economy.deployCap` to (DESIGN §38.9): the official data ships 8
 * (`data/config.json`, `test/data.test.js`), and a pack that pins `variants: [{ axis: 'deploy', default: 'max' }]`
 * gets this instead — four more operators standing at once. The number is the engine's own, never the pack's:
 * `shared/variants.js variantDataPatch` is the one place that writes it.
 */
export const DEPLOY_CAP_MAX = 12;

export const DIFFICULTIES = ['FUNNY', 'NORMAL', 'HARD', 'ABYSS'];
// 湮灭模拟's / 炸惊模拟's / 决斗模拟's own difficulties are deliberately NOT in DIFFICULTIES: that list draws the official
// four-card selector, and a fifth entry would appear in every 选择模拟协议. Their names and colours still live here so
// anything that shows a difficulty by value (room pill, brief, settlement) finds them; a validator should use
// shared/annihilation-constants.js ANNIHILATION_DIFFICULTY / shared/zhajing-constants.js ZHAJING_DIFFICULTY /
// shared/duel-constants.js DUEL_DIFFICULTY instead.
// 炸惊模拟 (ZHAJING, 2026-10-28): colour #17d9a0 is the play set's own (its mode records' `color`).
// 决斗模拟 (DUEL, 2026-12-12): colour #7a5cff is the play set's own (its lobby entry's colour, AC-10) — it has no mode
// record in data/config.json (the merged pool is data/duelx/), so this table is where its name comes from.
export const DIFFICULTY_NAMES = { FUNNY: N_('标准模拟'), NORMAL: N_('险境模拟'), HARD: N_('绝境模拟'), ABYSS: N_('终极模拟'), ...MODE_NAMES };
export const DIFFICULTY_COLORS = { FUNNY: '#f6a329', NORMAL: '#e85a1a', HARD: '#e73118', ABYSS: '#ff0024', ...MODE_COLORS };
export const PROTOCOL_LEVELS = Object.freeze(Array.from({ length: 20 }, (_, i) => String(i + 1)));
export const difficultyOptions = (roomMode) => roomMode === 'solo' ? [...DIFFICULTIES, ...PROTOCOL_LEVELS] : DIFFICULTIES;
export const isDifficulty = (d) => DIFFICULTIES.includes(d) || PROTOCOL_LEVELS.includes(d);
// A difficulty the build has a NAME for keeps its own theme: 拓展玩法's ANNIHILATION / ZHAJING / DUEL are not in
// DIFFICULTIES (they must not become a fourth/fifth selector card), but they do have DIFFICULTY_COLORS entries — before
// 2026-12-18 they fell through the numeric ladder to FUNNY, so a 炸惊 room was painted 标准模拟's orange. Laddered
// 规程 levels (numbers, no name) still pick ABYSS / HARD / NORMAL by value.
export const difficultyTheme = (d) => (DIFFICULTIES.includes(d) || Object.hasOwn(DIFFICULTY_NAMES, d)) ? d : Number(d) >= 15 ? 'ABYSS' : Number(d) >= 9 ? 'HARD' : Number(d) >= 5 ? 'NORMAL' : 'FUNNY';
export function difficultyName(d) {
  if (PROTOCOL_LEVELS.includes(d)) return `${t('规程等级')}${d}`;
  return DIFFICULTY_NAMES[d] ? t(DIFFICULTY_NAMES[d]) : '';
}

// modeId in data/config.json = `mode_${type}_${difficulty.toLowerCase()}` with type single|multi
// 超限模拟（solo_infinite，shared/infiniteMode.js）沿用单人的 mode 表：它只是单人的无限延长
export const modeIdFor = (roomMode, difficulty) =>
  `mode_${roomMode === 'solo' || roomMode === 'solo_infinite' ? 'single' : 'multi'}_${difficulty.toLowerCase()}`;

export const PHASE = Object.freeze({
  LOBBY: 'LOBBY',
  INFO_CHECK: 'INFO_CHECK',
  BAND_DRAFT: 'BAND_DRAFT',
  CUSTOM_CHECK: 'CUSTOM_CHECK',
  BATTLE_CHECK: 'BATTLE_CHECK',
  ROUND_START: 'ROUND_START',
  SP_DRAFT: 'SP_DRAFT',
  PREP: 'PREP',
  COMBAT: 'COMBAT',
  UNITE: 'UNITE',
  SETTLE: 'SETTLE',
  FINAL_ASSAULT: 'FINAL_ASSAULT',
  HIDDEN_CORE: 'HIDDEN_CORE',
  RESULT: 'RESULT',
  // 超限模拟专属阶段：双 Boss 的第二阶段预警。
  // （旧版「词条抉择」TRAIT_DRAFT 已按业主 2026-11-02 删除；超限的词条三选一现在复用 SP_DRAFT。）
  BOSS_PHASE2_WARN: 'BOSS_PHASE2_WARN',
});

export const PHASE_NAMES = {
  LOBBY: N_('等待中'), INFO_CHECK: N_('确认本局信息'), BAND_DRAFT: N_('选择策略'), CUSTOM_CHECK: N_('选择自编'), BATTLE_CHECK: N_('协议启动'),
  ROUND_START: N_('回合开始'), SP_DRAFT: N_('机变阶段'), PREP: N_('休整期'), COMBAT: N_('作战中'), UNITE: N_('联防阶段'),
  SETTLE: N_('结算'), FINAL_ASSAULT: N_('最终攻势'), HIDDEN_CORE: N_('隐秘核心'), RESULT: N_('模拟结束'),
  BOSS_PHASE2_WARN: N_('第二阶段预警'),
};

// Board geometry on the 19x21 stage grid (row 0 = bottom). See DESIGN §3.
export const GEO = Object.freeze({
  ROWS: 19, COLS: 21,
  FIELD: { r0: 9, r1: 12, c0: 2, c1: 10 },        // own deployable board region
  NORMAL_RECT: { r0: 9, r1: 12, c0: 0, c1: 10 },  // simulation rect for a normal battle
  UNITE_RECT: { r0: 9, r1: 12, c0: 0, c1: 20 },
  BOSS_RECT: { r0: 0, r1: 5, c0: 0, c1: 20 },
  HAND_ROW: 7, HAND_SIZE: 10,                      // hand slot idx = col 0..9 (the DEFAULT bench width)
  // The widest 整备区 any mode declares. The bench width is mode data — `data/config.json`
  // `modes.*.economy.benchSize`, read by server/match/PlayerState.js (`new Array(gd.benchSize)`): 炸惊 = 20, every
  // other mode falls back to `server/match/gamedata.js` DEFAULTS.benchSize = 10. The client takes the width of the
  // match from its own `hand` array (`benchSizeOf` below), never from this constant; HAND_MAX is only the protocol
  // bound (shared/protocol.js `target()`), which the server then re-checks against its own hand length, so the
  // effective per-mode range does not move.
  HAND_MAX: 20,
  // 临时整备区 (the five visible overflow slots): row 8, cols 4..8 — the art's EQUIPMENTS band behind the bench, where
  // every build up to 0.2.4 put them (owner's decision 2026-11-01, restoring the pre-0.3.3 row: the row-6 front rim sat
  // in the bottom HUD margin, so `.tempnote` was covered by the shop bar on desktop and entirely on a 667×375 phone).
  // A 炸惊 match (20-slot bench, `benchSizeOf` > BENCH_PER_ROW) cannot use row 8: its bench's second row IS row 8 cols
  // 0..9, so those tiles are bench slots 14..18 and `tileSlot` gives them to the bench. Its four temp cells therefore sit
  // on the 2x2 block outside the grid (TEMP_ROW_WIDE below; B4, owner 2026-11-02) — `tempSlotsOf` is the one table.
  TEMP_ROW: 8, TEMP_C0: 4, TEMP_SIZE: 5,           // temp slot idx 0..4 = row 8 cols 4..8
  // 炸惊 (a bench wider than one row) gets a 2x2 block ATTACHED TO THE LEFT of its 20-slot bench, on the bench's own two
  // rows (8 and 7), in the two columns just outside the stage grid (-2, -1). Those cells are the rock strip left of the
  // deck: no floor is painted under them and none is needed -- the temp pads are temporary (owner, 2026-11-02:
  // 「反正是临时的 也不需要地板」). Four slots, not five: the block is exactly 2x2. The bench itself does not move
  // (owner, same day).
  TEMP_ROW_WIDE: 8, TEMP_C0_WIDE: -2, TEMP_ROWS_WIDE: 2, TEMP_COLS_WIDE: 2, TEMP_SIZE_WIDE: 4,
  PARTNER_COL_OFFSET: 8,
});

/**
 * The 整备区 width of one match, from its one authoritative source: the private view's `hand` array (the server builds
 * it as `new Array(gd.benchSize)` — 20 in 炸惊, 10 in every other mode), so the client never carries a second number.
 * `GEO.HAND_SIZE` stays only as the fallback for a view without a hand yet (a mock, a half-built state, a pure unit
 * test that passes no priv), which keeps every official path byte-identical.
 * Sites that used to read `GEO.HAND_SIZE` directly take this instead: render/drag.js (drop targets / hover),
 * render/app.js (legal-tile highlight, prep camera), ui/gameLogic/placement.js (hand target + 撤退 free slot),
 * ui/facing.js (retreat slot) and ui/fallbackField.js (the 2D bench slots).
 * @param {{ hand?: any[] } | null | undefined} priv the match's private view
 * @returns {number} slots of the bench (clamped to `GEO.HAND_MAX`, the protocol bound)
 */
export function benchSizeOf(priv) {
  const hand = priv && Array.isArray(priv.hand) ? priv.hand : null;
  if (!hand || hand.length < 1) return GEO.HAND_SIZE;
  return Math.min(hand.length, GEO.HAND_MAX);
}

/** Rows one bench row holds — the width of a single bench row (a slot idx is `row * this + column`). */
export const BENCH_PER_ROW = GEO.HAND_SIZE;

/**
 * How many rows the 整备区 of a bench `n` slots wide takes: 1 for every official mode (10 slots), 2 for 炸惊 (20).
 * The second row is the row BEHIND the bench (`GEO.HAND_ROW + 1` = row 8), not a longer first row: the official prepare
 * camera only frames the bench half's own columns (`left_prepare_camera_param`, cols 0..10), so a 20th pad at col 19
 * would sit outside the view (owner, 2026-10-30: 「炸惊底下的部署位做成两条才对…不是一直向右，这样没法做了」).
 * Row 8, not row 6 (owner, 2026-10-30, second decision): the shipped 炸惊 scene packs paint the bench deck on row 7
 * (top z 0.37–0.46) and a second pad band on row 8 (z 0.38–0.50), while row 6 is the island's front rim (rock, with
 * water notches at cols 6–7) and row 5 is open water — pads drawn there float over the art. See docs/design/client.md.
 * @param {number} n bench slots (`benchSizeOf`)
 * @returns {1|2}
 */
export function benchRows(n = GEO.HAND_SIZE) {
  const v = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), GEO.HAND_MAX) : GEO.HAND_SIZE;
  // `v >= 1` and the ceil of a positive number is a positive integer, so the clamp to 1…2 is exactly the annotated union
  return /** @type {1|2} */ (Math.max(1, Math.min(2, Math.ceil(v / BENCH_PER_ROW))));
}

/**
 * The one mapping between a bench slot index and the board grid — every client site goes through it (render/drag.js
 * pieceTile / tileSlot, render/app.js hand highlights / prep camera / drag stand, ui/fallbackField.js slots), and it is
 * the reference client's rule (`modref/v2.1 shared/constants.js handTileOf`), mirrored to the art: slots 0..9 on the
 * bench row (`GEO.HAND_ROW` = row 7, cols 0..9), slots 10..19 one row FARTHER from the viewer (`GEO.HAND_ROW + 1` = row
 * 8, cols 0..9 — the pack's EQUIPMENTS band). 10 slots → exactly the single row every official mode draws today.
 * @param {number} idx bench slot 0..HAND_MAX-1
 * @param {number} [handSize] this match's bench width (`benchSizeOf`)
 * @param {number} [baseRow] the row of the first bench row (`GEO.HAND_ROW`; a caller that carries its own GEO does)
 * @returns {{row:number, col:number}}
 */
export function benchTileOf(idx, handSize = GEO.HAND_SIZE, baseRow = GEO.HAND_ROW) {
  const i = Math.max(0, Math.trunc(Number(idx) || 0));
  const up = Math.min(benchRows(handSize) - 1, Math.floor(i / BENCH_PER_ROW));
  return { row: baseRow + up, col: i % BENCH_PER_ROW };
}

/**
 * The row the 临时整备区 (temp pads, five visible overflow slots) sits on for a bench width — one source for every site
 * that positions them: render/drag.js (pieceTile / tileSlot), render/app.js (temp pieces / range highlights),
 * ui/underframe.js (the red frame and its label), ui/fallbackField.js (the 2D strip), screens/game.js (the notice's row)
 * and server/match/match/views.js (the scouted temp units).
 *
 * - A 10-slot bench (every official mode) → row 8 (`GEO.TEMP_ROW`, cols 4..8, `GEO.TEMP_C0`), the art's EQUIPMENTS band
 *   behind the bench: the 0.2.4 row the owner restored on 2026-11-01 (C). It is the only row near the bench that never
 *   sits in the bottom HUD margin, so its frame and label stay clear of the shop bar at every viewport
 *   (`handoff/temp-overflow-row-diagnosis/REPORT.md`).
 * - A bench wider than one row (炸惊, `economy.benchSize` 20) is NOT one row: it is the 2x2 block of `tempSlotsOf`
 *   (rows 8 and 7, cols -2 and -1 — attached to the left of the 20-slot bench, outside the stage grid, on the rock
 *   strip; owner 2026-11-02: 「2x2 左接在长椅这两行，反正是临时的，也不需要地板」). Its 20 slots are `benchTileOf`:
 *   slots 0..9 on row 7, 10..19 on row 8 (cols 0..9), so row 8 cols 4..8 would be bench slots 14..18 — a drop there is
 *   a drop onto the bench, never into temp (`handoff/temp-overflow-row-cb/REPORT.md` §7.3). `tempRowOf` / `tempColOf`
 *   return the block's ORIGIN (row 8, col -2) for that width; every site that needs the four cells takes `tempSlotsOf`.
 *
 * The `act2autochess_m01 → row 9` exception of 0.3.3 is gone (owner, 2026-11-01, third segment): after C the detour has
 * no reason left (the stage's row 8 is the same EQUIPMENTS band as every other stage) and row 9 is `GEO.FIELD.r0` — a
 * deployable row — so that stage's temp slots sat on the board. It follows the bench width like every other stage.
 * @param {number} [benchSize] the match's 整备区 width (`benchSizeOf`: 10 every official mode, 20 in 炸惊)
 * @returns {number} board row of the temp pads
 */
export function tempRowOf(benchSize = GEO.HAND_SIZE) {
  return benchSize > BENCH_PER_ROW ? GEO.TEMP_ROW_WIDE : GEO.TEMP_ROW;
}

/**
 * The temp band's first column for a bench width — the pair of `tempRowOf`: col 4 on the row-8 band of a 10-slot bench,
 * col -2 (the block's left edge, outside the stage grid) for 炸惊's 2x2 block.
 * @param {number} [benchSize] the match's 整备区 width (`benchSizeOf`)
 * @returns {number} board column of temp slot 0
 */
export function tempColOf(benchSize = GEO.HAND_SIZE) {
  return benchSize > BENCH_PER_ROW ? GEO.TEMP_C0_WIDE : GEO.TEMP_C0;
}

/**
 * How many visible 临时整备区 slots a match of this bench width has: 5 on the row-8 band of a 10-slot bench, 4 in
 * 炸惊's 2x2 block (`GEO.TEMP_SIZE_WIDE`). The server builds `ps.temp` with this length (`PlayerState.tempSize`) and the
 * client draws exactly one cell per index, so the two never disagree.
 * @param {number} [benchSize] `benchSizeOf`
 * @returns {number} visible temp slots
 */
export function tempSizeOf(benchSize = GEO.HAND_SIZE) {
  return benchSize > BENCH_PER_ROW ? GEO.TEMP_SIZE_WIDE : GEO.TEMP_SIZE;
}

/**
 * The tiles of the 临时整备区, slot index → board tile — the one table every site uses (render/drag.js pieceTile /
 * tileSlot, render/app.js temp pieces / stand height / range mask, ui/underframe.js the frame, ui/fallbackField.js the
 * strip, server/match/match/views.js the scouted units). Five cells in one row (row 8 cols 4..8) for a 10-slot bench;
 * 炸惊's 2x2 block (row 8 cols -2/-1, then row 7 cols -2/-1) for a wider one. The negative columns are deliberate: the
 * block hangs off the island's left edge, the cells exist only as projections (`tileScreen` handles any column), which
 * is why nothing that needs a real grid tile (`projection.pickTile`, the 2D/3D pad meshes) ever sees them.
 * @param {number} [benchSize] `benchSizeOf`
 * @returns {Array<{row:number, col:number}>} one entry per visible slot, in slot-index order
 */
export function tempSlotsOf(benchSize = GEO.HAND_SIZE) {
  if (benchSize > BENCH_PER_ROW) {
    const out = [];
    for (let i = 0; i < GEO.TEMP_ROWS_WIDE; i++) {
      for (let j = 0; j < GEO.TEMP_COLS_WIDE; j++) out.push({ row: GEO.TEMP_ROW_WIDE - i, col: GEO.TEMP_C0_WIDE + j });
    }
    return out;
  }
  const out = [];
  for (let i = 0; i < GEO.TEMP_SIZE; i++) out.push({ row: GEO.TEMP_ROW, col: GEO.TEMP_C0 + i });
  return out;
}

/**
 * The tile of temp slot `idx`, or null (the inverse of `tempIndexAt`).
 * @param {number} idx @param {number} [benchSize] `benchSizeOf`
 * @returns {{row:number, col:number}|null}
 */
export function tempTileOf(idx, benchSize = GEO.HAND_SIZE) {
  if (!Number.isInteger(idx) || idx < 0) return null;
  return tempSlotsOf(benchSize)[idx] || null;
}

/**
 * The temp slot index on a tile, or null — the inverse of `tempTileOf`. Works for the off-grid columns too (they are
 * just numbers here), so a drop judged against a projection can still be recognised as a temp slot.
 * @param {number} row @param {number} col @param {number} [benchSize] `benchSizeOf`
 * @returns {number|null}
 */
export function tempIndexAt(row, col, benchSize = GEO.HAND_SIZE) {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  const slots = tempSlotsOf(benchSize);
  for (let i = 0; i < slots.length; i++) if (slots[i].row === row && slots[i].col === col) return i;
  return null;
}

/**
 * The bench slot on a grid tile, or null (the inverse of `benchTileOf`; rejects cols outside 0..9 and rows outside the
 * rows this bench width uses — with 10 slots the row behind the bench is not a bench row).
 * @param {number} row @param {number} col
 * @param {number} [handSize] this match's bench width (`benchSizeOf`)
 * @param {number} [baseRow] the row of the first bench row (`GEO.HAND_ROW`)
 * @returns {number|null} slot idx
 */
export function benchIndexAt(row, col, handSize = GEO.HAND_SIZE, baseRow = GEO.HAND_ROW) {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  if (col < 0 || col >= BENCH_PER_ROW) return null;
  const up = row - baseRow;
  if (up < 0 || up >= benchRows(handSize)) return null;
  const idx = up * BENCH_PER_ROW + col;
  return idx < Math.min(handSize, GEO.HAND_MAX) ? idx : null;
}

export const AREA = Object.freeze({ BOARD: 'board', HAND: 'hand', TEMP: 'temp', OUTSIDE: 'outside' });

export const PIECE_KIND = Object.freeze({ CHESS: 'chess', ITEM: 'item', TOKEN: 'token' });

/**
 * Whether the placed piece of a skill's summon (赫默's 医疗探机, 巫恋's 诅咒娃娃) also deploys once, for free, at the
 * battle start. true = the PRTS reading (卫戍协议/帮助 §作战阶段: "所有手动部署的召唤物，无视所属干员的持有状态…作战开始时
 * 立即部署一次", example 赫默's drone), settled by the user on 2026-10-01 after playtest #6 (DESIGN §20); false = the
 * playtest #4 reading ("是赫默开技能释放一次，不是开局直接就部署了"): it takes its tile only when the owner's skill gives one.
 * Either way the piece re-appears on its tile each time the owner's skill gives one.
 * One switch for everything that depends on it: the sim (server/sim/content/tokens.js dockSkillSummons) and the summon
 * card's hint (public/js/ui/detailPanel.js summonDeployHint). docs/PLAYING.md §4 and docs/SIM.md (token pieces) state
 * the rule in prose — test/ui/playtest6_summons.test.js fails until they match the value.
 */
export const SKILL_SUMMON_START_DEPLOY = true;

/**
 * Official per-bond layer cap (docs/research/11-limits-official.md §1): the client's
 * `Torappu.Battle.AutoChessBattleConst.MAX_GARRISON_STACK = 999`, and its bond counter (`AddBondCount`) stores
 * `min(L + n, 999)` — each bond stops at 999 on its own; the community reports bonds sitting at 999 while fed (巴哈姆特
 * 12534 "每把都能999层", 12316 "999謝"; research 02 §layers). The only implementation of the cap (DESIGN §20.12). Every
 * writer of a bond's layers goes through `layerGainRoom`: the prep-side gains (server/match/player/economy.js addLayers —
 * 特质, items, bands, 机变 cards, bonds), the settle of the in-battle gains (server/match/match/settle.js) and the live in-battle
 * copy (server/sim/battle/economy.js addLayers, as the client's AddBondCount) — and the dev tools' direct writes (tools/matchrun.mjs
 * --layers, tools/balance.mjs applyBoard); a gain at the cap adds 0 (no onLayers, no 'layer'
 * event), and the client-result check (server/match/fields.js) bounds a reported gain by the room left. Milestones paid
 * per N layers (远见, 奇迹, 维多利亚 …) stop with the count. 0 / Infinity = no cap.
 */
export const BOND_LAYER_CAP = 999;

/** Preview pen upper zone anchor row ((18,7); the lower anchor is (15,7)) and the client's row offsets. */
const PEN_UPPER_ROW = 18;
const PREVIEW_ROW_OFFSET = 6;
const PREVIEW_ROW_OFFSET_LEADER = 13;

/**
 * 'upper' | 'lower' preview zone of a route start (client `AutoChessEnemyPreviewManager`, research 08 §4.2) — the
 * enemy previews (server/match/waves.js) and 鸭爵's lower-lane rule (content/bands/meta.js, GitHub #839): target row =
 * start row + 6 (leader rounds: + 13); the zone is the Manhattan-nearest anchor among those with anchor row ≤ target
 * row — (18,7) upper, (15,7) lower — so only a target row ≥ 18 reaches the upper zone: normal fields row 12 (upper
 * gate (12,10); rows 9–11 lower), boss fields row 5 (rows 2–4 lower: the leaders at (3,x)/(4,x) and the (2,10) gate).
 * A target below row 15 has no zone (the client picks a random pen tile) and is reported 'lower'.
 * @param {number[]|null} start [row, col]
 * @param {boolean} [leader] leader / hidden round (default: a boss-field row, ≤ 8)
 */
export function gateOf(start, leader) {
  const r = Array.isArray(start) ? start[0] : null;
  if (!Number.isFinite(r)) return 'lower';
  const lead = typeof leader === 'boolean' ? leader : r <= 8;
  const target = r + (lead ? PREVIEW_ROW_OFFSET_LEADER : PREVIEW_ROW_OFFSET);
  // both anchors share col 7, so with target ≥ 18 the upper one is always the nearer; below it only (15,7) qualifies
  return target >= PEN_UPPER_ROW ? 'upper' : 'lower';
}

/**
 * 实际生效的层数上限（业主 2026-10-18：超限模拟里盟约层数应该能叠到 9999）。
 *
 * `BOND_LAYER_CAP` 是原版（以及所有普通模式）的 999。**按模式**抬高上限走 `GameData.bondLayerCap`
 * （炸惊 规则1 与超限模拟都是 9999）：整备期叠层、结算落库、联防、客户端战绩上限与审计都直接读它，
 * 战斗侧则随 spec 的 `flags.bondLayerCap` 下发（clientCombat 的 b.start 也带同一个键）。
 * 这样同进程里跑着的普通房间仍读 999，不会被另一间超限房抬高。
 *
 * `setBondLayerCap` / `currentBondLayerCap` 是**另一个**开关：浏览器在自己的 worker 里按 b.start 的
 * bondLayerCap 设置那一份 `constants.js` 的实时上限（服务端的 spec 下发见 server/match/match/clientCombat.js）。
 * 服务端对局本身不再改这里的值。
 *
 * 服务端与浏览器各有一份 `constants.js`（`shared/` 与 `public/shared/`），两边的这份 API 必须一致。
 */
let bondLayerCapLive = BOND_LAYER_CAP;

/** The cap `layerGainRoom` enforces right now (999 unless the browser worker set a mode's cap from b.start). */
export function currentBondLayerCap() { return bondLayerCapLive; }

/** Set the live cap; returns the previous one so a caller can restore it. */
export function setBondLayerCap(v) {
  const prev = bondLayerCapLive;
  bondLayerCapLive = Number.isFinite(v) && v > 0 ? Math.floor(v) : BOND_LAYER_CAP;
  return prev;
}

/**
 * 一个**模式**的盟约层数上限，给客户端显示 / worker 实时上限用（服务端自己走 `GameData.bondLayerCap` +
 * `layerGainRoom`，见上面的 BOND_LAYER_CAP 注释）。与 `layerGainRoom` 同口径：
 *   - 模式自己配了正数就用它（炸惊 规则1 的两个 mode 记录都是 9999）；
 *   - 没配（undefined / null）= 官方 999（官方四档、湮灭、训练 —— 逐字节不变）；
 *   - 显式 0 = 无上限（Infinity）。
 * 客户端拿不到模式记录时传 null 即得官方 999：显示层不会因为缺配置而崩（public/js/ui/watchBonds.js capOf）。
 * 服务端与浏览器各有一份 `constants.js`（`shared/` 与 `public/shared/`），两边的这份 API 必须一致。
 * @param {{ bondLayerCap?: number }|null|undefined} mode config.modes[modeId] 记录
 * @returns {number}
 */
export function bondLayerCapOf(mode) {
  const v = mode && mode.bondLayerCap;
  if (v == null) return BOND_LAYER_CAP > 0 ? BOND_LAYER_CAP : Infinity;
  return v > 0 ? v : Infinity;
}

/**
 * The layers a gain of `n` actually adds to a bond holding `before` under BOND_LAYER_CAP: min(n, cap − before), never
 * negative (a count already at or over the cap gains 0 and is never lowered); 0 for a non-positive / non-finite `n`
 * except +Infinity (= "the room left").
 */
export function layerGainRoom(before, n) {
  if (!(n > 0)) return 0;
  const cap = bondLayerCapLive > 0 ? bondLayerCapLive : Infinity;
  const b = Number.isFinite(before) && before > 0 ? before : 0;
  return Math.max(0, Math.min(n, cap - b));
}

/**
 * Official boss-hit limit "限伤" (docs/research/11-limits-official.md §2): `AutoChessBattleConst.MAX_BATTLE_DAMAGE =
 * 300000`. In a boss battle outside training — our battle kinds 'boss' (Final Assault) and 'hidden' (Hidden Core) — a
 * single hit on a leader (`AutoChessBattleUtil.IsBossEnemy`: an enemyId of activity_table autoChessData.bossInfoDict
 * = data/bosses.json `enemyKey`; in the sim the tag-'boss' units: those leaders and their mirrored copies, never parts,
 * escorts or drones) whose `ceil(final damage)` ≥ this is CANCELLED: 0 damage, nothing credited to the shared pool
 * (`AutoChessStepModeManager._OnBossEnemyTakeDamage` → `modifier.Cancel()`). It is not a clamp: a hit of 299999 lands.
 * Checked in server/sim/attack/hit.js (resolveDamage: after the calculation and output stages and the target's damage-taken
 * multipliers, before the ordered injury effects — barriers, shields, dodges) and server/sim/attack.js (dealHPLose — not
 * the 胄 drone link's pool share, `noHitLimit`, DESIGN §25.13.4). Minions, normal rounds and 联防 are unaffected.
 * 0 / Infinity = off.
 */
export const BOSS_HIT_LIMIT = 300000;

// Snapshot unit flag bits (DESIGN §8.2)
export const UF = Object.freeze({
  BLOCKED: 1, STUNNED: 2, FROZEN: 4, STEALTH: 8, SKILL: 16, SHIELD: 32, INVULN: 64, COLD: 128, SLEEP: 256, FLYING: 512,
});

export const ANIM = Object.freeze({ IDLE: 0, MOVE: 1, ATTACK: 2, SKILL: 3, DIE: 4, STUN: 5, DEPLOY: 6 });

export const ERR = Object.freeze({
  BAD_MSG: 'BAD_MSG',             // malformed / unknown message
  SESSION_IN_USE: 'SESSION_IN_USE', // a local recovery candidate cannot replace the connected holder
  RATE: 'RATE',                   // rate limited
  NOT_IN_ROOM: 'NOT_IN_ROOM',
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_FULL: 'ROOM_FULL',
  SERVER_FULL: 'SERVER_FULL',     // the online cap (SP_MAX_ONLINE) has no seat for a new player
  ROOM_STARTED: 'ROOM_STARTED',
  // a fixed alliance key (--room-code): one room at a time can hold it
  ROOM_CODE_TAKEN: 'ROOM_CODE_TAKEN',
  NOT_HOST: 'NOT_HOST',
  NOT_READY: 'NOT_READY',
  WRONG_PHASE: 'WRONG_PHASE',
  NO_FUNDS: 'NO_FUNDS',
  HAND_FULL: 'HAND_FULL',
  BOARD_FULL: 'BOARD_FULL',
  BAD_TILE: 'BAD_TILE',
  BAD_TARGET: 'BAD_TARGET',
  SOLD_OUT: 'SOLD_OUT',
  MAX_LEVEL: 'MAX_LEVEL',
  NOT_YOUR_TURN: 'NOT_YOUR_TURN',
  ALREADY: 'ALREADY',
  TEMP_NOT_EMPTY: 'TEMP_NOT_EMPTY',
  ELIMINATED: 'ELIMINATED',
  SPECTATOR: 'SPECTATOR',         // a spectator seat only watches (MAX_SPECTATORS)
  // room.setPlugins (DESIGN §32): a plugin this server has not installed; one a room cannot switch on in this version
  // (not a cosmetic or content plugin it loads, not of the room's scope, or not allowed by the server owner's
  // plugins/config.json); a requirement missing or out of range, or a load-order cycle; two plugins in conflict; a set
  // over the art size limit
  PLUGIN_SCRIPT_CONFLICT: 'PLUGIN_SCRIPT_CONFLICT',
  PLUGIN_SCRIPT_OVERRIDE: 'PLUGIN_SCRIPT_OVERRIDE',
  PLUGIN_SCRIPT_CHECK: 'PLUGIN_SCRIPT_CHECK',
  PLUGIN_SCRIPTS_DISABLED: 'PLUGIN_SCRIPTS_DISABLED',
  PLUGIN_TRUST_PIN: 'PLUGIN_TRUST_PIN',
  PLUGIN_TRUST_PUBLIC: 'PLUGIN_TRUST_PUBLIC',
  PLUGIN_CONSENT: 'PLUGIN_CONSENT',
  PLUGIN_UNKNOWN: 'PLUGIN_UNKNOWN',
  PLUGIN_BLOCKED: 'PLUGIN_BLOCKED',
  PLUGIN_DEPENDENCY: 'PLUGIN_DEPENDENCY',
  PLUGIN_CONFLICT: 'PLUGIN_CONFLICT',
  PLUGIN_RULE_CONFLICT: 'PLUGIN_RULE_CONFLICT',
  PLUGIN_LIMIT: 'PLUGIN_LIMIT',
  // P1c (DESIGN §32.6): a gameplay plugin made for other game versions or another plugin API (refused unless the server
  // owner allows it: plugins/config.json allowIncompatible); the server already runs as many plugin content sets as its
  // limit allows (plugins/config.json limits.maxSets); room.ready / room.start before every player's page has loaded and
  // checked the room's content (room.contentReady)
  PLUGIN_INCOMPATIBLE: 'PLUGIN_INCOMPATIBLE',
  PLUGIN_BUSY: 'PLUGIN_BUSY',
  CONTENT_NOT_READY: 'CONTENT_NOT_READY',
  // match test mode (DESIGN §34.8 phase 2): the process switch is off, or this room was not created as a test room
  TEST_CONFIRM: 'TEST_CONFIRM',
  TEST_DISABLED: 'TEST_DISABLED',
  TEST_FORBIDDEN: 'TEST_FORBIDDEN',
  // official versions (DESIGN §35.23, M1): a version this server does not enable (room.create, room.proposeVersion); a
  // version that cannot serve the room (its roomModes, or the room's gameplay plugins — they play 第二期下半 only); a room
  // action refused while the room's version vote is open (room.start, room.setPlugins, room.setMode, room.proposeVersion)
  VERSION_UNKNOWN: 'VERSION_UNKNOWN',
  VERSION_UNSUPPORTED: 'VERSION_UNSUPPORTED',
  VERSION_VOTE: 'VERSION_VOTE',
  INTERNAL: 'INTERNAL',
});

export const ERR_TEXT = {
  SESSION_IN_USE: N_('此对局仍在其他窗口中，或当前浏览器无法安全恢复。请关闭原窗口后重试。'),
  BAD_MSG: N_('无效的请求'), RATE: N_('操作过于频繁'), NOT_IN_ROOM: N_('你不在房间中'), ROOM_NOT_FOUND: N_('未找到该同盟密钥对应的房间'),
  ROOM_FULL: N_('房间已满'), SERVER_FULL: N_('服务器已满'), ROOM_STARTED: N_('模拟已开始'), NOT_HOST: N_('只有房主可以操作'), NOT_READY: N_('仍有玩家未就绪'),
  ROOM_CODE_TAKEN: N_('固定同盟密钥已被另一个房间占用，请先关闭那个房间'),
  WRONG_PHASE: N_('当前阶段无法进行该操作'), NO_FUNDS: N_('资金不足'), HAND_FULL: N_('整备区已满'), BOARD_FULL: N_('已达到部署上限'),
  BAD_TILE: N_('无法部署在该位置'), BAD_TARGET: N_('无效的目标'), SOLD_OUT: N_('已售出'), MAX_LEVEL: N_('调度中心已达最高等级'),
  NOT_YOUR_TURN: N_('尚未轮到你'), ALREADY: N_('已完成该操作'), TEMP_NOT_EMPTY: N_('临时整备区不为空'), ELIMINATED: N_('你已被淘汰'),
  SPECTATOR: N_('观战中无法进行该操作'), INTERNAL: N_('服务器内部错误'),
  PLUGIN_UNKNOWN: N_('本服务器没有安装该插件'), PLUGIN_BLOCKED: N_('该插件不能在房间中启用'), PLUGIN_DEPENDENCY: N_('缺少该插件需要的其他插件'),
  PLUGIN_CONFLICT: N_('所选插件互相冲突'), PLUGIN_LIMIT: N_('所选插件的素材总量超出本服务器的上限'),
  PLUGIN_RULE_CONFLICT: N_('两个插件把同一个规则开关设成了不同的选项'),
  PLUGIN_INCOMPATIBLE: N_('该插件不适配本服务器的游戏版本'), PLUGIN_BUSY: N_('本服务器同时运行的插件组合已达上限，请稍后再试'),
  PLUGIN_CONSENT: N_('还有玩家未同意运行受信任插件'),
  PLUGIN_SCRIPTS_DISABLED: N_('服主没有启用脚本插件'),
  PLUGIN_TRUST_PIN: N_('插件的锁文件或文件内容与服主钉住的哈希不符'),
  PLUGIN_TRUST_PUBLIC: N_('公网监听默认禁止受信任插件'),
  PLUGIN_SCRIPT_CONFLICT: N_('两个插件注册了同一个效果'),
  PLUGIN_SCRIPT_OVERRIDE: N_('插件未声明要替换的官方技能'),
  PLUGIN_SCRIPT_CHECK: N_('脚本未通过兼容性检查'),
  CONTENT_NOT_READY: N_('仍有博士未载入房间的插件内容'),
  TEST_CONFIRM: N_('这是测试房间，不计入任何记录。确认加入？'),
  TEST_DISABLED: N_('测试模式未开启'),
  TEST_FORBIDDEN: N_('这不是测试房间'),
  VERSION_UNKNOWN: N_('本服务器没有启用该版本'),
  VERSION_UNSUPPORTED: N_('该版本不能用于当前房间，请检查模拟方式与插件支持的版本'),
  VERSION_VOTE: N_('切换版本投票进行中，请等投票结束'),
};

// ---- Emotes (交流, research 09 §4) -----------------------------------------------------------------------------
// The 36 official in-match emotes: display_meta_table emoticonData, scene AUTOCHESS_BATTLE, 6 themes × 6, one wheel
// page per theme in activity_table autoChessData.enabledEmoticonThemeIdList order, emotes by sortId. `g.emote { id }`
// / `m.emote { playerId, id }` carry the official emoji id. Generated reference: data/emotes.json
// (tools/build-emotes.mjs); test/ui/emotes.test.js keeps this table identical to it.
// Official emotes have no text (desc is null): `label` is ours and only ever an aria-label, never displayed.
// Art: extracted from a local client (tools/local-extract) to /assets/local/emoticon/<dir>/<picId>.png and listed in
// data/local-assets.json group `emoticon/<dir>`; also downloaded from the public mirror by tools/fetch-assets.mjs
// (tools/assets/plan.mjs UI_EXTRAS → data/assets.json ui['emoticon/<dir>/<picId>'], GitHub issue #42). The UI takes the
// local picture first, then the mirror copy, and shows a neutral glyph when neither is there. The picId is not
// derived from the id (autochess_battle_fooldoctor_03…06 → pic_fooldoctor_04/05/06/08_battle).
const emo = (id, sortId, picId, label) => Object.freeze({ id, sortId, picId, label });
export const EMOTE_THEMES = Object.freeze([
  { themeId: 'emoticon_autochess_basic', dir: 'basic', sortId: 100000, isBasic: true, name: N_('表情套组：卫戍协议'), emotes: [
    emo('autochess_battle_happy', 1001, 'pic_happy_battle', N_('开心')),
    emo('autochess_battle_scared', 1002, 'pic_scared_battle', N_('害怕')),
    emo('autochess_battle_sorry', 1003, 'pic_sorry_battle', N_('对不起')),
    emo('autochess_battle_thanks', 1004, 'pic_thanks_battle', N_('谢谢')),
    emo('autochess_battle_thinking', 1005, 'pic_thinking_battle', N_('思考')),
    emo('autochess_battle_nice_cooperate', 1006, 'pic_cooperate_battle', N_('合作愉快')),
  ] },
  { themeId: 'emoticon_originium_slug', dir: 'slug', sortId: 1001, isBasic: false, name: N_('表情套组：虫动'), emotes: [
    emo('slug_autochess_battle_nice_work', 2001, 'pic_nice_work_battle', N_('合作愉快！')),
    emo('slug_autochess_battle_thanks', 2002, 'pic_thanks_battle', N_('谢谢！')),
    emo('slug_autochess_battle_sorry', 2003, 'pic_sorry_battle', N_('对不起！')),
    emo('slug_autochess_battle_bye', 2004, 'pic_bye_battle', N_('再见！')),
    emo('slug_autochess_battle_distrust', 2005, 'pic_distrust_battle', '？？？'),
    emo('slug_autochess_battle_very_soon', 2006, 'pic_very_soon_battle', N_('很快就好！')),
  ] },
  { themeId: 'emoticon_autochess_basic_2', dir: 'basic_2', sortId: 100001, isBasic: true, name: N_('表情套组：卫戍协议'), emotes: [
    emo('autochess_battle_noproblem', 1007, 'pic_noproblem_battle', N_('没问题！')),
    emo('autochess_battle_respect', 1008, 'pic_respect_battle', N_('敬礼！')),
    emo('autochess_battle_call', 1009, 'pic_call_battle', N_('欢呼！')),
    emo('autochess_battle_playingcool', 1010, 'pic_playingcool_battle', N_('酷！')),
    emo('autochess_battle_sad', 1011, 'pic_sad_battle', N_('伤心')),
    emo('autochess_battle_dying', 1012, 'pic_dying_battle', N_('快死了')),
  ] },
  { themeId: 'emoticon_foolsday_doctor', dir: 'fooldoctor', sortId: 1002, isBasic: false, name: N_('表情套组：博士士'), emotes: [
    emo('autochess_battle_fooldoctor_01', 1020, 'pic_fooldoctor_01_battle', N_('博士士 1')),
    emo('autochess_battle_fooldoctor_02', 1021, 'pic_fooldoctor_02_battle', N_('博士士 2')),
    emo('autochess_battle_fooldoctor_03', 1022, 'pic_fooldoctor_04_battle', N_('博士士 3')),
    emo('autochess_battle_fooldoctor_04', 1023, 'pic_fooldoctor_05_battle', N_('博士士 4')),
    emo('autochess_battle_fooldoctor_05', 1024, 'pic_fooldoctor_06_battle', N_('博士士 5')),
    emo('autochess_battle_fooldoctor_06', 1025, 'pic_fooldoctor_08_battle', N_('博士士 6')),
  ] },
  { themeId: 'emoticon_foolsday_amiya', dir: 'foolamiya', sortId: 1003, isBasic: false, name: N_('表情套组：米米子'), emotes: [
    emo('autochess_battle_foolamiya_01', 1040, 'pic_foolamiya_01_battle', N_('米米子 1')),
    emo('autochess_battle_foolamiya_02', 1041, 'pic_foolamiya_02_battle', N_('米米子 2')),
    emo('autochess_battle_foolamiya_03', 1042, 'pic_foolamiya_03_battle', N_('米米子 3')),
    emo('autochess_battle_foolamiya_04', 1043, 'pic_foolamiya_04_battle', N_('米米子 4')),
    emo('autochess_battle_foolamiya_05', 1044, 'pic_foolamiya_05_battle', N_('米米子 5')),
    emo('autochess_battle_foolamiya_06', 1045, 'pic_foolamiya_06_battle', N_('米米子 6')),
  ] },
  { themeId: 'emoticon_foolsday_wisdel', dir: 'foolwisdel', sortId: 1004, isBasic: false, name: N_('表情套组：维维美'), emotes: [
    emo('autochess_battle_foolwisdel_01', 1060, 'pic_foolwisdel_01_battle', N_('维维美 1')),
    emo('autochess_battle_foolwisdel_02', 1061, 'pic_foolwisdel_02_battle', N_('维维美 2')),
    emo('autochess_battle_foolwisdel_03', 1062, 'pic_foolwisdel_03_battle', N_('维维美 3')),
    emo('autochess_battle_foolwisdel_04', 1063, 'pic_foolwisdel_04_battle', N_('维维美 4')),
    emo('autochess_battle_foolwisdel_05', 1064, 'pic_foolwisdel_05_battle', N_('维维美 5')),
    emo('autochess_battle_foolwisdel_06', 1065, 'pic_foolwisdel_06_battle', N_('维维美 6')),
  ] },
].map((t) => Object.freeze({ ...t, emotes: Object.freeze(t.emotes) })));
/** Every emote with its theme: `{ id, sortId, picId, label, themeId, dir }`, in wheel order. */
export const EMOTE_CATALOG = Object.freeze(EMOTE_THEMES.flatMap((t) => t.emotes.map((e) => Object.freeze({ ...e, themeId: t.themeId, dir: t.dir }))));
/** The 36 official emote ids (protocol whitelist: `EMOTES.includes(id)`). */
export const EMOTES = Object.freeze(EMOTE_CATALOG.map((e) => e.id));
const EMOTE_INDEX = new Map(EMOTE_CATALOG.map((e) => [e.id, e]));
/** Catalog record of an emote id, or null (safe for any input, including '__proto__'). */
export const emoteInfo = (id) => (typeof id === 'string' && EMOTE_INDEX.get(id)) || null;
// id-keyed maps without a prototype: a wire id like '__proto__' / 'toString' looks up undefined, never an Object method
const emoteMap = (pick) => Object.freeze(Object.assign(Object.create(null), Object.fromEntries(EMOTE_CATALOG.map((e) => [e.id, pick(e)]))));
/** Emote id → theme id. */
export const EMOTE_THEME = emoteMap((e) => e.themeId);
/** Emote id → our aria-label (never displayed). */
export const EMOTE_LABEL = emoteMap((e) => e.label);
/** data/local-assets.json group of an emote's art (`emoticon/<dir>`), or null. */
export const emoteArtGroup = (id) => { const e = emoteInfo(id); return e ? `emoticon/${e.dir}` : null; };
/** Canonical URL of an emote's extracted art (`/assets/local/emoticon/<dir>/<picId>.png`), or null for unknown ids. */
export const emoteArtPath = (id) => { const e = emoteInfo(id); return e ? `/assets/local/emoticon/${e.dir}/${e.picId}.png` : null; };
export const EMOTE_COOLDOWN_MS = 1000; // activity_table autoChessData.constData.chatCD (s)
export const EMOTE_BUBBLE_MS = 3000;   // constData.chatTime (s): how long a bubble stays up
