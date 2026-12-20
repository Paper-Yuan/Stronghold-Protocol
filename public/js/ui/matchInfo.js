// Match info — the bonds and banned operators of a match (research 06 §4.1 "1/2 确认本局信息", research 01 A2 / 06
// addendum D), one implementation for every place that shows them, so they never drift:
//   * the INFO_CHECK briefing's right column (screens/briefing.js);
//   * the strategy draft's 本局信息 dialog (screens/bandDraft.js; GitHub issue #8 item 1 "选策略时没法返回查看禁用的干员和盟约":
//     players choose a strategy partly by the bonds and operators the match leaves them);
//   * the data of the in-game 本局信息 tab (ui/enemyDrawer.js InfoTab, its own compact chips and avatars).
// matchInfoModel (pure) derives everything from m.public and the static data: the two kinds of greyed bonds
// (gameLogic disabledBondSets over config.modes[modeId].inactiveBondIds — the drawn set D "部分盟约所含干员阵容不完整",
// still activatable through other bonds' operators or items, and the mode's static inactive bonds "本局禁用", e.g.
// 标准模拟's 10), every bond in the briefing order (bondOrder, then identifier) split into 核心 / 附加, the banned
// operators (m.public bannedChess, known chess only) sorted by tier, the banned-member count per bond (gameLogic
// bannedPerBond) and — from the viewer's own m.private — its slotted 自选 pieces left out of the shop because all their
// bonds are off (gameLogic diyBannedPieces; 0.2.0). The blocks are hookless (unit-tested by calling them): the 核心盟约 /
// 附加盟约 rows of bond discs —
// greyed with the ✕, the red banned-member badge, the briefingBondTip tooltip — the legend and the 本局禁用干员 grid.
// MatchInfoDialog shows the same blocks and the caller's enemy information read-only in a components.js Modal
// (关闭, a tap outside or Esc close it) with a status line (the draft's turn and countdown stays in view).
// Styles: css/screens/briefing.css (.brief-*), css/screens/draft.css (.minfo-dlg).

import { isDuelRoom } from '../../../shared/duelxMode.js';
import { useRef } from '../../vendor/hooks.module.js';
import { html, Button, Icon, MicroLabel, BondDisc, Tooltip, Modal, useModalFocus } from './components.js';
import { BondPopup } from './bondStrip.js';
import { UnitThumb } from './gameComponents.js';
import { bannedPerBond, disabledBondSets, briefingBondTip, diyBannedPieces, BOND_GROUP_HINT, REGULATION_BOND_LEGEND, REGULATION_LEGEND_CHIP } from './gameLogic.js';
import { bondIconUrl } from './assetUrls.js';
import { data, localAsset } from '../data.js';
import { t, dn, N_ } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/**
 * @typedef {{ sets: { drawn: Set<string>, off: Set<string> }, stateOf: (bondId: string) => 'off'|'drawn'|null,
 *   duel?: boolean, bonds: any[], core: any[], addon: any[], banned: string[], perBond: Map<string, number>,
 *   diyBanned: Array<{ slotId: string, charId: string, name: string }> }} MatchInfoModel
 */

/**
 * Everything the match-info blocks show.
 * @param {any} pub m.public (drawnDisabledBonds / disabledBonds, bannedChess)
 * @param {{ bonds?: any[], chess?: (id: string) => any, mode?: any, priv?: any, diyData?: any }} [src]
 *   bonds: bonds.json records (data.list('bonds')); chess: the chess lookup; mode: config.json modes[pub.modeId]; priv: the
 *   viewer's m.private (its 自选 pieces out of the shop, diyBanned) with diyData (`{ chess, backups }`: data.get('chess') /
 *   data.get('backups')) to name them
 * @returns {MatchInfoModel}
 *   stateOf: 'off' = the mode never activates the bond (本局禁用), 'drawn' = in the drawn set D (阵容不完整), null = normal;
 *   banned: the banned chess ids the data knows, by tier (ties keep the server's order); perBond: bondId → banned members
 */
export function matchInfoModel(pub, { bonds = [], chess = () => null, mode = null, priv = null, diyData = null } = {}) {
  const sets = disabledBondSets(pub, mode?.inactiveBondIds);
  const stateOf = (id) => (sets.off.has(id) ? 'off' : sets.drawn.has(id) ? 'drawn' : null);
  const duel = isDuelRoom(pub);
  const list = (!duel && Array.isArray(bonds) ? bonds : []).filter((b) => !!b && typeof b === 'object' && typeof b.bondId === 'string')
    .sort((a, b) => (a.bondOrder ?? 0) - (b.bondOrder ?? 0) || (a.identifier ?? 0) - (b.identifier ?? 0));
  const tierOf = (id) => chess(id)?.tier ?? 0;
  const banned = (Array.isArray(pub?.bannedChess) ? pub.bannedChess : []).filter((id) => typeof id === 'string' && !!chess(id))
    .sort((a, b) => tierOf(a) - tierOf(b));
  // 规程 (upstream v0.4.2, regulation-look stage A): its briefing lists only the bonds the mode loads (the mode's fixed
  // inactive list is left out) and puts the lit discs before the greyed ones; banned members are counted for greyed bonds
  // only. **A 盟约 match has `bondDraw` undefined**, so `shown` is the whole list, the order is untouched and `perBond`
  // counts every bond — byte-for-byte what this build always did.
  const regulation = pub?.bondDraw === 'regulation';
  const shown = regulation ? list.filter((b) => stateOf(b.bondId) !== 'off') : list;
  const litFirst = (arr) => (regulation ? [...arr.filter((b) => !stateOf(b.bondId)), ...arr.filter((b) => stateOf(b.bondId))] : arr);
  const greyed = regulation ? list.filter((b) => stateOf(b.bondId)) : list;
  return {
    ...(duel ? { duel } : {}),
    regulation, choice: pub?.bondChoice ?? null,
    sets, stateOf, bonds: list, core: litFirst(shown.filter((b) => b.isCore)), addon: litFirst(shown.filter((b) => !b.isCore)),
    banned, perBond: bannedPerBond(greyed, banned),
    diyBanned: priv && diyData ? diyBannedPieces(priv, chess, diyData) : [],
  };
}

/**
 * The viewer's 自选 pieces out of the shop this match (MatchInfoModel `diyBanned`): one line under 本局禁用干员, or nothing.
 * @param {{ model: MatchInfoModel, class?: string }} props
 */
export function DiyBannedLine({ model, class: cls = 'brief-banned__diy' }) {
  const list = model?.diyBanned || [];
  if (!list.length) return null;
  return html`<p class=${cls} data-testid="diy-banned"><span class="diybanned__tag">${t('自选')}</span>
    ${t('{names}的盟约本局全部禁用，不会出现在你的商店', { names: list.map((x) => dn(x.name)) })}</p>`;
}

/**
 * The box beside a bond's tooltip: its banned members (the badge's count), each with avatar, name and bonds (the hovered
 * one highlighted); null when none are banned.
 * @param {any} bond @param {MatchInfoModel} model @param {Set<string>} banned
 */
function BondBannedAside(bond, model, banned) {
  const ids = (Array.isArray(bond.visibleMembers) ? bond.visibleMembers : []).filter((id) => banned.has(id));
  if (!ids.length) return null;
  const nameOf = new Map(model.bonds.map((b) => [b.bondId, b.name]));
  return html`<div class="brief-bantip">
    <div class="brief-bantip__h">${t('本局禁用干员')}</div>
    ${ids.map((id) => {
      const c = data.lookup('chess', id);
      const bonds = (Array.isArray(c?.bonds) ? c.bonds : []).filter((b) => nameOf.has(b));
      return html`<div key=${id} class="brief-bantip__op" data-chess=${id}>
        <${UnitThumb} kind="chess" ownerId=${null} id=${id} size="xs" showTier=${false} />
        <div class="brief-bantip__txt"><b>${c?.name || id}</b>
          <span>${bonds.map((b, i) => html`${i ? ' · ' : ''}<span class=${cx(b === bond.bondId && 'is-this')}>${nameOf.get(b)}</span>`)}</span></div>
      </div>`;
    })}
  </div>`;
}

/**
 * 确认本局信息's heading: the leader's portrait at the left of the title (official-pages `.setup-speaker`).
 * Only the iso briefing (screens/briefing.js) uses it; the classic one keeps its plain title.
 * @param {{ label: any }} props
 */
export function SetupTitle({ label }) {
  return html`<span><span class="setup-speaker" aria-hidden="true"></span>${label}</span>`;
}

/**
 * One row of bond discs (核心盟约 / 附加盟约): a greyed disc (✕) for a bond in the drawn set D or one the mode never
 * activates, the red badge with its banned members, a red ring on an enabled bond that lost members; the tooltip says
 * which (briefingBondTip). A bond with banned members lists them in a second box beside the tooltip (BondBannedAside).
 * `compactLegend` (the iso initial briefing's two-column layout): the legend moves from its own line under the rows
 * into a small hover note on the 核心盟约 heading, and the enabled bonds come first. Off (the classic briefing): the
 * row is exactly what it was.
 * @param {{ title: string, micro: string, bonds: any[], model: MatchInfoModel, compactLegend?: boolean }} props
 */
export function MatchBondRow({ title, micro, bonds, model, compactLegend = false }) {
  const m = data.get('assets');
  const banned = new Set(model.banned);
  const rank = b => ({ drawn: 1, off: 2 })[model.stateOf(b.bondId)] ?? 0;
  const ordered = compactLegend ? [...bonds].sort((a, b) => rank(a) - rank(b)) : bonds;
  return html`<div class="brief-bonds">
    <h3 class="brief-h"><span>${title}</span><${MicroLabel}>${micro}</${MicroLabel}>
      ${compactLegend ? html`<${Tooltip} text=${t('灰色：部分盟约所含干员阵容不完整（仍可通过其他盟约的干员或装备激活）') + (model.sets.off.size ? t('，或本模式禁用') : '')}>
        <span class="brief-h__legend" tabindex="0"><i></i>${t('部分盟约所含干员阵容不完整')}</span><//>` : null}
    </h3>
    <div class="brief-bonds__row">
      ${ordered.map((b) => {
        const state = model.stateOf(b.bondId);
        const off = !!state;
        const bannedN = model.perBond.get(b.bondId) || 0;
        return html`<${Tooltip} key=${b.bondId} text=${briefingBondTip(b.name, state, bannedN)}
          aside=${bannedN > 0 ? BondBannedAside(b, model, banned) : null}>
          <div class=${cx('brief-bond', off && 'is-off', state === 'drawn' && 'is-incomplete', !off && bannedN > 0 && 'is-partial')} data-bond=${b.bondId}>
            <${BondDisc} name=${b.name} icon=${bondIconUrl(m, b.bondId)} active=${!off} disabled=${off} tier=${off ? 0 : (b.thresholds?.length || 1)}
              maxTier=${Math.max(1, b.thresholds?.length || 1)} size="md" />
            ${bannedN > 0 ? html`<span class="brief-bond__ban num"><${Icon} name="user" />${bannedN}</span>` : null}
          </div>
        <//>`;
      })}
    </div>
  </div>`;
}

/**
 * The legend under the bond rows ("或本模式禁用" only when the mode switches bonds off).
 * @param {{ model: MatchInfoModel }} props
 */
export function MatchLegend({ model }) {
  return html`<p class="brief-legend"><span class="brief-legend__off"></span>${t('灰色：部分盟约所含干员阵容不完整（仍可通过其他盟约的干员或装备激活）')}${model.sets.off.size ? t('，或本模式禁用') : ''} · <span class="brief-legend__ban"><${Icon} name="user" /></span>${t('该盟约中无法出现的干员数')}</p>`;
}

/**
 * The banned operators grouped by the bonds that exclude them (the iso initial briefing's `grouped` list): each group
 * is the roster of one disabled core bond — or, when no core excludes them, of every excluded additional bond that
 * contains them — with its discs above the avatars. Latest bans first.
 * @param {MatchInfoModel} model
 */
export function bannedOperatorGroups(model) {
  const groups = new Map();
  for (const id of [...model.banned].reverse()) {
    const disabled = model.bonds.filter(b => model.stateOf(b.bondId) && b.visibleMembers?.includes(id));
    // A disabled core excludes its whole roster; otherwise all excluded additional bonds explain the group.
    const core = disabled.filter(b => b.isCore);
    const bonds = core.length ? core : disabled;
    const key = bonds.map(b => b.bondId).join('|');
    if (!groups.has(key)) groups.set(key, { key, bonds, ids: [] });
    groups.get(key).ids.push(id);
  }
  return [...groups.values()];
}

/**
 * 本局禁用干员: the count and the greyed avatars by tier. `grouped` (the iso initial briefing) lists them per
 * excluding bond instead (bannedOperatorGroups); off, the flat grid is what it was.
 * @param {{ model: MatchInfoModel, grouped?: boolean }} props
 */
export function BannedOperators({ model, grouped = false }) {
  const { banned } = model;
  return html`<div class="brief-banned">
    <h3 class="brief-h"><span>${t('本局禁用干员')}</span><${MicroLabel}>BANNED OPERATORS</${MicroLabel}><b class="num brief-banned__n">${banned.length}</b></h3>
    ${banned.length && grouped ? html`<div class="brief-banned__groups">
      ${bannedOperatorGroups(model).map(group => html`<div class="brief-ban-group" key=${group.key}>
        ${group.bonds.length ? html`<div class="brief-ban-group__bonds">${group.bonds.map(b => html`<${Tooltip} key=${b.bondId} text=${briefingBondTip(b.name, model.stateOf(b.bondId), model.perBond.get(b.bondId) || 0)}>
          <div class="brief-bond is-off is-incomplete"><${BondDisc} name=${b.name} icon=${bondIconUrl(data.get('assets'), b.bondId)} disabled=${true} tier=${0} size="md" />
            <span class="brief-bond__ban" aria-hidden="true"></span></div><//>`)}</div>` : null}
        <div class="brief-banned__grid">${group.ids.map(id => html`<${UnitThumb} key=${id} kind="chess" ownerId=${null} id=${id} size="sm" dim=${false} />`)}</div>
      </div>`)}
    </div>` : banned.length ? html`<div class="brief-banned__grid">
      ${banned.map((id) => html`<${UnitThumb} key=${id} kind="chess" ownerId=${null} id=${id} size="sm" dim=${true} />`)}
    </div>` : html`<p class="t-dim">${t('本局没有禁用干员')}</p>`}
    <${DiyBannedLine} model=${model} />
  </div>`;
}

/**
 * The briefing's bonds and banned operators: 核心盟约, 附加盟约, the legend, 本局禁用干员.
 * @param {{ model: MatchInfoModel }} props
 */
export function MatchInfo({ model }) {
  if (model.duel) return html`<${BannedOperators} model=${model} />`;
  return html`<${MatchBondRow} title=${t('核心盟约')} micro="CORE BONDS" bonds=${model.core} model=${model} />
    <${MatchBondRow} title=${t('附加盟约')} micro="ADD-ON BONDS" bonds=${model.addon} model=${model} />
    <${MatchLegend} model=${model} />
    <${BannedOperators} model=${model} />`;
}

/**
 * The read-only match-info dialog (the strategy draft's 本局信息): MatchInfo in a Modal that 关闭, a tap outside or Esc
 * closes. `enemies` is the shared briefing enemy block; `status` (e.g. the draft's turn and countdown) sits left of 关闭.
 * @param {{ open: boolean, onClose: Function, model: MatchInfoModel|null, enemies?: any, status?: any }} props
 */
export function MatchInfoDialog({ open, onClose, model, enemies = null, status = null }) {
  return html`<${Modal} open=${open && !!model} onClose=${onClose} title=${t('本局信息')} micro="MATCH INFO" class="minfo-dlg"
    actions=${html`${status ? html`<div class="minfo-dlg__status" data-testid="match-info-status">${status}</div>` : null}
      <${Button} variant="secondary" icon="close" data-autofocus data-testid="match-info-close" onClick=${onClose}>${t('关闭')}<//>`}>
    ${open && model ? html`<div class=${cx('minfo-dlg__content', enemies && 'has-enemies')}>
      ${enemies ? html`<section class="minfo-dlg__enemies">${enemies}</section>` : null}
      <section class="minfo-dlg__bonds"><${MatchInfo} model=${model} /></section>
    </div>` : null}
  <//>`;
}

// ---- 规程 briefing blocks (upstream v0.4.2 ui/matchInfo.js, ported verbatim) ------------------------------
// What ui/regulationBriefing.js (the upstream 规程 briefing) draws. MatchBondGroups is the official two-core-group
// picker — the one that replaces our own ui/bondGroupPicker.js while 设置「经典界面」is off; both send the same
// g.bondGroup and never render at once. Upstream's MatchBondRow / MatchLegend / BannedOperators / MatchInfo are NOT
// ported (this build has its own), so nothing is redeclared and no 盟约 row changes.
export function RegulationHead({ title }) {
  return html`<h3 class="brief-h reg-h">
    <span class="reg-h__title">${title}</span>
    <span class="reg-chip" title=${t(REGULATION_BOND_LEGEND)}>
      <span class="brief-legend__off" aria-hidden="true"></span>
      <span class="reg-chip__txt">${t(REGULATION_LEGEND_CHIP)}</span>
    </span>
    <span class="reg-htools" aria-hidden="true"><i></i><i></i></span>
  </h3>`;
}

/**
 * The official 阵容不完整 corner of a bond the draw greyed (ui/outer img_bond_banned: a dark fold with two figures, on
 * the disc's top-right corner — recording BV13LWM6BEvY 0:12, no number on it); without the local art a CSS fold with a
 * person glyph (§37.200).
 */

export function BondLackTag() {
  const url = localAsset('ui/outer', 'img_bond_banned');
  return url
    ? html`<span class="bond__tag" style=${`--tag:url("${url}")`} aria-hidden="true"></span>`
    : html`<span class="bond__tag is-plain" aria-hidden="true"><${Icon} name="user" /></span>`;
}

/**
 * One row of bond discs (核心盟约 / 附加盟约): a greyed disc for a bond in the drawn set D (the official 阵容不完整
 * corner, BondLackTag) or one the mode never activates (✕); its tooltip says which and how many members cannot appear
 * (briefingBondTip), and its banned members are listed in a second box beside it (BondBannedAside). A lit disc has the
 * plain name and no box (perBond holds greyed bonds only; until §37.396 a red ring, the count and the list marked a lit
 * 规程 add-on whose members were banned through their cores). The disc carries no count since §37.200 (the official has none; the
 * count badge sat on the ✕). An enabled disc wears the version's lit ring (components.js bondFrame): 规程 the unbroken
 * 1_1, a 盟约 period N_N by the bond's first threshold, like an active disc in the match [ASSUMED for the 盟约 briefing:
 * no recording checked shows it; §37.342].
 * `head`: null keeps this h3; false omits it (a 规程 group panel titles itself once); a vnode replaces the h3.
 * @param {{ title: string, micro: string, bonds: any[], model: MatchInfoModel, onBond?: (id:string)=>void, head?: any }} props
 */

export function regulationCoreAbsent(model, bondId) {
  if (!model?.regulation || typeof bondId !== 'string') return false;
  const bond = model.bonds.find((b) => b && b.bondId === bondId);
  return !!bond?.isCore && !!model.stateOf(bondId);
}

/**
 * 规程 solo while INFO_CHECK runs: both groups in one panel under a single 核心盟约 header, side by side when the column
 * is wide enough. The active group is lit — the official teal box with its bar and ACTIVATED — and the other greyed (its
 * bonds are out of this match); a tap anywhere on the other group activates it instead, as often as the player likes
 * until 准备就绪, while 本局禁用干员 below follows each switch (the owner's recording of 2026-11-30, 0:04 – 0:36; the
 * server opens the briefing on group 1). The active group's discs open their bond cards; the other group's belong to
 * its switch (a button over the whole group).
 * @param {{ model: MatchInfoModel, onPick: Function, onBond?: Function, disabled?: boolean, busy?: boolean }} o
 */

function regulationGroupPanels({ model, onPick, onBond, disabled, busy }) {
  const { groups, picked } = model.choice;
  const grouped = new Set(groups.flat());
  const rest = model.core.filter((b) => !grouped.has(b.bondId));
  return html`<div class="brief-bond-groups reg-panels" data-testid="bond-groups">
    <${RegulationHead} title=${t('核心盟约')} />
    <p class="brief-bond-groups__hint">${t(BOND_GROUP_HINT)}</p>
    ${groups.map((ids, idx) => {
      const on = picked === idx;
      return html`<div class=${cx('brief-bond-group', 'reg-group', on && 'is-on')} key=${idx} data-testid=${`bond-group-${idx}`} data-on=${on ? '1' : '0'}>
        <${MatchBondRow} head=${false} title="" micro="CORE BONDS"
          bonds=${ids.map((id) => model.core.find((b) => b.bondId === id)).filter(Boolean)} model=${model} onBond=${on ? onBond : null} />
        ${on ? html`<span class="reg-group__done" aria-hidden="true"><i class="reg-group__tick"></i>ACTIVATED</span>` : null}
        <button type="button" class="reg-group__pick" data-testid=${`bond-group-pick-${idx}`} aria-pressed=${on ? 'true' : 'false'}
          disabled=${on || disabled || busy} onClick=${() => onPick(idx)}
          aria-label=${on ? t(N_('第 {n} 组'), { n: idx + 1 }) : t(N_('激活第 {n} 组'), { n: idx + 1 })}></button>
      </div>`;
    })}
    ${rest.length ? html`<${MatchBondRow} head=${false} title=${t('核心盟约')} micro="CORE BONDS" bonds=${rest} model=${model} onBond=${onBond} />` : null}
  </div>`;
}

/**
 * Solo regulation's two core groups; otherwise (a settled choice outside the briefing, or no choice) the ordinary core
 * row. `choosing`: the INFO_CHECK briefing, where the groups stay switchable after the (server's default) pick.
 * `onBond` opens the card from every disc. `panels` is the 规程 briefing only: one header, the groups side by side.
 */

export function MatchBondGroups({ model, onPick, onBond, disabled = false, busy = false, panels = false, choosing = false }) {
  const open = !!model.choice && (model.choice.picked === null || choosing);
  if (!open) {
    if (panels) {
      return html`<${MatchBondRow} title=${t('核心盟约')} micro="CORE BONDS" bonds=${model.core} model=${model} onBond=${onBond}
        head=${html`<${RegulationHead} title=${t('核心盟约')} />`} />`;
    }
    return html`<${MatchBondRow} title=${t('核心盟约')} micro="CORE BONDS" bonds=${model.core} model=${model} onBond=${onBond} />`;
  }
  if (panels) return regulationGroupPanels({ model, onPick, onBond, disabled, busy });
  const grouped = new Set(model.choice.groups.flat());
  const rest = model.core.filter(b => !grouped.has(b.bondId));
  return html`<div class="brief-bond-groups" data-testid="bond-groups">
    <p class="brief-bond-groups__hint">${t(BOND_GROUP_HINT)}</p>
    ${model.choice.groups.map((ids, idx) => {
      const on = model.choice.picked === idx;
      return html`<div class="brief-bond-group" key=${idx}>
        <${MatchBondRow} title=${t(N_('第 {n} 组'), { n: idx + 1 })} micro="CORE BONDS"
          bonds=${ids.map(id => model.core.find(b => b.bondId === id)).filter(Boolean)} model=${model} onBond=${onBond} />
        <${Button} variant="primary" active=${on} disabled=${on || disabled || busy} loading=${busy && !on} data-testid=${`bond-group-${idx}`}
          onClick=${() => onPick(idx)}>${t(N_('激活第 {n} 组'), { n: idx + 1 })}<//>
      </div>`;
    })}
    ${rest.length ? html`<${MatchBondRow} title=${t('核心盟约')} micro="CORE BONDS" bonds=${rest} model=${model} onBond=${onBond} />` : null}
  </div>`;
}

/**
 * The legend under the bond rows ("或本模式禁用" only when the mode switches bonds off; the count of a bond's members
 * that cannot appear is in its tooltip since §37.200).
 * @param {{ model: MatchInfoModel }} props
 */

export function BannedThumb({ id }) {
  const url = localAsset('ui/outer', 'img_chess_banned');
  const badge = url
    ? html`<span class="uthumb__ban" style=${`--ban:url("${url}")`} aria-hidden="true"></span>`
    : html`<span class="uthumb__ban is-plain" aria-hidden="true">✕</span>`;
  return html`<${UnitThumb} kind="chess" ownerId=${null} id=${id} size="sm" dim=${true} class="uthumb--banned" badge=${badge} />`;
}

/**
 * 规程 本局禁用干员: each GREYED bond that lost members, then those operators (tier order of `model.banned`). Only a greyed
 * bond (drawn or mode-off) gets a group, core rows first: the official briefing never lists a banned operator under a lit
 * bond (recording BV1hmWL6fEmQ 0:13–0:40; the owner, 2026-11-30: 「灰掉的盟约可能不是全ban，但是没灰的一定不会有人被ban」)
 * — an operator banned through its greyed cores (core-priority, §37.211) is not shown under its lit add-on. An operator of
 * two greyed bonds is listed under each (the recording repeats them). Ids under no greyed bond stay, with no invented header.
 * Each operator is a BannedThumb and a bond of the drawn set keeps the official 阵容不完整 corner here as in its row
 * (recording BV1hmWL6fEmQ 0:13; until round 83 small dim avatars with no mark under a ✕ disc — GitHub report
 * 「没有显示ban了哪些」). The flat BannedOperators grid is unchanged (the draft dialog and every other version).
 * @param {{ model: MatchInfoModel, onBond?: (id:string)=>void }} props
 */

export function BannedByBond({ model, onBond }) {
  const banned = model?.banned || [];
  const order = new Map(banned.map((id, i) => [id, i]));
  const claimed = new Set();
  const groups = [];
  for (const bond of [...(model?.core || []), ...(model?.addon || [])]) {
    if (!model.stateOf?.(bond.bondId)) continue; // a lit bond lists nobody
    const members = (Array.isArray(bond.visibleMembers) ? bond.visibleMembers : [])
      .filter((id) => order.has(id))
      .sort((a, b) => order.get(a) - order.get(b));
    if (!members.length) continue;
    for (const id of members) claimed.add(id);
    groups.push({ bond, members });
  }
  const rest = banned.filter((id) => !claimed.has(id));
  const m = data.get('assets');
  return html`<div class="brief-banned reg-banned">
    <${RegulationHead} title=${t('本局禁用干员')} />
    ${banned.length ? html`<div class="reg-banned__groups">
      ${groups.map(({ bond, members }) => {
        const state = model.stateOf(bond.bondId);
        const off = !!state;
        const bannedN = model.perBond.get(bond.bondId) || 0;
        return html`<div class="reg-banned__group" key=${bond.bondId} data-bond=${bond.bondId}>
          <${Tooltip} text=${briefingBondTip(bond.name, state, bannedN, model.regulation && bond.isCore)}>
            <div class="reg-banned__disc">
              <${BondDisc} name=${bond.name} icon=${bondIconUrl(m, bond.bondId)} active=${!off} disabled=${off} minCount=${bond.thresholds?.[0] ?? 0}
                size="md" onClick=${onBond ? () => onBond(bond.bondId) : undefined}
                cross=${state === 'off'} tag=${state === 'drawn' ? html`<${BondLackTag} />` : null} />
            </div>
          <//>
          <div class="reg-banned__ops">
            ${members.map((id) => html`<${BannedThumb} key=${bond.bondId + ':' + id} id=${id} />`)}
          </div>
        </div>`;
      })}
      ${rest.length ? html`<div class="reg-banned__rest" data-testid="banned-rest">
        ${rest.map((id) => html`<${BannedThumb} key=${id} id=${id} />`)}
      </div>` : null}
    </div>` : html`<p class="t-dim">${t('本局没有禁用干员')}</p>`}
    <${DiyBannedLine} model=${model} />
  </div>`;
}

/**
 * The briefing's bonds and banned operators: 核心盟约, 附加盟约, the legend, 本局禁用干员.
 * @param {{ model: MatchInfoModel, onBond?: (id:string)=>void }} props
 */

/** The existing bond card above match information, with nested Escape/focus handling (#915).
 * Preparation callers omit onMember: the member grid stays informational until the battle detail panel is available.
 * @param {{ bondId: string|null, onClose: Function, entry?: any, priv?: any, banned?: string[], off?: boolean,
 *   owner?: string|null, ownerId?: string|null, morphMode?: string, onMember?: (id:string, items?:string[]|null, standInFor?:string|null, diy?:any)=>void }} props
 */
export function MatchBondDialog({ bondId, onClose, ...props }) {
  const box = useRef(null);
  useModalFocus(!!bondId, onClose, box);
  if (!bondId) return null;
  return html`<div class="modal match-bond-modal" role="presentation"
    onMouseDown=${e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref=${box} class="match-bond-dialog" tabindex="-1">
      <${BondPopup} bondId=${bondId} onClose=${onClose} modal=${true} ...${props} />
    </div>
  </div>`;
}
