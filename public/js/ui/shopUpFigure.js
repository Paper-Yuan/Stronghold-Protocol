// closure 主题 · 商店收起态的可露希尔 Spine 立绘（UI 移植 B 阶段；iso initial `ui/shopBar.js` 的 `ShopUpFigure`）。
//
// 挂载条件（Lead 2026-12-06 裁决）：**只在 closure 主题、且商店处于收起态**才挂；`initial` 不挂（避免无谓的 PIXI 加载）。
//
// 加载方式：**`PIXI.Assets.load` 裸加载 + 卸载时 `unload`**（Lead 选 ①）。
// 为什么不走我方 `assets.spine.acquire/release`（内存预算 LRU）：那条线的 `validSpine`（public/js/assets.js:326）
// 要求 `.skel` + `anims`，是给 2105 个**单位模型**设计的；主题这个立绘是 Spine 3.8 的 **`.json`** 导出，过不了那一关。
// 不放宽 `validSpine`（会影响单位模型存储线，且 `assets.js` 不在本任务的写作用域）。
// 所以这里自己管生命周期：挂载时 load，**卸载 / 切主题 / 离开对局都 unload** —— 1.38 MB json + 409 KB png 不常驻。
//
// 失败只 `console.warn`：收起态改用静态 `ac_s_closur_spine.png` 落位，**不阻塞商店**、不白屏。

import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { ensurePixi } from '../render/app/pixi.js';

const ART_ROOT = '/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/spine/';
/** 骨架（Spine 3.8 JSON 导出）+ 图集。 */
export const SHOP_UP_SKEL = `${ART_ROOT}ac_s_closur_spine.json`;
export const SHOP_UP_ATLAS = `${ART_ROOT}ac_s_closur_spine.atlas`;
/** 静态落位图（加载失败 / 骨架不可用时用）。 */
export const SHOP_UP_STATIC = `${ART_ROOT}ac_s_closur_spine.png`;

/** 收起态 tab 的立绘盒（设计 px）与脚点：照 iso initial `shopUpFigure.js` 的 `BOX_W / ORIGIN / SCALE`。 */
const TAB_BOX_W = 162;
const TAB_ORIGIN = { x: 90, y: 220 };
const TAB_SCALE = 0.36;
/** 商店右下「房间」的立绘盒与脚点（原版 acClosureShop.js:105-112 / ac-closure-shop.css:530-546）。 */
const ROOM_BOX_W = 272;
const ROOM_ORIGIN = { x: 171.5, y: 185 };
const ROOM_SCALE = 0.432;

/**
 * 可露希尔 Spine 立绘（一块透明 `<canvas>`，自带 PIXI.Application，`view` 复用该 canvas）。
 *
 * 两个挂点共用一个组件、**各自一份生命周期**（`box` / `fig` / `cls` 变则重建）：
 *   · 商店收起态 tab：`.shopbar-tab__figure`，盒 162、脚点 90/220、scale 0.36
 *   · 商店右下「房间」：`.croom__fig`，盒 272、脚点 171.5/185、scale 0.432
 * 两者同时存在时会各自 load 一次骨架 —— `PIXI.Assets.load` 对同一 URL 会复用已完成的缓存，所以不会下两次；
 * 但**各自卸载时都会 unload**，所以先卸载的那个会让另一个的纹理失效。因此 `key` 必须随挂点变化
 * （调用方给不同 `cls` 即可），且房间与收起态 tab 不会同时可见（tab 只在收起时渲染）。
 * @param {{ enabled?: boolean, cls?: string, box?: number, fig?: { x: number, y: number, scale: number } }} props
 *   enabled: 是否挂载（closure 主题；initial 传 false）；cls: canvas 的类名；box: 盒宽（设计 px）；fig: 脚点与缩放
 */
/**
 * These four one-bone paths bend the legs. Keep the 3.8 percent spacing and
 * chain-scale rotation consistent with the path endpoints on this skeleton.
 * (Ported from tmp/iso-server acClosureSpine.js:25-56.)
 */
function fixClosurePaths(spine) {
  const names = new Set(['HM_L_Leg', 'HM_L_Thigh', 'HM_R_Leg', 'HM_R_Thigh']);
  for (const constraint of spine.skeleton.pathConstraints || []) {
    if (!names.has(constraint.data.name) || constraint.bones.length !== 1) continue;
    const computePositions = constraint.computeWorldPositions;
    constraint.computeWorldPositions = function(path, count, tangents, percentPosition, percentSpacing) {
      if (percentSpacing) for (let index = 1; index < count; index++) this.spaces[index] = this.spacing;
      return computePositions.call(this, path, count, tangents, percentPosition, percentSpacing);
    };
    const update = constraint.update;
    constraint.update = function() {
      if (!this.target.getAttachment()?.lengths) { update.call(this); return; }
      const bone = this.bones[0];
      const matrix = bone.matrix;
      const before = Math.atan2(matrix.b, matrix.a);
      update.call(this);
      if (!(this.rotateMix > 0) || this.positions.length < 5) return;
      const heading = Math.atan2(this.positions[4] - this.positions[1], this.positions[3] - this.positions[0]);
      const target = this.target.bone.matrix;
      const offset = this.data.offsetRotation * Math.PI / 180 * (target.a * target.d - target.b * target.c > 0 ? 1 : -1);
      const turn = Math.atan2(Math.sin(heading - before + offset), Math.cos(heading - before + offset));
      const correction = before + turn * this.rotateMix - Math.atan2(matrix.b, matrix.a);
      const cos = Math.cos(correction);
      const sin = Math.sin(correction);
      const { a, b, c, d } = matrix;
      matrix.a = cos * a - sin * b;
      matrix.b = sin * a + cos * b;
      matrix.c = cos * c - sin * d;
      matrix.d = sin * c + cos * d;
      bone.appliedValid = false;
    };
  }
}

export function ShopUpFigure({ enabled = false, cls = 'shopbar-tab__figure', box = TAB_BOX_W, fig = { x: TAB_ORIGIN.x, y: TAB_ORIGIN.y, scale: TAB_SCALE }, cue = null }) {
  const ref = useRef(null);
  const spRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const figKey = `${box}:${fig.x}:${fig.y}:${fig.scale}`;
  useEffect(() => {
    if (!enabled) { setFailed(false); return undefined; }
    let dead = false;
    let loaded = false;
    let app = null;
    let ro = null;
    (async () => {
      const PIXI = await ensurePixi();
      if (dead) return;
      const res = await PIXI.Assets.load(SHOP_UP_SKEL);
      const cv = ref.current;
      if (dead || !cv) return;
      loaded = true;
      activeSpineMounts += 1;
      const data = (res && res.spineData) || res;
      app = new PIXI.Application({ view: cv, backgroundAlpha: 0, antialias: true, width: 1, height: 1 });
      const sp = new PIXI.spine.Spine(data);
      fixClosurePaths(sp);
      // 动画名：pixi-spine 解析后的 `spineData.animations` 是**数组**（`[{ name: 'Idle' }, …]`），
      // 原始 JSON 里才是按名字索引的对象 —— 所以读 `spineData`（不是原始 JSON）的 `.map(a => a.name)`。
      // 这个骨架有 Default / Idle / Happy / Interact / Talk / Special_A / Special_B / Sad_Begin / Sad_Idle。
      const names = (Array.isArray(data?.animations) ? data.animations : []).map((a) => a?.name).filter(Boolean);
      const clip = names.includes('Idle') ? 'Idle' : (names[0] || 'Idle');
      try { sp.state.setAnimation(0, clip, true); } catch (e) { console.warn('[closure shop figure] clip', e && e.message ? e.message : e); }
      app.stage.addChild(sp);
      spRef.current = { sp, idle: clip };
      const fit = () => {
        // 量**布局**尺寸（clientWidth/Height），不用 getBoundingClientRect：后者含 transform，
        // 而且 canvas 的 width/height **属性**会反过来决定它的布局尺寸 —— 没有 CSS 约束时（iso 的
        // `.shopbar-tab__figure` 规则本仓还没有）两者会互相放大成荒谬的尺寸（实测 33554431²）。
        const cw = cv.clientWidth;
        const ch = cv.clientHeight;
        // 还没排版 / 被 display:none：先不 resize，等 ResizeObserver 的下一次回调。
        if (!(cw > 0) || !(ch > 0)) return;
        const dpr = globalThis.devicePixelRatio || 1;
        const w = Math.max(1, Math.round(cw * dpr));
        const h = Math.max(1, Math.round(ch * dpr));
        app.renderer.resize(w, h);
        const k = w / box;
        sp.scale.set(fig.scale * k, fig.scale * k);
        sp.position.set(fig.x * k, fig.y * k);
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(cv);
    })().catch((e) => {
      // 加载失败只 warn：改用静态图落位，不阻塞商店
      console.warn('[closure shop figure]', e && e.message ? e.message : e);
      if (!dead) setFailed(true);
    });
    return () => {
      dead = true;
      spRef.current = null;
      if (ro) ro.disconnect();
      if (app) app.destroy(false, { children: true });
      // 卸载 / 切主题 / 离开对局：只剩最后一份卸掉时才释放骨架与图集，避免多处复用时相互清掉纹理
      if (loaded && --activeSpineMounts <= 0) {
        activeSpineMounts = 0;
        try { globalThis.PIXI?.Assets?.unload?.(SHOP_UP_SKEL); } catch { /* 缓存里没有就算了 */ }
      }
    };
  }, [enabled, figKey]);
  useEffect(() => {
    const cur = spRef.current;
    if (!cur || !cue?.n || !cue?.name) return;
    try {
      cur.sp.state.setAnimation(0, cue.name, false);
      cur.sp.state.addAnimation(0, cur.idle, true, 0);
    } catch { /* a clip the skeleton lacks: stay in the idle loop */ }
  }, [cue?.n]);
  if (!enabled) return null;
  // 骨架加载失败：静态图落位（同一块位置，不留空洞）
  if (failed) return html`<img class=${`${cls} is-static`} src=${SHOP_UP_STATIC} alt="" draggable=${false} aria-hidden="true" />`;
  return html`<canvas class=${cls} ref=${ref} aria-hidden="true"></canvas>`;
}

/** 商店右下「房间」的立绘参数（导出给 closureShopRoom.js / 测试用）。 */
export const ROOM_FIG = Object.freeze({ box: ROOM_BOX_W, fig: Object.freeze({ x: ROOM_ORIGIN.x, y: ROOM_ORIGIN.y, scale: ROOM_SCALE }) });
let activeSpineMounts = 0;
