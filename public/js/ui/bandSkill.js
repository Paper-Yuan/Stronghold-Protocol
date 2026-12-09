// ui/bandSkill.js — 规程「策略主动技能」面板（协议 2b，handoff/repo-isomerpoi/PROTOCOL-2B.md §6）。
//
// **只读**：面板读 `m.private.bandSkill` 画出来，是否可用 / 为什么不可用 / 剩几次 / 冷却几回合 / 哪些目标合法
// **全部是服务端的字段**（`usable` / `reason` / `usesLeft` / `cooldownLeft` / `targets`）。本文件不自己算任何规则，
// 也不发服务端会拒绝的消息。
//
// **不发 `g.command`**：新面板只发 `g.bandSkill`（按 `targetType` 独占字段）。旧入口 `g.command` 在过渡期仍可用，
// 但那是 ui/commandPanel.js 的事；Lead 批准移除旧入口之前它一直可用，**同一时刻只渲染一套面板**（见 game.js 挂载处）。
//
// `bandSkill === null`（该策略没有主动技能）→ 整块不显示；`type !== 'ACTIVE'` → 画 passive 态。
// 盟约局没有这个键（server/match/player/views.js 只在规程局下发），所以盟约局一个元素都不画。
//
// **不加任何 i18n 条目**：本文件用到的每个文案都是既有 msgid（ui/commandModel.js COMMAND_LABELS，或 shared/constants.js
// 的 ERR_TEXT —— 失败由 `act()` 自己弹）。PROTOCOL-2B §6.1 明确「不加新错误码、不加新 i18n 文案」。

import { useState } from '../../vendor/hooks.module.js';
import { html, Icon, MicroLabel } from './components.js';
import { BandIcon, RichText } from './gameComponents.js';
import { actions } from './gameActions.js';
import { COMMAND_LABELS } from './commandModel.js';
import { net } from '../net.js';
import { t } from '../../../shared/i18n.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The match's band skill snapshot, or null when this match has none (every 盟约 version, or a strategy without one).
 * @param {any} priv m.private
 * @returns {any|null} the server's `bandSkillView`, unchanged
 */
export function bandSkillOf(priv) {
  const s = priv?.bandSkill;
  return isObj(s) && typeof s.effectId === 'string' ? s : null;
}

/** The server's `reason` as the line under the button (null = usable). Keys are the server's own (§6.1);
 *  every label is an existing msgid (ui/commandModel.js COMMAND_LABELS) — this panel adds no i18n entry. */
const REASON_TEXT = {
  locked: COMMAND_LABELS.reasonLocked,
  passive: COMMAND_LABELS.reasonPassive,
  cooldown: COMMAND_LABELS.reasonCooldown,
  exhausted: COMMAND_LABELS.reasonExhausted,
  specialRecruit: COMMAND_LABELS.reasonSpecialRecruit,
  funds: COMMAND_LABELS.reasonFunds,
};

/** What the meta line says: the remaining uses, else the cooldown, else nothing (a PASSIVE has neither). */
export function bandSkillMeta(s) {
  if (!s) return '';
  if (Number.isInteger(s.usesLeft)) return s.usesLeft > 0 ? t(COMMAND_LABELS.usesLeft, { n: s.usesLeft }) : t(COMMAND_LABELS.noUsesLeft);
  if (Number.isInteger(s.cooldownLeft) && s.cooldownLeft > 0) return t(COMMAND_LABELS.cooldown, { n: s.cooldownLeft });
  return '';
}

/**
 * The message `g.bandSkill` carries for a chosen target — the fields are **exclusive** by `targetType`
 * (PROTOCOL-2B §3.1): NO_TARGET → `{}`; COMMON_CHESS → `{ uid }`; SHOP_SLOT → `{ slot }`; MAP_TILE → `{ row, col }`.
 * A kind that does not match the skill's own `targetType` yields null (the panel never sends a mix).
 * @param {string|null} targetType the skill's own targetType
 * @param {{ uid?: number, slot?: number, row?: number, col?: number }|null} pick
 * @returns {Record<string, number>|null}
 */
export function bandSkillMessage(targetType, pick = null) {
  switch (targetType) {
    case 'NO_TARGET': return {};
    // the server's own bounds (PROTOCOL-2B §3.1 / §7.2): uid 0..63, slot 0..15, row/col 0..255. An out-of-range field
    // is refused here rather than sent for the server to reject.
    case 'COMMON_CHESS': return Number.isInteger(pick?.uid) && pick.uid >= 0 && pick.uid <= 63 ? { uid: pick.uid } : null;
    case 'SHOP_SLOT': return Number.isInteger(pick?.slot) && pick.slot >= 0 && pick.slot <= 15 ? { slot: pick.slot } : null;
    case 'MAP_TILE': return Number.isInteger(pick?.row) && Number.isInteger(pick?.col)
      && pick.row >= 0 && pick.row <= 255 && pick.col >= 0 && pick.col <= 255 ? { row: pick.row, col: pick.col } : null;
    default: return null;
  }
}

/** Whether the skill needs the player to pick a target before it can be sent. */
export function needsTarget(s) {
  return !!s && s.type === 'ACTIVE' && s.targetType !== 'NO_TARGET';
}

/**
 * The aiming kind the existing channel speaks, or null when this skill needs no pick (NO_TARGET / PASSIVE / unknown).
 * Mirrors ui/commandModel.js commandAimKind so the same taps (`{uid}` / `{slot}` / `{row,col}`) drive both panels.
 * @param {any} s the bandSkill snapshot
 * @returns {'piece'|'slot'|'tile'|null}
 */
export function bandSkillAimKind(s) {
  if (!s || s.type !== 'ACTIVE') return null;
  if (s.targetType === 'COMMON_CHESS') return 'piece';
  if (s.targetType === 'SHOP_SLOT') return 'slot';
  if (s.targetType === 'MAP_TILE') return 'tile';
  return null;
}

/**
 * The legal targets of the skill's own kind, in the picker channel's shape — the server's whitelist (`targets`), nothing
 * else. `targets` is iso-shaped (`{ uids }` / `{ slots }` / `{ tiles: [{row,col}] }`), so it is read here.
 * @param {any} s the bandSkill snapshot
 * @returns {Array<{uid:number}> | Array<{slot:number}> | Array<{row:number,col:number}>}
 */
export function bandSkillAimTargets(s) {
  const kind = bandSkillAimKind(s);
  const t = s?.targets;
  if (!kind || !isObj(t)) return [];
  if (kind === 'piece') return (Array.isArray(t.uids) ? t.uids : []).filter(Number.isInteger).map((uid) => ({ uid }));
  if (kind === 'slot') return (Array.isArray(t.slots) ? t.slots : []).filter(Number.isInteger).map((slot) => ({ slot }));
  return (Array.isArray(t.tiles) ? t.tiles : [])
    .filter((x) => isObj(x) && Number.isInteger(x.row) && Number.isInteger(x.col))
    .map(({ row, col }) => ({ row, col }));
}

/**
 * Whether the picker may be armed at all: the skill is usable, asks for a target, and the server listed at least one.
 * @param {any} s the bandSkill snapshot
 */
export function bandSkillAimOpen(s) {
  return !!s && s.usable === true && bandSkillAimKind(s) !== null && bandSkillAimTargets(s).length > 0;
}

/**
 * The target a pick of the picker's own kind resolves to, or null when it is not in the server's whitelist. A pick of the
 * wrong kind never resolves, so a stray tap cannot become a message.
 * @param {any} s the bandSkill snapshot @param {any} pick `{uid}` / `{slot}` / `{row,col}`
 */
export function bandSkillAimResolve(s, pick) {
  if (!bandSkillAimOpen(s) || !isObj(pick)) return null;
  const kind = bandSkillAimKind(s);
  const wanted = kind === 'piece' ? { uid: pick.uid } : kind === 'slot' ? { slot: pick.slot } : { row: pick.row, col: pick.col };
  if (Object.values(wanted).some((v) => !Number.isInteger(v))) return null;
  return bandSkillAimTargets(s).some((t) => Object.keys(wanted).every((k) => t[k] === wanted[k])) ? wanted : null;
}

/**
 * The message a confirmed aim sends, or null when the pick is not legal (the server would answer BAD_TARGET; the page
 * does not even send). `bandSkillAimResolve` already filtered the pick, so this is the single place the wire shape is built.
 * @param {any} s the bandSkill snapshot @param {any} pick
 * @returns {Record<string, number>|null}
 */
export function bandSkillAimMessage(s, pick) {
  const target = bandSkillAimResolve(s, pick);
  return target ? bandSkillMessage(s.targetType, target) : null;
}

/**
 * Whether a broadcast `m.bandSkill` is this player's own use (and therefore plays the skill animation) or somebody
 * else's (which goes to the side report). `seq` is the dedupe / ordering key: a player's own `seq` only grows, so a
 * frame whose `seq` is not greater than the last one seen is a replay and is ignored (§6.1).
 * @param {any} msg the `m.bandSkill` broadcast
 * @param {string|null} myId this player's id
 * @param {number} lastSeq the highest own `seq` already handled
 * @returns {{ kind: 'mine'|'other'|'stale', seq: number }}
 */
export function bandSkillUse(msg, myId, lastSeq = 0) {
  const seq = Number.isInteger(msg?.seq) ? msg.seq : 0;
  if (!msg || typeof msg.playerId !== 'string') return { kind: 'stale', seq: 0 };
  if (msg.playerId !== myId) return { kind: 'other', seq };
  return seq > lastSeq ? { kind: 'mine', seq } : { kind: 'stale', seq };
}

/**
 * Subscribe to the `m.bandSkill` broadcast (§6.1): my own use (a greater `seq`) plays the skill cue; another player's
 * use goes to the side report. `seq` is remembered per player so a replayed frame never fires twice, and a reconnect
 * continues from the snapshot's own `bandSkill.seq`.
 *
 * @param {{ myId: string|null, onMine?: (msg:any)=>void, onOther?: (msg:any)=>void, seedSeq?: number }} opts
 *   `seedSeq` is the snapshot's `bandSkill.seq` (the highest own use already in the frame this client holds).
 * @returns {() => void} unsubscribe
 */
export function subscribeBandSkill({ myId, onMine = null, onOther = null, seedSeq = 0 }) {
  let lastSeq = Number.isInteger(seedSeq) ? seedSeq : 0;
  return net.on('m.bandSkill', (msg) => {
    const use = bandSkillUse(msg, myId, lastSeq);
    if (use.kind === 'stale') return;
    if (use.kind === 'mine') { lastSeq = use.seq; onMine?.(msg); return; }
    onOther?.(msg);
  });
}

/**
 * The strategy skill's entry in the effects rail: a round chip with the strategy's icon, the uses left and the price —
 * the reference's `public/css/screens/band-skill.css` `.skill-rail > .bskill-entry`. The panel it opens is the only
 * place that says why the skill is off, so this chip is never a text block in the HUD (the panel used to be mounted
 * inline and drew its whole description over the top bar).
 * @param {{ priv: any, open?: boolean, onToggle?: () => void }} props
 */
export function BandSkillEntry({ priv, open = false, onToggle = null }) {
  const s = bandSkillOf(priv);
  if (!s) return null;
  const usable = s.type === 'ACTIVE' && !!s.usable;
  const uses = Number.isInteger(s.usesLeft) ? Math.max(0, s.usesLeft) : null;
  const cost = Number.isFinite(s.cost) && s.cost > 0 ? s.cost : null;
  return html`<button type="button" class=${'bskill-entry' + (usable ? '' : ' is-off') + (open ? ' is-on' : '')}
      data-testid="band-skill-entry" data-effect=${s.effectId} aria-haspopup="dialog" aria-expanded=${open ? 'true' : 'false'}
      title=${s.name || s.effectId} onClick=${() => onToggle?.()}>
    ${s.bandId ? html`<${BandIcon} bandId=${s.bandId} class="bskill-entry__icon" />` : html`<${Icon} name="bolt" />`}
    ${uses != null ? html`<span class="bskill-entry__uses num" aria-hidden="true">${uses}</span>` : null}
    ${cost != null ? html`<span class="bskill-entry__cost num" aria-hidden="true">${cost}</span>` : null}
  </button>`;
}

/**
 * 策略技能面板。`null` 快照（无主动技能）整块不画。
 *
 * 失败不自己处理：`actions.bandSkill` 走 `act()`，它**从不抛错**，并已用 `shared/constants.js` 的既有 `ERR_TEXT`
 * 把 `ALREADY` / `RATE` / `NO_FUNDS` / `WRONG_PHASE` / `BAD_TARGET` / `BAD_TILE` / `BAD_MSG` 弹成 toast
 * （PROTOCOL-2B §6.1「都是既有条目，无需新增文案」）。所以本面板不新增任何错误码、也不新增任何 i18n 文案。
 *
 * @param {{ priv: any, onAim?: (s: any) => void }} props
 *   `onAim` opens the target picker for a skill that needs one; the picker sends the chosen target.
 */
export function BandSkillPanel({ priv, onAim = null, onClose = null }) {
  const s = bandSkillOf(priv);
  const [busy, setBusy] = useState(false);
  if (!s) return null;
  const active = s.type === 'ACTIVE';
  const reason = !active ? null : (typeof s.reason === 'string' && s.reason ? t(REASON_TEXT[s.reason] || s.reason, { n: s.cooldownLeft }) : null);
  const meta = bandSkillMeta(s);
  const fire = async () => {
    if (busy || !s.usable) return;
    // a skill that needs a target never fires blind: the picker sends the chosen one
    if (needsTarget(s)) { onAim?.(s); return; }
    const msg = bandSkillMessage(s.targetType);
    if (!msg) return;
    setBusy(true);
    try { await actions.bandSkill(msg); } finally { setBusy(false); }   // act() never throws; it toasts the failure itself
  };
  return html`<section class="bskill" data-testid="band-skill-panel" data-effect=${s.effectId} data-state=${active ? (s.usable ? 'usable' : (s.reason || 'blocked')) : 'passive'}>
    <header class="bskill__head">
      ${s.bandId ? html`<${BandIcon} bandId=${s.bandId} class="bskill__icon" />` : null}
      <span class="bskill__name">${s.name || s.effectId}</span>
      ${s.levels > 1 ? html`<${MicroLabel}>${`${s.level}/${s.levels}`}<//>` : null}
      ${onClose ? html`<button type="button" class="bskill__close" onClick=${onClose} aria-label=${t('收起')} title=${t('收起')}><${Icon} name="chevronDown" /></button>` : null}
    </header>
    ${s.descRaw || s.desc ? html`<div class="bskill__desc"><${RichText} text=${s.descRaw || s.desc} /></div>` : null}
    ${active ? html`<div class="bskill__row">
      <button type="button" class=${'bskill__go' + (s.usable ? '' : ' is-disabled')} data-testid="band-skill-go"
        disabled=${!s.usable || busy} aria-disabled=${!s.usable || busy} onClick=${fire}
        title=${reason || s.targetTip || undefined}>
        <${Icon} name="bolt" /><span>${t(COMMAND_LABELS.use)}</span>
        ${s.cost > 0 ? html`<b class="bskill__cost num">${s.cost}</b>` : null}
      </button>
      ${meta ? html`<span class="bskill__meta">${meta}</span>` : null}
      ${reason ? html`<span class="bskill__reason" data-testid="band-skill-reason">${reason}</span>` : null}
    </div>` : html`<p class="bskill__passive" data-testid="band-skill-passive">${t(COMMAND_LABELS.reasonPassive)}</p>`}
  </section>`;
}
