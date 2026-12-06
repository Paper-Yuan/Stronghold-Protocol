// 画布商店骨架（task-9 阶段 2，业主 2026-12-06 裁决「含画布商店」）。
//
// 这是**骨架**：把商店的卡框 / 刷新 / 冻结三件从 closure-shop-revision 的贴图画到一块 canvas 上，
// 其余（干员立绘、名称、价格、盟约徽记、快捷键、两段式确认）仍然由 DOM 负责 —— 画布只画**材质层**，
// 不接管任何交互、不改任何几何。
//
// 门控（三根，缺一不启用）：
//   1. `isRegulationVersion` —— 只有规程版本（由调用方传 `season`）；
//   2. `data-theme === 'ac_s_closur'` —— 只有设置「规程主题」= closure（`initial` 不套任何美术）；
//   3. 素材可用 —— 三张卡框贴图都能加载（缺一张就整体回落，绝不半套）。
// 任一不满足 → `shouldUseCanvasShop()` 返回 false，调用方继续渲染现有的 DOM 商店（ui/shopBar.js）。
//
// **同一时刻只渲染一套**：本模块只产出「材质层」`<canvas>`，由调用方插进现有 `.shopbar` 里；
// 它**不**自己渲染一套商店 DOM，所以不可能与 DOM 商店并存。

import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';

/** closure-shop-revision 的三张卡框（t5 / t6 是高阶卡的专用件）。 */
export const SHOP_ART = Object.freeze({
  frame: '/closure-shop-revision/img/chess_frame_shop.png',
  frameT5: '/closure-shop-revision/img/chess_frame_shop_t5.png',
  frameT6: '/closure-shop-revision/img/chess_frame_shop_t6.png',
  refreshBg: '/closure-shop-revision/img/refresh_bg_normal.png',
  refreshIcon: '/closure-shop-revision/img/refresh_icon.png',
  frozen: '/closure-shop-revision/img/frozen_bg_normal.png',
  locked: '/closure-shop-revision/img/frozen_bg_unlock.png',
});

/** 一张贴图加载成功与否（不抛错：失败就是「没美术」）。 */
function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * 是否启用画布商店材质层。
 * @param {{ season: string|null, theme: string|null }} env 规程版本与皮肤（由调用方从 data-season / data-theme 取）
 * @returns {boolean}
 */
export function shouldUseCanvasShop({ season, theme } = {}) {
  return season === 'act3autochess' && theme === 'ac_s_closur';
}

/** 卡框贴图按阶选：t6 / t5 用专用件，其余用通用件。 */
export function frameSrcFor(tier) {
  if (tier >= 6) return SHOP_ART.frameT6;
  if (tier >= 5) return SHOP_ART.frameT5;
  return SHOP_ART.frame;
}

/**
 * 预载画布商店要用的贴图。**全部**成功才返回贴图表；缺任何一张就返回 null（调用方据此回落 DOM 外观）。
 * @returns {Promise<Record<string, HTMLImageElement>|null>}
 */
export async function loadShopArt() {
  const keys = Object.keys(SHOP_ART);
  const imgs = await Promise.all(keys.map((k) => loadImage(SHOP_ART[k])));
  if (imgs.some((i) => !i)) return null;
  return Object.fromEntries(keys.map((k, i) => [k, imgs[i]]));
}

/**
 * 把一张卡框画进给定的 2D 上下文（按设备像素比换算，不改 CSS 几何）。
 * @param {CanvasRenderingContext2D} ctx
 * @param {Record<string, HTMLImageElement>} art loadShopArt() 的结果
 * @param {{ x: number, y: number, w: number, h: number, tier?: number, frozen?: boolean, locked?: boolean }} box
 * @param {number} dpr
 */
export function drawCardFrame(ctx, art, { x, y, w, h, tier = 1, frozen = false, locked = false }, dpr = 1) {
  if (!ctx || !art) return false;
  const src = locked ? art.locked : frozen ? art.frozen : (tier >= 6 ? art.frameT6 : tier >= 5 ? art.frameT5 : art.frame);
  if (!src) return false;
  ctx.drawImage(src, x * dpr, y * dpr, w * dpr, h * dpr);
  return true;
}

/**
 * 刷新 / 冻结按钮的材质：底板 + 图标。
 * @param {CanvasRenderingContext2D} ctx
 * @param {Record<string, HTMLImageElement>} art
 * @param {{ x: number, y: number, w: number, h: number, icon?: number }} box 图标边长（CSS px），默认 0.6 × 高
 * @param {number} dpr
 */
export function drawTool(ctx, art, { x, y, w, h, icon = 0 }, dpr = 1) {
  if (!ctx || !art) return false;
  ctx.drawImage(art.refreshBg, x * dpr, y * dpr, w * dpr, h * dpr);
  const side = icon > 0 ? icon : h * 0.6;
  ctx.drawImage(art.refreshIcon, (x + (w - side) / 2) * dpr, (y + (h - side) / 2) * dpr, side * dpr, side * dpr);
  return true;
}

/**
 * 商店材质层（`ui/canvasShop.js`）：一块**只画贴图**的 canvas，插在现有 `.shopbar` 里。
 *
 * 它不是第二个商店：没有按钮、没有卡牌 DOM、不接任何点击 —— 交互与几何全部留在 `ui/shopBar.js`。
 * 三根门控任一不满足（规程版本 / closure 皮肤 / 素材全载）就 **完全不渲染**，与接入前逐字节相同。
 *
 * @param {{ season: string|null, theme: string|null }} env 规程版本与皮肤
 * @param {() => void} [onArt] 素材加载结果回调（成功与否），供调用方在需要时重绘
 */
export function ShopMaterialLayer({ season, theme, onArt = null }) {
  const ref = useRef(null);
  const [art, setArt] = useState(null);
  const enabled = shouldUseCanvasShop({ season, theme });

  useEffect(() => {
    if (!enabled) { setArt(null); return undefined; }
    let alive = true;
    loadShopArt().then((a) => {
      if (!alive) return;
      setArt(a);                       // null → 没美术：下面不画任何东西
      onArt?.(!!a);
    });
    return () => { alive = false; };
  }, [enabled, onArt]);

  // 贴图到位后画一次：按卡槽的真实布局取框，逐张画卡框材质。
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !art) return;
    const host = cv.parentElement;
    if (!host) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const base = host.getBoundingClientRect();
    cv.width = Math.max(1, Math.round(base.width * dpr));
    cv.height = Math.max(1, Math.round(base.height * dpr));
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    // 每张卡框跟随它自己的 DOM 卡（.scard），所以材质与几何永远对齐，且不新增任何布局。
    for (const card of host.querySelectorAll('.scard')) {
      const r = card.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const tier = Number(String(card.className).match(/scard--t(\d+)/)?.[1] || 1);
      drawCardFrame(ctx, art, {
        x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height, tier,
        frozen: card.classList.contains('is-frozen'),
        locked: card.classList.contains('is-disabled'),
      }, dpr);
    }
  }, [art]);

  if (!enabled || !art) return null;
  return html`<canvas class="cshop-material" ref=${ref} aria-hidden="true" />`;
}
