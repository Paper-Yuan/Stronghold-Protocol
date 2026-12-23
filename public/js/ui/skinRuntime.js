// public/js/ui/skinRuntime.js — 局内皮肤独立热切运行时（零覆盖、真启停样式表）
//
// 职责：
//   1. 维护本构建内置的局内皮肤清单（与 settings.js UI_SKINS 保持一致）。
//   2. 热切时同步切换对应 <link data-skin-sheet="..."> 的 disabled 状态与 body[data-ui-skin]：
//      - 切到 neutral：彻底禁用全部皮肤样式表（CSSOM 中零残留规则），并移除 body.dataset.uiSkin；
//      - 切到某个皮肤：先禁用其它皮肤样式表，再启用目标样式表并写入 body.dataset.uiSkin。
//   3. 绝不碰触 shell 布局属性（data-ui），几何不变契约由 docs/UI-SKINS.md 与 E2E 回归保障。

export const INMATCH_SKIN_SHEETS = Object.freeze({
  'crimson-troupe': '/css/screens/crimson-troupe.css',
});

/**
 * 是否为本构建支持的独立局内皮肤。
 * @param {unknown} id
 * @returns {id is string}
 */
export function isKnownInmatchSkin(id) {
  return typeof id === 'string' && Object.hasOwn(INMATCH_SKIN_SHEETS, id);
}

/**
 * 同步 <link data-skin-sheet="..."> 的 disabled 状态与 body 属性。
 * 在无 DOM（Node 单测）或缺少 <link> 标记的页面上安全退化，只更新可用的部分。
 *
 * @param {string | null | undefined} skinId  目标皮肤 id（null / '' / 'neutral' 表示关闭全部皮肤）
 * @param {'high' | 'low'} [quality]          画质降级标记
 * @param {Document} [doc]                    目标文档（默认全局 document；验收台可传入 iframe.contentDocument）
 * @returns {string | null}                   实际生效的皮肤 id，未启用任何皮肤时返回 null
 */
export function applyInmatchSkin(skinId, quality = 'high', doc = globalThis.document) {
  const active = isKnownInmatchSkin(skinId) ? skinId : null;
  if (!doc) return active;
  const links = doc.querySelectorAll('link[data-skin-sheet]');
  for (const link of links) {
    const id = link.getAttribute('data-skin-sheet');
    const off = id !== active;
    if (link.sheet) link.sheet.disabled = off;
    else link.disabled = off;
  }
  const body = doc.body;
  if (body) {
    if (active) body.dataset.uiSkin = active;
    else delete body.dataset.uiSkin;
    body.dataset.uiQuality = quality === 'low' ? 'low' : 'high';
  }
  return active;
}

/**
 * 卸载局内皮肤并彻底清除属性（离开对局屏时调用）。
 *
 * @param {Document} [doc]
 */
export function clearInmatchSkin(doc = globalThis.document) {
  if (!doc) return;
  for (const link of doc.querySelectorAll('link[data-skin-sheet]')) {
    if (link.sheet) link.sheet.disabled = true;
    else link.disabled = true;
  }
  if (doc.body) {
    delete doc.body.dataset.uiSkin;
    delete doc.body.dataset.uiQuality;
  }
}
