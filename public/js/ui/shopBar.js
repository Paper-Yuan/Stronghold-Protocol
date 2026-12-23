// Bottom shop bar (research 06 §11.2 / D3): LEVEL card (upgrade price hex, 升级), 3–5 operator cards
// (tier chip, price hex with discount/markup colours, portrait, bonds — a bond the mode never activates struck through,
// 本局禁用 — class, frozen overlay, sold state,
// merge progress), the item card, the funds card with ✕ 收起; above it 剩余可放置角色, 冻结/解冻 (谢幕/返场 under
// the opt-in crimson-troupe skin) and 刷新.
//
// **UI 移植 B 阶段（2026-12-06）**：本文件取 **iso initial 版为基座**（40.0 KB，官方卡面材质：能力类型底纹、
// 追踪描边、升级卡光效、收起态立绘），并回填本仓功能：
//   - 两段式确认（`useTwoTap` / `armKey` / `armedSlotOf`）、`rewardOffer`（含 `onRewardReroll` 重掷）、快捷键、
//     `skillSlot` / `skillTargets` / `onSkillPick`（规程策略主动技能选商店槽）；
//   - **本仓独有**：`crimson-troupe` 剧团皮肤的 冻结/解冻 → 谢幕/返场 文案切换（iso 没有）；
//   - 剥离：`CrisisShopLine` / `priv.crisis` 合约行（危机合约不搬，PLAN §5）；
//   - `ShopUpFigure` 只在 **closure 主题 + 收起态** 挂载（Lead 裁决；initial 不挂，避免无谓 PIXI 加载）。
// import 路径按本仓约定改成相对路径；`/client-shared/i18n.js` → 本仓 `shared/i18n.js`。

import { formatItemEffect } from './richText.js';
import { trackedShopBonds, shopBondMatches } from './bondBuildHints.js';
import { bondHighlightStore } from './bondHighlightPrefs.js';
import { ShopUpFigure } from './shopUpFigure.js';
import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html, Icon, HexBadge, TierChip, Tooltip } from './components.js';
import { Img, OperatorImage, BondGlyph, CoinGlyph, GIcon, RichText } from './gameComponents.js';
import { priceTone, mergeProgress, mergeTarget, shopBlockReason, chessLoadout, offerHeader, briefingBondTip, ownStandIn, standInLoadout, standInLabel, standInTip, standInForText, ownDiyRecord, diyGetter } from './gameLogic.js';
import { itemIconUrl, profIconUrl, subProfIconUrl, uiUrl, skillIconUrl, skillRecordIconUrl, moduleTypeIconUrl } from './assetUrls.js';
import { data } from '../data.js';
import { useStore } from '../store.js';
import { hotkeyLabelOf } from './settings.js';
import { ClosureLevelCard, ClosureConfirmIcon, ClosureShop } from './closureShop.js';
import { closureVo, BUY_CHANCE } from './closureVoice.js';
import { t } from '../../../shared/i18n.js';
import { RANDOM_MODE } from '../../../shared/randomMode.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

function PriceHex({ slot, free, poor = false }) {
  const tone = priceTone(slot);
  const price = Number(slot?.price) || 0;
  if (free || price === 0) return html`<span class="scard__free">FREE</span>`;
  // like the original (img_bg_price_not_enough) the price turns grey while the funds don't cover it
  return html`<${HexBadge} value=${price} tone=${poor ? 'dark' : tone} size="md" class=${cx('scard__price', poor && 'is-poor')}
    title=${poor ? t('资金不足') : tone === 'discount' ? t('折扣价（原价 {basePrice}）', { basePrice: slot.basePrice }) : tone === 'premium' ? t('加价（原价 {basePrice}）', { basePrice: slot.basePrice }) : t('价格')} />`;
}

/** Data lookups (merge progress / target, the loadout; shopBlockReason ignores them — a full hand refuses every purchase). */
const LOOKUPS = { getChess: (id) => data.lookup('chess', id), getItem: (id) => data.lookup('items', id) };

/** The ability-type sprites the event draws faint behind a card's portrait (img/official/hub/ac/icons/, 95 × 95 originals). */
const ABILITY_ICONS = new Set(['icon_battle', 'icon_bond', 'icon_gold', 'icon_support']);
const ABILITY_DIR = globalThis.location?.origin
  ? new URL('/ui-art-20261112-r1/img/official/hub/ac/icons/', globalThis.location.origin).href
  : '/ui-art-20261112-r1/img/official/hub/ac/icons/';

/**
 * A card's ability-type watermark (round 15): the 特质 the detail card shows (detailPanel ChessDetail — the first
 * garrisonIds record that is not an operatorTrait), with that record's own `eventTypeIcon` / `eventTypeDesc`: icon_bond
 * for 单次叠加 and 持续叠加 alike (the desc keeps them apart), icon_battle 作战能力, icon_gold 整备能力, icon_support 特异化.
 * Never guessed from the class, a bond, the name or the trigger (one eventType carries several types); null — no mark —
 * when the record or its icon is missing. A chess with several 特质 of different types (伺夜, 耀骑士临光) shows the first,
 * the same one as its detail card.
 * @returns {{ icon: string, desc: string, garrisonId: string }|null}
 */
export function abilityMark(chess) {
  const ids = Array.isArray(chess?.garrisonIds) ? chess.garrisonIds : [];
  const g = ids.map((id) => data.lookup('garrisons', id)).find((r) => r && !r.operatorTrait);
  return g && ABILITY_ICONS.has(g.eventTypeIcon) ? { icon: g.eventTypeIcon, desc: g.eventTypeDesc || '', garrisonId: g.garrisonId || '' } : null;
}

/**
 * Where a merge-completing buy sends the elite (DESIGN §20.11), null when the card completes no merge: the 可晋升 tag's
 * title, and a line of the detail card the first tap opens — a touch screen never shows a title (QA 6b).
 */
export function mergeHint(priv, chessId) {
  const prog = mergeProgress(priv, chessId, LOOKUPS.getChess);
  if (!(prog.copies > 0 && prog.copies + 1 >= prog.need)) return null;
  return mergeTarget(priv, chessId, LOOKUPS.getChess) ? t('精锐干员将出现在作战区原位置') : t('精锐干员将进入整备区');
}

/**
 * Whether a shop card shows its frost: its own slot's `frozen` (m.private shop.slots[i].frozen) — the 冻结 toggle copies onto
 * every unsold slot, and 梓兰's 猎头顾问 freezes ONE copied card with every active refresh while the toggle stays off
 * (GitHub #354: the bar drew only the toggle, so the frozen card showed no frost) — or the toggle itself (a frame without
 * per-slot flags). The 冻结 button and the bar's frame keep following the toggle alone.
 */
export const slotFrozen = (slot, toggle = false) => !!slot?.frozen || !!toggle;

/** The armed (first-tapped) card's confirm strip: 确认购买 / 确认选择, or 无法购买 + why. */
function ArmedTag({ reason, free }) {
  if (reason) return html`<span class="scard__confirm is-no" role="status"><b>${t('无法购买')}</b><small>${reason}</small></span>`;
  return html`<span class="scard__confirm" role="status"><${ClosureConfirmIcon} /><b>${free ? t('确认选择') : t('确认购买')}</b><small>${t('再次点击')}</small></span>`;
}

/**
 * Operator card (shop and merge reward). `armed`: first tap done (second tap = `onBuy(idx)`).
 * @param {{ slot:any, idx:number, priv:any, frozen?:boolean, reason?:string|null, free?:boolean, armed?:boolean,
 *   onTap?:(idx:number)=>void, onBuy:Function, onDetail:Function }} props
 */
export function ChessCard({ slot, idx, priv, frozen = false, reason = null, free = false, armed = false, onTap = null, onBuy, onDetail, offBonds = null, skillTarget = false }) {
  const c0 = data.lookup('chess', slot.id);
  // 0.2.0 自选编队: a DIY slot the player filled is its operator (shared/diy.js, the pick of m.private.diy)
  const diyData = { chess: data.get('chess'), backups: data.get('backups') };
  const dr = c0 ? ownDiyRecord(c0, priv, diyData) : null;
  // 0.2.0 补位: the player's not-owned chess shows its stand-in (art, name, class, its backup skill); the composed record
  // keeps the chess's identity — tier, bonds, price (a DIY slot is never droppable: one or the other)
  const si = c0 && !dr ? ownStandIn(c0, priv, data.get('backups')) : null;
  const c = dr || si || c0;
  const m = data.get('assets');
  const tier = c?.tier ?? 1;
  const prog = mergeProgress(priv, slot.id, (id) => data.lookup('chess', id));
  const hint = mergeHint(priv, slot.id);
  const willMerge = !!hint;
  const bonds = Array.isArray(c?.bonds) ? c.bonds : [];
  const ability = abilityMark(c);
  const tracking = useStore((s) => s, Object.is, bondHighlightStore);
  const targets = tracking.enabled ? trackedShopBonds(tracking.trackedIds, (id) => data.lookup('bonds', id), { offBonds, states: priv?.bonds }) : new Map();
  const matches = shopBondMatches(c, targets);
  const matchIds = new Set(matches.map((b) => b.id));
  const matchTip = matches.length ? t('追踪盟约：{names}', { names: matches.map((b) => b.name).join('、') }) : '';
  const disabled = !!reason;
  const lo = si ? standInLoadout(si, LOOKUPS.getChess, data.get('backups')) : c ? chessLoadout(c, priv?.loadout, dr ? diyGetter(LOOKUPS.getChess, priv, diyData) : LOOKUPS.getChess, { ops: priv?.ops ?? null, effects: data.get('effects') }) : null;
  const tap = () => { if (onTap) onTap(idx); else if (!disabled) onBuy(idx); else onDetail(slot.id, 'chess', hint); };
  const name = `${c?.name || t('干员')}${si ? t('（{note}）', { note: standInForText(c0.name) }) : ''}`;
  // 卡池剩余 (round 9): off the card face (the original's card has no such line) — on the hover tip and the screen reader's label
  const stock = slot.poolUnlimited ? t('公共卡池 · 无限') : Number.isInteger(slot.poolRemaining) ? t('卡池剩余 {n} 张', { n: slot.poolRemaining }) : '';
  const card = html`<button type="button" class=${cx('scard', `scard--t${tier}`, frozen && 'is-frozen', disabled && 'is-disabled', willMerge && 'is-merge', armed && 'is-armed', si && 'is-standin', skillTarget && 'is-skill-target', matches.length && 'is-build')}
      data-build-bonds=${matches.length ? matches.map((b) => b.id).join(',') : undefined}
      data-shop-slot=${free ? undefined : idx} aria-keyshortcuts=${free ? undefined : hotkeyLabelOf('buy')}
      title=${[stock, free || reason ? '' : t('购买鼠标指向的商品 · {key}', { key: hotkeyLabelOf('buy') }), matchTip].filter(Boolean).join(' · ') || undefined}
      onClick=${tap} onContextMenu=${(e) => { e.preventDefault(); onDetail(slot.id, 'chess', hint); }}
      aria-label=${`${t('{name}，价格 {price}', { name, price: slot.price })}${stock ? '，' + stock : ''}${matchTip ? '，' + matchTip : ''}${armed ? (disabled ? t('，无法购买') : t('，再次点击确认')) : ''}`} aria-pressed=${onTap ? String(!!armed) : undefined}>
    <span class="scard__bg" aria-hidden="true"></span>
    <span class="scard__water" aria-hidden="true" data-ability=${ability ? ability.icon : 'none'} data-ability-desc=${ability?.desc || undefined}
      data-garrison=${ability?.garrisonId || undefined}>${ability ? html`<img src=${ABILITY_DIR + ability.icon + '.png'} alt="" draggable="false" />` : null}</span>
    <${OperatorImage} m=${m} chess=${c} portrait ownerId=${priv?.playerId} class="scard__art" />
    <span class="scard__top">
      <${TierChip} tier=${tier} size="md" />
      <${PriceHex} slot=${slot} free=${free} poor=${reason === t('资金不足')} />
      ${prog.copies > 0 ? html`<span class="scard__pips" title=${t('已拥有 {copies}/{need}', { copies: prog.copies, need: prog.need })}>
        ${Array.from({ length: prog.need }, (_, i) => html`<i key=${i} class=${i < prog.copies ? 'on' : ''}></i>`)}
      </span>` : null}
    </span>
    ${si ? html`<span class="scard__standin" data-standin=${si.charId} data-for=${c0.chessId} title=${standInTip(si, c0.name)}>${standInLabel(si)}</span>` : null}
    ${dr ? html`<span class="scard__diy" data-diy=${dr.charId} title=${t('自选编队：{name}（只在你的商店出现）', { name: dr.name })}>${t('自选')}</span>` : null}
    ${typeof reason === 'string' && reason.startsWith('商店封存') ? html`<span class="scard__sealed" title=${reason}>${t('封存')}</span>` : null}
    ${matches.length ? html`<svg class="scard__track-edge" viewBox="0 0 158 175" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="scard__track-keyline" d="M3 3 H155 V172 H3 Z"/><path class="scard__track-line" d="M3 3 H155 V172 H3 Z"/><path class="scard__track-flow" pathLength="100" d="M3 3 H155 V172 H3 Z"/></svg>` : null}
    ${matches.length ? html`<span class="scard__buildtag" title=${matchTip}>◎ ${t('追踪')}</span>` : null}
    <span class="scard__body">
      ${lo?.skill ? html`<${SkillBadge} chess=${c} lo=${lo} standIn=${!!si} />` : null}
      <span class="scard__name">${c?.name || slot.id}</span>
      <span class="scard__bonds">
        ${bonds.slice(0, 3).map((b) => {
    const name = data.lookup('bonds', b)?.name || b;
    const off = !!(offBonds && offBonds.has(b)); // a bond this mode never activates (gameLogic modeOffBonds)
    return html`<span key=${b} class=${cx('scard__bond', off && 'is-off', !off && matchIds.has(b) && 'is-build')} title=${off ? briefingBondTip(name, 'off') : undefined}><${BondGlyph} bondId=${b} /><span>${name}</span></span>`;
  })}
      </span>
      <span class="scard__class">
        <${Img} src=${subProfIconUrl(m, c) || profIconUrl(m, c?.profession)} class="scard__prof" title=${c?.subProfessionName || undefined} />
        <span>${c?.subProfessionName || ''}</span>
      </span>
    </span>
    ${willMerge ? html`<span class="scard__mergetag" title=${hint}>${t('可晋升')}</span>` : null}
    ${frozen ? html`<span class="scard__ice" aria-hidden="true"><${Icon} name="snow" /></span>` : null}
    ${armed ? html`<${ArmedTag} reason=${reason} free=${free} />` : null}
  </button>`;
  return reason && reason !== t('已售出') && !armed ? html`<${Tooltip} text=${reason} block=${true} class="scard-wrap">${card}<//>` : card;
}

/** The loadout's skill (icon; name + 已调配 in the tooltip) and an elite's module type, on an operator card. */
function SkillBadge({ chess, lo, standIn = false }) {
  const m = data.get('assets');
  const custom = !lo.defaultSkill && !standIn;
  // a chosen skill without an icon in the manifest: its slot letter (S1–S3) instead of the blank skill sprite
  const src = custom ? skillRecordIconUrl(m, lo.skill, { empty: false }) : skillIconUrl(m, chess);
  const slot = Number.isInteger(lo.skill.index) ? `S${lo.skill.index + 1}` : null;
  const mod = lo.module && !lo.module.none ? lo.module : null;
  const tip = `${slot ? t('技能 {slot}：{name}', { slot, name: lo.skill.name || '' }) : t('技能：{name}', { name: lo.skill.name || '' })}${custom ? t('（已调配）') : ''}${mod ? t(' · 模组：{name}', { name: mod.name }) : lo.module?.none ? t(' · 未装备模组') : ''}`;
  return html`<span class=${cx('scard__skill', custom && 'is-custom')} title=${tip} aria-label=${tip} data-skill=${lo.skill.skillId || ''}>
    <${Img} src=${src} fallback=${slot ? html`<span class="scard__sglyph num">${slot}</span>` : html`<${GIcon} name="bolt" />`} />
    ${mod && mod.typeName ? html`<span class="scard__mod" data-type=${mod.typeName}><${Img} src=${moduleTypeIconUrl(data.get('local'), mod.typeName)} class="scard__modicon" />${mod.typeName}</span>` : null}
  </span>`;
}

/**
 * Item card (the bar's item slot): the same two taps as an operator card.
 * @param {{ slot:any, idx:number, frozen?:boolean, reason?:string|null, armed?:boolean, onTap?:(idx:number)=>void,
 *   onBuy:Function, onDetail:Function }} props
 */
export function ItemCard({ slot, idx, frozen = false, reason = null, free = false, armed = false, onTap = null, onBuy, onDetail, skillTarget = false }) {
  const it = data.lookup('items', slot.id);
  const m = data.get('assets');
  const disabled = !!reason;
  const tap = () => { if (onTap) onTap(idx); else if (!disabled) onBuy(idx); else onDetail(slot.id, 'item'); };
  const card = html`<button type="button" class=${cx('scard', 'scard--item', frozen && 'is-frozen', disabled && 'is-disabled', armed && 'is-armed', skillTarget && 'is-skill-target')}
      data-shop-slot=${free ? undefined : idx} aria-keyshortcuts=${free ? undefined : hotkeyLabelOf('buy')}
      title=${free || reason ? undefined : t('购买鼠标指向的商品 · {key}', { key: hotkeyLabelOf('buy') })}
      onClick=${tap} onContextMenu=${(e) => { e.preventDefault(); onDetail(slot.id, 'item'); }}
      aria-label=${`${t('{name}，价格 {price}', { name: it?.name || t('装备'), price: slot.price })}${armed ? (disabled ? t('，无法购买') : t('，再次点击确认')) : ''}`}
      aria-pressed=${onTap ? String(!!armed) : undefined}>
    <span class="scard__bg" aria-hidden="true"></span>
    <span class="scard__top">
      <${TierChip} tier=${it?.tier ?? 1} size="md" />
      <${PriceHex} slot=${slot} free=${free} poor=${reason === t('资金不足')} />
    </span>
    <span class="scard__itemart"><${Img} src=${itemIconUrl(m, it)} fallback=${html`<${GIcon} name="bolt" />`} /></span>
    <span class="scard__body">
      <span class="scard__name">${it?.name || slot.id}</span>
      <span class="scard__idesc"><${RichText} text=${formatItemEffect(it)} /></span>
    </span>
    ${frozen ? html`<span class="scard__ice" aria-hidden="true"><${Icon} name="snow" /></span>` : null}
    ${armed ? html`<${ArmedTag} reason=${reason} free=${free} />` : null}
  </button>`;
  return reason && reason !== t('已售出') && !armed ? html`<${Tooltip} text=${reason} block=${true} class="scard-wrap">${card}<//>` : card;
}

// A bought slot. Since 2026-10-28 (五项·1) it is drawn as the official empty slot — bg_empty, whose hatching and NO INFO 1 are
// in the sprite (css/screens/official-pages.css, section 10) — like an unfilled one; the words stay for screen readers.
function SoldCard({ item = false }) {
  return html`<div class=${cx('scard', 'scard--sold', 'scard--bought', item && 'scard--item')} role="img" aria-label=${item ? t('已购买') : t('已招募')}></div>`;
}

/**
 * 随机模式 盲盒卡: the shop's mystery box — one flat price, no id, no tier, no portrait (the server sends none).
 * Two taps like every card: first arms (确认购买), second buys — the candidates arrive after, as a 3-pick-1 offer.
 * @param {{ slot:any, idx:number, frozen?:boolean, reason?:string|null, armed?:boolean, onTap?:(idx:number)=>void,
 *   onBuy:Function }} props
 */
export function MysteryCard({ slot, idx, frozen = false, reason = null, armed = false, onTap = null, onBuy }) {
  const disabled = !!reason;
  const price = Number(slot?.price) || 1;
  // 阵营盲盒：slot.faction 有值 = 该盲盒候选来自对应盟约（30% 概率刷新）
  const faction = typeof slot?.faction === 'string' && slot.faction ? slot.faction : null;
  const factionName = faction ? (data.lookup('bonds', faction)?.name || faction) : null;
  const reveal = Number(RANDOM_MODE.shop.revealChoices) || 4;
  const tap = () => { if (onTap) onTap(idx); else if (!disabled) onBuy(idx); };
  return html`<button type="button" class=${cx('scard', 'scard--mystery', faction && 'scard--mystery-faction', frozen && 'is-frozen', disabled && 'is-disabled', armed && 'is-armed')}
      onClick=${tap} data-mystery=${true} data-faction=${faction || undefined}
      aria-label=${`${factionName ? t('阵营盲盒') : t('盲盒')}，${price}`}
      aria-pressed=${onTap ? String(!!armed) : undefined}>
    <span class="scard__bg" aria-hidden="true"></span>
    <span class="scard__top">
      <span class="scard__tierq" aria-hidden="true"><${Icon} name="question" /></span>
      <${PriceHex} slot=${slot} poor=${reason === t('资金不足')} />
    </span>
    <span class="scard__mystery" aria-hidden="true"><${Icon} name="box" /></span>
    <span class="scard__body">
      <span class="scard__name">${factionName ? t('阵营盲盒') : t('盲盒')}</span>
      <span class="scard__mdesc">${factionName ? t('购买后从 {reveal} 名【{factionName}】干员中选 1 名', { reveal, factionName }) : t('购买后从 {reveal} 名 1–6 阶随机干员中选 1 名 · 前 2 回合 2 资金，之后 3 资金', { reveal })}</span>
    </span>
    ${frozen ? html`<span class="scard__ice" aria-hidden="true"><${Icon} name="snow" /></span>` : null}
    ${armed ? html`<${ArmedTag} reason=${reason} />` : null}
  </button>`;
}

/**
 * A slot with no card in it: the one a 调度中心 upgrade has just opened (a `null` slot — server/match/player/economy.js
 * _openLevelSlots; GitHub #332 / PR #333: the official shop shows the new slot, empty, until the next refresh or round
 * start fills it). Never 已招募 / SOLD OUT: nothing was bought there.
 */
function EmptyCard({ item = false }) {
  // `scard--sold` too: the same inert frame (no hover lift, not a buyable card for every `:not(.scard--sold)` rule); `scard--empty` only restyles it
  return html`<div class=${cx('scard', 'scard--sold', 'scard--empty', item && 'scard--item')} role="img" aria-label=${t('空栏位：刷新或下回合开始时补满')}
    title=${t('空栏位：刷新或下回合开始时补满')}></div>`;
}

/**
 * The upgrade card. Its light follows the state (official-pages.css 29): lit while it can be bought, a glow and the
 * next level's digit while armed, grey when it can't. The level going up — the server's answer, not the tap — plays the
 * rising-arrow flash once: `flash` counts the rises and keys the flash element, so each one starts it afresh.
 */
function LevelCard({ shop, reason, armed = false, onTap, closure = false }) {
  if (closure) return html`<${ClosureLevelCard} shop=${shop} reason=${reason} armed=${armed} onTap=${onTap} hotkey=${hotkeyLabelOf('levelUp')} />`;
  const lv = shop?.level ?? 1;
  const max = lv >= (shop?.maxLevel ?? 6);
  const price = shop?.upgradePrice ?? 0;
  const lastLv = useRef(lv);
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (lv > lastLv.current) setFlash((n) => n + 1);
    lastLv.current = lv;
  }, [lv]);
  return html`<button type="button" class=${cx('lvcard', max && 'is-max', reason && 'is-disabled', armed && 'is-armed')} onClick=${() => !reason && onTap()}
      title=${reason || (armed ? t('再次点击确认升级（{price} 资金）', { price }) : t('升级调度中心（{price} 资金） · {key}', { price, key: hotkeyLabelOf('levelUp') }))} aria-disabled=${reason ? 'true' : 'false'}
      aria-pressed=${String(!!armed)}>
    ${!max ? html`<${HexBadge} value=${price} tone=${reason && reason !== t('调度中心已达最高等级') ? 'dark' : 'gold'} size="md" class="lvcard__price" />` : null}
    <span class="lvcard__glow" aria-hidden="true"></span>
    <span class="lvcard__frame">
      <span class="lvcard__micro">LEVEL</span>
      <b class="lvcard__num num" style=${`--lv: url(/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/upgrade_lv_${Math.min(6, lv)}.png)`}>${lv}</b>
      ${!max ? html`<b class="lvcard__num lvcard__num--next num" aria-hidden="true">${lv + 1}</b>` : null}
    </span>
    ${max ? html`<span class="lvcard__label">${t('已满级')}</span>` : html`<span class="lvcard__label">${t('升级')}</span>
      <span class="lvcard__label lvcard__label--ok" aria-hidden=${String(!armed)}>${t('确认升级')}</span>`}
    ${!max ? html`<span class="lvcard__chev" aria-hidden="true"></span>` : null}
    ${flash ? html`<span class="lvcard__fx" key=${flash} aria-hidden="true"></span>` : null}
    <kbd class="lvcard__key">${hotkeyLabelOf('levelUp')}</kbd>
  </button>`;
}

/** Key of an armed shop card: kind + slot index + the id it showed (a reroll / sale changes it ⇒ disarm). */
export const armKey = (kind, idx, slot) => `${kind}:${idx}:${slot?.id ?? ''}`;

/**
 * The slot an armed key names (`c` / `i` shop slots, `r` reward slots), or null (a level card, nothing armed, a stale key).
 * @param {string|null} key
 * @param {any[]} slots the shop's slots
 * @param {any[]|null} rewardSlots the shown reward offer's slots
 */
export function armedSlotOf(key, slots, rewardSlots = null) {
  const m = typeof key === 'string' ? /^([cir]):(\d+):(.*)$/.exec(key) : null;
  if (!m) return null;
  const list = m[1] === 'r' ? rewardSlots : slots;
  const s = Array.isArray(list) ? list[Number(m[2])] : null;
  return s && !s.sold && s.id === m[3] ? s : null;
}

/**
 * Two-tap state of the bar (first tap arms, second confirms). Disarms on a tap outside the shop / detail panel, on
 * Escape, when the armed card changes or disappears, and when the bar stops being editable.
 * @param {{ editable: boolean, keys: Set<string> }} o the keys that are currently valid
 */
export function useTwoTap({ editable, keys }) {
  const [armed, setArmed] = useState(null);
  const valid = armed == null || (editable && keys.has(armed));
  useEffect(() => { if (!valid) setArmed(null); }, [valid]);
  useEffect(() => {
    if (armed == null) return undefined;
    const onDown = (e) => {
      const t = e.target;
      if (t && t.closest && t.closest('.scard, .lvcard, .dpanel, .modal')) return;
      setArmed(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setArmed(null); };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey); };
  }, [armed]);
  return [valid ? armed : null, setArmed];
}

/**
 * A free pick-one offer in place of the bar's operator cards (pick 1 — g.reward idx — or put it off: 稍后选择 → the
 * normal shop + a reminder pill): the promotion reward (research 00 §3: 3 free operators of tier min(level+1, 6)) and
 * the special refreshes of strategies, items and 特质 — e.g. 凯瑟琳 【定向投放】 "在调度中心刷新随机3件装备，可以选择并获得
 * 其中1件". Each slot is drawn by its kind: an item slot is an item card (icon, name, tier, description, FREE) — player
 * report #6 after 0.1.0, the items used to be drawn as nameless operator cards — and the header names the offer
 * (gameLogic.offerHeader: 晋升奖励 / the strategy's effect name …; "之后还有 N 项" while more offers wait behind it).
 */
export function RewardCards({ offer, priv, editable, onPick, onDetail, onLater, onReroll, armed, onTap, offBonds = null, closure = false }) {
  const head = offerHeader(offer);
  const canReroll = !!(offer && offer.mystery && Number(offer.rerolls) > 0);
  return html`<div class=${cx('shopbar__reward', closure && 'cshop__reward', head.items && 'is-items')} role="group" aria-label=${head.title}>
    <div class="rwtag">
      <${Icon} name=${head.icon} class="rwtag__icon" />
      <b class="rwtag__title">${head.title}</b>
      <span class="rwtag__micro">${head.micro}</span>
      <span class="rwtag__sub">${head.sub}</span>
      ${head.more ? html`<span class="rwtag__sub rwtag__more">${head.more}</span>` : null}
      ${canReroll ? html`<button type="button" class="rwtag__reroll" onClick=${onReroll} disabled=${!editable}
        title=${t('免费重掷候选（智能羁绊保底刷新，剩 {n} 次）', { n: Number(offer.rerolls) })}>
        <${Icon} name="refresh" />${t('重掷')}<span class="rwtag__rerolln num">${Number(offer.rerolls)}</span><//>` : null}
      <button type="button" class="rwtag__later" onClick=${onLater} title=${t('稍后选择（回合结束后消失）')}><${Icon} name="minus" />${t('稍后')}</button>
    </div>
    <div class=${cx('shopbar__rwcards', closure && 'cshop__rwcards')}>
      ${offer.slots.map((s, i) => {
    if (!s || s.sold) return html`<div key=${`rw${i}`} class=${cx('scard', 'scard--sold', s && s.kind === 'item' && 'scard--item')}><span class="scard__soldtxt"><span>${t('已选择')}</span></span></div>`;
    const kind = s.kind === 'item' ? 'item' : 'chess';
    const reason = shopBlockReason('reward', { priv, editable, slot: s, ...LOOKUPS });
    const props = { slot: { ...s, price: 0 }, idx: i, free: true, reason, armed: armed === armKey('r', i, s), onBuy: onPick, onDetail,
      onTap: (idx) => onTap('r', idx, s, kind, reason, onPick) };
    return kind === 'item' ? html`<${ItemCard} key=${`rw${i}:${s.id}`} ...${props} />` : html`<${ChessCard} key=${`rw${i}:${s.id}`} priv=${priv} offBonds=${offBonds} ...${props} />`;
  })}
    </div>
  </div>`;
}

/**
 * The bar.
 * @param {{ priv:any, editable:boolean, collapsed:boolean, refreshBusy?:boolean, onCollapse:(c:boolean)=>void,
 *   onBuy:(i:number)=>void, onLevel:Function, onRefresh:Function, onFreeze:Function, onDetail:(id:string, kind?:string, hint?:string|null)=>void,
 *   onDetailClose?: () => void, onRefuse?: (reason: string) => void, barRef:any,
 *   reward?: any, onReward?: (idx:number)=>void, onRewardLater?: Function, onRewardReroll?: Function, offBonds?: Set<string>|null }} props — offBonds:
 *   the bonds this mode never activates (gameLogic modeOffBonds), struck through on the operator cards
 */
export function ShopBar({ priv, editable, collapsed, refreshBusy = false, onCollapse, onBuy, onLevel, onRefresh, onFreeze, onDetail, onDetailClose, onRefuse, barRef,
  reward = null, onReward, onRewardLater, onRewardReroll = null, onArm = null, offBonds = null, skillSlot = null, skillTargets = null, onSkillPick = null, closure = false, uiSkin = undefined }) {
  const shop = priv?.shop || {};
  const slots = Array.isArray(shop.slots) ? shop.slots : [];
  // Empty slots have no kind. In 第一期 the first equipment slot opens empty at level 5; use the server's layout
  // to keep it in the equipment column. [ASSUMED] Older saved frames / mocks infer kinds from their cards;
  // their null slots carry no information from which to recover the old equipment position.
  const layout = Number.isInteger(shop.layout?.chess) && Number.isInteger(shop.layout?.item) ? shop.layout : null;
  const indexed = slots.map((s, i) => ({ s, i }));
  const chessSlots = indexed.filter(({ s, i }) => layout ? i < layout.chess : !s || s.kind !== 'item');
  const itemSlots = indexed.filter(({ s, i }) => layout ? i >= layout.chess && i < layout.chess + layout.item : s && s.kind === 'item');
  const frozen = !!shop.frozen;
  const funds = Number(priv?.funds) || 0;
  const remaining = Math.max(0, (priv?.deployCap ?? 8) - (priv?.deployCount ?? 0));
  const lvReason = shopBlockReason('levelUp', { priv, editable });
  const refReason = shopBlockReason('refresh', { priv, editable });
  const frzReason = editable ? null : shopBlockReason('freeze', { priv, editable });
  const free = Number(shop.freeRefreshes) || 0;
  const showReward = !!(reward && Array.isArray(reward.slots) && reward.slots.length);

  // 第三期's strategy skill picking a shop slot (ui/bandSkill.js): every listed slot is a target of that skill, so a tap
  // picks it instead of buying — and no card may arm meanwhile (the two-tap buy stays for the normal bar).
  const pickSet = skillTargets instanceof Set && skillTargets.size ? skillTargets : null;
  // A completed upgrade changes the level, so its confirmation cannot carry into the next upgrade.
  const levelKey = `lv:${shop.level ?? 1}`;
  // two-tap: the keys that may stay armed right now
  const keys = new Set();
  if (!collapsed && !pickSet) {
    if (!lvReason) keys.add(levelKey);
    // a reward offer hides the shop's cards (operators and the equipment slot, #617): only its own cards arm
    if (showReward) reward.slots.forEach((s, i) => { if (s && !s.sold) keys.add(armKey('r', i, s)); });
    else slots.forEach((s, i) => { if (s && !s.sold) keys.add(armKey(s.kind === 'item' ? 'i' : 'c', i, s)); });
  }
  const [armed, setArmed] = useTwoTap({ editable, keys });
  // the armed card's slot (game.js lights the tile a merge's elite will take — gameLogic.mergeTarget); kept before the
  // collapsed tab's early return (hook order)
  const armedSlot = armedSlotOf(armed, slots, showReward ? reward.slots : null);
  const armedSig = armedSlot ? `${armedSlot.kind}:${armedSlot.id}` : '';
  useEffect(() => { onArm?.(armedSlot ? { kind: armedSlot.kind === 'item' ? 'item' : 'chess', id: armedSlot.id } : null); }, [armedSig]);
  useEffect(() => () => onArm?.(null), []);
  /** First tap arms + opens the detail; the second buys (or says why it can't). A mystery box has no detail — the
   * first tap only arms it. */
  const tapCard = (kind, idx, slot, detailKind, reason, buy) => {
    const key = armKey(kind, idx, slot);
    if (armed !== key) {
      setArmed(key);
      if (!slot.mystery) onDetail(slot.id, detailKind, detailKind === 'chess' ? mergeHint(priv, slot.id) : null);
      return;
    }
    if (reason) { onRefuse?.(reason); return; }
    setArmed(null);
    onDetailClose?.();
    buy(idx);
  };
  const tapLevel = () => {
    if (armed !== levelKey) { setArmed(levelKey); return; }
    setArmed(null);
    onLevel();
  };

  // 买到干员：closure 下槽位转 sold 的那一刻抽一句「调度干员」（不是每次，BUY_CHANCE）
  const soldSig = slots.map((s) => (s?.sold ? 1 : 0)).join('');
  const soldPrev = useRef(soldSig);
  useEffect(() => {
    const before = soldPrev.current;
    soldPrev.current = soldSig;
    if (!closure || before === soldSig) return;
    const gained = [...soldSig].some((v, i) => v === '1' && before[i] === '0');
    if (gained && Math.random() < BUY_CHANCE) closureVo('buy');
  }, [soldSig, closure]);

  // closure 的卡排与右下房间 `.croom` 共用同一套 1280×720 设计像素（`--cp = 1rem / 66.6667`，照参考仓
  // acClosureShop.js:35-36,78-103：`ROW_RIGHT = 188`）：卡排贴紧 `.croom` 左侧（right: 188cp），
  // 窄屏或高阶卡槽超出可用宽度时，`.cshop` 与 `.croom` 按同一个 `--cshop-k` 从右下角等比同缩。
  useLayoutEffect(() => {
    const el = barRef.current;
    const host = el?.closest('.gm__hud') || el?.closest('.gm') || null;
    const room = host?.querySelector('.croom') || null;
    if (!closure || !el) {
      if (el) {
        el.style.removeProperty('--cshop-k');
        el.querySelector('.cshop__row, .shopbar__row')?.style.removeProperty('--cshop-gutter');
      }
      if (room) room.style.removeProperty('--cshop-k');
      return undefined;
    }
    const row = el.querySelector('.cshop__row') || el.querySelector('.shopbar__row');
    const clearScale = () => {
      el.style.removeProperty('--cshop-k');
      room?.style.removeProperty('--cshop-k');
      row?.style.removeProperty('--cshop-gutter');
    };
    if (!row) { clearScale(); return undefined; }
    const fit = () => {
      const root = host || document.documentElement;
      const corner = root.querySelector('.gm__corner');
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 100;
      const px = rem / 66.6667;                      // = 一设计像素（`--cp`）的像素值
      const need = row.offsetWidth + (188 + 4) * px;
      const left = corner ? Math.max(0, corner.getBoundingClientRect().right - root.getBoundingClientRect().left) + 16 : 0;
      const avail = Math.max(1, (root.clientWidth || window.innerWidth) - left);
      const next = need > avail ? Math.max(0.5, Math.floor((avail / need) * 1000) / 1000) : 1;
      row.style.removeProperty('--cshop-gutter');
      if (next === 1) {
        el.style.removeProperty('--cshop-k');
        room?.style.removeProperty('--cshop-k');
      } else {
        el.style.setProperty('--cshop-k', String(next));
        room?.style.setProperty('--cshop-k', String(next));
      }
    };
    fit();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    ro?.observe(row);
    const corner = host?.querySelector('.gm__corner');
    if (corner) ro?.observe(corner);
    window.addEventListener('resize', fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', fit);
      clearScale();
    };
  });

  if (collapsed) {
    // closure 的折叠态是商店组件自己的原版形态（`.cshop.is-collapsed` + 右下房间那颗 `.croom__fold`）；
    // `.shopbar-tab` 只留给默认主题。
    if (closure) {
      return html`<${ClosureShop} barRef=${barRef} collapsed=${true} frozen=${frozen} editable=${editable} armed=${false} showReward=${false}
        skillSlot=${null} remain=${remaining}
        level=${null} item=${null} cards=${null} />`;
    }
    return html`<div class="shopbar-tab" ref=${barRef}>
      <div class="shopbar-tab__head"></div>
      <div class="shopbar-tab__funds"><${CoinGlyph} /><b class="num">${funds}</b></div>
      <span class="shopbar-tab__label">${t('当前资金')}</span>
      <${ShopUpFigure} enabled=${closure} />
      <span class="shopbar-tab__lv" aria-label=${t('调度中心等级 {lv}', { lv: shop.level ?? 1 })}><b class="num">${shop.level ?? 1}</b></span>
      <button type="button" class="shopbar-tab__btn" onClick=${() => onCollapse(false)} aria-label=${t('展开商店')} title=${t('展开商店')}><${Icon} name="chevronLeft" />${t('展开')}</button>
    </div>`;
  }

  const hk = { refresh: hotkeyLabelOf('refresh'), freeze: hotkeyLabelOf('freeze') }; // the player's keys (设置 → 快捷键)
  // The toggle's wording follows the opt-in theatre skin only: body[data-ui-skin] is the scope the match screen
  // sets (screens/game.js), and every other skin — and the default — keeps 冻结 / 解冻 untouched. Each arm keeps
  // its own literal t() so tools/i18n.mjs still sees both sets of msgids. (本仓独有，iso 没有)
  const theatre = !closure && (uiSkin !== undefined ? uiSkin : document.body.dataset.uiSkin) === 'crimson-troupe';
  const freezeLabel = theatre ? (frozen ? t('返场') : t('谢幕')) : (frozen ? t('解冻') : t('冻结'));
  const freezeTip = theatre
    ? (frozen ? t('返场商店 · {key}', { key: hk.freeze }) : t('谢幕商店（下回合保留） · {key}', { key: hk.freeze }))
    : (frozen ? t('解冻商店 · {key}', { key: hk.freeze }) : t('冻结商店（下回合保留） · {key}', { key: hk.freeze }));

  // 商店的三块内容（LEVEL 卡 / 装备卡 / 干员卡排）先算出来：默认商店把它们放进 `.shopbar__row`，
  // closure 由组件 `ClosureShop` 放进它自己的 `.cshop__row`（2026-12-07 业主裁决：主题开启即整块换组件）。
  const levelEl = html`<${LevelCard} shop=${shop} reason=${lvReason} armed=${armed === levelKey} onTap=${tapLevel} closure=${closure} />`;
  const itemEl = showReward ? null : html`<div class=${closure ? 'cshop__item' : 'shopbar__item'}>
        ${itemSlots.length
    ? itemSlots.map(({ s, i }) => {
      if (!s) return html`<${EmptyCard} key=${`ie${i}`} item=${true} />`;
      if (s.sold) return html`<${SoldCard} key=${`is${i}`} item=${true} />`;
      const reason = shopBlockReason('buy', { priv, editable, slot: s, ...LOOKUPS });
      return html`<${ItemCard} key=${`i${i}:${s.id}`} slot=${s} idx=${i} frozen=${slotFrozen(s, frozen)} onBuy=${onBuy} onDetail=${onDetail} reason=${reason}
              armed=${armed === armKey('i', i, s)} skillTarget=${!!(pickSet && pickSet.has(i))} onTap=${pickSet?.has(i) ? () => onSkillPick?.(i) : editable ? (idx) => tapCard('i', idx, s, 'item', reason, onBuy) : null} />`;
    })
    : layout?.item === 0 ? null : html`<${EmptyCard} item=${true} />`}
      </div>`;
  const cardsEl = showReward ? html`<${RewardCards} offer=${reward} priv=${priv} editable=${editable} onPick=${onReward} onDetail=${onDetail} onLater=${onRewardLater} onReroll=${onRewardReroll}
          armed=${armed} onTap=${tapCard} offBonds=${offBonds} closure=${closure} />`
    : html`<div class=${closure ? 'cshop__cards' : 'shopbar__cards'}>
        ${chessSlots.map(({ s, i }) => {
      if (!s) return html`<${EmptyCard} key=${`e${i}`} />`;
      if (s.sold) return html`<${SoldCard} key=${`s${i}`} />`;
      // 随机模式 盲盒: no id, no tier, no portrait — its own card (two taps like every other)
      if (s.mystery) {
        const reason = shopBlockReason('buy', { priv, editable, slot: s });
        return html`<${MysteryCard} key=${`m${i}`} slot=${s} idx=${i} frozen=${frozen} onBuy=${onBuy} reason=${reason}
              armed=${armed === armKey('c', i, s)} onTap=${editable ? (idx) => tapCard('c', idx, s, 'chess', reason, onBuy) : null} />`;
      }
      const reason = shopBlockReason('buy', { priv, editable, slot: s, ...LOOKUPS });
      const pick = !!(pickSet && pickSet.has(i));
      return html`<${ChessCard} key=${`c${i}:${s.id}`} slot=${s} idx=${i} priv=${priv} frozen=${slotFrozen(s, frozen)} onBuy=${onBuy} onDetail=${onDetail} offBonds=${offBonds}
              reason=${reason} armed=${armed === armKey('c', i, s)} skillTarget=${pick}
              onTap=${pick ? () => onSkillPick?.(i) : editable ? (idx) => tapCard('c', idx, s, 'chess', reason, onBuy) : null} />`;
    })}
      </div>`;

  if (closure) {
    return html`<${ClosureShop} barRef=${barRef} frozen=${frozen} editable=${editable} armed=${!!armed} showReward=${showReward}
      skillSlot=${skillSlot} remain=${remaining}
      level=${levelEl} item=${itemEl} cards=${cardsEl}
      tools=${{ frzReason, refReason, refreshBusy, free, onFreeze, onRefresh, freezeLabel, freezeTip, hk, price: shop.refreshPrice ?? 1 }} />`;
  }
  return html`<section class=${cx('shopbar', frozen && 'is-frozen', !editable && 'is-locked', showReward && 'has-reward', armed && 'has-armed')} ref=${barRef} aria-label=${t('调度中心')}>
    <div class="shopbar__head">
    <div class="shopbar__tools">
      <div class="shopbar__status">${skillSlot}
      <span class="shopbar__remain">${t('剩余可放置角色：')}<b class=${cx('num', remaining === 0 && 't-orange')}>${remaining}</b></span></div>
      <div class="shopbar__action-pair">
      <button type="button" class=${cx('toolbtn', 'toolbtn--ice', frozen && 'is-on')} disabled=${!!frzReason} onClick=${() => { onFreeze?.(); if (closure) closureVo('freeze'); }}
        title=${frzReason || freezeTip}>
        ${closure ? null : html`<${Img} src=${uiUrl(data.get('assets'), frozen ? 'shopPanel/frozen_icon2' : 'shopPanel/frozen_icon')} class="toolbtn__img" fallback=${html`<${Icon} name="snow" />`} />`}
        <span class="toolbtn__txt">${freezeLabel}</span><kbd>${hk.freeze}</kbd>
      </button>
      <button type="button" class="toolbtn toolbtn--amber" disabled=${!!refReason || refreshBusy} onClick=${onRefresh} title=${refReason || (refreshBusy ? t('正在刷新…') : t('刷新商店 · {key}', { key: hk.refresh }))}>
        ${closure ? html`<i class="toolbtn__img" aria-hidden="true"></i>`
    : html`<${Img} src=${uiUrl(data.get('assets'), 'shopPanel/refresh_icon')} class="toolbtn__img" fallback=${html`<${Icon} name="refresh" />`} />`}
        <span class="toolbtn__txt">${t('刷新')}</span>
        ${free > 0 ? html`<span class="toolbtn__free" title=${t('免费 ×{free}', { free })}><i>FREE </i>x${free}</span>` : html`<${HexBadge} value=${shop.refreshPrice ?? 1} tone=${refReason || refreshBusy ? 'dark' : 'gold'} size="sm" />`}
        <kbd>${hk.refresh}</kbd>
      </button>
      </div>
    </div>
    </div>
    <div class="shopbar__row">
      ${levelEl}
      ${itemEl}
      ${cardsEl}
      <div class="funds">
        <div class="funds__hex">
          <${CoinGlyph} class="funds__coin" />
          <b class="funds__num num">${funds}</b>
        </div>
        <span class="funds__label">${t('当前资金')}</span>
        <button type="button" class="funds__collapse" onClick=${() => onCollapse(true)}><${Icon} name="close" />${t('收起')}</button>
      </div>
    </div>
  </section>`;
}
