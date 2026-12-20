// 规程 closure（「全能的」可露希尔）商店右下「房间」（UI 移植 B 阶段，Lead 2026-12-06 交办）。
//
// 门控同 css/screens/regulation-theme.css：只有 `season === 'act3autochess'` + `theme === 'ac_s_closur'` 才挂；
// `initial` / 四个盟约版本**不会** acquire 任何 Spine 资源（网络层也不出现 ac_s_closur_spine 请求）。
//
// 房间内容（原版 ac-closure-shop.css:530-546 / acClosureShop.js:105-112,232-250）：
//   · `.croom` 272×236 设计 px，贴 HUD 右下角，pointer-events none
//   · `.croom__bg` = bg_open（底）、`.croom__wall` = closure_back_active（右下 232×196）、`.croom__deco` = closure_deco_active
//   · `.croom__fig` = 可露希尔 Spine 立绘（`shopUpFigure.js` 的 `ShopUpFigure`，盒 272 / 脚点 171.5·185 / scale 0.432）
//   · `.croom__hit` = 点立绘播 Interact 的热区（tabindex -1，不进 Tab 序）
//   折叠态（商店收起成 tab）：墙与装饰换灰版、整体去色。
//
// 立绘与收起态 tab 的那一份共用 `ShopUpFigure`（同一 URL 的 `PIXI.Assets.load` 会复用已完成的缓存），
// 但**两者不会同时可见**（tab 只在商店收起时渲染），所以各自的 unload 不会互相打掉纹理。
//
// [ASSUMED] 语音（closureVo）与购买 / 升级后的 Happy cue 留到后续批：现在点房间不触发任何动作（`onInteract` 由调用方接）。

import { html } from './components.js';
import { ShopUpFigure, ROOM_FIG } from './shopUpFigure.js';
import { t } from '../../../shared/i18n.js';

/**
 * 商店右下「房间」。
 * @param {{ collapsed?: boolean, onInteract?: (() => void)|null, onFold?: (() => void)|null }} props
 *   collapsed: 商店是否收起成 tab（墙与装饰换灰版、整体去色）；onInteract: 点房间（无障碍等价动作不存在，故 tabindex -1）；
 *   onFold: 收起 / 展开（原版 `.croom__fold`，角上那颗圆角胶囊）
 */
export function ClosureShopRoom({ collapsed = false, onInteract = null, onFold = null, level = null, canLevel = false }) {
  return html`<div class=${`croom${collapsed ? ' is-collapsed' : ''}`}>
    <i class="croom__bg"></i>
    <i class="croom__wall"></i>
    <i class="croom__deco"></i>
    <${ShopUpFigure} enabled=${true} cls="croom__fig" box=${ROOM_FIG.box} fig=${ROOM_FIG.fig} />
    <button type="button" class="croom__hit" aria-hidden="true" tabindex=${-1} onClick=${() => onInteract?.()}></button>
    ${collapsed && level != null ? html`<span class=${`croom__lv${canLevel ? ' is-able' : ''}`} aria-hidden="true"><b class="croom__lvnum num">${level}</b></span>` : null}
    ${onFold ? html`<button type="button" class=${`croom__fold${collapsed ? ' is-folded' : ''}`} aria-expanded=${!collapsed}
        onClick=${() => onFold()} aria-label=${collapsed ? t('展开') : t('收起')}><i></i>${collapsed ? t('展开') : t('收起')}</button>` : null}
  </div>`;
}
