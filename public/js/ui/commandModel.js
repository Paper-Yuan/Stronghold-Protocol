// ui/commandModel.js — 规程 指令链 (g.command / g.commandChoice) on the page. Pure logic, no hooks and no DOM — the
// panel (ui/commandPanel.js) and the tests all go through this one file.
//
// The server owns every rule (server/match/bandCommands.js commandView / commandTargets / commandDraftView): what a
// command is, whether it can be used now, which targets are legal, what a skill-change draft offers. This module only
// READS those published views and turns them into what a panel draws — it never decides a cost, a cooldown, a use count
// or a legal target, and never sends a message the server would refuse.
//
// Both keys live on m.private and exist only in a 规程 match (`...(this.command ? { command, commandDraft } : {})`,
// server/match/player/views.js): every 盟约 match has neither, so every function here returns null / [] for them and the
// panel draws nothing.

import { N_ } from '../../../shared/i18n.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Whether `target` is one of the server's legal targets for this command (commandTargets' exact shapes). */
export function isCommandTarget(target, targets) {
  if (!isObj(target) || !Array.isArray(targets)) return false;
  const keys = Object.keys(target);
  return targets.some((t) => isObj(t) && Object.keys(t).length === keys.length && Object.entries(t).every(([k, v]) => target[k] === v));
}

/**
 * The command of the match on screen, or null when this match has none (every 盟约 version).
 * @param {any} priv m.private
 * @returns {any|null} the server's commandView, unchanged
 */
export function commandOf(priv) {
  const c = priv?.command;
  return isObj(c) && typeof c.effectId === 'string' ? c : null;
}

/**
 * What the command's entry shows and whether it may be sent. `state` is the server's `reason` (null = usable); the
 * panel never re-derives it — `usable` is the server's own flag.
 *
 * `usesLeft` is null for a COOLDOWN command (the count lives in `cooldown` there) — the panel then shows the cooldown
 * instead of a count, never a fake 0.
 * @param {any} priv m.private
 * @returns {{ effectId: string, bandId: string|null, iconId: string|null, type: string, state: string|null, usable: boolean,
 *   cost: number, usesLeft: number|null, cooldown: number, needsTarget: boolean, targetCount: number, targetType: string|null,
 *   desc: string, targetTip: string|null } | null}
 */
export function commandEntry(priv) {
  const c = commandOf(priv);
  if (!c) return null;
  const targets = Array.isArray(c.targets) ? c.targets : [];
  return {
    effectId: c.effectId,
    bandId: typeof c.bandId === 'string' ? c.bandId : null,
    iconId: typeof c.iconId === 'string' ? c.iconId : null,
    type: typeof c.type === 'string' ? c.type : 'NONE',
    state: typeof c.reason === 'string' ? c.reason : null,
    usable: c.usable === true,
    cost: Number.isFinite(c.currentCost) ? c.currentCost : 0,
    usesLeft: Number.isInteger(c.usesLeft) ? c.usesLeft : null,
    cooldown: Number.isInteger(c.cooldown) ? c.cooldown : 0,
    // NO_TARGET sends `{}`; every other ACTIVE type must pick one of the server's targets
    needsTarget: c.type === 'ACTIVE' && c.targetType !== 'NO_TARGET',
    targetCount: targets.length,
    targetType: typeof c.targetType === 'string' ? c.targetType : null,
    desc: typeof c.desc === 'string' ? c.desc : '',
    targetTip: typeof c.targetTip === 'string' ? c.targetTip : null,
  };
}

/**
 * The message a tap on the entry sends, or null when it must not send one yet:
 *  - not usable (the server's `reason` says why) → null;
 *  - an ACTIVE command that needs a target and has none legal → null (nothing to aim at);
 *  - NO_TARGET → `{ effectId, target: {} }`, exactly what `g.command` validates.
 * A target is passed through only when the server listed it (isCommandTarget) — the page never invents one.
 * @param {any} priv m.private @param {any} [target] `{ uid }` | `{ slot }` | `{ row, col }`
 * @returns {{ effectId: string, target: object } | null}
 */
export function commandMessage(priv, target = undefined) {
  const c = commandOf(priv);
  if (!c || c.usable !== true) return null;
  const targets = Array.isArray(c.targets) ? c.targets : [];
  if (target === undefined) {
    // no aim given: only a command that needs none may fire
    if (c.type !== 'ACTIVE' || c.targetType !== 'NO_TARGET' || !targets.some((t) => isObj(t) && Object.keys(t).length === 0)) return null;
    return { effectId: c.effectId, target: {} };
  }
  return isCommandTarget(target, targets) ? { effectId: c.effectId, target } : null;
}

/**
 * The kind of target a command asks for, from the server's own `targetType` — what the picker highlights and accepts.
 * `null` when the command needs no target (NO_TARGET / a PASSIVE or NONE row).
 * @param {any} priv m.private
 * @returns {'piece'|'slot'|'tile'|null}
 */
export function commandAimKind(priv) {
  const c = commandOf(priv);
  if (!c || c.type !== 'ACTIVE') return null;
  if (c.targetType === 'COMMON_CHESS') return 'piece';
  if (c.targetType === 'SHOP_SLOT') return 'slot';
  if (c.targetType === 'MAP_TILE') return 'tile';
  return null;
}

/**
 * The legal targets of the command's own kind, as the picker lists them: the server's whitelist, nothing else.
 * A target of another shape (the server never mixes them) is left out, so a picker only ever offers what it can aim at.
 * @param {any} priv m.private
 * @returns {Array<{ uid: number }> | Array<{ slot: number }> | Array<{ row: number, col: number }>}
 */
export function commandAimTargets(priv) {
  const c = commandOf(priv);
  const kind = commandAimKind(priv);
  if (!c || !kind) return [];
  const targets = Array.isArray(c.targets) ? c.targets : [];
  return targets.filter((t) => isObj(t) && Object.keys(t).length && (
    kind === 'piece' ? Number.isInteger(t.uid)
      : kind === 'slot' ? Number.isInteger(t.slot)
        : Number.isInteger(t.row) && Number.isInteger(t.col)));
}

/**
 * Whether the picker may be armed at all: the command is usable, asks for a target, and the server listed at least one.
 * @param {any} priv m.private
 */
export function commandAimOpen(priv) {
  const c = commandOf(priv);
  return !!c && c.usable === true && commandAimKind(priv) !== null && commandAimTargets(priv).length > 0;
}

/**
 * The target a pick of the picker's own kind resolves to, or null when it is not in the server's whitelist.
 * `pick` is what the existing channel reports: a piece tap `{ uid }`, a shop slot tap `{ slot }`, a tile tap `{ row, col }`.
 * A pick of the wrong kind never resolves, so a stray tap cannot become a message.
 * @param {any} priv m.private @param {any} pick
 * @returns {{ uid: number } | { slot: number } | { row: number, col: number } | null}
 */
export function commandAimResolve(priv, pick) {
  if (!commandAimOpen(priv) || !isObj(pick)) return null;
  const kind = commandAimKind(priv);
  const wanted = kind === 'piece' ? { uid: pick.uid } : kind === 'slot' ? { slot: pick.slot } : { row: pick.row, col: pick.col };
  if (Object.values(wanted).some((v) => !Number.isInteger(v))) return null;
  return commandAimTargets(priv).some((t) => Object.keys(wanted).every((k) => t[k] === wanted[k])) ? wanted : null;
}

/**
 * The message a confirmed aim sends, or null when the pick is not legal (the server would answer BAD_TARGET; the page
 * does not even send). `commandAimResolve` already filtered the pick, so this is the single place the wire shape is built.
 * @param {any} priv m.private @param {any} pick
 * @returns {{ effectId: string, target: object } | null}
 */
export function commandAimMessage(priv, pick) {
  const target = commandAimResolve(priv, pick);
  return target ? commandMessage(priv, target) : null;
}

/**
 * The open skill-change draft (投机骰子 three cards / 追随者们 two cards), or null. `id` is what g.commandChoice carries
 * as `choiceId` — the draft's own id (`command.<uid>`), NOT its `skill_change_1` / `skill_change_2` kind.
 * @param {any} priv m.private
 * @returns {{ id: string, kind: string, cards: Array<{ effectId: string, desc: string, cost: number }> } | null}
 */
export function commandDraftOf(priv) {
  const d = priv?.commandDraft;
  if (!isObj(d) || typeof d.id !== 'string' || !Array.isArray(d.cards) || !d.cards.length) return null;
  return {
    id: d.id,
    kind: typeof d.choiceId === 'string' ? d.choiceId : '',
    cards: d.cards.filter(isObj).map((c) => ({
      effectId: typeof c.effectId === 'string' ? c.effectId : '',
      desc: typeof c.desc === 'string' ? c.desc : '',
      cost: Number.isFinite(c.cost) ? c.cost : 0,
    })).filter((c) => c.effectId),
  };
}

/** The message a card of the open draft sends, or null for a card the draft does not carry / an idx out of range. */
export function commandChoiceMessage(priv, idx) {
  const d = commandDraftOf(priv);
  if (!d || !Number.isInteger(idx) || idx < 0 || idx >= d.cards.length) return null;
  return { choiceId: d.id, idx };
}

// ---- 临时整备区 (the 装备区 row: g.move { uid, to: { area: 'temp', idx } }) ----------------------------------------

/**
 * The temp (overflow) row's slots as the page drops into them: the ids the server's row holds and the visible count.
 * `g.move`'s wire bound is GEO.TEMP_SIZE (5), and the server re-checks `ps.temp.length`; the page sends an idx only
 * inside the row's own length, so it never asks for a slot that does not exist.
 * @param {any} priv m.private @param {number} [size] the row's visible width (GEO.TEMP_SIZE)
 * @returns {{ size: number, filled: Array<{ idx: number, uid: number|null, kind: string }> }}
 */
export function tempRow(priv, size = 5) {
  const list = Array.isArray(priv?.temp) ? priv.temp : [];
  const width = Number.isInteger(size) && size > 0 ? size : 5;
  const filled = [];
  for (let idx = 0; idx < Math.min(width, list.length); idx++) {
    const p = list[idx];
    if (!isObj(p)) continue;
    filled.push({ idx, uid: Number.isInteger(p.uid) ? p.uid : null, kind: typeof p.kind === 'string' ? p.kind : 'chess' });
  }
  return { size: width, filled };
}

/**
 * The `to` of a drop onto the temp row, or null when that slot is not one the row has (an idx outside its width).
 * An occupied slot is refused here as well: the server moves a piece onto a free slot, and the page's own placement
 * rule (gameLogic/placement.js) refuses a temp tile that already holds one.
 * @param {any} priv m.private @param {number} idx @param {number} [size]
 * @returns {{ area: 'temp', idx: number } | null}
 */
export function tempDropTarget(priv, idx, size = 5) {
  if (!Number.isInteger(idx) || idx < 0) return null;
  const row = tempRow(priv, size);
  if (idx >= row.size) return null;
  if (row.filled.some((s) => s.idx === idx)) return null;
  return { area: 'temp', idx };
}

// ---- texts (N_ so tools/i18n.mjs sees them) --------------------------------------------------------------------------

export const COMMAND_LABELS = Object.freeze({
  title: N_('指令'),
  use: N_('使用指令'),
  cost: N_('消耗 {n}'),
  usesLeft: N_('剩余 {n} 次'),
  cooldown: N_('冷却 {n} 回合'),
  noUsesLeft: N_('本回合已用完'),
  reasonLocked: N_('尚未解锁'),
  reasonPassive: N_('被动效果'),
  reasonCooldown: N_('冷却中'),
  reasonExhausted: N_('次数已用完'),
  reasonSpecialRecruit: N_('特殊招募进行中'),
  reasonFunds: N_('资金不足'),
  pickTarget: N_('选择目标'),
  noTarget: N_('当前没有可选目标'),
  draftTitle: N_('选择指令'),
  draftHint: N_('选择一项替换当前指令'),
  stash: N_('装备区'),
  // the aiming banner over the board while a target is being picked
  aimPiece: N_('选择一名干员'),
  aimSlot: N_('选择商店的一格'),
  aimTile: N_('选择战场的一格'),
  aimCancel: N_('取消'),
  aimHint: N_('点击高亮的目标发动指令；再次点击或按 Esc 取消'),
  aimRefused: N_('该目标不可用'),
});
