// ui/regulation.js — 规程 (act3autochess, `family: 'regulation'`) on the page: which room mode plays which official mode,
// and the 选择自编 (CUSTOM_CHECK) step's own model. Pure logic, no hooks and no DOM — the screens (lobby, room, game) and
// the tests all go through this one file.
//
// The server already carries the whole 规程 branch (merged from upstream v0.4.2): a room of a laddered version keeps its
// own official mode id (`room.create { modeId }`, `room.setMode { modeId }`; server/lobby.js ladderMode / setMode), and
// a match whose data has `diyBringLimits` + the CUSTOM_CHECK enter step opens 选择自编 before 协议启动
// (server/match/match/phases.js enterCustomCheck, shared/diyBring.js). This module only reads what those publish — it
// never invents a mode, a cap or a ban.
//
// **Our own interface language, not upstream's**: every view built on this reads the existing 选择模拟协议 / 选择同盟方式
// cards, pills and panels (public/css/screens/lobby.css, public/css/components.css). Upstream 0.4.x's 规程 lobby prefab,
// theme pack and canvas shop are not part of this build.

import { DIY_LIMITS } from '../../../shared/protocol.js';
import { DIFFICULTIES } from '../../../shared/constants.js';
import { diyBringCap, diyBringLimitsOf } from '../../../shared/diyBring.js';
import { versionById } from '../versions.js';
import { N_, t } from '../../../shared/i18n.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Whether a registry id is a 规程 version (act3autochess and its sub-versions). @param {unknown} id */
export const isRegulationVersion = (id) => versionById(id)?.family === 'regulation';

/**
 * The official modes a 规程 version's room mode plays, in the order the data lists them (config.modes sortId order) —
 * the same list the server's `versions.modesOf` returns, read off the loaded config so the page needs no new wire field.
 * On 规程's solo ladder these are 规程等级 1–20 and 极速模拟, more modes than one per difficulty (`laddered`).
 * @param {any} config the shown data's config.json (getConfig())
 * @param {'solo'|'coop'} roomMode
 * @returns {Array<{ id: string, type: string, difficulty: string, name: string, code: string, sortId: number, lastRound: number|null, desc: string, effects: string[] }>}
 */
export function regulationModes(config, roomMode) {
  const modes = isObj(config?.modes) ? config.modes : null;
  if (!modes) return [];
  const type = roomMode === 'solo' ? 'SINGLE' : 'MULTI';
  const out = [];
  for (const [id, m] of Object.entries(modes)) {
    if (!isObj(m) || m.type !== type) continue;
    out.push({
      id,
      type,
      difficulty: typeof m.difficulty === 'string' ? m.difficulty : '',
      name: typeof m.name === 'string' ? m.name : id,
      code: typeof m.code === 'string' ? m.code : '',
      sortId: Number.isFinite(m.sortId) ? m.sortId : 0,
      lastRound: Number.isFinite(m.lastRound) ? m.lastRound : null,
      desc: typeof m.desc === 'string' ? m.desc : '',
      effects: Array.isArray(m.effectDescList) ? m.effectDescList.map((e) => String(e).replace(/^[·•・･\s]+/, '')).filter(Boolean) : [],
    });
  }
  return out.sort((a, b) => a.sortId - b.sortId || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Whether a version's room mode plays more modes than one per difficulty (规程's solo ladder), so a room keeps its own
 * official mode id instead of the difficulty naming it — the server's `versions.laddered`.
 * @param {any} config @param {'solo'|'coop'} roomMode
 */
export function isLaddered(config, roomMode) {
  return regulationModes(config, roomMode).length > 1;
}

/** The mode of `id` in that list, or null. @param {ReturnType<typeof regulationModes>} modes @param {unknown} id */
export const regulationModeById = (modes, id) => (Array.isArray(modes) ? modes.find((m) => m.id === id) || null : null);

/**
 * The mode id a create sends for a laddered room: `asked` when the version offers it, else the first mode of the
 * difficulty (sortId order: 标准 → 规程等级1 …), else the mode of the nearest official difficulty below it, else the
 * first mode.
 *
 * The middle step matters: a difficulty that no mode of this room mode carries (the lobby's virtual 超限 `INFINITE`,
 * an empty / unknown value) must NOT land on `list[0]` — on 规程's solo ladder that is 极速模拟 (sortId 10, the data's
 * own order), which would silently create a 9-round speed run instead of the level the remembered difficulty stands
 * for. The fallback is the page's ordinary difficulty rule (versions.js fallbackDifficulty): the highest offered one
 * below it, else the lowest offered — so 标准 lands on 规程等级1, as a covenant room lands on 标准模拟.
 * @param {ReturnType<typeof regulationModes>} modes @param {string} difficulty @param {string|null} [asked]
 * @returns {string|null}
 */
export function ladderModeId(modes, difficulty, asked = null) {
  const list = Array.isArray(modes) ? modes : [];
  const askedId = list.find((m) => m.id === asked)?.id;
  if (askedId) return askedId;
  const exact = list.find((m) => m.difficulty === difficulty)?.id;
  if (exact) return exact;
  // the difficulties this room mode really has, in the official order (DIFFICULTIES); the nearest below, else the lowest
  const offered = DIFFICULTIES.filter((d) => list.some((m) => m.difficulty === d));
  if (offered.length) {
    const at = DIFFICULTIES.indexOf(difficulty);
    const below = at < 0 ? [] : offered.filter((d) => DIFFICULTIES.indexOf(d) < at);
    const pick = below.length ? below[below.length - 1] : offered[0];
    const row = list.find((m) => m.difficulty === pick);
    if (row) return row.id;
  }
  return list[0]?.id ?? null;
}

/** A mode's name in the interface language (data text through t()), never empty. */
export const regulationModeName = (mode) => (mode ? t(mode.name || '') || mode.id : '');

// ---- 选择自编 (CUSTOM_CHECK) ----------------------------------------------------------------------------------------

/**
 * The 选择自编 step of the match on screen, or null when this match has none (every 盟约 version, and a 规程 data set
 * without both gates). Both gates are the server's (shared/diyBring.js diyBringLimitsOf): `timers.enterSteps` names
 * CUSTOM_CHECK and `diyBringLimits` maps a shop tier to a cap.
 * @param {any} pub m.public @param {any} priv m.private @param {any} config data/config.json
 * @returns {{ limits: Record<number, number>, picks: Record<string, string[]|null>, untimed: boolean, confirmed: boolean } | null}
 */
export function diyCheckOf(pub, priv, config) {
  const limits = diyBringLimitsOf(config);
  if (!limits || pub?.phase !== 'CUSTOM_CHECK') return null;
  const raw = isObj(pub.diyCheck) ? pub.diyCheck : {};
  const picks = {};
  for (const [playerId, slots] of Object.entries(isObj(raw.picks) ? raw.picks : {})) {
    picks[playerId] = Array.isArray(slots) ? slots.filter((s) => typeof s === 'string') : null;
  }
  return {
    limits: isObj(raw.limits) ? raw.limits : limits,
    picks,
    untimed: raw.untimed === true,
    confirmed: Array.isArray(priv?.diyBring),
  };
}

/** The tiers of a 选择自编 step, ascending (规程: 5 and 6 — the roster's six slots at Ⅴ and six at Ⅵ). */
export const diyTiers = (limits) => Object.keys(isObj(limits) ? limits : {}).map(Number).filter((n) => Number.isInteger(n)).sort((a, b) => a - b);

/**
 * The player's own 选择自编 roster as the step draws it: one row per slotted slot, grouped by tier, each with the
 * operator it holds, whether this match bans it (every bond of the operator is switched off — the server's
 * `_diyBannedSlots`, published as m.private.diyBanned) and whether it is picked.
 *
 * `m.private.diy` is `{ [slotBaseId]: { charId, skillIndex, uniEquipId } }` — the seat's picks at the match start — and
 * `m.private.diyBanned` the slot ids this match greys out. A slot the data does not name is skipped; nothing is invented.
 * @param {any} priv m.private @param {any} data `{ chess, backups }` (data.get('chess') / data.get('backups'))
 * @param {{ picked?: Iterable<string>, limits?: Record<number, number>|null }} [o]
 * @returns {Array<{ slotId: string, tier: number|null, charId: string, name: string, banned: boolean, picked: boolean, cap: number|null, record: any }>}
 */
export function diyBringRows(priv, data, { picked = [], limits = null } = {}) {
  const picks = isObj(priv?.diy) ? priv.diy : {};
  const banned = new Set(Array.isArray(priv?.diyBanned) ? priv.diyBanned.filter((id) => typeof id === 'string') : []);
  const chosen = new Set([...picked].filter((id) => typeof id === 'string'));
  const rows = [];
  for (const [slotId, pick] of Object.entries(picks)) {
    if (!isObj(pick) || typeof pick.charId !== 'string') continue;
    const chess = isObj(data?.chess) ? data.chess[slotId] : null;
    const tier = Number.isInteger(chess?.tier) ? chess.tier : null;
    rows.push({
      slotId,
      tier,
      charId: pick.charId,
      name: typeof chess?.name === 'string' && chess.name ? chess.name : pick.charId,
      banned: banned.has(slotId),
      picked: chosen.has(slotId),
      cap: diyBringCap(limits, tier),
      record: chess || null,
    });
  }
  return rows;
}

/**
 * Toggle one slot in a 选择自编 selection, keeping it legal: a banned slot can never enter, and a tier never goes over
 * its cap (the server refuses the whole list otherwise — shared/diyBring.js checkDiyBring). Toggling the last slot of a
 * full tier swaps it, so a tap always does what the player sees.
 * @param {string[]} current @param {string} slotId @param {{ banned?: Iterable<string>, tierOf: (id: string) => number|null, limits: Record<number, number> }} ctx
 * @returns {string[]} a new list (the input is not changed)
 */
export function toggleDiyBring(current, slotId, { banned = [], tierOf, limits }) {
  const list = (Array.isArray(current) ? current : []).filter((id) => typeof id === 'string');
  if (list.includes(slotId)) return list.filter((id) => id !== slotId);
  if (new Set(banned).has(slotId)) return list;
  const tier = tierOf(slotId);
  const cap = diyBringCap(limits, tier);
  if (cap == null) return list;
  if (cap <= 0) return list;
  const sameTier = list.filter((id) => tierOf(id) === tier);
  if (sameTier.length < cap) return [...list, slotId];
  // full: the oldest pick of that tier makes room (a FIFO swap — the server has no order of its own)
  const drop = sameTier[0];
  return [...list.filter((id) => id !== drop), slotId];
}

/** The whole 选择自编 selection, as g.diyBring carries it (at most DIY_LIMITS.slots ids; an empty list is 禁用自选). */
export const diyBringWire = (slots) => (Array.isArray(slots) ? slots.filter((id) => typeof id === 'string').slice(0, DIY_LIMITS.slots) : []);

// ---- 核心盟约二选一 (solo 规程's INFO_CHECK, g.bondGroup) -------------------------------------------------------

/**
 * The two core groups solo 规程 offers at 确认本局信息, or null when this match has none (every 盟约 version, and a
 * 规程 room that is not solo). `m.public.bondChoice` is `{ groups: [string[], string[]], picked: 0|1|null }` — the bond
 * ids of each group and the active one (the server preselects group 0 when the briefing opens and keeps the choice
 * switchable until 准备就绪; server/match/match/phases.js preselectBondGroup / pickBondGroup).
 *
 * `picked === null` means nothing is settled yet; the page then shows both groups open with neither lit, which is what
 * the server means. The `revision` is the one g.bondGroup must carry (m.public.setupRevision).
 * @param {any} pub m.public
 * @returns {{ groups: Array<{ idx: number, bondIds: string[] }>, picked: number|null, revision: number, locked: boolean } | null}
 */
export function bondChoiceOf(pub) {
  const raw = pub?.bondChoice;
  if (!isObj(raw) || !Array.isArray(raw.groups) || raw.groups.length !== 2) return null;
  const groups = raw.groups.map((g, idx) => ({ idx, bondIds: (Array.isArray(g) ? g : []).filter((id) => typeof id === 'string') }));
  if (!groups[0].bondIds.length && !groups[1].bondIds.length) return null;
  const picked = Number.isInteger(raw.picked) && raw.picked >= 0 && raw.picked <= 1 ? raw.picked : null;
  return {
    groups,
    picked,
    revision: Number.isInteger(pub?.setupRevision) ? pub.setupRevision : 0,
    // a confirmed briefing keeps its group (the server refuses a switch: pickBondGroup → WRONG_PHASE)
    locked: pub?.phase !== 'INFO_CHECK',
  };
}

/** The bond ids of each group, with the records the page knows (`gd.list('bonds')`), for the discs. */
export function bondChoiceRows(choice, bonds) {
  const byId = new Map((Array.isArray(bonds) ? bonds : []).filter((b) => b && typeof b.bondId === 'string').map((b) => [b.bondId, b]));
  return (choice?.groups || []).map((g) => ({
    idx: g.idx,
    bonds: g.bondIds.map((id) => byId.get(id) || { bondId: id, name: id, thresholds: [] }),
  }));
}

// ---- texts (N_ so tools/i18n.mjs sees them) --------------------------------------------------------------------------

export const REGULATION_LABELS = Object.freeze({
  family: N_('规程'),
  ladder: N_('规程等级'),
  fast: N_('极速模拟'),
  modeLabel: N_('规程模式'),
  bring: N_('选择自编'),
  bringHint: N_('每个等阶最多带入 {n} 名自编干员；不选即禁用自选。'),
  bringBanned: N_('核心盟约禁用'),
  // an empty roster cannot be fixed here (CUSTOM_CHECK has no way back to 干员调配): say what confirming it does.
  bringNone: N_('自选编队为空，确认后将禁用自选'),
  bringConfirm: N_('确认带入'),
  bringConfirmed: N_('已确认'),
  bringCount: N_('已选 {n}/{cap}'),
  bondGroup: N_('核心盟约二选一'),
  bondGroupHint: N_('选择一组核心盟约，另一组本局不启用；确认本局信息前可以改。'),
  bondGroupPicked: N_('已启用'),
  bondGroupOpen: N_('未启用'),
});
