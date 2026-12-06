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

import { useState } from '../../vendor/hooks.module.js';
import { html, Icon, MicroLabel } from './components.js';
import { BandIcon, RichText } from './gameComponents.js';
import { actions } from './gameActions.js';
import { t, N_ } from '../../../shared/i18n.js';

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

/** The server's `reason` as the line under the button (null = usable). Keys are the server's own (§6.1). */
const REASON_TEXT = {
  locked: N_('未解锁'),
  passive: N_('被动技能'),
  cooldown: N_('冷却中，还需 {n} 回合'),
  exhausted: N_('本轮次数已用完'),
  specialRecruit: N_('特殊招募窗口中'),
  funds: N_('资金不足'),
};

/** What the meta line says: the remaining uses, else the cooldown, else nothing (a PASSIVE has neither). */
export function bandSkillMeta(s) {
  if (!s) return '';
  if (Number.isInteger(s.usesLeft)) return s.usesLeft > 0 ? t(N_('剩余 {n} 次'), { n: s.usesLeft }) : t(N_('次数已用完'));
  if (Number.isInteger(s.cooldownLeft) && s.cooldownLeft > 0) return t(N_('冷却 {n} 回合'), { n: s.cooldownLeft });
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
 * 策略技能面板。`null` 快照（无主动技能）整块不画。
 * @param {{ priv: any, onAim?: (s: any) => void, onError?: (code: string) => void }} props
 *   `onAim` opens the target picker for a skill that needs one; `onError` receives the server's failure code.
 */
export function BandSkillPanel({ priv, onAim = null, onError = null }) {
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
    try { await actions.bandSkill(msg); } catch (e) { onError?.(e?.code || 'BAD_MSG'); } finally { setBusy(false); }
  };
  return html`<section class="bskill" data-testid="band-skill-panel" data-effect=${s.effectId} data-state=${active ? (s.usable ? 'usable' : (s.reason || 'blocked')) : 'passive'}>
    <header class="bskill__head">
      ${s.bandId ? html`<${BandIcon} bandId=${s.bandId} class="bskill__icon" />` : null}
      <span class="bskill__name">${s.name || s.effectId}</span>
      ${s.levels > 1 ? html`<${MicroLabel}>${`${s.level}/${s.levels}`}<//>` : null}
    </header>
    ${s.descRaw || s.desc ? html`<div class="bskill__desc"><${RichText} text=${s.descRaw || s.desc} /></div>` : null}
    ${active ? html`<div class="bskill__row">
      <button type="button" class=${'bskill__go' + (s.usable ? '' : ' is-disabled')} data-testid="band-skill-go"
        disabled=${!s.usable || busy} aria-disabled=${!s.usable || busy} onClick=${fire}
        title=${reason || s.targetTip || undefined}>
        <${Icon} name="bolt" /><span>${t(N_('使用技能'))}</span>
        ${s.cost > 0 ? html`<b class="bskill__cost num">${s.cost}</b>` : null}
      </button>
      ${meta ? html`<span class="bskill__meta">${meta}</span>` : null}
      ${reason ? html`<span class="bskill__reason" data-testid="band-skill-reason">${reason}</span>` : null}
    </div>` : html`<p class="bskill__passive" data-testid="band-skill-passive">${t(N_('被动技能'))}</p>`}
  </section>`;
}
