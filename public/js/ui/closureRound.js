// 规程 closure（「全能的」可露希尔）回合 / 阶段 / 作战结束弹窗 `.crs`（UI 移植 B 阶段，Lead 2026-12-06 交办）。
//
// 门控同 css/screens/regulation-theme.css：只有 `season === 'act3autochess'` + `theme === 'ac_s_closur'` 才用；
// `initial` / 四个盟约版本继续走 `ui/matchPopups.js` 的默认弹窗（逐字节不变）。
//
// 原版挂法（tmp/iso-server/public/js/ui-themes/20261112-r1/closure/js/ui/acClosureRound.js）：
// `matchPopups.js` 在主题开启时把 `RoundPopup` / `PhasePopup` / `BattleOverPopup` 换成 closure 的窗口版
// —— **同一批 props、同一位置**（`.mpop`，屏幕中央，pointer-events none）。
// 参考录像 07-04-02 101.1167–103.900 s：完整视觉 2.8 s，与服务端阶段时长无关。
//   故障条纹 → 窗口展开 → 立绘 / 贴纸 → 旧/新回合数字（.50 s）→ 收入闪光 / 金币碎片（.86 s）→ 保持
//   → 手形光标移向关闭键（2.30–2.60 s）→ 星星与 200 ms 溶解。
//
// 与原版的两处差异（都标 [ASSUMED]）：
//   1. **Spine 立绘不做**（SPEC §6 R4 / Lead 裁决）：`preloadClosureSpine` 与 `ClosureSpine` 不引入，窗口里
//      `.crs__fig` 位用静态 `ac_s_closur_spine.png` 落位。理由：商店已有两份 Spine 挂点（收起态 tab + 右下房间），
//      弹窗再挂第三份会让 1.38 MB json + 409 KB png 的加载/卸载在一次回合开始里打架；本机内存紧张。
//   2. 语音（closureVo）不做。

import { useEffect, useLayoutEffect, useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { t } from '../../../shared/i18n.js';
import { closureVo } from './closureVoice.js';
import { ShopUpFigure } from './shopUpFigure.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');
const two = (n) => String(Math.max(0, Math.trunc(Number(n) || 0)) % 100).padStart(2, '0');

/** 「生命值减少」 in every language: the words of `t('生命值减少 −{n}')` without the sign (the pill's icon takes its place). */
const lossWords = () => t('生命值减少 −{n}', { n: '\u0000' }).split('\u0000')[0].replace(/[−-]\s*$/, '').trim();

/** On screen until the out starts (ms), and the out. */
export const CLOSURE_ROUND_MS = 2600;
const LEAVE_MS = 200;

const GLITCH = [
  // [top, left, width, height, delay ms, tone] — the streaks the window grows out of (footage f8–f19)
  [355, 490, 300, 12, 0, 'n'], [363, 510, 280, 14, 0, 'n'], [370, 540, 175, 14, 20, 'm'],
  [345, 500, 230, 12, 5, 'n'], [350, 455, 300, 7, 25, 'n'], [348, 630, 240, 14, 35, 'n'],
  [326, 380, 260, 4, 90, 'n'], [270, 600, 320, 4, 130, 'n'], [336, 560, 330, 5, 150, 'n'],
  [262, 390, 210, 3, 170, 'm'],
];
const SPARKS = [
  [418, 300, 32, 0], [470, 410, 24, 20], [540, 270, 18, 40], [655, 300, 26, 20],
  [720, 400, 24, 0], [790, 286, 26, 40], [846, 360, 20, 10], [898, 278, 30, 20],
  [610, 425, 20, 30], [452, 350, 26, 10], [762, 336, 18, 0], [380, 395, 22, 40],
];
const COINS = [[-22, -5, 8, 0], [-9, -15, 6, 35], [8, -9, 7, 60], [23, 2, 8, 10], [14, 13, 5, 70], [-18, 12, 6, 45]];
const ROUND_ART = ['window_main_frame', 'window_main_bg', 'window_main_desc', 'window_small', 'img_tv_3',
  'main_window_dec', 'img_logo', 'desc_1', 'desc_2', 'window_main_lower_desc', 'img_bg', 'wire_left_2', 'wire_right_1', 'img_round', 'img_sources',
  'img_sources_icon', 'window_down_dec', 'img_hand', 'avatar_pop', 'sticker_1', 'sticker_2', 'avatar_desc',
  'img_fx_star_small', 'tv_star_mask', 'disturb img_bg_mask', 'disturb img_bg_sheet',
  'tag_help_battle', 'tag_help_battle_col', 'tag_help_battle_mask', 'tag_help_battle_arrow',
  'tag_round_end_miss', 'tag_round_end_miss_icon', 'img_fx_star_outline2'];
/** [ASSUMED] Spine 不做时的静态立绘（同一块位置，不留空洞）。 */
export const ROUND_FIG_STATIC = '/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/ac_s_closur_spine.png';
/** **懒算**（本仓 test/ui 直接 import 这个模块，模块级 `new URL(…, location.origin)` 在 Node 里会抛）。 */
const artRoot = () => (globalThis.location?.origin || '') + '/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/';

let roundArtReady;
const heldRoundArt = [];
export function preloadClosureRoundArt() {
  if (!roundArtReady) {
    const images = ROUND_ART.map((name) => new Promise((resolve) => {
      const im = new Image(); heldRoundArt.push(im); im.onload = im.onerror = resolve;
      im.src = `${artRoot()}${encodeURIComponent(name)}.png`;
    }));
    roundArtReady = Promise.all(images);
  }
  return roundArtReady;
}

/** closure 的回合开始弹窗（`matchPopups.js RoundPopup` 的同 props 替换件）。 */
export function ClosureRoundPopup(props) { return html`<${ClosureWindowPopup} ...${props} />`; }
/** closure 的阶段弹窗（联防）。 */
export function ClosurePhasePopup({ title, sub, onDone }) {
  return html`<${ClosureWindowPopup} variant="unite" title=${title} sub=${sub} onDone=${onDone} />`;
}
/** closure 的作战结束弹窗。 */
export function ClosureBattleOverPopup({ kind = 'perfect', title, sub, loss = 0, onDone }) {
  return html`<${ClosureWindowPopup} variant=${`end-${kind}`} title=${title} sub=${sub} loss=${loss} onDone=${onDone} />`;
}

function WindowMessage({ variant, title, loss }) {
  const perfect = variant === 'end-perfect';
  return html`<div class=${cx('crs__message', perfect && 'is-perfect')}>
    <b class="crs__message-title">${title}</b>
    ${perfect ? html`<span class="crs__perfect">${t('完美作战!')}</span>
      <span class="crs__celebrate">${[[10, 20, 26, 0], [170, 16, 32, 40], [104, 70, 28, 90], [-5, 60, 14, 130], [182, 73, 12, 170], [65, -8, 10, 220]].map(([x, y, s, d], i) => html`<i key=${i} style=${`--x:${x};--y:${y};--s:${s};--d:${d}ms`}></i>`)}</span>`
    : variant === 'unite' ? html`<span class="crs__help"><i class="crs__help-sweep"></i><span>${[0, 1, 2].map((i) => html`<i key=${i} style=${`--i:${i}`}></i>`)}</span></span>`
      : variant === 'end-loss' ? html`<span class="crs__loss">${lossWords()}<i></i><b class="num">${Math.max(0, Math.trunc(Number(loss) || 0))}</b></span>` : null}
  </div>`;
}

/**
 * closure 窗口弹窗。**时间线在贴图到位前保持暂停**（原版行为；Spine 不做，所以只等贴图）。
 * @param {{ variant?: 'round'|'unite'|'end-perfect'|'end-loss'|'end-abort', round?: number, gain?: number|null,
 *   left?: number|null, sub?: string|null, watching?: boolean, title?: any, loss?: number, onDone?: Function }} props
 */
function ClosureWindowPopup({ variant = 'round', round, gain = null, left = null, sub = null, watching = false, title, loss, onDone }) {
  const [leaving, setLeaving] = useState(false);
  const [artReady, setArtReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    preloadClosureRoundArt().then(() => { if (mounted) setArtReady(true); });
    // 作战结果那两句（CN_004–007）原先没接：窗口一出现就报，与贴图是否到位无关
    if (variant === 'end-perfect') closureVo('perfect');
    else if (variant === 'end-loss') closureVo('imperfect');
    return () => { mounted = false; };
  }, []);
  useLayoutEffect(() => {
    if (!artReady) return undefined;
    const a = setTimeout(() => setLeaving(true), CLOSURE_ROUND_MS);
    const b = setTimeout(() => onDone?.(), CLOSURE_ROUND_MS + LEAVE_MS);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [artReady]);
  const n = !watching && Number.isFinite(gain) && gain > 0 ? Math.trunc(gain) : null;
  return html`<div class=${cx('mpop', 'crs', `crs--${variant}`, !artReady && 'is-loading', watching && 'is-watching', leaving && 'is-leaving')} role="status" aria-live="polite"
      aria-label=${variant === 'round' ? t('第 {r} 回合', { r: round }) : sub ? `${title} ${sub}` : title}
      data-testid=${variant === 'round' ? 'round-popup' : variant === 'unite' ? 'phase-popup' : 'battle-over-popup'} data-kind=${variant.startsWith('end-') ? variant.slice(4) : null}>
    <div class="crs__stage" aria-hidden="true">
      <span class="crs__glitch">${GLITCH.map(([y, x, gw, gh, d, tone], i) => html`<i key=${i} class=${`is-${tone}`}
        style=${`--x:${x};--y:${y};--w:${gw};--h:${gh};--d:${d}ms`}></i>`)}</span>
      <i class="crs__back crs__back--l"></i>
      <i class="crs__wire crs__wire--l"></i>
      <i class="crs__wire crs__wire--r"></i>
      <i class="crs__noise"></i>
      <i class="crs__small"></i>
      <div class="crs__main">
        <i class="crs__band"><i></i></i>
        <i class="crs__back crs__back--r"></i>
        <i class="crs__bg"></i>
        <i class="crs__desc"></i>
        <i class="crs__frame"></i>
        <i class="crs__dec"></i>
        <i class="crs__tvs"></i>
        <i class="crs__down"></i>
        <span class="crs__tag crs__tag--a">ON-AIR</span><span class="crs__tag crs__tag--b">1.23 FM</span>
        <span class="crs__tag crs__tag--c">ON-AIR</span><span class="crs__tag crs__tag--d">1.23 FM</span>
        ${variant === 'round' ? html`<div class="crs__cell crs__cell--round">
          <span class="crs__k">${t('回合')}</span>
          <span class="crs__roll num"><b class="crs__old">${two(round - 1)}</b><b class="crs__new">${two(round)}</b></span>
        </div>
        ${watching ? null : html`<div class=${cx('crs__cell', 'crs__cell--gold', n && 'has-gain')} data-testid="round-popup-gain">
          <span class="crs__k">${t('获得')}</span>
          <i class="crs__flash"></i>
          <span class="crs__gain"><i class="crs__ico"></i>${n ? html`<b class="crs__plus num">+${n}</b>` : null}</span>
          ${n ? html`<span class="crs__coins">${COINS.map(([x, y, size, delay], i) => html`<i key=${i}
            style=${`--x:${x};--y:${y};--s:${size};--d:${delay}ms`}></i>`)}</span>` : null}
        </div>`}` : html`<${WindowMessage} variant=${variant} title=${title} loss=${loss} />`}
        <i class="crs__narrow"></i>
        <i class="crs__hand"></i>
        <i class="crs__star"></i>
        <i class="crs__star crs__star--tv"></i>
        <i class="crs__tint"></i>
      </div>
      <${ShopUpFigure} enabled=${true} cls="crs__fig" box=${430} fig=${{ x: 215, y: 295, scale: 0.44 }} />
      <i class="crs__pop"></i>
      <i class="crs__stk crs__stk--2"></i>
      <i class="crs__stk crs__stk--1"></i>
      <i class="crs__strokes"></i>
      ${variant === 'unite' ? html`<span class="crs__unite-sparks">${[[430, 353, 38, 720], [890, 276, 42, 850], [408, 420, 24, 1120], [684, 388, 25, 620], [858, 389, 19, 1050]].map(([x, y, s, d], i) => html`<i key=${i} style=${`--x:${x};--y:${y};--s:${s};--d:${d}ms`}></i>`)}</span>` : null}
      ${left ? html`<span class="crs__left">${t('剩余 {n} 回合', { n: left })}</span>` : null}
      <i class="crs__out-scan"></i>
      <span class="crs__sparks">${SPARKS.map(([x, y, s, d], i) => html`<i key=${i} style=${`--x:${x};--y:${y};--s:${s};--d:${d}ms`}></i>`)}</span>
    </div>
    ${watching && sub ? html`<div class="crs__line">${sub}</div>` : null}
  </div>`;
}

// ---- 「轮到你选」的 closure 版（上游 acClosureTurn.js，06-32-56 / 18.3–19.55 s 的镜头）------------------------------
// 06-32-56：机变轮到他时，小簇里长出可露希尔、三台电视、青色字、「your turn」的漂浮字母与紫色地网。
// 与 `.crs` 同一处 [ASSUMED]：Spine 立绘改用静态 `ac_s_closur_spine.png`（理由见文件头）。
const TURN_ART = ['bg', 'img_screen_line_hori', 'turn_tvs', 'turn_label_left', 'turn_label_right', 'turn_cube', 'turn_burst',
  'tv_desc_left', 'tv_desc_right', 'desc_your_turn', 'img_hand', 'tv_star_mask',
  'desc_4', 'desc_5', 'desc_y', 'desc_o', 'desc_u', 'desc_r', 'desc_t', 'desc_n'];
/** 「your turn」的字母位（设计 px，相对字组中心）与各自的延迟。 */
const TURN_LETTERS = [['y', -183, -1], ['o', -136, 1], ['u', -89, 0], ['r', -42, 2], ['t', 5, 0], ['u', 52, 1], ['r', 119, 0], ['n', 166, -1]];
const TURN_SPARKS = [[421, 371, 20, 0], [438, 399, 12, 70], [505, 322, 10, 110], [788, 355, 13, 100], [840, 397, 16, 80], [487, 410, 12, 160], [801, 431, 12, 210]];
/** How long 「轮到你选」 stays (upstream: 1250 ms after the art is in). */
export const CLOSURE_TURN_MS = 1250;

let turnArtReady;
export function preloadClosureTurnArt() {
  if (!turnArtReady) {
    const urls = TURN_ART.map((n) => `${artRoot()}${encodeURIComponent(n)}.png`);
    turnArtReady = Promise.all(urls.map((src) => new Promise((resolve) => {
      if (typeof Image !== 'function') return resolve();
      const im = new Image(); im.onload = im.onerror = () => resolve(); im.src = src;
    })));
  }
  return turnArtReady;
}

/** The purple perspective floor (lines from the vanishing point), as the theme draws it. */
function TurnGrid() {
  const cols = Array.from({ length: 17 }, (_, i) => 640 + (i - 8) * 47);
  return html`<svg class="cturn__grid" viewBox="0 0 1280 720" preserveAspectRatio="none">
    <g fill="none" stroke="#a4a0cf" stroke-width=".75">
      ${[408, 426, 449, 478, 514, 560].map((y) => html`<line x1="255" y1=${y} x2="1025" y2=${y} />`)}
      ${cols.map((x) => html`<line x1=${x} y1="408" x2=${640 + (x - 640) * 2.4} y2="560" />`)}
      ${[112, 133, 152, 169, 184].map((y) => html`<line x1="255" y1=${y} x2="1025" y2=${y} />`)}
      ${cols.map((x) => html`<line x1=${x} y1="184" x2=${640 + (x - 640) * 1.8} y2="112" />`)}
    </g>
  </svg>`;
}

/**
 * 「轮到你选」的 closure 窗口（`ui/turnPopup.js` 在主题开启时换成它，同 props）。
 * @param {{ onDone?: Function }} props
 */
export function ClosureTurnPopup({ onDone }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { let live = true; preloadClosureTurnArt().then(() => { if (live) setReady(true); }); return () => { live = false; }; }, []);
  useEffect(() => { if (!ready) return; const id = setTimeout(() => onDone?.(), CLOSURE_TURN_MS); return () => clearTimeout(id); }, [ready]);
  const A = (n, cls) => html`<i class=${cls} style=${`background-image:url(${artRoot()}${encodeURIComponent(n)}.png)`}></i>`;
  return html`<div class=${cx('mpop', 'cturn', !ready && 'is-loading')} role="status" aria-live="assertive"
      data-testid="turn-popup" aria-label=${t('轮到你选')}>
    <div class="cturn__stage" aria-hidden="true">
      ${A('bg', 'cturn__floor')}<${TurnGrid} />${A('img_screen_line_hori', 'cturn__scan')}${A('turn_burst', 'cturn__burst')}
      <i class="cturn__tvs">${A('tv_desc_left', 'cturn__screen cturn__screen--l')}${A('tv_desc_right', 'cturn__screen cturn__screen--r')}</i>
      ${A('turn_label_left', 'cturn__label cturn__label--l')}${A('turn_label_right', 'cturn__label cturn__label--r')}${A('turn_cube', 'cturn__cube')}
      <${ShopUpFigure} enabled=${true} cls="cturn__fig" box=${430} fig=${{ x: 215, y: 295, scale: 0.44 }} />
      <b class="cturn__title">${t('轮到你选')}</b>
      ${A('desc_your_turn', 'cturn__caption')}${A('img_hand', 'cturn__hand')}
      <span class="cturn__letters">${TURN_LETTERS.map(([n, x, y], i) => html`<i key=${i}
        style=${`--x:${x};--y:${y};--d:${i * 32}ms;background-image:url(${artRoot()}desc_${n}.png)`}></i>`)}</span>
      ${TURN_SPARKS.map(([x, y, sz, d], i) => html`<i key=${i} class="cturn__spark" style=${`--x:${x};--y:${y};--s:${sz};--d:${d}ms`}></i>`)}
    </div>
  </div>`;
}
