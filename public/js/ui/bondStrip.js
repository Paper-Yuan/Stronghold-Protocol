// Bond strip (active-bond discs under the top bar) and the bond detail popup: the key facts first (user playtest #2
// item 9: name, members in play / next threshold, layers, reached tier and its threshold row, the current effect with
// layer-resolved numbers), then the full description and the member list with owned / on-board state — operators that
// are members through 变形同构体 included (tagged 同构, gameLogic bondMembers; such a row opens the wearer's card with its
// items: the pair and the granted chip), so the list's count agrees with 在场 (a bond the mode never activates says
// 本局禁用 — gameLogic modeOffBonds). A core bond whose count holds 调和's +1 (the view entry's `harmony`, sent by the
// server — server/match/bondsMeta.js; never re-derived here) says so: 在场 n（含调和 +1）, and a 调和 row heads the member
// list naming the 调和 operators on that board (gameLogic harmonyMembers: 缪尔赛思 …; a tap opens the first one's card) —
// the +1 used to read as a miscount (GitHub issue #1, DESIGN §21.26). Opened from the detail panel's bond chips it docks
// beside that panel (`beside`: the panel's side).
// Research 06 §11.1: round mint discs, stack count over the disc, name below, sorted by stacks; grey =
// present but inactive; in 联防 / boss rounds the strip is dimmed ("层数叠加已禁用"). A bond the mode never activates
// that the player has members of (the server's `off` entry — server/match/bondsMeta.js offBondCounts: 标准's 投资人 奇迹
// 突袭 独行 …) comes last as a grey disc with ✕ and 本局禁用 under it instead of its count (community reports
// 「投资人等在休整区就能生效的盟约不生效」 / 「…不会触发斯卡蒂与异德的突袭」: the bond just vanished, 0.1.3). The popup's 成员
// header counts the hand members too for a bond that counts the hand (投资人 远见 奇迹: gameLogic memberHeadCount), as 在场
// already did.
// Watching a teammate (DESIGN §20.15, ui/watchBonds.js) the strip and the popup show THAT player's bonds and layers:
// the strip carries an amber "👁 name" tag (`owner`, the observing pill's spelling, research 09 §3.1) and amber rings,
// the popup a "👁 name 的盟约" line; its member list reads the teammate's operators on the field — in prep their bench
// too, counted like their own popup counts it (ui/watchBonds.js ownerBoard: hand / temp by the scout's `area`, GitHub
// #385); a battle sends no bench.
// 0.2.0 补位: a member the player fields as its stand-in (the own m.private.standIns; a teammate's unit that says so —
// UnitInfo `standInFor`) is drawn as the stand-in — avatar, name, a small 「替补」 mark on the thumbnail — and its row
// opens the stand-in's card (gameLogic memberStandIn; the owner's recall of the official mode, 2026-10-06).
// 0.2.1 自选编队 (the owner's report of 2026-10-07): each 自选 pick of the player (m.private.diy) is a row of every bond its
// operator carries — the operator's name and portrait with the 「自选」 tag, dimmed until owned (not bought, or not in the
// shop yet), ✕ when all its bonds are off this match (m.private.diyBanned) — and opens the operator's card; a watched
// teammate's 自选 pieces on the field are rows too (their picks are not sent), opening THEIR operator's card (the unit's
// pick goes with onMember: never the empty 甄选干员 slot's card). A 自选 piece that is a member through 变形同构体 shows its
// operator too, with the 「同构」 tag (#846: it showed the empty slot's 「甄」).

import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html, BondDisc, Icon, MicroLabel, Tooltip } from './components.js';
import { RichText, UnitThumb, BondGlyph, GIcon } from './gameComponents.js';
import { sortBonds, bondMembers, nextThreshold, bondTier, harmonyMembers, HARMONY_BOND, memberHeadCount, briefingBondTip, diyGetter, diyRecordFor, memberStandIn, standInForText } from './gameLogic.js';
import { formatBondEffect } from './richText.js';
import { OverlimitValueLine } from './overlimitBondText.js';
import { bondIconUrl } from './assetUrls.js';
import { data, getBond } from '../data.js';
import { loadPref, savePref } from '../store.js';
import { t, tc, tParts, tName } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/** The "👁 name" tag of a teammate's strip (DESIGN §20.15). */
function OwnerTag({ owner }) {
  return html`<span class="bstrip__owner" title=${t('正在查看 {owner} 的盟约', { owner })} data-owner=${owner}>
    <${GIcon} name="eye" class="bstrip__eye" /><${MicroLabel}>${owner}</${MicroLabel}>
  </span>`;
}

/** 横向滚动容器：条体自己就是原生横向滚动盒（触屏 / 滚轮 / 触控板直接滚），另外给鼠标加了「按住左右拖」。
 *  两侧不再有 ‹ › 键（业主 2026-10-29 删除）；条体过长时由 data-edge 让左右两端淡出，到头的那一侧淡入。
 *  用外层容器 + querySelector 拿真正的滚动元素（条体是 BondStrip 画的兄弟节点）。 */
export function BondScroller({ count, children }) {
  const box = useRef(null);
  const drag = useRef(null);
  const swallowed = useRef(false);
  const [edge, setEdge] = useState('');
  const viewport = () => (box.current ? box.current.querySelector('.bstrip') : null);

  useEffect(() => {
    const el = viewport();
    if (!el) return undefined;
    const update = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      const next = left && right ? 'both' : left ? 'left' : right ? 'right' : '';
      setEdge((old) => (old === next ? old : next));
    };
    // 渲染本身也可能改变槽位宽度：在观察器回调之后的下一次帧再量，避免备战期 ResizeObserver 循环告警。
    let frame = null;
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => { frame = null; update(); });
    }) : null;
    observer?.observe(el);
    for (const child of el.children) observer?.observe(child);
    el.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      observer?.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      el.removeEventListener('scroll', update);
    };
  }, [count]);

  // 鼠标按住左右拖（触屏交给原生 pan-x；按钮上的轻点仍然照常打开盟约弹窗，拖过 4px 就当滑动、吞掉那次 click）。
  const onPointerDown = (e) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const el = viewport();
    if (!el) return;
    drag.current = { id: e.pointerId, x: e.clientX, left: el.scrollLeft, moved: false, el };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!(e.buttons & 1)) { drag.current = null; box.current?.classList.remove('is-dragging'); return; }
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 4) {
      d.moved = true;
      box.current?.classList.add('is-dragging');
      try { box.current?.setPointerCapture?.(e.pointerId); } catch { /* not capturable: the pointerup below still ends it */ }
    }
    if (!d.moved) return;
    d.el.scrollLeft = d.left - dx;
    e.preventDefault();
  };
  const endDrag = (e) => {
    const d = drag.current;
    if (!d || (e && d.id !== e.pointerId)) return;
    if (d.moved) {
      swallowed.current = true;
      setTimeout(() => { swallowed.current = false; }, 0);
    }
    drag.current = null;
    box.current?.classList.remove('is-dragging');
  };

  return html`<div class="bstrip-scroll" ref=${box} data-edge=${edge || null}
      onPointerDown=${onPointerDown} onPointerMove=${onPointerMove}
      onPointerUp=${endDrag} onPointerCancel=${endDrag}
      onDragStart=${(e) => e.preventDefault()}
      onClickCapture=${(e) => { if (swallowed.current) { e.preventDefault(); e.stopPropagation(); } }}>
    ${children}
  </div>`;
}

/**
 * The top bar's discs on the event's own art (round 11; UI 移植 B 阶段并入 iso initial):
 * `bond_board/<N>_<k>.png` (77 × 77: grey `1_0`, full `1_1`, and the 2 / 3 / 4-segment rings with k lit) and the centre
 * glyph `icon_<bondId>.png`. OUR binding of the states: N = the members the first tier needs (capped at 4), k = the
 * members on the field toward it (scaled into 4 when it needs more), an active bond the full `N_N` disc; no member
 * toward it `1_0`. The original's own rule is not in the packs.
 * @param {number} count members on the field
 * @param {number[]} thresholds the bond's tier thresholds
 * @param {boolean} active
 * @returns {string} the `<N>_<k>` file stem
 */
export function bondBoardKey(count, thresholds, active) {
  const need = Math.max(1, Number(Array.isArray(thresholds) && thresholds.length ? thresholds[0] : 1) || 1);
  const n = Math.min(4, need);
  if (active) return `${n}_${n}`;
  const have = Math.max(0, Number(count) || 0);
  const k = Math.min(n - 1, need <= 4 ? have : Math.floor((have * 4) / need));
  return n === 1 || k <= 0 ? '1_0' : `${n}_${k}`;
}
/** 绝对 URL 根（**懒算**：模块在 Node 里被单测 import 时没有 `location`，顶层 `new URL` 会直接抛）。 */
const boardRoot = () => (globalThis.location?.origin || '') + '/ui-art-20261112-r1/img/official/hub/ac/battle/bond_board/';
const boardUrl = (key) => `${boardRoot()}${key}.png`;

/** The strip's dock: the fold key and the panel that folds (the original's `BondDock`, ui/bondStrip.js — the strip
 *  stays mounted while folded, so live counts and the horizontal scroll survive reopening). */
export function BondDock({ children }) {
  const [folded, setFolded] = useState(() => loadPref('bondStripFolded', false) === true);
  const dockRef = useRef(null);
  useEffect(() => {
    const dock = dockRef.current;
    const band = dock?.closest('.gm__hud')?.querySelector('.gtop__band');
    if (!dock || !band) return;
    const position = () => {
      const here = dock.getBoundingClientRect();
      const top = band.getBoundingClientRect();
      dock.style.setProperty('--bstrip-dock-x', `${top.left + top.width / 2 - here.left}px`);
      dock.style.setProperty('--bstrip-dock-y', `${top.bottom - here.top + 24}px`);
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(dock);
    observer.observe(band);
    window.addEventListener('resize', position);
    return () => { observer.disconnect(); window.removeEventListener('resize', position); };
  }, []);
  const toggle = (event) => {
    event.stopPropagation();
    const next = !folded;
    savePref('bondStripFolded', next);
    setFolded(next);
  };
  return html`<div ref=${dockRef} class=${cx('bstrip-dock', folded && 'is-folded')}>
    <div class="bstrip-dock__panel" inert=${folded} aria-hidden=${folded ? 'true' : null}>${children}</div>
    <button type="button" class="bstrip-dock__toggle" aria-expanded=${!folded}
        aria-label=${folded ? t('展开盟约栏') : t('收起盟约栏')}
        title=${folded ? t('展开盟约栏') : t('收起盟约栏')}
        onPointerDown=${(event) => event.stopPropagation()}
        onKeyDown=${(event) => { if (event.key === ' ' || event.key === 'Enter') event.stopPropagation(); }} onClick=${toggle}>
      <span class="bstrip-dock__triangle" aria-hidden="true"></span><span class="bstrip-dock__label">${t('盟约')}</span>
    </button>
  </div>`;
}

/**
 * @param {{ bonds: any[], layersDisabled?: boolean, onOpen:(bondId:string)=>void, openId?: string|null,
 *   owner?: string|null }} props — owner: the watched teammate's name (null = your own bonds)
 */
export function BondStrip({ bonds, layersDisabled = false, onOpen, openId = null, owner = null }) {
  const sorted = sortBonds(bonds, (id) => getBond(id));
  if (!sorted.length) {
    return html`<${BondDock}><div class=${cx('bstrip', 'bstrip--empty', owner && 'is-other')} data-owner=${owner || null}>
      ${owner ? html`<${OwnerTag} owner=${owner} />` : html`<${MicroLabel}>BONDS</${MicroLabel}>`}<span>${owner ? t('{owner} 尚未激活盟约', { owner }) : t('部署干员以激活盟约')}</span></div><//>`;
  }
  const m = data.get('assets');
  const shown = sorted;
  const strip = html`<div tabindex="0" class=${cx('bstrip', layersDisabled && 'is-frozen', owner && 'is-other')} role="list"
      aria-label=${owner ? t('{owner} 的盟约', { owner }) : t('我的盟约')} data-owner=${owner || null}>
    ${owner ? html`<${OwnerTag} owner=${owner} />` : null}
    ${shown.map((b) => {
    const rec = getBond(b.bondId);
    const th = Array.isArray(b.thresholds) && b.thresholds.length ? b.thresholds : rec?.thresholds || [];
    if (b.off) {
      // a bond the mode never activates, with members: the briefing's grey ✕ disc, no stack count, 本局禁用 under it
      const name = rec?.name || b.bondId;
      return html`<div key=${b.bondId} role="listitem" data-bond=${b.bondId} data-off="1"
            class=${cx('bslot', 'is-off', openId === b.bondId && 'is-open')}>
          <${BondDisc} name=${name} icon=${bondIconUrl(m, b.bondId)} board=${boardUrl('1_0')} tier=${0} maxTier=${Math.max(1, th.length)} active=${false}
            disabled=${true} size="sm" showName=${true} layersDisabled=${layersDisabled} onClick=${() => onOpen(b.bondId)}
            title=${t('{tip} · {n} 名成员', { tip: briefingBondTip(name, 'off'), n: b.count ?? 0 })} />
          <span class="bslot__count bslot__off">${t('本局禁用')}</span>
        </div>`;
    }
    const next = nextThreshold(b.count ?? 0, th);
    return html`<div key=${b.bondId} role="listitem" data-bond=${b.bondId} data-harmony=${b.harmony > 0 ? b.harmony : null}
          class=${cx('bslot', b.active && 'is-active', openId === b.bondId && 'is-open')}>
        <${BondDisc} name=${rec?.name || b.bondId} icon=${bondIconUrl(m, b.bondId)} board=${boardUrl(bondBoardKey(b.count, th, !!b.active))}
          layers=${rec?.noStack ? undefined : Math.max(0, (b.layers ?? 0) - (b.tempLayers ?? 0))} temporaryLayers=${b.tempLayers ?? 0}
          tier=${b.tier ?? 0} maxTier=${Math.max(1, th.length)} active=${!!b.active} size="sm" showName=${true}
          layersDisabled=${layersDisabled} onClick=${() => onOpen(b.bondId)}
          title=${`${rec?.name || b.bondId} ${b.count ?? 0}/${next ?? th[th.length - 1] ?? '-'}${b.harmony > 0 ? t('（含调和 +{harmony}）', { harmony: b.harmony }) : ''}`} />
        <span class=${cx('bslot__count', 'num', next == null && 'is-max')}>${b.count ?? 0}<small>/${next ?? th[th.length - 1] ?? '-'}</small></span>
      </div>`;
  })}
  </div>`;
  const content = html`<${BondScroller} count=${sorted.length}>${strip}<//>`;
  const body = layersDisabled ? html`<${Tooltip} text=${t('层数叠加已禁用')} placement="bottom">${content}<//>` : content;
  return html`<${BondDock}>${body}<//>`;
}

/**
 * 盟约弹窗里的「盟约效果」描述节点。
 * 业主 2026-11-01：超限局里盟约文本**只强调数值片段**，而且分色逻辑只有一份 —— 超限局渲染共享模块
 * ui/overlimitBondText.js 的 `OverlimitValueLine`（数值片段带那个共享强调类，其余纯文本，
 * 颜色规则只有 css/components.css 那一条），与 S.W.E.E.P. 报告的强化行是同一个组件、同一套片段序列。
 * 非超限局（普通 / 湮灭 / 炸惊）**逐字节不变**：仍是原来的 `<RichText as="p" class="bpop__desc">` 节点
 * （同一个组件、同一组 props，`test/ui/overlimit-bond-text.test.js` 拿它与改动前那一行 deepEqual）。
 * @param {string} text 盟约描述原文（bonds.json 的 descRaw，可带官方样式标记与换行）
 * @param {boolean} [overlimit] 本局是否超限（`m.public.isInfinite`）
 */
export function bondDescNode(text, overlimit = false) {
  return overlimit
    // `rt` 与 RichText 自己拼的类名一致（css/screens/game-panels.css 的 `.rt { white-space: normal; }`），版式不掉
    ? html`<${OverlimitValueLine} text=${text} class="rt bpop__desc" />`
    : html`<${RichText} as="p" text=${text} class="bpop__desc" />`;
}

/**
 * Bond detail popup.
 * @param {{ bondId: string, entry?: any, priv?: any, banned?: string[], onClose: Function,
 *   onMember?: (chessId:string, items?:string[]|null, standInFor?:string|null, diy?:any)=>void,
 *   place?: 'left'|'beside'|'besideR'|'right'|null, over?: boolean, beside?: 'left'|'right'|null, owner?: string|null,
 *   off?: boolean, overlimit?: boolean }} props —
 *   `place`: where it opens (gameLogic bondPopupPlace; `beside: 'left'` = the older spelling of 'beside'); `over`: above the
 *   detail card; `owner`: the watched teammate's name (`entry` / `priv` are then theirs: ui/watchBonds.js); `onMember`
 *   gets a 变形同构体 row's item ids too (its card shows the pair and the granted chip), null for a plain member, and a
 *   stand-in row's `standInFor` (0.2.0 补位: a teammate's card then shows the stand-in too), and a teammate's 自选 row's
 *   pick (`diy`, its unit's: the card composes their operator; the own rows' card reads m.private.diy); `off`: the
 *   mode never activates this bond (gameLogic modeOffBonds — 标准's 10 inactive bonds): 本局禁用 instead of 未激活, with a
 *   note, no 在场 count and no 当前效果 block (its numbers would promise an effect the mode never gives; the bond text stays).
 *   `entry.harmony` (the server's bond views: the +1 调和 added to `count`): 在场 n（含调和 +1） and the 调和 row.
 *   `overlimit`: 超限局 (`m.public.isInfinite`) — the 盟约效果 text goes through the shared value-accent renderer
 *   (`bondDescNode`); every other mode keeps the plain RichText, byte for byte.
 */
export function BondPopup({ bondId, entry, priv, banned = [], onClose, onMember, place = null, over = false, beside = null, owner = null, ownerId, off = false, morphMode = 'official', zjCombos = null, overlimit = false }) {
  const b = getBond(bondId);
  if (!b) return null;
  const count = entry?.count ?? 0;
  const layers = entry?.layers ?? 0;
  const th = Array.isArray(entry?.thresholds) && entry.thresholds.length ? entry.thresholds : b.thresholds || [];
  const tier = off ? 0 : entry?.tier ?? bondTier(count, th, b.maxCount);
  const active = !off && (entry ? !!entry.active : tier > 0);
  // (自选 pieces are their operators: the own ones by m.private.diy, a watched teammate's by the pick its unit carries)
  const dd = { chess: data.get('chess'), backups: data.get('backups') };
  const getChess = diyGetter((id) => data.lookup('chess', id), priv, dd);
  const pieceRecord = (p) => (p && p.diy && typeof p.diy === 'object' ? diyRecordFor(data.lookup('chess', p.id), p.diy, dd) : null) || getChess(p.id);
  const members = bondMembers(b, priv, banned, getChess, (id) => data.lookup('items', id), pieceRecord, morphMode, zjCombos);
  // 补位: the stand-in a row shows (a 自选 row — a member, or one through 变形同构体 with its record `rec` — is its operator already)
  const rawChess = (id) => data.lookup('chess', id);
  const siOf = (mb) => (mb.diy || mb.rec ? null : memberStandIn(priv, rawChess(mb.id), data.get('backups'), rawChess));
  const countsHand = entry?.countsHand ?? b.countsHand;
  const next = nextThreshold(count, th);
  const hasNow = !off && !!(b.effectDescRaw || b.effectDesc);
  const at = place || (beside === 'left' ? 'beside' : 'left');
  // 调和's +1 in this count (the server's word), and the 调和 operators on that board who give it
  const harmony = !off && Number.isInteger(entry?.harmony) && entry.harmony > 0 ? entry.harmony : 0;
  const harmonyBy = harmony ? harmonyMembers(priv, getChess).map((x) => {
    const si = memberStandIn(priv, rawChess(x.id), data.get('backups'), rawChess);
    return si ? { ...x, name: si.name } : x;
  }) : [];
  const harmonyName = getBond(HARMONY_BOND)?.name || tName('调和');
  const harmonyText = harmonyBy.length ? t('{names} 在场：核心盟约激活人数 +{harmony}', { names: harmonyBy.map((x) => x.name), harmony })
    : t('{harmonyName}已激活：核心盟约激活人数 +{harmony}', { harmonyName, harmony });
  return html`<div class=${cx('bpop', 'brackets', `bpop--${at}`, over && 'is-over', owner && 'is-other')} data-place=${at} data-owner=${owner || null}
      role="dialog" aria-label=${owner ? t('{owner} 的盟约：{name}', { owner, name: b.name }) : t('盟约：{name}', { name: b.name })}>
    <button type="button" class="bpop__close" aria-label=${t('关闭')} onClick=${onClose}><${Icon} name="close" /></button>
    <header class="bpop__head">
      <div class=${cx('bpop__disc', active && 'is-active')}><${BondGlyph} bondId=${bondId} /></div>
      <div class="bpop__titles">
        <${MicroLabel} tone="mint">${b.isCore ? t('CORE BOND // 核心盟约') : t('ADD-ON BOND // 附加盟约')}</${MicroLabel}>
        ${owner ? html`<span class="bpop__owner"><${GIcon} name="eye" />${tParts('{owner} 的盟约', { owner: html`<b>${owner}</b>` })}</span>` : null}
        <h3 class="bpop__name">${b.name}</h3>
        <div class="bpop__facts">
          ${off ? null : html`<span>${t('在场')} <b class="num">${count}</b>${next != null ? html`<small class="num">/${next}</small>` : null}${countsHand ? html`<small>${t('（含整备区）')}</small>` : null}${harmony ? html`<small class="bpop__hnote" data-harmony=${harmony}>${t('（含{harmonyName} +{harmony}）', { harmonyName, harmony })}</small>` : null}</span>`}
          ${b.noStack ? html`<span>${t('层数不显示')}</span>` : html`<span>${t('层数')} <b class="num t-mint">${layers}</b></span>`}
          <span class=${active ? 't-mint' : 't-lo'}>${active ? (th.length > 1 ? t('已激活 · {tier} 阶', { tier }) : t('已激活')) : off ? t('本局禁用') : t('未激活')}</span>
        </div>
      </div>
    </header>
    ${off ? html`<p class="bpop__off" role="note">${t('本模式下该盟约不会激活（其干员仍可能因所属的其他盟约出现）')}</p>` : null}
    <div class="bpop__tiers">
      ${th.map((n, i) => html`<span key=${i} class=${cx('bpop__tier', i < tier && 'is-on')}><b class="num">${n}</b><small>${b.maxCount != null ? t('名及以下') : tc('bond-threshold', '名')}</small></span>`)}
    </div>
    ${hasNow ? html`<section class="bpop__sec bpop__sec--now">
      <h4>${t('当前效果')} ${b.noStack ? null : html`<small class="num">${t('（{layers} 层）', { layers })}</small>`}</h4>
      <${RichText} as="p" text=${formatBondEffect(b, layers)} class="bpop__desc" />
    </section>` : null}
    <section class="bpop__sec">
      <h4>${t('盟约效果')}</h4>
      ${bondDescNode(b.descRaw || b.desc, overlimit)}
    </section>
    <section class="bpop__sec">
      <h4>${t('成员')} <small>${memberHeadCount(members, countsHand)}/${members.length}</small></h4>
      ${harmony ? (harmonyBy.length
        ? html`<button type="button" class="bpop__harmony" data-harmony=${harmony} title=${harmonyText} onClick=${() => onMember?.(harmonyBy[0].id, null)}>
          <${BondGlyph} bondId=${HARMONY_BOND} /><b>${harmonyName} +${harmony}</b><span>${harmonyText}</span></button>`
        : html`<div class="bpop__harmony" role="note" data-harmony=${harmony} title=${harmonyText}>
          <${BondGlyph} bondId=${HARMONY_BOND} /><b>${harmonyName} +${harmony}</b><span>${harmonyText}</span></div>`) : null}
      <div class="bpop__members">
        ${members.map((mb) => {
          const si = siOf(mb);
          const name = si ? si.name : mb.name;
          const items = mb.granted && Array.isArray(mb.items) ? mb.items : null;
          return html`<button key=${mb.id} type="button" class=${cx('bpop__member', mb.onBoard && 'is-on', mb.owned && !mb.onBoard && 'is-owned', mb.banned && 'is-banned', mb.granted && 'is-granted', si && 'is-standin')}
              onClick=${() => (si ? onMember?.(mb.id, items, si.standInFor) : mb.pick ? onMember?.(mb.id, items, null, mb.pick) : onMember?.(mb.id, items))}
              data-granted=${mb.granted ? '1' : null} data-standin=${si ? si.charId : null} data-diy=${mb.diy ? mb.rec?.charId || '1' : null}
              title=${`${name}${si ? t('（{note}）', { note: standInForText(mb.name) }) : ''}${mb.granted ? t('（变形同构体：视为本盟约成员）') : ''}${mb.banned ? t('（本局禁用）') : mb.onBoard ? t('（在场）') : mb.owned ? t('（整备区）') : ''}`}>
            <${UnitThumb} kind="chess" id=${mb.id} ownerId=${ownerId ?? priv?.playerId} size="sm" dim=${!mb.owned || mb.banned} rec=${si || mb.rec || null} title=${name} />
            <span class="bpop__mname">${name}</span>
            ${mb.banned ? html`<span class="bpop__ban"><${Icon} name="close" /></span>` : null}
            ${mb.granted ? html`<span class="bpop__iso" aria-hidden="true">${t('同构')}</span>` : null}
            ${mb.diy ? html`<span class="bpop__iso bpop__diy" data-diy="1" aria-hidden="true">${t('自选')}</span>` : null}
          </button>`;
        })}
      </div>
    </section>
  </div>`;
}
