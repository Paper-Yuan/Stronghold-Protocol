// 商店里「正在追的盟约」判定（UI 移植 B 阶段：iso initial `ui/shopBar.js` 用它在卡面上打追踪标记）。
// 只看玩家**显式**选中的盟约；看别人的阵地绝不改这些提示（iso 原注释）。
// 纯函数：数据查找由调用方注入（`getBond` / `getChess`），不碰 data.js，方便单测。

/**
 * 玩家显式追踪的盟约 → `Map<id, { id, name }>`（本局禁用 / 已关闭的盟约滤掉）。
 * @param {string[]} ids 追踪中的盟约 id
 * @param {(id: string) => any} getBond bonds.json 记录查询
 * @param {{ offBonds?: Set<string>|null, states?: any[]|null }} [opts]
 *   offBonds: 本模式永不激活的盟约；states: `priv.bonds`（`off` 的盟约滤掉）
 * @returns {Map<string, { id: string, name: string }>}
 */
export function trackedShopBonds(ids, getBond, { offBonds = null, states = null } = {}) {
  const disabled = new Set((Array.isArray(states) ? states : []).filter((b) => b?.off).map((b) => b.bondId));
  const result = new Map();
  for (const id of new Set(Array.isArray(ids) ? ids : [])) {
    const rec = typeof id === 'string' ? getBond(id) : null;
    if (!rec || offBonds?.has(id) || disabled.has(id)) continue;
    result.set(id, { id, name: rec.name || id });
  }
  return result;
}

/**
 * 一张干员卡命中的追踪盟约（按卡面顺序、去重）。
 * @param {any} chess chess.json 记录
 * @param {Map<string, { id: string, name: string }>} targets `trackedShopBonds` 的结果
 * @returns {{ id: string, name: string }[]}
 */
export function shopBondMatches(chess, targets) {
  return [...new Set(Array.isArray(chess?.bonds) ? chess.bonds : [])]
    .filter((id) => targets.has(id)).map((id) => targets.get(id));
}

/**
 * 兼容一份在静态灰度期间已经取到的商店模块：新的商店用上面的显式 targets。
 * 只从**商店主人自己**的私有状态推断；看队友的阵地不能改这些提示。
 * @param {any} priv m.private
 * @param {(id: string) => any} getChess
 * @param {(id: string) => any} getBond
 * @param {{ offBonds?: Set<string>|null, pieceBonds?: (rec: any, piece: any) => string[]|undefined }} [opts]
 * @returns {Map<string, { id: string, name: string }>}
 */
export function pursuedShopBonds(priv, getChess, getBond, { offBonds = null, pieceBonds = (rec) => rec?.bonds } = {}) {
  const states = new Map((Array.isArray(priv?.bonds) ? priv.bonds : [])
    .filter((b) => b && typeof b.bondId === 'string').map((b) => [b.bondId, b]));
  const owned = new Map();
  for (const list of [priv?.board, priv?.hand]) for (const piece of Array.isArray(list) ? list : []) {
    if (piece?.kind !== 'chess' || typeof piece.id !== 'string') continue;
    const record = getChess(piece.id);
    if (!record) continue;
    const base = record.baseId || record.diyFor || piece.id.replace(/_b$/, '_a');
    const bondIds = pieceBonds(record, piece);
    for (const id of Array.isArray(bondIds) ? bondIds : []) {
      if (typeof id !== 'string') continue;
      if (!owned.has(id)) owned.set(id, new Set());
      owned.get(id).add(base);
    }
  }
  const result = new Map();
  for (const id of new Set([...states.keys(), ...owned.keys()])) {
    const state = states.get(id);
    const record = getBond(id);
    if (!record || state?.off || offBonds?.has(id)) continue;
    const held = owned.get(id)?.size || 0;
    const count = Number(state?.count) || 0;
    const layers = Number(state?.layers) || 0;
    if (held >= 2 || count >= 2 || (state?.active && (count > 0 || held > 0)) || (layers > 0 && (count > 0 || held > 0))) {
      result.set(id, { id, name: record.name || id });
    }
  }
  return result;
}
