// 盟约追踪 / 高亮的玩家偏好（UI 移植 B 阶段：iso initial `ui/shopBar.js` 依赖它）。
// 只记玩家**显式**的选择；看别人的阵地从不改这些偏好（iso 原注释）。
// 存储走本仓 `js/store.js` 的 `createStore / loadPref / savePref`（键前缀 `sp.pref.`），与 iso 同名同义。

import { createStore, loadPref, savePref } from '../store.js';

/** 只收形如盟约 id 的字符串，去重（防止 localStorage 里的脏数据进 UI）。 */
const ids = (value) => [...new Set((Array.isArray(value) ? value : [])
  .filter((id) => typeof id === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)))];

export const bondHighlightStore = createStore({
  enabled: loadPref('bondShopHighlight', true) !== false,
  trackedIds: ids(loadPref('bondTrackedIds', [])),
});

/** 开关「商店里按追踪盟约高亮干员」（选择本身保留）。 */
export function setBondHighlight(enabled) {
  const value = enabled !== false;
  savePref('bondShopHighlight', value);
  bondHighlightStore.set({ enabled: value });
}

/** 整体替换追踪列表。 */
export function setTrackedBonds(value) {
  const trackedIds = ids(value);
  savePref('bondTrackedIds', trackedIds);
  bondHighlightStore.set({ trackedIds });
}

/** 单个盟约的追踪开 / 关。 */
export function toggleTrackedBond(id) {
  const current = bondHighlightStore.get().trackedIds;
  setTrackedBonds(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
}
