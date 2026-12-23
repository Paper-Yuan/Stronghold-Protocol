// public/js/ui/duelx/duelxBar.js — 决斗模拟 (DUEL) 底栏的 DOM：两段 = 左「动作坞」+ 右「牌库顶」。
//
// 这是插件自己的界面，**不碰 `.shopbar`**：`public/js/ui/duelx/index.js` 负责挂载/卸载，`screens/game.js` 只在
// `isDuelRoom(room)` 为真时挂这套、并且不渲染原 `ShopBar`（两套永不同时出现）。
//
// 切片：S1 静态两段（坞里只有「选一张卡」，右段是 5 个空卡位）；S2 把**动作项**接进来（纯函数 `dockActions` 产出，
// 这里只画成 `<button>` 并把 click / 方向键 / Enter 转成 `onAction(id)`，不判断可用性、不发意图、不改状态）；
// S3 把右段换成**牌库顶只读预览**（真实卡面，卡不可点 —— 业主 2026-12-12 裁决：商店被卡组/抽牌取代，购买整项删除）。
// S3p（业主 2026-12-12 口径）：卡面 = **立绘 + 名字**（立绘占卡高 70%，名字压在立绘下沿，字号/字重/描边抄官方
// `.scard__name` 的值），字段缩成左沿 3px 边、阶与期数缩成角标；立绘解析不到或加载失败时退中性占位（名字首字），
// 名字永远可读（`onerror` 兜底在 deckCard 里）。
// 谁派发、派发到哪个既有回调（g.move / g.activate / …）由 `screens/game.js` 决定。
//
// 两个 role="group" 的可及名称说的是「这一段是什么」，可见文字说的是「做什么」：两者必须是不同的串，否则读屏会把
// 同一句话念两遍（handoff/ygo-mode/integration/10-ui-review.md 的 P1-2 / P1-3）。
//
// 只建 DOM，不插入文档：谁来插、插到哪、什么时候删，全部由 index.js 的 mountDuelx / unmountDuelx 决定。

import { t } from '../../../shared/i18n.js';
import { duelCardText } from './effectText.js';
import { dockActions } from './actions.js';
// 冻结判据不写第二份：官方商店条的 `slotFrozen(slot, toggle)` 就是「这一格带霜」的唯一定义（GitHub #354 起两者同源）
import { slotFrozen } from '../shopBar.js';
import { cardOf, duelArtReady, duelPool, duelPoolReady, fieldColor, periodLabel, PERIOD_SHAPES } from './deckCards.js';
import { sameSource, zonePiece } from './zoneSource.js';

/** 卡组顶露出的张数（PLAN-OVERLAY §8.1：卡组顶 5 张）。 */
export const DECK_TOP_SIZE = 5;

/** 最近一次交给坞的派发回调：DOM 只建一次，回调每次同步刷新（避免重挂监听器）。 */
let onActionHandler = null;

/** 牌库顶头栏的派发回调（洗切 / 额外抽）+ 连点保护；由 index.js 每次渲染时同步进来。 */
let decktopHandlers = null;

/**
 * Keep the deck-top buttons' callbacks fresh without rebuilding them.
 * @param {{ onRefresh?: Function, onExtraDraw?: Function, refreshBusy?: boolean } | null} h
 */
export function setDecktopHandlers(h) {
  decktopHandlers = h && typeof h === 'object' ? h : null;
  if (!h) {
    zonepopTab = null;
    for (const pop of document.querySelectorAll('.duelx-root .duelx-zonepop, .duelx-root .duelx-fxpop')) {
      if (pop._onKey) document.removeEventListener('keydown', pop._onKey);
    }
  }
}

/** Keep `onAction` fresh without rebuilding the buttons (a new closure every render is normal in Preact). */
export function setDockActionHandler(fn) {
  onActionHandler = typeof fn === 'function' ? fn : null;
}

/**
 * What the dock shows, as one string: the render rebuilds only when this changes (so a re-render of the screen does not
 * throw the focused button away).
 * @param {any} sel
 * @param {any} ctx
 * @param {{ id?: string }|null} [armed]
 * @returns {string}
 */
export function dockSignature(sel, ctx) {
  return JSON.stringify([sel?.kind, sel?.uid, dockActions(sel, ctx || {})]);
}

// Anchor hand commands above the selected card, clear of the read-only panel.
export function positionDuelDock(root) {
  const dock = root?.querySelector('.duelx-dock');
  if (!dock || dock.hasAttribute('data-empty')) return;
  const box = root.getBoundingClientRect();
  const hand = root.querySelector('.duelx-inhand[aria-pressed="true"]');
  const card = hand?.getBoundingClientRect();
  const reader = root.closest('.gm')?.querySelector('.duelx-cardpanel')?.getBoundingClientRect();
  const half = dock.offsetWidth / 2;
  const right = box.width - half - 8;
  const left = Math.max(8, reader ? reader.right - box.left + 8 : 0) + half;
  const x = card ? card.left + card.width / 2 - box.left : box.width / 2;
  dock.style.left = Math.min(right, Math.max(left, x)) + 'px';
}

/**
 * Build the bar's DOM. Creates the element tree only — no mounting, no listeners, no state.
 * @param {{ priv?: any, editable?: boolean }} [ctx] `editable` 为假 ⇒ 坞带 `data-locked`（锁定态只有透明度变化）
 * @returns {HTMLElement} the `.duelx-root` section, not yet attached to the document
 */
export function buildDuelxBar(ctx = {}) {
  const editable = !!(ctx && ctx.editable);
  const root = document.createElement('section');
  root.className = 'duelx-root';
  root.setAttribute('data-duelx', 'bar');

  const dock = document.createElement('div');
  dock.className = 'duelx-dock';
  dock.setAttribute('role', 'group');
  dock.setAttribute('aria-label', t('动作'));
  if (!editable) dock.setAttribute('data-locked', '');
  wireDock(dock);

  const decktop = document.createElement('div');
  decktop.className = 'duelx-decktop';
  decktop.setAttribute('role', 'group');
  // 组名不能与可见标题同串（可见标题是「牌库顶 · N 张」）：拼成「牌库顶 卡片」，即「牌库顶上的若干张卡」
  decktop.setAttribute('aria-label', `${t('牌库顶')} ${t('卡片')}`);
  // M5#10 头栏：标题 + 只读状态徽标 + 两个真按钮（洗切 / 额外抽）。整行落在原来的标题行里，不增加外壳高度。
  // 两行竖叠（M5#11）：上行是标题 + 态势，下行是四个真按钮（洗切 / 额抽 / 墓 / 除）。
  // 这样头栏只占牌库顶那一列的宽度，5 张卡在 1280 档完整可见；外壳高度仍是 calc(2.44rem + 3px)。
  const head = document.createElement('div');
  head.className = 'duelx-decktop__head';
  const meta = document.createElement('div');
  meta.className = 'duelx-decktop__meta';
  const title = document.createElement('span');
  title.className = 'duelx-decktop__title';
  title.textContent = t('牌库顶');
  const stats = document.createElement('span');
  stats.className = 'duelx-decktop__stats';
  meta.append(title, stats);
  const btns = document.createElement('div');
  btns.className = 'duelx-decktop__btns';
  head.append(meta, btns);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'duelx-decktop__btn duelx-switch';
  toggle.hidden = true;
  toggle.addEventListener('click', () => {
    const h = decktopHandlers;
    if (!h?.ctx?.editable || h.ctx.picking) return;
    decktop.toggleAttribute('data-preview');
    renderDeckTop(slots, h);
    positionDuelDock(root);
  });
  meta.prepend(toggle);
  for (const [act, label] of [['shuffle', t('洗切')], ['extraDraw', t('额外抽')], ['fx', t('可发 {n}', { n: 0 })], ['grave', t('墓')], ['exile', t('除外')]]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = act === 'grave' || act === 'exile' ? 'duelx-decktop__btn duelx-decktop__zone' : 'duelx-decktop__btn';
    btn.dataset.duelxAct = act;
    btn.textContent = label;
    if (act === 'shuffle' || act === 'extraDraw') btn.setAttribute('aria-disabled', 'true');
    btn.addEventListener('click', () => {
      const h = decktopHandlers;
      if (!h) return;
      // 禁用态不发网络请求：本地轻提示并早退（M5#11）
      if (btn.getAttribute('aria-disabled') === 'true' && act !== 'grave' && act !== 'exile') {
        if (typeof h.onRefuse === 'function' && btn.title) h.onRefuse(btn.title);
        return;
      }
      if (h.ctx?.picking) return;
      if (h.refreshBusy === true && (act === 'shuffle' || act === 'extraDraw')) return;
      if (act === 'fx') { if (btn.getAttribute('aria-disabled') !== 'true') toggleFxpop(); return; }
      if (act === 'grave' || act === 'exile') { toggleZonepop(act); return; }
      const fn = act === 'shuffle' ? h.onRefresh : h.onExtraDraw;
      if (typeof fn === 'function') fn();
    });
    btns.append(btn);
  }
  const slots = document.createElement('div');
  slots.className = 'duelx-decktop__slots';
  for (let i = 0; i < DECK_TOP_SIZE; i += 1) {
    // 空卡位：虚线位，等 renderDeckTop 用真实卡面替换（池子还没到时它就是最终样子）
    slots.append(emptyCard());
  }
  decktop.append(head, slots);

  root.append(dock, decktop);
  slots.addEventListener('scroll', () => positionDuelDock(root), { passive: true });
  return root;
}

/** Show only the commands available on the current card. */
export function renderDock(dock, { sel = null, ctx = null, onAction = null } = {}) {
  if (!dock) return;
  setDockActionHandler(onAction);
  const active = document.activeElement;
  const keep = active && dock.contains(active) ? (active.dataset?.act || '') : null;
  const items = dockActions(sel, ctx || {});
  dock.textContent = '';
  dock.toggleAttribute('data-empty', !items.length);
  for (const it of items) dock.append(actButton(it));
  watchDockOverflow(dock);
  syncDockOverflow(dock);

  if (keep) {
    const again = dock.querySelector(`.duelx-act[data-act="${keep}"]`);
    if (again) again.focus({ preventScroll: true });
  }
}

/**
 * 牌库顶那一行的 5 张：私有帧的 `duel.top`（M1a 已下发，纯 id 列表，index 0 = 牌库顶）优先；没有 `duel` 块的旧帧
 * 回退 `shop.slots`（同一套卡面，只是数据源）。空列表 ⇒ 全空槽，不编卡。
 * @param {any} priv m.private
 * @returns {Array<{ id: string, kind: 'chess'|'item' }|null>}
 */
function deckSlots(priv) {
  const top = priv?.duel?.top;
  if (Array.isArray(top)) {
    return top.slice(0, DECK_TOP_SIZE).map((id) => (typeof id === 'string' && id ? { id, kind: deckKindOf(id) } : null));
  }
  const slots = priv?.shop?.slots;
  return Array.isArray(slots) ? slots.slice(0, DECK_TOP_SIZE) : [];
}

/**
 * `duel.top` 只给 id，卡面要知道 kind 才知道去合并池的哪一张表取记录（deckCards.cardOf）。池子到货前按 id 形态判断：
 * 去掉期号前缀后以 `chess_item` 开头的是魔陷 / 装备（池内 id），其余是干员。池子到货后以池子的表为准。
 * @param {string} id
 * @returns {'chess'|'item'}
 */
function deckKindOf(id) {
  const p = duelPool();
  if (p) return p.items && p.items[id] ? 'item' : 'chess';
  // 池子未到货时的形态判据：`duelx:*`（魔陷）与 `pN:chess_item*`（装备）都是 item；其余是干员。
  return id.startsWith('duelx:') || id.replace(/^p[123]:/, '').startsWith('chess_item') ? 'item' : 'chess';
}

/**
 * 牌库剩余张数：`priv.duel.size`（M1b 起下发）；没有这个字段的旧帧退回「露出的格数」（S3 的行为）。
 * @param {any} priv m.private
 * @param {number} shown 露出的格数
 * @returns {number}
 */
function deckSizeOf(priv, shown) {
  const n = Number(priv?.duel?.size);
  return priv?.duel && Number.isFinite(n) && n >= 0 ? Math.trunc(n) : shown;
}

/**
 * What the deck top shows, as one string: the repaint happens only when it changes (the same rule as `dockSignature`).
 * The source is `priv.duel.top` / `priv.duel.size` (M1a/M1b); `priv.shop.slots` is the fallback of an older frame.
 * @param {any} priv m.private
 * @returns {string}
 */
export function deckSignature(priv, ctx = null) {
  const shop = priv?.shop || {};
  const slots = deckSlots(priv);
  return [
    slots.map((s) => (s ? `${s.kind || ''}:${s.id || ''}` : '')).join(','),
    `n:${deckSizeOf(priv, slots.filter(Boolean).length)}`,
    shop.frozen === true ? 1 : 0,
    // M5#10：牌库顶头栏（召唤额度 / 墓 / 除 / 指示物 / 冻结 / 洗切与额抽的可用性）也进签名，状态一变就重画
    `duel:${JSON.stringify(priv?.duel?.summon || null)}:${JSON.stringify(priv?.duel?.quota || null)}:${priv?.duel?.grave?.count ?? ''}:${priv?.duel?.exile?.count ?? ''}:${JSON.stringify(priv?.duel?.counters || null)}:${(priv?.duel?.frozen?.hand || []).length}/${(priv?.duel?.frozen?.deckTop || []).length}`,
    (priv?.duel?.effects || []).filter((e) => e.usable).map((e) => [e.id, e.uid, e.zone, e.zoneIdx].join(':')).join(','),
    JSON.stringify([priv?.duel?.supports, priv?.duel?.supportActions, priv?.duel?.traps, priv?.duel?.notes, priv?.duel?.reagents, priv?.duel?.grave?.entries, priv?.duel?.exile?.entries]),
    `ctx:${ctx && ctx.editable === true ? 1 : 0}:${(ctx && ctx.funds) ?? ''}:${(ctx && ctx.phase) || ''}:${ctx && ctx.refreshBusy === true ? 1 : 0}`,
    duelPoolReady() ? 1 : 0,
    // S3p：立绘要等 data/assets.json（manifest）到货 —— 它是启动期下载的另一份，可能晚于池子。到货前卡面是
    // 中性占位（首字 + 名字），到货后这一位翻转，底栏重画一次就换成真立绘。
    duelArtReady() ? 1 : 0,
  ].join('|');
}

/**
 * Paint the deck top — a **read-only preview**（业主 2026-12-12 裁决：商店被卡组/抽牌取代，牌库顶不再可购买）:
 * one card face per card of `priv.duel.top` up to `DECK_TOP_SIZE`, a dashed placeholder for the rest, and the title
 * 「牌库顶 · N 张」 with N = `priv.duel.size` (剩余张数, not the number of exposed slots).
 * The cards are `<div>`s, not buttons, and carry no action: the dock offers 上场 / 出售 / 装备 only, and a card that cannot
 * be played from here must not look like it can.
 * @param {HTMLElement} host the `.duelx-decktop__slots` element
 * @param {{ priv?: any }} [o]
 */
export function renderDeckTop(host, { priv = null, ctx = null } = {}) {
  if (!host) return;
  const slots = deckSlots(priv);
  const shown = Math.min(DECK_TOP_SIZE, slots.filter(Boolean).length);
  // N：牌库剩余张数（`priv.duel.size`）。旧帧没有这个字段时退回「露出的格数」，读起来仍是「牌库顶 · 4 张」。
  setDeckTitle(host, deckSizeOf(priv, shown));
  renderDecktopHead(host, priv, ctx);
  const root = host.closest?.('.duelx-root');
  if (root) {
    root.toggleAttribute?.('data-aiming', !!ctx?.aiming);
    // A HUD tick between pointerdown and click must not replace the selected row.
    if (zonepopTab || root.querySelector('.duelx-fxpop[data-open]')) {
      const key = JSON.stringify([priv?.duel, priv?.board, priv?.hand, ctx?.locale, ctx?.editable, ctx?.phase, duelPoolReady(), duelArtReady()]);
      if (host._popupKey !== key) {
        host._popupKey = key;
        paintZonepop();
        paintFxpop();
      }
    } else host._popupKey = null;
    renderOfferStrip(root, priv);
  }

  const panel = host.closest?.('.duelx-decktop');
  const toggle = panel?.querySelector('.duelx-switch');
  const hand = priv?.hand?.filter(Boolean) || [];
  const active = toggle && ctx?.editable && ctx.phase === 'PREP';
  root?.toggleAttribute?.('data-hand', !!active && !panel.hasAttribute('data-preview'));
  if (toggle) toggle.hidden = !active;
  if (active) {
    const preview = panel.hasAttribute('data-preview');
    toggle.textContent = preview ? t('手牌') + ' · ' + hand.length : t('牌库顶') + ' · ' + deckSizeOf(priv, shown);
    if (!preview) {
      panel.querySelector('.duelx-decktop__title').textContent = t('手牌') + ' · ' + hand.length;
      panel.setAttribute('aria-label', t('手牌'));
      // Keep the same hit target between pointerdown and click when the HUD re-renders.
      const signature = JSON.stringify([hand.map((p) => [p.uid, p.id, p.kind]), duelPoolReady(), duelArtReady(), ctx.locale]);
      if (host.dataset.hand !== signature) {
        host.dataset.hand = signature;
        host.textContent = '';
        hand.forEach((piece, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'duelx-inhand';
          b.dataset.uid = String(piece.uid);
          b.append(deckCard(piece, i, { priv: null }));
          b.addEventListener('click', () => decktopHandlers?.ctx?.pickHand?.(piece.uid));
          host.append(b);
        });
      }
      hand.forEach((piece, i) => {
        const b = host.children[i];
        const ready = priv.duel?.effects?.some((ef) => ef.usable && sameSource(ef, piece));
        b.setAttribute('aria-pressed', String(ctx.selected === piece.uid));
        b.toggleAttribute('data-ready', !!ready);
        b.toggleAttribute('data-summon', piece.kind === 'chess' && ctx.selected === piece.uid && !!ctx.canSummon);
        b.title = ready ? t('选择') : '';
      });
      return;
    }
  }
  if (host.dataset) delete host.dataset.hand;
  host.textContent = '';
  if (toggle) panel.setAttribute('aria-label', t('牌库顶') + ' ' + t('卡片'));
  for (let i = 0; i < DECK_TOP_SIZE; i += 1) {
    const slot = slots[i] || null;
    host.append(slot ? deckCard(slot, i, { priv }) : emptyCard());
  }
}

/**
 * 头栏徽标与两个按钮的可用性（只读派生，判定口径与服务端一致：额度 + 资金）。
 * @param {HTMLElement} host `.duelx-decktop__slots`
 * @param {any} priv m.private
 * @param {any} ctx the dock context (`{ editable, funds, phase, refreshBusy }`)
 */
function renderDecktopHead(host, priv, ctx) {
  const decktop = host.closest?.('.duelx-decktop');
  if (!decktop) return;
  const duel = priv?.duel || null;
  const c = ctx || {};
  const funds = Number(c.funds) || 0;
  const editable = c.editable === true && c.phase === 'PREP';
  const stats = decktop.querySelector('.duelx-decktop__stats');
  if (stats) {
    // M5#14：态势胶囊（不是一串「·」）：每格一个 .duelx-stat，资源类只在非零时出现
    const chips = [];
    chips.push({ kind: 'funds', text: t('目前资金') + ' ' + funds });
    if (duel?.summon) chips.push({ kind: 'summon', text: t('通召剩余 {left}/{limit}', { left: Math.max(0, (duel.summon.limit ?? 0) - (duel.summon.used ?? 0)), limit: duel.summon.limit ?? 0 }), full: (duel.summon.used ?? 0) >= (duel.summon.limit ?? 0) });
    if (duel?.grave) chips.push({ kind: 'grave', text: t('墓 {n}', { n: duel.grave.count ?? 0 }) });
    if (duel?.exile) chips.push({ kind: 'exile', text: t('除 {n}', { n: duel.exile.count ?? 0 }) });
    const cn = duel?.counters || null;
    if (cn && cn.yan > 0) chips.push({ kind: 'yan', text: t('炎层 {n}', { n: cn.yan }) });
    if (cn && cn.ammo > 0) chips.push({ kind: 'ammo', text: t('弹药 {n}', { n: cn.ammo }) });
    if (cn && Array.isArray(cn.alchemy) && cn.alchemy.length) chips.push({ kind: 'alchemy', text: t('炼金 {n}/6', { n: cn.alchemy.length }) });
    const frozen = duel?.frozen;
    const frozenN = (frozen?.hand?.length || 0) + (frozen?.deckTop?.length || 0);
    if (frozenN > 0) chips.push({ kind: 'frozen', text: t('冻结 {n}', { n: frozenN }) });
    stats.textContent = '';
    for (const c of chips) {
      const el = document.createElement('span');
      el.className = 'duelx-stat';
      el.dataset.kind = c.kind;
      if (c.full) el.dataset.full = '';
      el.textContent = c.text;
      stats.append(el);
    }
  }
  // M5#13：墓 / 除 按钮显示实时计数（YGOPro 化的「一手就知道两区有多少」）
  const zoneText = (act, n) => {
    const btn = decktop.querySelector(`.duelx-decktop__btn[data-duelx-act="${act}"]`);
    if (!btn) return;
    btn.textContent = act === 'grave' ? t('墓 {n}', { n }) : t('除 {n}', { n });
    const entry = duel?.[act]?.entries?.at(-1);
    const art = entry && cardOf(entry)?.art;
    if (art) btn.style.setProperty('--zone-art', 'url(' + JSON.stringify(art) + ')');
    else btn.style.removeProperty('--zone-art');
  };
  zoneText('grave', duel?.grave?.count ?? 0);
  zoneText('exile', duel?.exile?.count ?? 0);
  // 「可发 {n}」：可发动条数（非 PREP 或 0 条 ⇒ 禁用）
  const usableN = new Set((duel?.supportActions ?? []).map(supportGroup)).size + (duel?.effects || []).filter((e) => e && e.usable === true).length;
  const fxBtn = decktop.querySelector('.duelx-decktop__btn[data-duelx-act="fx"]');
  if (fxBtn) {
    const count = (duel?.traps?.length ?? 0) + (duel?.supports?.length ?? 0);
    fxBtn.hidden = !duel?.effects?.length && !count && !usableN;
    fxBtn.textContent = t('可发 {n}', { n: usableN }) + (count ? ' · ' + t('魔法与陷阱') + ' ' + count : '');
    if (editable && (usableN > 0 || count)) { fxBtn.removeAttribute('aria-disabled'); fxBtn.removeAttribute('title'); }
    else { fxBtn.setAttribute('aria-disabled', 'true'); fxBtn.title = editable ? t('当前没有可发动的效果') : t('当前阶段无法进行该操作'); }
  }
  if (!editable) {
    const fx0 = decktop.closest('.duelx-root')?.querySelector('.duelx-fxpop');
    if (fx0 && fx0._open) { fx0._open = false; paintFxpop(); }
  }
  const quota = duel?.quota || null;
  const shuffleLeft = quota ? (quota.shuffles ?? 0) < (quota.shuffleLimit ?? 1) : true;
  const drawLeft = quota ? (quota.extraDraws ?? 0) < (quota.extraDrawLimit ?? 1) : true;
  const mark = (act, ok, why) => {
    const btn = decktop.querySelector(`.duelx-decktop__btn[data-duelx-act="${act}"]`);
    if (!btn) return;
    if (ok) { btn.removeAttribute('aria-disabled'); btn.removeAttribute('title'); }
    else { btn.setAttribute('aria-disabled', 'true'); if (why) btn.title = why; }
  };
  mark('shuffle', editable && shuffleLeft && funds >= 1, !editable ? t('当前阶段无法进行该操作') : (!shuffleLeft ? t('本回合已洗切') : t('资金不足')));
  mark('extraDraw', editable && drawLeft && funds >= 5, !editable ? t('当前阶段无法进行该操作') : (!drawLeft ? t('本回合已额外抽') : t('资金不足')));
  if (c.refreshBusy === true) for (const b of decktop.querySelectorAll('.duelx-decktop__btn')) b.setAttribute('aria-busy', 'true');
  else for (const b of decktop.querySelectorAll('.duelx-decktop__btn')) b.removeAttribute('aria-busy');
}

/** 标题：`牌库顶 · N 张`（可见标题；组名另有 aria-label，避免同一句被读两遍）。 */
function setDeckTitle(host, n) {
  const decktop = host.closest?.('.duelx-decktop');
  const title = decktop?.querySelector?.('.duelx-decktop__title');
  if (!title) return;
  title.textContent = t('牌库顶 · {n} 张', { n });
}

/** 空槽：虚线位（这一档只露出几格，剩下的就是空位），不是卡、不占命中区。 */
function emptyCard() {
  const el = document.createElement('span');
  el.className = 'duelx-card is-empty';
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/**
 * 阶的显示值：**阿拉伯数字**（1 / 2 / 3 …），卡面上读作「阶 1」。
 * 不用 U+2160「Ⅰ」：`--font-num` 的前三族（Bender / Rajdhani / Oxanium）在默认主题没有 @font-face，那个码位会落到
 * CJK 面、渲染成一竖（handoff/ygo-mode/reviews/art-S3.md 命中规范 Font Loading）。ASCII 的「I」在本机字体里同样是
 * 一根竖线、看不出是个数字（实测 1280 截图里仍是「一竖」），所以用阿拉伯数字 + 既有 msgid「阶」当前缀。
 * @param {number|null} tier
 * @returns {string}
 */
function tierLabel(tier) {
  if (!tier) return '—';
  return `${t('阶')} ${tier}`;
}

/**
 * 中性占位：名字首字（不是空图、不是裂图标记）。立绘解析不到或加载失败时用它，名字仍在下沿那一行。
 * @param {string} name
 * @returns {HTMLSpanElement}
 */
function artGlyph(name) {
  const g = document.createElement('span');
  g.className = 'duelx-card__artglyph';
  g.setAttribute('aria-hidden', 'true');
  g.textContent = [...String(name || '?')][0] || '?';
  return g;
}

/**
 * One real card face — **立绘 + 名字**（业主 2026-12-12 口径：立绘为主体，字段 / 阶 / 期数降为辅助）。
 *
 * 五处，从上到下 / 从底到面：
 *   ① 立绘（占卡高 70%，`object-fit: cover`）：`cardArt()` 解析出的**官方**立绘（同一条路径，见 deckCards.js 的
 *      cardArt 注释）。解析不到、或 `<img>` 报错 ⇒ 退中性占位（名字首字），**不留空图、不出裂图**、名字照旧。
 *   ② 名字：压在立绘下沿那一行；字号 / 字重 / 描边 / 字距**抄官方 `.scard__name` 的值**（只抄值，不引用它的选择器）。
 *   ③ 字段色：缩成**左沿 3px 边**（--duelx-field-color，14 个字段 + 兜底的表在 deckCards.js）。
 *   ④ 阶 / 期数：缩成左上 / 右上**角标**，不再占中段。
 *   ⑤ 名字下沿只显示卡名，冻结时另加「钉」角标。
 * Read-only: a `<div>`, so there is no click target, no focus ring and no selected state to mislead the player.
 * @param {any} slot one entry of `deckSlots(priv)` (a `{ id, kind }` pair from `priv.duel.top`, or a shop slot in an
 *   older frame)
 * @param {number} idx its index (kept on `data-slot` so the render check can name each card)
 * @param {{ priv: any }} o
 * @returns {HTMLDivElement}
 */
function deckCard(slot, idx, { priv }) {
  const fallback = { id: '', kind: 'chess', period: null, name: '', tier: null, rarity: null, field: '', fieldName: '', art: null };
  const face = cardOf(slot) || fallback;
  const frozen = slotFrozen(slot, !!(priv && priv.shop && priv.shop.frozen));

  const card = document.createElement('div');
  card.className = 'duelx-card';
  card.dataset.slot = String(idx);
  card.dataset.kind = face.kind;
  if (slot.frozen === true) card.dataset.frozen = '';
  // M5#10: 魔陷 / 装备在卡面上认得出（SPELL 用 --inf-400、TRAP 用 --amber，见 duelx.css）
  if (face.itemType) card.dataset.itemType = face.itemType;
  if (face.period) card.dataset.period = face.period;
  if (face.field) card.dataset.field = face.field;
  // 字段专属色：左沿那 3px 边与字段名共用（deckCards.js 的 FIELD_COLORS 表；组件局部变量，不是主题变量）
  card.style.setProperty('--duelx-field-color', fieldColor(face.field));

  // ① 立绘：真图优先；`data-art` 记下这一格是哪一种（img / glyph），自查与截图判定按它数命中率
  const art = document.createElement('span');
  art.className = 'duelx-card__art';
  art.setAttribute('aria-hidden', 'true');
  if (face.art) {
    const img = document.createElement('img');
    img.className = 'duelx-card__artimg';
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    // 兜底（任务 ④）：404 / 解码失败 ⇒ 就地换成占位；名字在下面那一行，不依赖这张图
    img.addEventListener('error', () => {
      delete card.dataset.fullCard;
      card.dataset.art = 'glyph';
      img.remove();
      art.append(artGlyph(face.name));
    }, { once: true });
    if (face.artVia === 'fullCard') card.dataset.fullCard = '';
    img.src = face.art;
    art.append(img);
    card.dataset.art = 'img';
  } else {
    art.append(artGlyph(face.name));
    card.dataset.art = 'glyph';
  }

  // ② 字段：左沿 3px 边（不再是卡顶色条 + 中段底板）
  const edge = document.createElement('span');
  edge.className = 'duelx-card__field';
  edge.setAttribute('aria-hidden', 'true');

  // ③ 阶：左上角标（「阶 1」，阿拉伯数字的理由见 tierLabel）
  const tier = document.createElement('span');
  tier.className = 'duelx-card__tier';
  // 魔陷没有「阶」：角标改印卡种（魔法 / 陷阱），一眼分得清是哪种牌
  const typeLabel = face.spellType === 'EQUIP' ? t('装备魔法')
    : face.spellType === 'FIELD' ? t('场地魔法') : face.spellType === 'CONTINUOUS' ? t('永续魔法')
    : face.itemType === 'SPELL' ? t('魔法') : face.itemType === 'TRAP' ? t('陷阱') : null;
  tier.textContent = typeLabel || tierLabel(face.tier);
  if (typeLabel) tier.dataset.cardType = face.itemType;

  // ④ 期数：右上角标（形状 + 期名；形状是装饰，文字 carrying 含义）
  let period = null;
  if (face.period) {
    period = document.createElement('span');
    period.className = 'duelx-card__period';
    const shape = document.createElement('i');
    shape.setAttribute('aria-hidden', 'true');
    shape.textContent = PERIOD_SHAPES[face.period] || '';
    period.append(shape, periodLabel(face.period));
  }

  // ⑤ 名字（立绘下沿）
  const plate = document.createElement('span');
  plate.className = 'duelx-card__plate';
  const name = document.createElement('span');
  name.className = 'duelx-card__name';
  name.textContent = face.name;
  plate.append(name);

  card.append(art, edge, tier);
  if (period) card.append(period);
  card.append(plate);

  // 钉（冻结）：右下定角的独立角标，不进名字那一行 —— 792 档下沿带只有 ~22px，塞进 flex 行会被裁掉半个字
  if (frozen) {
    const pin = document.createElement('span');
    pin.className = 'duelx-card__pin';
    pin.textContent = t('钉');
    pin.setAttribute('aria-hidden', 'true');
    card.append(pin);
  }

  // 只读预览的可及名称：读屏念「名字 / 卡种或阶 / 期数 / 钉」，但没有任何按钮语义。
  // `role="img"` 是项目先例（shopBar.js:218 的 SoldCard、:261 的 EmptyCard）：<div aria-label> 落在 generic 角色上，
  // 命名随时可能被读屏忽略；role="img" 让这一格成为一个**有名字的图形**，子元素（立绘 / 角标 / 名字）按图形整体朗读一遍，
  // 也不会暗示可点（没有 button 语义、没有 tabindex）。
  const label = [
    face.name, tier.textContent,
    periodLabel(face.period),
    frozen ? t('已钉在牌库顶') : '',
  ].filter(Boolean).join(' · ');
  card.title = label;
  card.setAttribute('role', 'img');
  card.setAttribute('aria-label', label);   // 非交互元素：读屏按静态图形念，不会暗示可点
  return card;
}

// Original line icons. The visible verb is also the accessible button name.
const ACTION_PATHS = {
  retire: 'M3 19h18v2H3zM11 3h2v10l4-4 1.5 1.5L12 17l-6.5-6.5L7 9l4 4z',
  effect: 'M12 1 14.5 9 23 12 14.5 15 12 23 9.5 15 1 12 9.5 9Z M19 2V7 M16.5 4.5H21.5',
  deploy: 'M12 16V3 M6 9 12 3 18 9 M7 13 2 16 12 22 22 16 17 13 M5 18 12 14 19 18',
  equip: 'M12 2 21 6 20 15 12 22 4 15 3 6Z M7 12 11 16 17 8',
};

function actButton(it) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'duelx-act';
  btn.dataset.act = it.id;
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(icon.namespaceURI, 'path');
  path.setAttribute('d', ACTION_PATHS[it.id]);
  icon.append(path);
  const label = document.createElement('span');
  label.className = 'duelx-act__label';
  label.textContent = it.label;
  btn.append(icon, label);
  return btn;
}

/**
 * 坞的横滑提示（art-S3.md P1-1）：滚动条是藏起来的（`scrollbar-width:none`），内容装不下时没有任何「还能滑」的信号。
 * 这里实测溢出与滚动位置，只给**确实还有内容的那一侧**挂 `data-overflow-start` / `data-overflow-end`，CSS 用
 * mask 做边缘渐隐。内容装得下时两个属性都不在 ⇒ 第一项的左沿不会被虚掉。
 * @param {HTMLElement} dock the `.duelx-dock` element
 */
function syncDockOverflow(dock) {
  if (!dock) return;
  const max = dock.scrollWidth - dock.clientWidth;
  const overflowing = max > 1;
  // 滚到最左 ⇒ 左边没有藏起来的内容；滚到最右 ⇒ 右边没有
  const set = (name, on) => { if (on) dock.setAttribute(name, ''); else dock.removeAttribute(name); };
  set('data-overflow-start', overflowing && dock.scrollLeft > 1);
  set('data-overflow-end', overflowing && dock.scrollLeft < max - 1);
}

/** 每个坞一个 ResizeObserver：坞宽（旋转 / 界面大小）或动作项文字变了都要重算一次溢出。 */
const dockResize = new WeakMap();

/**
 * @param {HTMLElement} dock
 */
function watchDockOverflow(dock) {
  if (!dock || typeof ResizeObserver !== 'function') return;
  let ro = dockResize.get(dock);
  if (!ro) {
    ro = new ResizeObserver(() => syncDockOverflow(dock));
    dockResize.set(dock, ro);
  }
  ro.disconnect();
  ro.observe(dock);
  for (const child of dock.children) ro.observe(child);
}

/**
 * The dock's two delegated listeners, wired once per element: a click becomes `onAction(id)` (the handler is read at call
 * time, so a new closure needs no re-wiring), and the arrow keys walk the action buttons — the dock is one tab stop, the
 * actions inside it are reached with the arrows and fired with Enter (10b 放行条件 ②：键盘可达).
 * @param {HTMLElement} dock
 */
function wireDock(dock) {
  if (dock.dataset.duelxWired === '1') return;
  dock.dataset.duelxWired = '1';
  // 横滑时重算边缘渐隐（滚动条是藏起来的，渐隐是唯一的 affordance）
  dock.addEventListener('scroll', () => syncDockOverflow(dock), { passive: true });
  dock.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.duelx-act') : null;
    if (!btn || !dock.contains(btn)) return;
    const id = btn.dataset.act;
    if (id) onActionHandler?.(id);
  });
  dock.addEventListener('keydown', (e) => {
    const k = e.key;
    const walk = k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'Home' || k === 'End';
    if (!walk) return;
    const list = [...dock.querySelectorAll('.duelx-act')];
    if (!list.length) return;
    const cur = list.indexOf(document.activeElement);
    let next;
    if (k === 'Home') next = 0;
    else if (k === 'End') next = list.length - 1;
    else if (k === 'ArrowRight' || k === 'ArrowDown') next = cur < 0 ? 0 : (cur + 1) % list.length;
    else next = cur < 0 ? list.length - 1 : (cur - 1 + list.length) % list.length;
    e.preventDefault();                       // the page must not scroll while the dock moves focus
    list[next].focus({ preventScroll: true });
  });
}

/* ---- M5#11：墓地 / 除外只读抽屉 + 检索三选一浮条 -------------------------------------------------- */

/** 抽屉当前页签（'grave' | 'exile' | null = 关闭）。 */
let zonepopTab = null;

/** 进墓 / 除外原因的中文标签（YGOPro 的「为什么在这里」一栏）。 */
export const ZONE_REASONS = Object.freeze({
  get effect() { return t('效果送墓'); },
  get cost() { return t('代价'); },
  get sacrifice() { return t('献祭'); },
  get sold() { return t('送墓（卖出）'); },
  get retire() { return t('主动退场'); },
  get overflow() { return t('爆牌'); },
  get detach() { return t('取除素材'); },
  get activate() { return t('发动后送墓'); },
  get mill() { return t('堆墓'); },
  get bounce() { return t('弹回（苏生体除外）'); },
  get bounceOverflow() { return t('弹回时手牌已满'); },
  get bounceDeck() { return t('返回牌库'); },
  get fieldExit() { return t('离场'); },
});

/** 打开 / 切换 / 关闭抽屉。DOM 只建一次（挂在 `.duelx-root` 里，随根一起卸载）。 */
function toggleZonepop(tab) {
  const root = document.querySelector('.duelx-root');
  if (!root) return;
  let pop = root.querySelector('.duelx-zonepop');
  if (!pop) {
    pop = document.createElement('div');
    pop.className = 'duelx-zonepop';
    root.append(pop);
    // Esc 关闭（只在打开时听一次；关掉就摘）
    const onKey = (e) => { if (e.key === 'Escape') { zonepopTab = null; paintZonepop(); } };
    pop._onKey = onKey;
  }
  zonepopTab = zonepopTab === tab ? null : tab;
  // 开抽屉就收清单（互斥）
  if (zonepopTab) {
    const fx = document.querySelector('.duelx-root .duelx-fxpop');
    if (fx && fx._open) { fx._open = false; paintFxpop(); }
  }
  // 每次从关到开都重新注册（once 触发后浏览器已自动移除，引用仍留着）
  // 不用 once：非 Esc 的按键不能把监听吞掉（M5#14b），由处理器自己在命中 Esc 时摘除
  if (zonepopTab && pop._onKey) document.addEventListener('keydown', pop._onKey);
  else if (!zonepopTab && pop._onKey) document.removeEventListener('keydown', pop._onKey);
  paintZonepop();
}

/** 重画抽屉：页签 + 行列表（name · 字段 · 原因）。 */
function paintZonepop() {
  const pop = document.querySelector('.duelx-root .duelx-zonepop');
  if (!pop) return;
  const priv = decktopHandlers && decktopHandlers.priv ? decktopHandlers.priv : null;
  if (!zonepopTab) {
    document.removeEventListener('keydown', pop._onKey);
    pop.removeAttribute('data-open');
    pop.textContent = '';
    return;
  }
  pop.setAttribute('data-open', '');
  pop.dataset.tab = zonepopTab;
  pop.textContent = '';

  const tabs = document.createElement('div');
  tabs.className = 'duelx-zonepop__tabs';
  for (const [key, label, n] of [
    ['grave', t('墓地'), priv?.duel?.grave?.count ?? 0],
    ['exile', t('除外'), priv?.duel?.exile?.count ?? 0],
    ['close', t('关闭'), null],
  ]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'duelx-zonepop__tab';
    btn.textContent = n == null ? label : `${label} ${n}`;
    if (key === zonepopTab) btn.dataset.on = '';
    btn.addEventListener('click', () => {
      zonepopTab = key === 'close' ? null : key;
      // 关闭时只摘监听、**保留 _onKey 引用**：置 null 会让第二次打开再也收不到 Esc
      if (!zonepopTab && pop._onKey) document.removeEventListener('keydown', pop._onKey);
      paintZonepop();
    });
    tabs.append(btn);
  }

  const list = document.createElement('ul');
  list.className = 'duelx-zonepop__list';
  const rows = (zonepopTab === 'grave' ? priv?.duel?.grave?.entries : priv?.duel?.exile?.entries) || [];
  if (!rows.length) {
    const empty = document.createElement('li');
    empty.className = 'duelx-zonepop__empty';
    empty.textContent = t('空');
    list.append(empty);
  }
  // 倒序：最新进墓 / 除外的排最前（YGOPro 的墓地顶部就是最新一张）
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const entry = rows[i];
    const li = document.createElement('li');
    li.className = 'duelx-zonepop__row';
    if (entry.kind) li.dataset.kind = entry.kind;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'duelx-zonepop__item';
    const face = cardOf({ id: entry.id, kind: entry.kind });
    if (face?.field) btn.style.setProperty('--duelx-field-color', fieldColor(face.field));
    const idx = document.createElement('span');
    idx.className = 'duelx-zonepop__idx';
    idx.textContent = `#${i + 1}`;
    const name = document.createElement('span');
    name.className = 'duelx-zonepop__name';
    name.textContent = face?.name || entry.id;
    const why = document.createElement('span');
    why.className = 'duelx-zonepop__why';
    const label = ZONE_REASONS[entry.detail] || ZONE_REASONS[entry.reason] || '';
    why.textContent = `${label}${entry.round ? ` · R${entry.round}` : ''}`;
    btn.append(idx, name, why);
    const piece = zonePiece(priv, zonepopTab, i);
    const support = priv.duel.supportActions?.find((v) => v.zone === zonepopTab && v.zoneIdx === i);
    if (piece && !entry.revived && (support || priv.duel.effects?.some((ef) => ef.usable && sameSource(ef, piece)))) {
      const badge = document.createElement('span');
      badge.className = 'duelx-zonepop__ready';
      badge.textContent = t('可发动');
      btn.append(badge);
    }
    if (entry.revived === 1) {
      const tag = document.createElement('span');
      tag.className = 'duelx-zonepop__revived';
      tag.textContent = t('已苏生');
      btn.append(tag);
    }
    btn.addEventListener('click', () => {
      const h = decktopHandlers;
      if (!piece || !h?.onInspectCard) return;
      zonepopTab = null;
      paintZonepop();
      h.onInspectCard(piece);
    });
    li.append(btn);
    if (support && decktopHandlers?.ctx?.editable) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'duelx-fxpop__go';
      go.textContent = t('选择');
      go.addEventListener('click', () => {
        toggleFxpop();
        const fx = document.querySelector('.duelx-root .duelx-fxpop');
        if (fx) fx._support = supportGroup(support);
        paintFxpop();
      });
      li.append(go);
    }
    list.append(li);
  }
  pop.append(tabs, list);
}

/**
 * 检索三选一浮条：决斗房没有 ShopBar，`priv.shop.rewardOffer` 的 3 个槽位没人画 —— 这里补一条决斗专属卡条。
 * 只在有 offer 时出现；点一张即派发 `onOfferPick(idx)`（→ `g.reward`）。
 */
function renderOfferStrip(root, priv) {
  const slots = priv?.shop?.rewardOffer?.slots;
  let strip = root.querySelector('.duelx-offer');
  if (!Array.isArray(slots) || !slots.length) { if (strip) strip.remove(); return; }
  if (!strip) { strip = document.createElement('div'); strip.className = 'duelx-offer'; root.append(strip); }
  strip.textContent = '';
  const label = document.createElement('span');
  label.className = 'duelx-offer__label';
  label.textContent = t('选择要拿取的卡');
  strip.append(label);
  slots.forEach((slot, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'duelx-offer__card';
    const face = cardOf({ id: slot.id, kind: slot.kind === 'item' ? 'item' : 'chess' });
    const art = document.createElement('span');
    art.className = 'duelx-offer__name';
    art.textContent = face?.name || slot.id;
    if (face?.field) { btn.dataset.field = face.field; btn.style.setProperty('--duelx-field-color', fieldColor(face.field)); }
    btn.append(art);
    btn.addEventListener('click', () => {
      const h = decktopHandlers;
      if (h && typeof h.onOfferPick === 'function') h.onOfferPick(idx);
    });
    strip.append(btn);
  });
}

/* ---- M5#13b：可发动效果清单（.duelx-fxpop，同抽屉机制） ------------------------------------------ */

/** 打开 / 关闭「可发 N」清单。 */
function toggleFxpop() {
  const root = document.querySelector('.duelx-root');
  if (!root) return;
  let pop = root.querySelector('.duelx-fxpop');
  if (!pop) {
    pop = document.createElement('div');
    pop.className = 'duelx-fxpop';
    pop._open = false;
    pop._onKey = (e) => {
      if (!e || e.key !== 'Escape') return;
      pop._open = false;
      document.removeEventListener('keydown', pop._onKey);
      paintFxpop();
    };
    root.append(pop);
  }
  pop._open = !pop._open;
  // 两个浮层互斥：开清单就收抽屉
  if (pop._open && zonepopTab) { zonepopTab = null; paintZonepop(); }
  if (pop._open) document.addEventListener('keydown', pop._onKey);
  else document.removeEventListener('keydown', pop._onKey);
  paintFxpop();
}

/** 重画清单：卡名 + 效果文案 + 费用/次数 + 「选择」。 */
function paintFxpop() {
  const pop = document.querySelector('.duelx-root .duelx-fxpop');
  if (!pop) return;
  if (!pop._open) { pop._support = null; document.removeEventListener('keydown', pop._onKey); pop.removeAttribute('data-open'); pop.textContent = ''; return; }
  pop.setAttribute('data-open', '');
  pop.textContent = '';
  const h = decktopHandlers || {};
  const priv = h.priv || null;
  const list = (priv?.duel?.effects || []).filter((e) => e && e.usable === true);
  const head = document.createElement('div');
  head.className = 'duelx-fxpop__head';
  head.textContent = t('可发动效果');
  pop.append(head);
  const choices = priv?.duel?.supportActions ?? [];
  if (paintSupports(pop, choices)) return;
  const reservations = (priv?.duel?.notes ?? []).map(({ row, col }) => t('一个小节') + ' (' + row + ', ' + col + ')');
  if (priv?.duel?.reagents) reservations.push(t('制剂') + ' × ' + priv.duel.reagents);
  if (reservations.length) {
    const info = document.createElement('div');
    info.className = 'duelx-fxpop__row';
    info.textContent = reservations.join(' · ');
    pop.append(info);
  }
  for (const p of priv?.duel?.supports ?? []) {
    const row = document.createElement('div');
    row.className = 'duelx-fxpop__row';
    row.textContent = (p.banner ? t('战旗') : p.field ? t('场地魔法') : t('永续魔法')) + ' · ' + cardOf(p).name
      + (p.yan ? ' · ' + t('炎佑指示物') + ' × ' + p.yan : '');
    pop.append(row);
  }
  for (const trap of priv?.duel?.traps ?? []) {
    const face = cardOf(trap);
    const row = document.createElement('div');
    row.className = 'duelx-fxpop__row';
    row.textContent = (trap.revealed ? t('表侧') : t('盖放')) + ' · ' + face.name;
    row.title = duelPool()?.items?.[trap.id]?.desc || '';
    pop.append(row);
  }
  if (!list.length && !choices.length) {
    const empty = document.createElement('div');
    empty.className = 'duelx-fxpop__empty';
    empty.textContent = t('当前没有可发动的效果');
    pop.append(empty);
    return;
  }
  // 场上与手牌按 uid，墓地与除外按原始区域下标定位。
  const views = [...(Array.isArray(priv?.board) ? priv.board : []), ...(Array.isArray(priv?.hand) ? priv.hand : []), ...(priv?.duel?.traps ?? []), ...(priv?.duel?.supports ?? []).filter((v) => v.banner)]
    .filter((v) => v && Number.isInteger(v.uid));
  for (const ef of list) {
    const row = document.createElement('div');
    row.className = 'duelx-fxpop__row';
    const view = ef.zone ? zonePiece(priv, ef.zone, ef.zoneIdx) : views.find((v) => sameSource(ef, v));
    if (!view || (ef.zone && view.revived)) continue;
    if (ef.zone) row.dataset.zone = ef.zone;
    const face = view ? cardOf({ id: view.id, kind: view.kind === 'item' ? 'item' : 'chess' }) : null;
    const name = document.createElement('span');
    name.className = 'duelx-fxpop__name';
    const prefix = ef.zone ? (ef.zone === 'grave' ? t('墓地') : t('除外区')) + ' #' + (ef.zoneIdx + 1) + ' · ' : '';
    name.textContent = prefix + (face?.name || '');
    if (face?.field) row.style.setProperty('--duelx-field-color', fieldColor(face.field));
    const text = document.createElement('span');
    text.className = 'duelx-fxpop__text';
    const fx = duelCardText(ef);
    text.textContent = [fx.body, ...fx.options.map((line) => '• ' + line)].join('\n');
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'duelx-fxpop__go';
    go.textContent = t('选择');
    go.addEventListener('click', () => {
      const hh = decktopHandlers || {};
      if (typeof hh.onInspectCard !== 'function') return;
      hh.onInspectCard(view);
      pop._open = false;
      paintFxpop();
    });
    if (face?.art) {
      const image = document.createElement('img');
      image.alt = '';
      image.src = face.art;
      row.append(image);
    } else {
      const glyph = document.createElement('i');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = face?.name?.[0] || '';
      row.append(glyph);
    }
    row.append(name, text, go);
    pop.append(row);
  }
}

function supportGroup(v) {
  return [v.cardId, v.uid ?? v.zoneIdx, v.n].join(':');
}

function paintSupports(pop, choices) {
  const add = (label, action, click) => {
    const row = document.createElement('div');
    row.className = 'duelx-fxpop__row';
    const text = document.createElement('span');
    text.className = 'duelx-fxpop__text';
    text.textContent = label;
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'duelx-fxpop__go';
    go.textContent = action;
    go.addEventListener('click', click);
    row.append(text, go);
    pop.append(row);
  };
  const selected = choices.filter((v) => supportGroup(v) === pop._support);
  const title = (v) => (v.zone ? t('墓地') + ' · ' : '') + cardOf({ kind: v.cardId.includes(':char_') ? 'chess' : 'item', id: v.cardId }).name + '①②③④'[v.n - 1];
  if (!selected.length) {
    pop._support = null;
    for (const [key, v] of new Map(choices.map((x) => [supportGroup(x), x]))) {
      add(title(v) + '\n' + v.text, t('选择'), () => {
        pop._support = key;
        paintFxpop();
        pop.scrollTop = 0;
      });
    }
    return false;
  }
  add(title(selected[0]) + '\n' + selected[0].text, t('取消'), () => {
    pop._support = null;
    paintFxpop();
  });
  for (const v of selected) {
    const labels = v.targets.map((p) => {
      const priv = decktopHandlers?.priv;
      const host = priv?.board?.find((x) => x?.uid === p.uid && Number.isInteger(p.uid));
      const slot = priv?.hand?.findIndex((x) => x?.uid === p.uid && Number.isInteger(p.uid)) ?? -1;
      const where = host ? ' (' + host.row + ', ' + host.col + ')' : slot >= 0 ? ' ' + t('手牌') + ' #' + (slot + 1) : '';
      return cardOf(p).name + where;
    });
    if (v.tile) labels.push('(' + v.tile.row + ', ' + v.tile.col + ')');
    if (v.branch && v.cardId === 'p3:chess_item_5_01_e_a') labels.unshift(v.branch === 1 ? t('攻击力') + ' +10%' : t('防御力') + ' +18%');
    else if (v.branch) labels.unshift(v.cardId === 'duelx:spell_ursusShip_3'
      ? (v.branch === 2 ? t('改为战旗') : t('破坏')) : '●' + v.branch);
    add(labels.join(' → ') || title(v), t('确认发动'), () => {
      const h = decktopHandlers;
      if (!h?.priv?.duel?.supportActions?.some((x) => x.effectId === v.effectId)) return;
      const source = v.zone ? { zone: v.zone, zoneIdx: v.zoneIdx } : { uid: v.uid };
      pop._open = false;
      paintFxpop();
      h.onSupport?.({ ...source, effectId: v.effectId });
    });
  }
  return true;
}
