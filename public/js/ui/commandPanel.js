// ui/commandPanel.js — 规程 指令链 on the page: the command entry inside the 本局信息 drawer and the skill-change
// draft's choice overlay. Every rule and every legal target is the server's (ui/commandModel.js reads m.private.command /
// commandDraft); this file only draws them and sends g.command / g.commandChoice.
//
// **Our own interface language**: the entry sits in the existing 本局信息 drawer beside 我的策略 (the drawer's own
// `.iband` box), and the draft is the project's Modal with the 选择模拟协议 `.pcard` cards — no new full-screen layer,
// no upstream 0.4.x 规程 HUD. A 盟约 match has neither key, so both draw nothing at all.

import { useState } from '../../vendor/hooks.module.js';
import { html, Button, Icon, MicroLabel, Modal } from './components.js';
import { BandIcon, RichText } from './gameComponents.js';
import { actions } from './gameActions.js';
import { commandOf, commandEntry, commandMessage, commandDraftOf, commandChoiceMessage, COMMAND_LABELS } from './commandModel.js';
import { commandDisplayText } from '../../../shared/commandDisplay.js';
import { t } from '../../../shared/i18n.js';

/** The server's `reason` as the line under the entry (null = usable, no line). */
const REASON_TEXT = {
  locked: COMMAND_LABELS.reasonLocked,
  passive: COMMAND_LABELS.reasonPassive,
  cooldown: COMMAND_LABELS.reasonCooldown,
  exhausted: COMMAND_LABELS.reasonExhausted,
  specialRecruit: COMMAND_LABELS.reasonSpecialRecruit,
  funds: COMMAND_LABELS.reasonFunds,
};

/** What the entry's meta line says: the remaining uses, else the cooldown, else nothing (a PASSIVE has neither). */
export function commandMeta(entry) {
  if (!entry) return '';
  if (entry.usesLeft != null) return entry.usesLeft > 0 ? t(COMMAND_LABELS.usesLeft, { n: entry.usesLeft }) : t(COMMAND_LABELS.noUsesLeft);
  if (entry.cooldown > 0) return t(COMMAND_LABELS.cooldown, { n: entry.cooldown });
  return '';
}

/**
 * The command entry of the 本局信息 drawer, or nothing when this match has no command (every 盟约 version).
 * `onAim` opens the target picker for a command that needs one; a NO_TARGET command fires on the button itself.
 * @param {{ priv: any, onAim?: () => void }} props
 */
export function CommandEntry({ priv, onAim = null }) {
  const entry = commandEntry(priv);
  const [busy, setBusy] = useState(false);
  if (!entry) return null;
  const reason = entry.state ? t(REASON_TEXT[entry.state] || entry.state) : null;
  const meta = commandMeta(entry);
  const fire = async () => {
    if (busy || !entry.usable) return;
    // a command that needs a target never fires blind: the picker sends the chosen one
    if (entry.needsTarget) { onAim?.(); return; }
    const msg = commandMessage(priv);
    if (!msg) return;
    setBusy(true);
    await actions.command(msg.effectId, msg.target);
    setBusy(false);
  };
  return html`<div class="icmd" data-testid="command-entry" data-state=${entry.state || 'usable'} data-usable=${entry.usable ? 'true' : 'false'}>
    <div class="icmd__head">
      ${entry.bandId ? html`<${BandIcon} bandId=${entry.bandId} size="sm" />` : null}
      <${MicroLabel} tone="mint">COMMAND // ${t(COMMAND_LABELS.title)}<//>
      ${meta ? html`<span class="icmd__meta num">${meta}</span>` : null}
    </div>
    ${entry.desc ? html`<${RichText} text=${commandDisplayText(entry.desc)} class="icmd__desc" />` : null}
    <div class="icmd__foot">
      ${entry.usable
        ? html`<${Button} size="sm" variant="primary" icon="play" loading=${busy} data-testid="command-use" onClick=${fire}>
            ${entry.needsTarget ? t(COMMAND_LABELS.pickTarget) : t(COMMAND_LABELS.use)}${entry.cost > 0 ? html`<span class="icmd__cost num">${t(COMMAND_LABELS.cost, { n: entry.cost })}</span>` : null}
          <//>`
        : html`<span class="icmd__reason" data-testid="command-reason"><${Icon} name="info" />${reason || t(COMMAND_LABELS.reasonLocked)}</span>`}
      ${entry.usable && entry.needsTarget && entry.targetCount === 0 ? html`<span class="icmd__reason">${t(COMMAND_LABELS.noTarget)}</span>` : null}
    </div>
  </div>`;
}

/**
 * The skill-change draft (投机骰子 three cards / 追随者们 two cards), or nothing without an open one.
 * A card sends g.commandChoice { choiceId: draft.id, idx } — the draft's own id, not its skill_change_* kind.
 * @param {{ priv: any, onClose?: () => void }} props
 */
export function CommandDraftOverlay({ priv, onClose = null }) {
  const draft = commandDraftOf(priv);
  const [busy, setBusy] = useState(null);
  if (!draft) return null;
  const pick = async (idx) => {
    if (busy != null) return;
    const msg = commandChoiceMessage(priv, idx);
    if (!msg) return;
    setBusy(idx);
    await actions.commandChoice(msg.choiceId, msg.idx);
    setBusy(null);
  };
  return html`<${Modal} open=${true} onClose=${() => onClose?.()} class="cmdraft" micro="COMMAND // SKILL CHANGE" title=${t(COMMAND_LABELS.draftTitle)}
      width="min(8.4rem, 96vw)" actions=${html`<${Button} variant="ghost" onClick=${() => onClose?.()}>${t('关闭')}<//>`}>
    <p class="cmdraft__lead">${t(COMMAND_LABELS.draftHint)}</p>
    <div class="cmdraft__cards" role="group" aria-label=${t(COMMAND_LABELS.draftTitle)}>
      ${draft.cards.map((c, i) => html`<button key=${c.effectId} type="button" class="pcard cmdraft__card" data-testid="command-draft-card"
          data-idx=${i} data-effect=${c.effectId} aria-busy=${busy === i ? 'true' : 'false'} disabled=${busy != null} onClick=${() => pick(i)}>
        <span class="pcard__glow" aria-hidden="true"></span>
        <span class="pcard__head"><span class="pcard__name">${t(COMMAND_LABELS.title)}<i class="num">${i + 1}</i></span></span>
        <span class="pcard__desc">${commandDisplayText(c.desc)}</span>
        <span class="pcard__meta">${c.cost > 0 ? html`<span class="num">${t(COMMAND_LABELS.cost, { n: c.cost })}</span>` : null}</span>
      </button>`)}
    </div>
  <//>`;
}

/**
 * The banner over the board while a command is being aimed: what to tap, and a 取消 that backs out.
 * Drawn only while the screen has the picker armed (`kind` set); the targets themselves are highlighted by the
 * renderer through its own `highlightTiles` / hover channels, not here.
 * @param {{ kind: 'piece'|'slot'|'tile'|null, count?: number, onCancel: () => void }} props
 */
export function CommandAimBanner({ kind, count = 0, onCancel }) {
  if (!kind) return null;
  const what = kind === 'piece' ? COMMAND_LABELS.aimPiece : kind === 'slot' ? COMMAND_LABELS.aimSlot : COMMAND_LABELS.aimTile;
  return html`<div class="gm__aim" role="status" data-testid="command-aim" data-kind=${kind}>
    <${Icon} name="target" />
    <span class="gm__aim__text"><b>${t(what)}</b><small>${t(COMMAND_LABELS.aimHint)}</small></span>
    ${count > 0 ? html`<span class="gm__aim__n num">${count}</span>` : null}
    <${Button} size="sm" variant="ghost" data-testid="command-aim-cancel" onClick=${onCancel}>${t(COMMAND_LABELS.aimCancel)}<//>
  </div>`;
}

/**
 * The whole command chain of a match as the drawer shows it: the entry, and whether a draft is waiting.
 * @param {any} priv m.private
 * @returns {{ has: boolean, usable: boolean, state: string|null, draftOpen: boolean }}
 */
export function commandSummary(priv) {
  const entry = commandEntry(priv);
  return {
    has: !!commandOf(priv),
    usable: !!entry?.usable,
    state: entry?.state ?? null,
    draftOpen: !!commandDraftOf(priv),
  };
}
