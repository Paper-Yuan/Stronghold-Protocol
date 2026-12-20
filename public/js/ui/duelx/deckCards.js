// public/js/ui/duelx/deckCards.js — 卡组顶的「真实卡面」需要的那两份数据：决斗模拟的合并池（data/duelx/）。
//
// 为什么不能借用官方 data/ 里的记录：本模式的池子是**三期并集**（tools/build-duelx.mjs），记录 id 是 `pN:<charId>` /
// `pN:<itemId>`，而浏览器里的 data/*.json 只有默认那一期（实测：219 个池内干员里 79 个的 charId 不在 data/chess.json，
// 例如 p3:char_1027_greyy2）。按 charId 回查官方表会静默丢名（卡面只剩 id），所以卡面自己读池子。
//
// 池子的两份文件由 /data/ 静态挂载直接给出（server/http/static.js:141 的 `{ prefix: '/data/' }`），与 data.js 的
// `base = '/data/'` 同源；这里**只读**它们，不改 data.js 的 DATA_FILES（那是启动期就下载的文件表，加一项会让每个官方
// 房间也拖 1.8 MB）。所以：只在决斗房挂上底栏时按需拉一次，模块级缓存，一次会话只拉一次。
//
// 拉不到时不编数据：`cardOf()` 退化成「id 去掉期号前缀」，期数徽标仍然成立（期号就在 id 里），卡面照样能点、能买。
//
// 字段（field）口径照 PLAN-OVERLAY §2.1/§2.2：成员用记录的 `bonds` 现算，取第一个落在 17 个字段表里的；没有就落到兜底
// 【协防】（emptyShip）。盟约装备魔法同样读 bonds，泛用装备魔法无字段。
//
// 期数（period）也在 id 里（生成器的合并键），不另查表：p1 / p2 / p3 → 一期 / 二期 / 三期。
//
// S3p（业主 2026-12-12「立绘 + 名字」）：卡面主体是**立绘**，名字压在下沿，字段/阶/期数降为辅助。立绘解析走官方那条链
// （cardArt()：chessPortraitUrl / itemIconUrl，与 `.scard__art` / `.scard__itemart` 同一组函数），不新造 URL、不新增
// 数据源。素材包缺图时，卡面用中性占位（名字首字）并保留名字，不猜文件名、不发会 404 的请求。

import { t, N_ } from '../../../shared/i18n.js';
import { data } from '../../data.js';
// 立绘解析只借官方这两个函数（S3p）：它们就是 `.scard__art` / `.scard__itemart` 取图的那条链
import { chessAvatarUrl, chessPortraitUrl, itemIconUrl } from '../assetUrls.js';

/** 池子文件的 URL（与 data.js 的 base 同一个前缀；只读这两个文件，不参与启动期下载）。 */
export const DUEL_POOL_URLS = Object.freeze({
  chess: '/data/duelx/chess.json',
  items: '/data/duelx/items.json',
});

/** 17 个字段 + 兜底（PLAN-OVERLAY §2.2 的行序；只用于「这张卡的主字段是哪一个」与色条配色）。 */
export const DUEL_FIELDS = Object.freeze([
  'skillfulShip', 'swiftShip', 'preciShip', 'yanShip', 'steadShip', 'arcaneShip', 'victoriaShip', 'raidShip',
  'sargonShip', 'siracusaShip', 'lateranoShip', 'kjeragShip', 'kazimierzShip', 'egirShip',
  'iberiaShip', 'ursusShip', 'lethaniaShip',
]);

/** 没有字段的卡落在【协防】（既有 fallbackBondId）。 */
export const FALLBACK_FIELD = 'emptyShip';

/**
 * 字段专属色（S3-fix，handoff/ygo-mode/reviews/art-S3.md P1-3 + 偏离口径 ②）：卡面的色条、中段底板与字段名三处
 * 共用这一个值，写进卡面的组件局部变量 `--duelx-field-color`。
 *
 * 全部只引用**既有 token**（不新增主题变量、不写颜色字面量）；也**不借用 --tier-4 / --tier-5** —— 那两个属于「阶」的
 * 色板，借来当字段色会和阶撞语义，而且 --mint-400 / --mint-600 这一对在 1.67px 的色条上根本分不开。字段名是卡面上
 * 的第一读位（文字 + 底板），颜色只是第二信号，所以近邻色可以接受。
 *
 * @type {Readonly<Record<string, string>>}
 */
export const FIELD_COLORS = Object.freeze({
  skillfulShip: 'var(--mint-400)',    // 灵巧
  swiftShip: 'var(--mint-600)',       // 迅捷
  preciShip: 'var(--ice)',            // 精准
  yanShip: 'var(--red-premium)',      // 炎
  steadShip: 'var(--gold-2)',         // 坚守
  arcaneShip: 'var(--inf-400)',       // 奥术
  victoriaShip: 'var(--amber)',       // 维多利亚
  raidShip: 'var(--orange-hi)',       // 突袭
  sargonShip: 'var(--ext-400)',       // 萨尔贡
  siracusaShip: 'var(--red-abyss)',   // 叙拉古
  lateranoShip: 'var(--text-hi)',     // 拉特兰
  kjeragShip: 'var(--ext-200)',       // 谢拉格（雪）
  kazimierzShip: 'var(--gold)',       // 卡西米尔
  egirShip: 'var(--ext-500)',         // 阿戈尔
  iberiaShip: 'var(--inf-300)',       // 伊比利亚（M2-Core）：浅薰衣草，与阿戈尔深蓝 / 叙拉古暗红都拉得开
  ursusShip: 'var(--red)',            // 乌萨斯
  lethaniaShip: 'var(--inf-500)',     // 莱塔尼亚
  // 协防（既有兜底字段）：中性灰，但取 --text-md 而不是 --text-lo / --text-dim（art-S3b 中 1）。三个灰的亮度是
  // #c3cbc7 > #8a948f > #58675f，而卡面左沿只有 3px 宽：--text-lo 与无字段那档的 --line-3（#58675f）并排读不出差别，
  // --text-dim（#5d6863）与它更近。抬到 --text-md 之后，兜底字段与「无字段」在 3px 边下也分得开（无字段那档另外
  // 改成虚线边，两道信号，见 public/css/screens/duelx.css 的 .duelx-card:not([data-field])）。
  [FALLBACK_FIELD]: 'var(--text-md)',
});

/**
 * 一个字段的组件局部色值（`var(--token)`），未知 / 空字段走中性色。
 * @param {string} field
 * @returns {string}
 */
export function fieldColor(field) {
  return FIELD_COLORS[field] || 'var(--line-3)';
}

/** 期数 → 徽标文字（模块级只登记 msgid，显示时再 t()：切语言要跟着变）。 */
const PERIOD_LABELS = Object.freeze({ p1: N_('一期'), p2: N_('二期'), p3: N_('三期') });

/** 合并键的期号前缀。 */
const PERIOD_RE = /^p([123]):(.+)$/;

/** @type {{ chess: Record<string, any>, items: Record<string, any> } | null} */
let pool = null;
/** @type {Promise<any> | null} */
let loading = null;
let failed = false;
/** @type {(() => void) | null} */
let onReady = null;

/**
 * Called once when the pool has arrived (the bar repaints the deck top with real faces). Re-registering replaces it.
 * @param {(() => void) | null} fn
 */
export function setPoolReadyHandler(fn) {
  onReady = typeof fn === 'function' ? fn : null;
}

/** The loaded pool, or null while it is loading / after it failed. @returns {{ chess: any, items: any } | null} */
export function duelPool() {
  return pool;
}

/** Whether the card faces can be resolved yet. @returns {boolean} */
export function duelPoolReady() {
  return pool != null;
}

/**
 * Load data/duelx/{chess,items}.json once. Never throws: a failure leaves `pool` null and the bar shows slot ids.
 * @returns {Promise<{ chess: any, items: any } | null>}
 */
export function ensureDuelPool() {
  if (pool) return Promise.resolve(pool);
  if (loading) return loading;
  if (failed) return Promise.resolve(null);
  if (typeof fetch !== 'function') return Promise.resolve(null);
  // 池子没有带哈希的 URL（它不参与 data.js 的构建期清单），所以每次会话都重新校验一次，重建过的池子不会被旧缓存挡住
  const read = (url) => fetch(url, { cache: 'no-cache' }).then((res) => {
    if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : '???'}`);
    return res.json();
  });
  loading = Promise.all([read(DUEL_POOL_URLS.chess), read(DUEL_POOL_URLS.items)])
    .then(([chess, items]) => {
      pool = { chess: chess || {}, items: items || {} };
      try { onReady?.(); } catch (err) { console.warn('[duelx] deck top repaint failed', err); }
      return pool;
    })
    .catch((err) => {
      failed = true;
      console.warn(`[duelx] data/duelx unavailable (${err?.message || err}); the deck top falls back to slot ids`);
      return null;
    });
  return loading;
}

/** Drop the cache (tests / a rebuilt pool). */
export function resetDuelPool() {
  pool = null;
  loading = null;
  failed = false;
  onReady = null;
}

/**
 * `p2:char_017_huang` → `p2`; anything else → null.
 * @param {string} id
 * @returns {'p1'|'p2'|'p3'|null}
 */
export function periodOf(id) {
  const m = typeof id === 'string' ? PERIOD_RE.exec(id) : null;
  return m ? `p${m[1]}` : null;
}

/**
 * The badge text of a period ('' when unknown). @param {string|null|undefined} period
 * @returns {string}
 */
export function periodLabel(period) {
  const msgid = PERIOD_LABELS[period];
  return msgid ? t(msgid) : '';
}

/** The badge shape of a period (decorative; the text carries the meaning). */
export const PERIOD_SHAPES = Object.freeze({ p1: '●', p2: '◆', p3: '▲' });

/**
 * The card's main field (PLAN-OVERLAY §2.1): the first of its `bonds` that is a field; an item falls back to the bond it
 * requires / grants; a card with none is 【协防】. An item with no bond at all gets '' (no colour bar).
 * @param {any} rec a pool record
 * @param {{ kind?: string }|null} slot
 * @returns {string}
 */
export function fieldOf(rec, slot = null) {
  const bonds = Array.isArray(rec?.bonds) ? rec.bonds : [];
  for (const b of bonds) if (DUEL_FIELDS.includes(b)) return b;
  const own = rec?.requiresBondId || rec?.giveBondId || '';
  if (own && DUEL_FIELDS.includes(own)) return own;
  return slot?.kind === 'item' ? '' : FALLBACK_FIELD;
}

/**
 * 一张卡的**立绘**（业主 2026-12-12 口径：卡面 = 立绘 + 名字，字段/阶/期数降为辅助）。
 *
 * 取图**只走官方那条链**（`public/js/ui/shopBar.js` 的 `ChessCard` / `ItemCard` 也是这么取的），不新造 URL、不新增数据源：
 *   · 干员 → `chessPortraitUrl(m, { charId })`，即 manifest `chars[charId].portrait`（= `.scard__art` 的半身立绘）；
 *     该条目只有精二立绘时退 `isGolden` 那一支（`portraitE2`），连头像都没有才退 `chessAvatarUrl`。
 *   · 装备 → `itemIconUrl(m, rec)`，即 manifest `items[iconId]` / `items[trapId]`（= `.scard__itemart` 的图）。
 *
 * 为什么把**池内记录**直接喂进去：合并池（data/duelx/）的记录是官方 chess / items 表原样合并的，带 `charId` / `iconId`，
 * 而这两个函数本来就按 `charId` / `iconId` 索引 manifest —— 不需要先回查 data/chess.json（那一步在第三期干员上会空手，
 * 见文件头）。解析不到就返回 `null`：调用方画中性占位（首字），**不猜文件名、不发会 404 的请求**。
 *
 * @param {any} rec a pool record (chess or item), or null
 * @param {'chess'|'item'} kind
 * @param {any} [m] assets manifest（缺省 = data.get('assets')，只在决斗房挂上底栏后才会有）
 * @returns {{ src: string|null, via: 'fullCard'|'portrait'|'portraitE2'|'avatar'|'icon'|null }} `via` 仅用于自查/探针
 */
export function cardArt(rec, kind, m = data.get('assets')) {
  // Optional full-face artwork keyed by period-qualified pool ID.
  const fullCard = m?.duelCards?.[rec?.chessId ?? rec?.id];
  if (typeof fullCard === 'string' && fullCard) return { src: fullCard, via: 'fullCard' };
  if (!rec || !m) return { src: null, via: null };
  if (kind === 'item') {
    const src = itemIconUrl(m, rec);
    return { src: src || null, via: src ? 'icon' : null };
  }
  const chess = { charId: rec.charId };
  const portrait = chessPortraitUrl(m, chess);
  if (portrait) return { src: portrait, via: 'portrait' };
  const e2 = chessPortraitUrl(m, { ...chess, isGolden: true });
  if (e2) return { src: e2, via: 'portraitE2' };
  const avatar = chessAvatarUrl(m, chess);
  return { src: avatar || null, via: avatar ? 'avatar' : null };
}

/** manifest 到货没有：卡面立绘要等它（到货后底栏按 `deckSignature` 重画一次）。 @returns {boolean} */
export function duelArtReady() {
  return !!data.get('assets');
}

/**
 * The face of one shop slot: what the deck top draws. Works with or without the pool (see the file header).
 * @param {{ kind?: string, id?: string, price?: number, basePrice?: number, sold?: boolean, frozen?: boolean }|null} slot
 * @returns {{ id: string, kind: 'chess'|'item', period: 'p1'|'p2'|'p3'|null, name: string, tier: number|null,
 *   rarity: number|null, field: string, fieldName: string, price: number, sold: boolean,
 *   art: string|null, artVia: string|null } | null}
 */
export function cardOf(slot) {
  if (!slot) return null;
  const id = typeof slot.id === 'string' ? slot.id : '';
  const kind = slot.kind === 'item' ? 'item' : 'chess';
  const period = periodOf(id);
  const rec = (kind === 'item' ? pool?.items : pool?.chess)?.[id] || null;
  const m = period ? PERIOD_RE.exec(id) : null;
  // 拉不到池子时只去掉期号前缀：宁可显示 id，也不显示一张空白卡
  const name = rec?.name || (m ? m[2] : id) || t('卡片');
  const field = fieldOf(rec, slot);
  // 立绘（S3p）：池子没到 / manifest 没到 / manifest 里没这个 charId 时是 null，卡面画中性占位并保留名字
  const art = cardArt(rec, kind);
  return {
    id,
    kind,
    period,
    name,
    tier: Number.isFinite(Number(rec?.tier)) ? Number(rec.tier) : null,
    rarity: Number.isFinite(Number(rec?.rarity)) ? Number(rec.rarity) : null,
    field,
    fieldName: field ? (data.lookup('bonds', field)?.name || '') : '',
    price: Math.max(0, Number(slot.price ?? slot.basePrice) || 0),
    sold: slot.sold === true,
    art: art.src,
    artVia: art.via,
    // M5#10: 卡面要区分 SPELL / TRAP / EQUIP（魔陷没有立绘，角标与配色按它走）
    itemType: kind === 'item' ? (rec?.duelCardType || rec?.itemType || null) : null,
    spellType: rec?.spellType,
  };
}
