// public/js/ui/duelx/index.js — 决斗模拟 (DUEL) 界面的插件入口。
//
// 形态（业主 2026-12-11 裁决）：独立界面，像插件一样「选中这个模式才启用」，不是给官方底栏加修饰类。
//
//   · `isDuelRoom(room)`（shared/duelxMode.js）为真 → `screens/game.js` 在 showShop 的位置渲染 `<${DuelxRoot}>`，
//     本模块把 `.duelx-root` 挂进 `.gm__hud` 的底带（与商店条同一条 2.64rem+3px 保留带）。
//   · 为假 → 这个组件根本不出现，DOM 里没有任何 `.duelx-*`；`screens/duelx.css` 的选择器全部落在 `.duelx-root`
//     之下，所以即使样式表被加载也一个元素都不命中（零泄漏）。
//   · 与商店条**互斥**由调用方保证：决斗房不渲染 `ShopBar`，官方房不挂本插件。
//   · 幂等：mountDuelx 重复调用只有一个根（换宿主时搬家并同步状态）；unmountDuelx 把根整个删掉。
//
// S2 起本模块也负责「把坞画出来」：`screens/game.js` 每次渲染把当前选中（`sel`）与上下文（`dockCtx`）、派发回调（`onDock`）当 props 传进来，`syncDuelx` 只在内容真的变了（`dockSignature`）时重画坞 ——
// 于是「点一次确认条」不会因为上层重渲染而丢掉焦点。派发完全由调用方决定：这里只把 `onAction(id)` 交回去。
// S3 把右段接上「牌库顶」只读预览：`priv.duel.top`（M1a 下发，旧帧回退 `priv.shop.slots`）→ 真实卡面（`renderDeckTop`），
// 卡不可点、不产生选中、不发意图；标题的张数读 `priv.duel.size`（剩余张数）
// （业主 2026-12-12 裁决：商店被卡组/抽牌取代，购买整项删除）。卡面数据（data/duelx/ 的合并池）在挂上底栏时按需拉一次
// （deckCards.js），到货后按最近一份上下文重画。

import { useEffect, useRef } from '../../../vendor/hooks.module.js';
import { html } from '../components.js';
import { positionDuelDock, buildDuelxBar, renderDock, dockSignature, setDockActionHandler, renderDeckTop, deckSignature, setDecktopHandlers } from './duelxBar.js';
import { ensureDuelPool, setPoolReadyHandler } from './deckCards.js';

/** 当前挂载的根：一个界面只允许一个（幂等的实体）。 */
let mounted = null;
/** 底栏要让开左下角键：角键宽度随视口/指针档变化（public/css/devices.css:151-168），挂载时实测一次、resize 再实测。 */
let onResize = null;
/** 坞上次画的是哪一份内容（`dockSignature`）：相同就不重画，焦点与滚动位置都留着。 */
let lastDockKey = null;
/** 卡组顶同上（`deckSignature`）：池子到货时把它清空，下一帧就是真实卡面。 */
let lastDeckKey = null;
/** 最近一次同步的上下文：池子异步到货后要按它重画一次（调用方不会再主动渲染）。 */
let lastCtx = null;

/**
 * Mount the duel bar into the HUD's bottom band. Idempotent.
 * @param {{ priv?: any, editable?: boolean, sel?: any, dockCtx?: any, onDock?: (id: string) => void }} [ctx]
 * @param {HTMLElement | null} [parent] the anchor element (the Preact host); defaults to `.gm__hud`
 * @returns {HTMLElement | null} the mounted `.duelx-root`, or null when the HUD is not in the document
 */
export function mountDuelx(ctx = {}, parent = null) {
  const target = parent || document.querySelector('.gm__hud');
  if (!target) return null;
  if (mounted && mounted.isConnected) {
    if (mounted.parentNode !== target) target.append(mounted);
    syncDuelx(ctx);
    return mounted;
  }
  const root = buildDuelxBar(ctx);
  target.append(root);
  mounted = root;
  lastDockKey = null;
  lastDeckKey = null;
  // 卡组顶的真实卡面要读合并池（data/duelx/）：挂上底栏时拉一次，到货后按最近一份上下文重画
  // （拉不到就一直是 id / 空槽，不会编数据；见 deckCards.js 文件头）
  setPoolReadyHandler(() => {
    lastDeckKey = null;
    syncDuelx(lastCtx || {});
  });
  ensureDuelPool();
  syncDuelx(ctx);
  fitDuelx(root);
  onResize = () => { fitDuelx(root); positionDuelDock(root); };
  window.addEventListener('resize', onResize);
  return root;
}

/** Remove the bar and everything it built. Idempotent. */
export function unmountDuelx() {
  if (onResize) { window.removeEventListener('resize', onResize); onResize = null; }
  if (mounted) setDecktopHandlers(null);
  if (mounted) { mounted.remove(); mounted = null; }
  lastDockKey = null;
  lastDeckKey = null;
  lastCtx = null;
  setDockActionHandler(null);
  setPoolReadyHandler(null);
}

/**
 * Re-apply the cheap state a later mount/update shares: the dock's locked flag, the action row for the current selection,
 * and (S3) the deck top. Each is rebuilt only when its signature changes — a click on a confirm button re-renders the
 * screen above, and rebuilding the dock there would drop the focus the player needs for the second Enter.
 * @param {{ priv?: any, editable?: boolean, sel?: any, dockCtx?: any, onAction?: (id: string) => void }} [ctx]
 */
function syncDuelx(ctx = {}) {
  if (!mounted) return;
  lastCtx = ctx;
  const dock = mounted.querySelector('.duelx-dock');
  if (!dock) return;
  if (ctx && ctx.editable) dock.removeAttribute('data-locked');
  else dock.setAttribute('data-locked', '');
  const key = dockSignature(ctx.sel || null, ctx.dockCtx || null);
  if (key !== lastDockKey) {
    lastDockKey = key;
    renderDock(dock, { sel: ctx.sel || null, ctx: ctx.dockCtx || null, onAction: ctx.onAction || null });
  } else {
    setDockActionHandler(ctx.onAction || null);
  }
  // 牌库顶（S3）：只读预览 —— 槽位 / 钉 / 池子到货 变了才重画（没有选中态，也不参与派发）
  const deck = mounted.querySelector('.duelx-decktop__slots');
  if (!deck) return;
  // 头栏的按钮每次同步回调（DOM 只建一次），牌库顶再按签名重画
  setDecktopHandlers({
    ctx: ctx.dockCtx,
    onRefresh: ctx.onRefresh, onExtraDraw: ctx.onExtraDraw, refreshBusy: ctx.refreshBusy === true,
    onRefuse: ctx.onRefuse, onZoneOpen: ctx.onZoneOpen, onOfferPick: ctx.onOfferPick,
    onSupport: ctx.onSupport, onInspectCard: ctx.onInspectCard, priv: ctx.priv || null,
  });
  const deckKey = deckSignature(ctx.priv || null, ctx.dockCtx || null);
  if (deckKey !== lastDeckKey) {
    lastDeckKey = deckKey;
    renderDeckTop(deck, { priv: ctx.priv || null, ctx: ctx.dockCtx || null });
  } else if (ctx.refreshBusy !== undefined) {
    renderDeckTop(deck, { priv: ctx.priv || null, ctx: ctx.dockCtx || null });
  }
  positionDuelDock(mounted);
}

/**
 * Show the dock's actions for `sel`. Exported for a host that mounts the bar itself (the game screen goes through the
 * component below).
 * @param {{ sel?: any, dockCtx?: any, editable?: boolean, onAction?: (id: string) => void, priv?: any }} [ctx]
 * @returns {HTMLElement | null}
 */
export function updateDuelx(ctx = {}) {
  syncDuelx(ctx);
  return mounted;
}

/**
 * Keep the dock clear of `.gm__corner` (the four keys at the bottom left; their width depends on the viewport and the
 * pointer kind, and CSS cannot read it). Mirrors the precedent in ui/underframe.js:262 — measure the box, write a number.
 * @param {HTMLElement} root
 */
function fitDuelx(root) {
  const corner = document.querySelector('.gm__corner');
  const hud = root.parentElement?.closest?.('.gm__hud') || document.querySelector('.gm__hud');
  if (!corner || !hud) return;
  const box = corner.getBoundingClientRect();
  const inset = box.bottom <= root.getBoundingClientRect().top ? 0
    : Math.max(0, Math.round(box.right - hud.getBoundingClientRect().left));
  root.style.setProperty('--duelx-inset', `${inset}px`);
}

/**
 * The Preact host: renders the anchor the plugin mounts into, and owns the mount/unmount lifetime.
 * Rendering the anchor (instead of mounting straight into `.gm__hud`) keeps the plugin's DOM out of Preact's diff.
 * @param {{ priv?: any, editable?: boolean, sel?: any, dockCtx?: any, onDock?: (id: string) => void }} props
 *   `sel` 是 `screens/game.js` 的当前选中（手牌/场上 `{ kind, uid }`）；`dockCtx` 是 `dockActions` 的上下文
 *   （`{ editable, funds, handFull, onBoard, phase }`）；`onDock` 是坞的派发回调。
 *   牌库顶是只读预览，没有选中态、也没有回调（业主 2026-12-12 裁决：购买整项删除）。
 */
export function DuelxRoot({ children, priv, editable = false, sel = null, dockCtx = null, onDock = null,
  onRefresh = null, onExtraDraw = null, refreshBusy = false, onRefuse = null, onZoneOpen = null, onOfferPick = null, onSupport = null, onInspectCard = null }) {
  const hostRef = useRef(null);
  // the static skeleton reads `editable` only: re-sync it when it flips, without tearing the bar down
  useEffect(() => { mountDuelx({ priv, editable }, hostRef.current); }, [editable]);
  // S2/S3: the action row follows the selection / the funds; the deck top follows the shop / the pool —
  // every render, but `syncDuelx` decides whether that means a repaint
  useEffect(() => {
    // M5#11：洗切 / 额外抽 / 拒绝提示 / 墓地抽屉 / 检索三选一 —— 全部由上层传进来，这里只透传（此前断链，按钮是死的）
    updateDuelx({
      priv, editable, sel, dockCtx, onAction: onDock,
      onRefresh, onExtraDraw, refreshBusy, onRefuse, onZoneOpen, onOfferPick, onSupport, onInspectCard,
    });
  });
  useEffect(() => () => unmountDuelx(), []);
  return html`<div class="duelx-host" ref=${hostRef}>${children}</div>`;
}
