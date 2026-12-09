// 规程 closure（「全能的」可露希尔）商店的两个原版部件（UI 移植 B 阶段，2026-12-06 交办）：
//
//   · `ClosureLevelCard` —— 商店最左那张 LEVEL 卡（原版 `ac-closure-shop.js` 的 ClosureLevelCard，118×203）。
//     点击 / 标题 / 两次确认的口径与我方 `ui/shopBar.js` 的 LevelCard 完全一致，只是外观换原版：
//     `clv__body` 灰机箱 + `clv__screen` 里的 `inner_bg` 屏与 `inner_flow` 流动云、`upgrade_level` 标牌、
//     `upgrade_lv_<lv>` 数字、`clv__pill` 与「升级 / 确认升级」、价格六边形；升级成功播 wash + 白闪 + 三星 + 箭头。
//   · `ClosureConfirmIcon` —— 卡片首次点选时那张青色确认 sheet 上的窗口（猫 + 小车 + 图章，`doublecheck_*`）。
//
// 两者都只在 closure 主题下挂（`matchPopups` / `shopBar` 按 `closure` 布尔传进来），`initial` 与四个盟约版本不引用。

import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html, HexBadge } from './components.js';
import { t } from '../../../shared/i18n.js';
import { closureVo } from './closureVoice.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');
const ART = '/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/';
const art = (name) => `${ART}${encodeURIComponent(name)}.png`;

/** 价格的六边形（原版 PriceHex：`.hex` 的 44×35 造型由 CSS 给，这里只给值与色）。 */
const PriceHex = ({ value, tone }) => html`<${HexBadge} value=${value} tone=${tone} class="clv__price" />`;

const LEVEL_STARS = [
  [14, 96, 20, 0, -18, 120, '#ffe9a8', '#ffb0e6'], [96, 70, 16, 30, 24, 96, '#ffd0f4', '#fff6c9'],
  [40, 150, 18, 60, -8, 110, '#fff3b0', '#f6a1ee'], [86, 138, 14, 90, 32, 88, '#d9f6ff', '#ffffff'],
];
const LEVEL_ARROWS = [
  [-5, 125, 10, 40, 850, 95, '#ffffff'], [12, 180, 18, 90, 900, 110, '#ffffff'],
  [34, 145, 21, 110, 850, 105, '#ff77c8'], [70, 100, 20, 70, 850, 105, '#83c5ff'],
  [114, 90, 11, 50, 850, 110, '#ffffff'], [88, 225, 12, 170, 850, 105, '#ffffff'],
  [-2, 213, 9, 270, 800, 110, '#ffffff'], [30, 105, 9, 180, 800, 100, '#eeb5ff'],
  [108, 196, 18, 230, 850, 105, '#83c5ff'], [116, 172, 9, 370, 740, 110, '#ffffff'],
];
const LEVEL_SPARKS = [[-5, 200, 13, 160], [112, 154, 13, 100], [12, 142, 13, 120], [118, 52, 10, 200], [35, 16, 10, 340], [6, 75, 10, 470]];

/** 升级成功：紫粉 wash + 白闪 + 描边发光 + 星 / 箭头 / 火花（原版 ClosureLevelSuccess）。 */
function LevelSuccess() {
  return html`<span class="clv-success" aria-hidden="true">
    <i class="clv-success__wash"></i><i class="clv-success__flash"></i><i class="clv-success__edge"></i>
    ${LEVEL_STARS.map(([x, y, s, d, r, dy, c1, c2], i) => html`<i key=${`s${i}`} class="clv-success__star"
      style=${`--x:${x};--y:${y};--s:${s};--d:${d}ms;--r:${r}deg;--dy:${dy};--c1:${c1};--c2:${c2}`}></i>`)}
    ${LEVEL_ARROWS.map(([x, y, s, d, dur, dy, c], i) => html`<i key=${`a${i}`} class="clv-success__arrow"
      style=${`--x:${x};--y:${y};--s:${s};--d:${d}ms;--dur:${dur}ms;--dy:${dy};--c:${c}`}></i>`)}
    ${LEVEL_SPARKS.map(([x, y, s, d], i) => html`<i key=${`p${i}`} class="clv-success__spark"
      style=${`--x:${x};--y:${y};--s:${s};--d:${d}ms`}></i>`)}
  </span>`;
}

/**
 * closure 的 LEVEL 卡（`ui/shopBar.js` LevelCard 的同 props 替换件）。
 * @param {{ shop:any, reason:string|null, armed?:boolean, onTap:Function, hotkey:string }} props
 */
export function ClosureLevelCard({ shop, reason, armed = false, onTap, hotkey }) {
  const lv = Math.max(1, Math.min(6, Number(shop?.level) || 1));
  const max = lv >= (shop?.maxLevel ?? 6);
  const price = Number(shop?.upgradePrice) || 0;
  // 本级的起始价：之后的回合价更低时用 mint 色画（原版：第 1 回合 5，第 2 回合 4 是 mint）
  const first = useRef({ lv, price });
  if (first.current.lv !== lv) first.current = { lv, price };
  const cheaper = price < first.current.price;
  const last = useRef({ lv, armed });
  const [flash, setFlash] = useState(null);
  useEffect(() => {
    // 小粒子贴图先预热，成功特效第一次播放不缺帧
    ['particle_arrow', 'img_fx_star_outline2', 'tv_star_mask', 'img_fx_star_small', 'upgrade_card_flash_outline']
      .forEach((name) => { const im = new Image(); im.src = art(name); });
  }, []);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { lv, armed };
    const kind = lv > before.lv ? 'up' : armed && !before.armed ? 'arm' : null;
    if (kind) setFlash((f) => ({ n: (f?.n || 0) + 1, kind }));
    if (kind === 'up') closureVo('upgrade');   // 升级中心（CN_014 / 017）
  }, [lv, armed]);
  const off = !!reason && !max;
  const state = max ? 'max' : off ? 'off' : armed ? 'armed' : 'on';
  const shown = armed && !max ? lv + 1 : lv;
  return html`<button type="button" class=${cx('lvcard', 'clv', `clv--${state}`, max && 'is-max', off && 'is-disabled', armed && 'is-armed')}
      onClick=${() => !reason && onTap?.()} aria-disabled=${reason ? 'true' : 'false'} aria-pressed=${String(!!armed)}
      title=${reason || (armed ? t('再次点击确认升级（{price} 资金）', { price }) : t('升级调度中心（{price} 资金） · {key}', { price, key: hotkey }))}>
    ${state === 'off' ? null : html`
      <i class="clv__body"></i><i class="clv__glow"></i><i class="clv__plug"></i>
      <span class="clv__screen">
        <i class="clv__flow"></i><i class="clv__tag"></i><i class="clv__arrow"></i><i class="clv__arrow clv__arrow--r"></i>
      </span>
      <i class="clv__star"></i><i class="clv__rim"></i>
      <i class="clv__pill"></i>
      <i class="clv__sticker"></i><i class="clv__deco"></i>`}
    ${armed && !max ? html`<i class="clv__lv clv__lv--old" style=${`--lv:url(${art(`upgrade_lv_${lv}`)})`} aria-hidden="true"></i>` : null}
    <i class=${cx('clv__lv', armed && !max && 'clv__lv--next')} style=${`--lv:url(${art(`upgrade_lv_${shown}`)})`} aria-hidden="true"></i>
    ${max ? null : html`<${PriceHex} value=${price} tone=${off ? 'grey' : cheaper ? 'mint' : 'gold'} />`}
    ${armed && !max ? html`<i class="clv__caret" aria-hidden="true"></i>` : null}
    ${armed && !max ? html`<span class="clv__label clv__label--old" aria-hidden="true">${t('升级')}</span>` : null}
    <span class="clv__label">${max ? t('已满级') : armed ? t('确认升级') : t('升级')}</span>
    ${flash?.kind === 'up' ? html`<${LevelSuccess} key=${`up${flash.n}`} />`
    : flash ? html`<span class="clv__fx clv__fx--arm" key=${flash.n} aria-hidden="true"><i></i></span>` : null}
  </button>`;
}

/** 卡片首次点选时，确认 sheet 上的小窗口（猫 + 小车 + 图章）。 */
export function ClosureConfirmIcon() {
  return html`<span class="cconfirm__window" aria-hidden="true">
    <i class="cconfirm__cat"></i><i class="cconfirm__cart"></i><i class="cconfirm__stamp"></i>
  </span>`;
}

/**
 * The closure shop as a **component** (2026-12-07 owner ruling: 「皮肤照上游，主题开启即整块换组件」). Upstream's
 * `acClosureShop.js` `ClosureShop` takes the cards, the level card and the tool handlers from the bar and draws `.cshop`
 * itself; ours does the same — `ui/shopBar.js` still computes every piece (two-tap arming, reasons, rewards), and hands
 * them over, so nothing of the default `.shopbar` tree is rendered while the theme is on.
 * Class names follow upstream: `.cshop` / `.cshop__head|__tools|__status|__remain|__row` / `.ctool--frz|--ref`.
 * @param {{ barRef: any, frozen: boolean, editable: boolean, armed: boolean, showReward: boolean, tracker: any,
 *   skillSlot: any, remain: number, level: any, item: any, cards: any,
 *   tools: { frzReason: string|null, refReason: string|null, refreshBusy: boolean, free: number,
 *     onFreeze?: Function, onRefresh?: Function, freezeLabel: string, freezeTip: string,
 *     hk: { freeze: string, refresh: string }, price: number } }} props
 */
export function ClosureShop({ barRef, frozen, editable, armed, showReward, tracker, skillSlot, remain, level, item, cards, tools = null, collapsed = false }) {
  const { frzReason, refReason, refreshBusy, free, onFreeze, onRefresh, freezeLabel, freezeTip, hk, price } = tools || {};
  // 折叠态 = 原版 `.cshop.is-collapsed`（acClosureShop.js:294-305）：工具条与卡排不渲染，追踪器与「剩余可放置角色」留着，
  // 右下房间（`.croom` + `.croom__fold`）照常挂 —— 收起 / 展开由房间那颗键给，屏幕不再另造 `.shopbar-tab`。
  return html`<section class=${cx('cshop', collapsed && 'is-collapsed', frozen && 'is-frozen', !editable && 'is-locked', showReward && 'has-reward', armed && 'has-armed')}
      ref=${barRef} aria-label=${t('调度中心')}>
    <div class="cshop__head">
      <div class="cshop__tools">
        ${tracker}
        <div class="cshop__status">${collapsed ? null : skillSlot}
          <span class="cshop__remain">${t('剩余可放置角色：')}<b class=${cx('num', remain === 0 && 't-orange')}>${remain}</b></span></div>
        ${collapsed ? null : html`<div class="cshop__action-pair">
          <button type="button" class=${cx('ctool', 'ctool--frz', frozen && 'is-frozen')} disabled=${!!frzReason}
            onClick=${() => { onFreeze?.(); closureVo('freeze'); }} title=${frzReason || freezeTip}>
            <span class="ctool__txt">${freezeLabel}</span><kbd>${hk.freeze}</kbd>
          </button>
          <button type="button" class=${cx('ctool', 'ctool--ref', refreshBusy && 'is-busy')} disabled=${!!refReason || refreshBusy}
            onClick=${onRefresh} title=${refReason || (refreshBusy ? t('正在刷新…') : t('刷新商店 · {key}', { key: hk.refresh }))}>
            <i class="ctool__icon" aria-hidden="true"></i>
            <span class="ctool__txt">${t('刷新')}</span>
            ${free > 0 ? html`<span class="ctool__free" title=${t('免费 ×{free}', { free })}><i>FREE </i>x${free}</span>`
    : html`<${HexBadge} value=${price} tone=${refReason || refreshBusy ? 'dark' : 'gold'} size="sm" />`}
            <kbd>${hk.refresh}</kbd>
          </button>
        </div>`}
      </div>
    </div>
    ${collapsed ? null : html`<div class="cshop__row">${level}${item}${cards}</div>`}
  </section>`;
}
