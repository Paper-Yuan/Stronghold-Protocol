// shared/duel-constants.js — 决斗模拟 (DUEL) 自己的常量。
//
// Why this file exists: shared/constants.js is the one file every mod overwrites (盟约模拟 / 测试模拟 / 湮灭模拟 /
// 炸惊模拟 / 决斗模拟 都改它)。重装任何一个 mod 都会把它换掉，而决斗模拟的 lobby / 协议 / 客户端都 import 这几个导出 ——
// 少一个导出，服务器直接起不来。照 shared/zhajing-constants.js 的做法，把决斗的常量放在这个独立模块里。
//
// 决斗模拟不是 shared/constants.js 的 `DIFFICULTIES` 里的一员（那一份是官方四档，界面用它在房间页画 4 张难度卡；
// 往里加会多出第五张）。它靠 `difficulty: 'DUEL'` 与两条 modeId 区分，所以常量放在这里，由协议校验显式认这一支。
//
// 它是本仓的**第 4 个玩法集**（湮灭模拟 / 炸惊模拟 / 超限模拟 之后）：不进 DIFFICULTIES、不进 roomModes、不新增
// VERSIONS 条目 —— 与官方四档 / 五版本 / 其余三个玩法集零交集。数据侧是 data/duelx/ 的合并池（server/duelx/index.js），
// 由 `dataForRoom(room, data)` 在建对局时注入；官方 8 个数据集逐字节不变。
// M1 起合并池的 data/duelx/config.json 里**有**两条 mode 行（mode_single_duel / mode_multi_duel，源自官方的
// mode_single_normal / mode_multi_normal，生成于 server/duelx/merge.js 的 duelModeRecords）；它们只活在池子里 ——
// 官方 data/config.json 仍然没有这两个键，所以「按官方版本目录找这一局是哪版」的地方（server/lobby.js playSetIn）
// 永远查不到它们，本模式因此恒锁 DEFAULT_VERSION（见 lobby.js 那条注释）。
//
// `shared/duelxMode.js` 的 isDuelRoom / DUELX_ROOM_MODE 是房间判据（服务端与客户端同一份），它从这里取 constant：
// 本文件是值的唯一来源，duelxMode.js 只重新导出，避免两份字面量漂移。
//
// 显示名（难度名/颜色）走 shared/constants.js 的 DIFFICULTY_NAMES / DIFFICULTY_COLORS（房间页与结算页按 difficulty 取），
// 那两处各有一项 DUEL —— 那边是界面文案表，不是难度枚举。

/**
 * 决斗模拟的 17 个构筑字段（`bondId`），按声明顺序 —— **唯一来源**。
 *
 * `server/duelx/fields.js` 直接 re-export 它（FIELD_TABLE），`shared/protocol.js` 的 room.setDeck 用它算字段数上限，
 * 客户端 `public/js/ui/duelx/deckModel.js` 读 `public/shared/` 的副本 —— 三处不再各抄一份字面量。
 *
 * 业主 2026-12-12 的自由构筑口径（handoff/duel-fusion/rules.md「统一裁定」：「大盟约数量不限，无逐字段税」）：
 * 一副卡组能声明的字段没有 2 个的天花板，上限就是这张表的长度。
 */
export const DUEL_FIELD_IDS = Object.freeze([
  'skillfulShip', 'preciShip', 'yanShip', 'steadShip', 'victoriaShip', 'arcaneShip', 'swiftShip',
  'sargonShip', 'siracusaShip', 'raidShip', 'kjeragShip', 'kazimierzShip', 'lateranoShip', 'egirShip',
  'iberiaShip', 'ursusShip', 'lethaniaShip',
]);

/** 一顶卡组最多声明的字段数（= DUEL_FIELD_IDS.length，即「大盟约数量不限」的实现上限）。 */
export const DUEL_MAX_DECK_FIELDS = DUEL_FIELD_IDS.length;

/**
 * 11 个国家大盟约（DUEL_FIELD_IDS 的子集，按同一顺序）：它们的干员吃核心阶限（L4 的 3/3/3/2/2/1），它们的魔陷
 * 各有 1 张场地与 1 张永续。字段表与核心表的唯一来源同样在这里，服务端与浏览器镜像都读它。
 */
export const DUEL_CORE_FIELD_IDS = Object.freeze([
  'yanShip', 'victoriaShip', 'sargonShip', 'siracusaShip', 'kjeragShip', 'kazimierzShip',
  'lateranoShip', 'egirShip', 'iberiaShip', 'ursusShip', 'lethaniaShip',
]);

/** `mode_{single,multi}_duel` 的 difficulty 值；它不是官方四档之一（见上）。 */
export const DUEL_DIFFICULTY = 'DUEL';

/** 决斗模拟的两条 modeId（`modeIdFor(roomMode, 'DUEL')` 的答案；两行 config.modes 在合并池里，见上）。 */
export const DUEL_MODE_IDS = Object.freeze(['mode_single_duel', 'mode_multi_duel']);

/**
 * Whether a modeId belongs to 决斗模拟.
 * @param {unknown} modeId e.g. 'mode_multi_duel'
 * @returns {boolean}
 */
export function isDuelMode(modeId) {
  return typeof modeId === 'string' && DUEL_MODE_IDS.includes(modeId);
}

/**
 * Whether a room record's `difficulty` is 决斗模拟's. Use this on a room / `GameData.difficulty`; use isDuelMode on a
 * modeId.
 * @param {unknown} difficulty e.g. 'DUEL'
 * @returns {boolean}
 */
export function isDuelDifficulty(difficulty) {
  return difficulty === DUEL_DIFFICULTY;
}

// Strategies that depend on covenant layers, activation or a covenant item without naming one fixed field.
// Keep this independent of the user's display language.
const COVENANT_BANDS = new Set([
  'band_bldsk', 'band_amiya', 'band_orchid', 'band_yu', 'band_malkie',
  'band_damaztic', 'band_pith', 'band_jesica', 'band_fang',
]);

export function duelBandAllowed(band) {
  return !!band && !band.bondIds?.length && !COVENANT_BANDS.has(band.bandId);
}
