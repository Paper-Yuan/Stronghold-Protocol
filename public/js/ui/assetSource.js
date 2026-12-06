// 规程版本资源回落（UI 移植 B 阶段，PLAN §4A；iso 出规格，Lead 2026-12-06 拍板，playsets 生成索引）。
//
// 背景：「卡面灰块」的根因 —— 规程（act3autochess）的美术在**版本资源目录**
// `public/act3autochess-v3_1-<hash>/assets/`（4648 文件），而默认清单 `data/assets.json` 的 245 个 charId
// **不含**规程新增的那 70 个。于是 `assetUrls.js` 对它们返回 null → `Img` 渲染 null → 卡面上 `.scard__art`
// 元素根本不在 DOM 里。
//
// 做法：**构建期索引 + 客户端同步回落**。playsets 扫描资源目录生成索引（`node tools/act3-asset-index.mjs`），
// 这里启动时读一次并缓存；`assetUrls.js` 在返回 null 前向这里要版本目录的 URL。
//
// 四条硬约束：
//   1. **只在规程版本生效**（`isRegulationVersion`）—— 盟约四期回落恒为 null，`assetUrls.js` 逐字节不变。
//   2. **目录名只读索引的 `dir` 字段**：它是美术包提取目录名，**不是 cs**（cs 会变），绝不从 `/healthz` 或任何 cs 推导。
//   3. **无 HEAD 探测、无运行期目录扫描**；索引缺失就整体关闭回落，不猜 hash、不发会 404 的请求。
//   4. **不动 `public/js/assets.js`**（Spine 资源存储线）与 `data/`：只加一层只读的 URL 回落。
//
// 索引（`/act3autochess-v3_1-index.json`，public 根，playsets 生成）：
//   { version, dir, generatedAt, counts, chars, enemies, tokens, items, spines }
//   - `chars`：**188 个 charId**（不是 336 —— 336 是 avatar 文件数 = 普通 + 精锐两形态），
//     `{ avatar, avatar2, portrait1, portrait2 }`，路径都以 `/` 开头、相对 public/。
//   - **字段存在才带键**：没有头像/立绘的形态不带键 —— 按「有没有键」判，**不要拼文件名去请求 404**。
//   - 部分 charId 只有精锐形（`avatar` 已回退到精锐，无 `avatar2` / `portrait1`）；4 个只有立绘没头像。
//   - **48 个 charId 在包里只有 spine、没有 avatar/portrait**（如 `char_127_estell`）：查不到就回落默认版资源，
//     这不算「包缺」，是素材本身只有 spine。
//   - `items` 的键是 `trap_1126_acarm126` 这种**文件名**，不是 item 的 chess id；`spines` 的键是目录路径 + 骨架名，
//     都不是 id —— 查 spine 要做前缀/后缀匹配，不能直接 `spines[charId]`。

import { isRegulationVersion } from './regulation.js';

/** 索引的稳定指针（Lead 定名；放 public 根。版本目录里另有一份同内容冗余 `<dir>/asset-index.json`）。 */
export const INDEX_URL = '/act3autochess-v3_1-index.json';

const str = (v) => (typeof v === 'string' && v ? v : null);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

/** 索引缓存：`undefined` = 还没加载；`null` = 非规程 / 索引缺失（回落关闭）；对象 = 索引。 */
let cached;
/** 正在取的那一次（并发调用共用同一个 promise，不重复 fetch）。 */
let inflight = null;

/** 测试注入点：直接给定索引（或 null 关闭 / undefined 复位）。 */
export function __setVersionIndex(index) { cached = index === undefined ? undefined : obj(index); inflight = null; }

/** 同步查询用：回落当前是否可用（非规程 / 索引缺失 → false）。 */
export function versionSourceReady() { return !!obj(cached); }

/**
 * 启动时调用一次（main.js / lobby 挂载前）。**非规程版本直接置 null，不发请求。**
 * 索引缺失、读取失败、形状不对 —— 一律回落关闭（返回 null），绝不抛、绝不重试成 404 噪音。
 * @param {string|null} versionId 当前页面加载的版本 id
 * @returns {Promise<any|null>} 索引对象，或 null
 */
export async function loadVersionAssetDir(versionId) {
  if (!isRegulationVersion(versionId)) { cached = null; return null; }
  if (cached !== undefined) return obj(cached);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await fetch(INDEX_URL, { cache: 'no-cache' });
      cached = res.ok ? obj(await res.json()) : null;
    } catch {
      cached = null;
    } finally {
      inflight = null;
    }
    return obj(cached);
  })();
  return inflight;
}

/** 索引里的一张表（chars / enemies / tokens / items / spines）；回落关闭时恒 null。 */
function table(kind) {
  const ix = obj(cached);
  return ix ? obj(ix[kind]) : null;
}

/**
 * 版本目录里的干员头像。
 * @param {string} charId 如 `char_367_swllow`
 * @param {boolean} [golden] 精锐形 → `avatar2`（没有就退回普通形）
 * @returns {string|null}
 */
export function versionAvatarUrl(charId, golden = false) {
  const entry = obj(table('chars')?.[str(charId)]);
  if (!entry) return null;
  return (golden ? str(entry.avatar2) : null) || str(entry.avatar);
}

/**
 * 版本目录里的干员半身立绘，**按索引里有没有键**取（不拼文件名、不请求 404）。
 * 精锐形取 `portrait2`；只有精锐形（无 `portrait1`）的 charId 取 `portrait2`。
 * @param {string} charId
 * @param {boolean} [golden]
 * @returns {string|null}
 */
export function versionPortraitUrl(charId, golden = false) {
  const entry = obj(table('chars')?.[str(charId)]);
  if (!entry) return null;
  return (golden ? str(entry.portrait2) : null) || str(entry.portrait1) || str(entry.portrait2);
}

/**
 * 版本目录里的一项通用资源（enemies / tokens / items），按索引登记的键取。
 * 这三张表的**值就是 URL 字符串**（`enemyId → /<dir>/assets/enemy/icon/<enemyId>.png`）；
 * 只有 `spines` 的值是 `{ atlas, skel, png }` 对象。
 * `items` 的键是 `trap_…` 文件名（不是 item 的 chess id），调用方自己映射。
 * @param {'enemies'|'tokens'|'items'|'spines'} kind
 * @param {string} id 索引里的键
 * @param {'url'|'atlas'|'skel'|'png'} [field] `spines` 取哪个字段（缺省整条对象）
 * @returns {string|{atlas:string,skel:string,png:string}|null}
 */
export function versionAssetUrl(kind, id, field = null) {
  const entry = table(kind)?.[str(id)];
  if (entry == null) return null;
  if (typeof entry === 'string') return entry;
  const o = obj(entry);
  if (!o) return null;
  return field ? str(o[field]) : o;
}
