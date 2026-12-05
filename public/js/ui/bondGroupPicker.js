// ui/bondGroupPicker.js — 核心盟约二选一 (solo 规程's 确认本局信息; g.bondGroup). m.public.bondChoice is
// `{ groups: [bondIds, bondIds], picked: 0|1|null }`: the server lights group 0 when the briefing opens and lets the
// player switch until 准备就绪 (server/match/match/phases.js preselectBondGroup / pickBondGroup).
//
// **Our own interface language**: one briefing section (.brief-sec / .brief-h, css/screens/briefing.css) holding two
// cards built from the project's own `.pcard` (the 选择模拟协议 difficulty card: the same glow, the same 已选定 stamp) and
// the same BondDisc the briefing's 核心盟约 row uses. Nothing here is upstream 0.4.x's 规程 lobby.
//
// The whole model lives in ui/regulation.js (bondChoiceOf / bondChoiceRows); this file only draws it and sends the pick.

import { useState } from '../../vendor/hooks.module.js';
import { html, Icon, BondDisc } from './components.js';
import { bondIconUrl } from './assetUrls.js';
import { actions } from './gameActions.js';
import { bondChoiceOf, bondChoiceRows, REGULATION_LABELS } from './regulation.js';
import { data } from '../data.js';
import { t } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/** The hand-drawn ring of the 已选定 stamp (the same two loose strokes as screens/lobby.js StampRing). */
function StampRing() {
  return html`<svg class="pcard__ring" viewBox="0 0 120 100" aria-hidden="true" focusable="false">
    <path pathLength="1" d="M18 62C6 34 34 8 70 10c34 2 48 30 38 54-10 24-46 32-72 22C20 80 10 66 16 50" />
    <path pathLength="1" d="M30 20c22-14 62-12 78 10 12 18 4 44-16 54" />
  </svg>`;
}

/**
 * The section, or nothing when this match has no core-group choice (every 盟约 version, and a 规程 room that is not solo).
 * @param {{ pub: any, bonds: any[], me?: any }} props m.public; `bonds`: data.list('bonds'); `me`: my player row
 */
export function BondGroupPicker({ pub, bonds, me = null }) {
  const choice = bondChoiceOf(pub);
  const [busy, setBusy] = useState(null);
  if (!choice) return null;
  const m = data.get('assets');
  const rows = bondChoiceRows(choice, bonds);
  // a confirmed briefing keeps its group (the server refuses a switch) — shown, not chosen
  const locked = choice.locked || !me;
  const pick = async (idx) => {
    if (locked || busy != null || choice.picked === idx) return;
    setBusy(idx);
    await actions.bondGroup(idx, choice.revision);
    setBusy(null);
  };
  return html`<section class="brief-sec brief-sec--bondgroup" style="--i:2" data-testid="bond-group">
    <header class="brief-h"><span>${t(REGULATION_LABELS.bondGroup)}</span><span class="micro">CORE BOND GROUP</span></header>
    <p class="bgroup__hint">${t(REGULATION_LABELS.bondGroupHint)}</p>
    <div class="bgroup__cards" role="group" aria-label=${t(REGULATION_LABELS.bondGroup)}>
      ${rows.map((g) => {
        const on = choice.picked === g.idx;
        return html`<button key=${g.idx} type="button" class=${cx('pcard', 'bgroup__card', on && 'is-on is-selected')}
            data-testid="bond-group-card" data-group=${g.idx} aria-pressed=${on ? 'true' : 'false'}
            disabled=${locked} onClick=${() => pick(g.idx)}>
          <span class="pcard__glow" aria-hidden="true"></span>
          <span class="pcard__head">
            <span class="pcard__name">${t(REGULATION_LABELS.bondGroup)}<i class="num">${g.idx + 1}</i></span>
            <span class=${cx('bgroup__state', on && 'is-on')}>${on ? t(REGULATION_LABELS.bondGroupPicked) : t(REGULATION_LABELS.bondGroupOpen)}</span>
          </span>
          <span class="bgroup__bonds">
            ${g.bonds.map((b) => html`<span key=${b.bondId} class="bgroup__bond" data-bond=${b.bondId}>
              <${BondDisc} name=${b.name} icon=${bondIconUrl(m, b.bondId)} active=${on} disabled=${!on} size="md"
                tier=${on ? (b.thresholds?.length || 1) : 0} maxTier=${Math.max(1, b.thresholds?.length || 1)} />
            </span>`)}
          </span>
          <span class="pcard__stamp" aria-hidden="true"><${StampRing} /><span class="pcard__tick"><${Icon} name="check" /></span><span class="pcard__ok">${t('已选定')}</span></span>
        </button>`;
      })}
    </div>
  </section>`;
}
