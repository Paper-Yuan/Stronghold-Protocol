// Custom check — CUSTOM_CHECK "选择自编" (规程 act3autochess; shared/diyBring.js, server/match/match/phases.js
// enterCustomCheck). The roster has six slots at tier Ⅴ and six at Ⅵ; at the start of a simulation the player brings
// 0–2 operators from each tier (at most four). A slot whose core bond is banned this match cannot be selected
// (m.private.diyBanned — the server's `_diyBannedSlots`). Operators left out do not enter the shop. Confirming none is
// 禁用自选.
//
// **Our own interface language**: this screen is the briefing's / the strategy draft's — the same StepHeader, the same
// `brief__bg`, the same grey-header sections (`brief-sec` / `brief-h`) and the same footer (`brief__foot` / `brief-go`)
// as screens/briefing.js, and the roster drawn with the same `.uthumb` tiles the briefing's 本局禁用干员 uses. Upstream
// 0.4.x's 规程 prefab HUD is not part of this build.
//
// Every cap and every ban comes from the wire (m.public.diyCheck.limits, m.private.diyBanned) — nothing is assumed here;
// a match without the step never mounts this screen (screens/game.js routes on phaseMode).

import { useMemo, useState } from '../../vendor/hooks.module.js';
import { html, Button, Icon } from '../ui/components.js';
import { useGameData, UnitThumb } from '../ui/gameComponents.js';
import { StepHeader, ExitModal } from '../ui/matchChrome.js';
import { actions } from '../ui/gameActions.js';
import { sortedPlayers, phaseTotalSeconds } from '../ui/gameLogic.js';
import { diyCheckOf, diyBringRows, diyTiers, toggleDiyBring, diyBringWire, REGULATION_LABELS } from '../ui/regulation.js';
import { diyRecordFor } from '../ui/gameLogic.js';
import { useStore } from '../store.js';
import { data } from '../data.js';
import { t } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');
const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'];

let cssLoaded = false;
/** The screen's stylesheet, loaded on first draw (the same way ui/jibian.js brings in jibian.css). */
function ensureCss() {
  if (cssLoaded || typeof document === 'undefined') return;
  cssLoaded = true;
  if (document.querySelector('link[data-custom-check]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/css/screens/custom-check.css';
  link.dataset.customCheck = '1';
  document.head.appendChild(link);
}

/** One slotted 自选 slot of the roster: the operator's tile, its name, and its state (picked / banned / free). */
function BringTile({ row, disabled, onToggle }) {
  const rec = row.pick ? diyRecordFor(row.record, row.pick, { chess: data.get('chess'), backups: data.get('backups') }) : null;
  const name = rec?.name || row.name;
  return html`<button type="button" class=${cx('cbring', row.picked && 'is-on', row.banned && 'is-banned')}
      data-testid="cbring-slot" data-slot=${row.slotId} data-banned=${row.banned ? 'true' : null}
      aria-pressed=${row.picked ? 'true' : 'false'} aria-disabled=${row.banned || disabled ? 'true' : 'false'}
      disabled=${row.banned || disabled} onClick=${() => onToggle(row.slotId)}
      title=${row.banned ? t(REGULATION_LABELS.bringBanned) : name}>
    <${UnitThumb} kind="chess" id=${row.slotId} rec=${rec || row.record} size="lg" dim=${row.banned} ownerId=${null} />
    <span class="cbring__name">${name}</span>
    ${row.banned ? html`<span class="cbring__ban">${t(REGULATION_LABELS.bringBanned)}</span>` : null}
    <span class="cbring__mark" aria-hidden="true">${row.picked ? html`<${Icon} name="check" />` : null}</span>
  </button>`;
}

/** CUSTOM_CHECK screen. */
export function CustomCheckScreen() {
  const pub = useStore((s) => s.match.public);
  const priv = useStore((s) => s.match.private);
  const myId = useStore((s) => s.me.playerId);
  const solo = useStore((s) => s.room?.mode === 'solo') || String(pub?.modeId || '').includes('single');
  const gd = useGameData();
  const [exit, setExit] = useState(false);
  const [busy, setBusy] = useState(false);
  // the selection is local until 确认带入: g.diyBring takes the whole list at once and refuses an illegal one
  const [picked, setPicked] = useState([]);

  const check = diyCheckOf(pub, priv, gd.config);
  const dd = { chess: data.get('chess'), backups: data.get('backups') };
  const rows = useMemo(() => diyBringRows(priv, dd, { picked, limits: check?.limits ?? null }),
    [priv?.diy, priv?.diyBanned, check?.limits, picked, gd.ready]);
  if (!pub || !check) return null;
  ensureCss();

  const confirmed = check.confirmed;
  const myPicks = confirmed ? (Array.isArray(priv?.diyBring) ? priv.diyBring : []) : picked;
  const players = sortedPlayers(pub);
  const me = players.find((p) => p.playerId === myId);
  const doneN = players.filter((p) => p.ready).length;
  const tierOf = (id) => rows.find((r) => r.slotId === id)?.tier ?? null;
  const banned = rows.filter((r) => r.banned).map((r) => r.slotId);
  const toggle = (slotId) => {
    if (confirmed || busy) return;
    setPicked((cur) => toggleDiyBring(cur, slotId, { banned, tierOf, limits: check.limits }));
  };
  const confirm = async () => {
    if (busy || confirmed || !me) return;
    setBusy(true);
    await actions.diyBring(diyBringWire(picked));
    setBusy(false);
  };

  const tiers = diyTiers(check.limits);
  const byTier = (tier) => rows.filter((r) => r.tier === tier);
  const countOf = (tier) => myPicks.filter((id) => tierOf(id) === tier).length;

  return html`<div class="screen brief ccheck" data-testid="custom-check">
    <div class="brief__bg" aria-hidden="true"></div>
    <${StepHeader} step=${3} of=${3} title=${t(REGULATION_LABELS.bring)} micro="CUSTOM // BRING CHECK" pub=${pub}
      total=${check.untimed ? null : phaseTotalSeconds(pub, gd.config)} onExit=${() => setExit(true)} />
    <main class="brief__main">
      <section class="brief-sec brief-sec--bring" style="--i:1">
        <header class="brief-h"><span>${t(REGULATION_LABELS.bring)}</span><span class="micro">CUSTOM OPERATORS</span></header>
        <p class="ccheck__hint">${t(REGULATION_LABELS.bringHint, { n: Math.max(0, ...tiers.map((x) => check.limits[x] ?? 0)) })}</p>
        ${rows.length === 0 ? html`<p class="ccheck__empty" data-testid="cbring-empty">${t(REGULATION_LABELS.bringNone)}</p>` : null}
        ${tiers.map((tier) => {
          const list = byTier(tier);
          if (!list.length) return null;
          const cap = check.limits[tier] ?? 0;
          return html`<div class="cbring-tier" key=${tier} data-tier=${tier}>
            <header class="cbring-tier__head">
              <b class="num">${ROMAN[tier] || tier}</b>
              <span class="cbring-tier__cap">${t(REGULATION_LABELS.bringCount, { n: countOf(tier), cap })}</span>
            </header>
            <div class="cbring-tier__grid">
              ${list.map((row) => html`<${BringTile} key=${row.slotId} row=${{ ...row, picked: myPicks.includes(row.slotId), pick: priv?.diy?.[row.slotId] || null }}
                disabled=${confirmed || busy} onToggle=${toggle} />`)}
            </div>
          </div>`;
        })}
      </section>
    </main>
    <footer class="brief__foot">
      <div class="brief-ready">
        <span class="brief-ready__txt">${t('已就绪')}<b class="num">${doneN}</b><span class="num">/${players.length}</span></span>
        <span class="brief-ready__pips">${players.map((p) => html`<i key=${p.playerId} class=${cx(p.ready && 'on', p.playerId === myId && 'me')} title=${p.name}><${Icon} name="user" /></i>`)}</span>
      </div>
      <${Button} variant="primary" size="xl" class="brief-go" icon=${confirmed ? 'check' : me ? 'play' : 'eye'} active=${confirmed} loading=${busy}
        disabled=${confirmed || !me} onClick=${confirm}>${confirmed ? t(REGULATION_LABELS.bringConfirmed) : me ? t(REGULATION_LABELS.bringConfirm) : t('观战中')}<//>
    </footer>
    <${ExitModal} open=${exit} onClose=${() => setExit(false)} solo=${solo} />
  </div>`;
}
