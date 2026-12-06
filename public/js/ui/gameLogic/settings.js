// ui/gameLogic/settings.js — settings defaults and sanitising. Re-exported from ../gameLogic.js.

import { VOICE_LANGS, sanitizeVoiceOverrides } from '../../voicePrefs.js';
export { VOICE_LANGS } from '../../voicePrefs.js';

import { clamp, isObj } from './shared.js';
import { DEFAULT_HOTKEYS, sanitizeHotkeys } from './shortcuts.js';


// ---- settings ------------------------------------------------------------------------------------------------------

/**
 * The operator voice dubs (settings 语音语言): 'jp' 日本語 (`audio.voiceJp`, the default since 0.3.3), 'cn' 中文
 * (`audio.voice`), 'en' English (`audio.voiceEn`) and 'kr' 한국어 (`audio.voiceKr`), each falling back to the Chinese
 * line it lacks (public/js/audio.js voiceLine). Not tied to the interface language. `voiceNative` is the 本土语言
 * switch: an operator who has `audio.voiceNative` speaks that dub unless their own override says otherwise.
 * The operators whose own-language recording is a 中文方言 (official `voiceLangTypeDict.CN_TOPOLECT`, 20 of them) stay
 * on 中文 while the global is the default 日本語 — voicePrefs.js voiceLangFor decides, not this table.
 */


/**
 * The steps of 设置 →「文字大小」 (textSize): the interface text root `--t` of css/theme.css — 'sm' is the design's own
 * sizes (`--t: 1rem`), the others lift the phone's 40 px root by a floor and grow the desktop gently. Text only: the
 * layout root `1rem` (and with it the field camera, the detail card's side and the DOM fallback board) never moves.
 */
export const TEXT_SIZES = Object.freeze(['sm', 'md', 'lg', 'xl']);

/** keys: the in-match shortcuts' key map (ui/gameLogic/shortcuts.js; settings → 快捷键). voiceLang: VOICE_LANGS, the
 *  global voice dub — 日本語 by default (the owner's decision of 2026-11-02; a saved profile keeps whatever it stored).
 *  voiceNative: the 本土语言 switch (default off). textSize: TEXT_SIZES (css/theme.css `--t`, applied by ui/settings.js
 *  applyTextSize). ammoEnergyCount: 设置「显示弹药与能量数量」 — the rounds left / the magazine under an ammo skill's
 *  bar and a 秘术师's stored attack energies as stored/cap (render/units.js). One switch for the old 「弹药数量」
 *  (`ammoCount`, PR #552) and 「秘术师能量」 (`mysticEnergy`, PR #636); off by default: the official HUD has neither
 *  number. A profile that still has either old key `true` migrates to on; those keys are not written back.
 *  [ASSUMED] a stored boolean `ammoEnergyCount` wins over the old keys, so turning the merged switch off stays off.
 *  bondTimers: selected-unit timed bond readouts (#746), off by default. [ASSUMED] Convenience HUD absent from
 *  the official game; maintainer approved 2026-10-18. Stored with the other preferences in sp.pref.settings.
 *  combatMetrics: 设置「作战统计」 (PR #618), off by default: the official HUD has no such panel.
 *  prepDeployFold: 设置「部署时收起商店」 — picking up a piece on the own prep board folds the shop and zooms
 *  (GitHub #602, PR #646). Default on (the 0.3.0 behaviour). Off: the pickup changes neither the shop's fold nor the
 *  camera. [ASSUMED] the label; only an explicit false turns it off (a missing or junk value stays on).
 *  officialFx: 设置「官方特效」 (0.3.0, render/vfx): 'auto' (完整 on a desktop, 精简 on a touch device — render/vfx/tier.js),
 *  'off', 'lite' (精简), 'full' (完整); only shown when effects were extracted from the local client.
 *  otherSkins: 设置「显示其他玩家的皮肤」 (docs/SKINS.md), ON by default — draw the appearance another player chose instead
 *  of the operator's own model. A pure client preference (never sent): off, only this player's own pieces wear a skin.
 *  classicUi: 设置 → 外观「经典界面」 — the remake's own 规程 screens instead of the upstream v0.4.2 official-look ones
 *  (handoff/regulation-upstream-ui/INVENTORY.md, the owner's ruling of 2026-12-06): ON keeps this build's 规程 lobby
 *  (独立模拟 / 同盟模拟 cards + our RegulationSelect) and our BondGroupPicker in the briefing; OFF (the default) wears the
 *  upstream 规程 lobby / briefing. **A 盟约 match is never affected by either value** — the upstream look is gated on the
 *  lobby's `data-season` (screens/lobby.js), which only a 规程 version carries. Only an explicit `true` turns it on.
 */
/** Opt-in, local-only in-match appearance; the neutral official HUD is always the default. */
export const UI_SKINS = Object.freeze(['neutral', 'crimson-troupe']);

/**
 * 设置「规程主题」 (task-9 阶段 2): which 规程 skin the 规程 screens wear. `initial` is the original's unskinned
 * default look and applies NO art at all (this build's own 规程 appearance); `closure` applies the
 * `ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/` set. `iron` ships only a thumbnail and is not offered.
 * **A 盟约 match never reads this** — the skin is keyed on `data-theme`, which only a 规程 root carries.
 */
export const REGULATION_THEMES = Object.freeze(['initial', 'closure']);

export const DEFAULT_SETTINGS = Object.freeze({ bgm: 0.6, sfx: 0.8, voice: 0.8, voiceLang: 'jp', voiceNative: false, voiceOverrides: Object.freeze({}), muted: false, damageNumbers: true, officialDamageNumbers: false, ammoEnergyCount: false, fullscreenWakeLock: false, bondTimers: false, combatMetrics: false, prepDeployFold: true, quality: 'high', officialFx: 'auto', otherSkins: true, textSize: 'sm', compatMode: 'auto', uiSkin: 'neutral', classicUi: false, regulationTheme: 'initial', keys: DEFAULT_HOTKEYS });
/**
 * The values 设置「画面质量」 accepts, weakest first (the dialog's display order is LOW / MEDIUM / HIGH / ULTRA /
 * EXTREME = 低 / 中 / 高 / 超清 / 极致, ui/settings.js QUALITY). `high` is the default, so a profile stored before
 * 0.3.4 (`high` / `medium` / `low`) keeps exactly the picture it had — **no migration**; an unknown value (a profile
 * written by a newer build that this one cannot render, junk) falls back to `high` like it always did.
 *
 * A tier's id only selects the numbers in render/app/host.js (QUALITY_RES / BOARD_RES / TIER_SS / TIER_CAP_MUL);
 * the tier table alone does nothing, because render/app.js's dpr() takes the minimum with devicePixelRatio and with
 * 机型兼容's tuning.maxPixelRatio (ui/deviceTuning.js). The two new tiers cannot raise the resolution by their table
 * entry alone — they rely on TIER_SS (super-sampling, lets the ratio pass the device DPR) and TIER_CAP_MUL (raises
 * the 机型 cap); see host.js. Renderer-side, `setSettings` must accept every id (render/app.js setSettings) or a
 * click would be stored and then ignored.
 */
const QUALITIES = ['high', 'medium', 'low', 'ultra', 'extreme'];
/** Every value 设置「画面质量」 accepts, weakest first (render/app/host.js QUALITY_IDS is the renderer's copy). */
export const QUALITY_TIERS = Object.freeze(['low', 'medium', 'high', 'ultra', 'extreme']);
/** 设置「机型兼容」：auto = 按 UA/GPU 自动；smooth = 强制低画质；hd = 强制高画质（ui/deviceTuning.js）。 */
export const COMPAT_MODES = Object.freeze(['auto', 'smooth', 'hd']);
/** The values of 设置「官方特效」 (render/vfx/tier.js OFFICIAL_FX). Display order in the dialog is low / medium / high. */
export const OFFICIAL_FX_MODES = Object.freeze(['auto', 'off', 'lite', 'full']);

/**
 * The merged 显示弹药与能量数量 switch. A stored boolean wins. Otherwise on when either retired key was the boolean
 * true (`ammoCount` PR #552, `mysticEnergy` PR #636). Junk and a missing key stay off.
 * [ASSUMED] the new boolean wins, so a leftover old key cannot turn the switch back on.
 * @param {Record<string, any>} r
 */
function ammoEnergyCountOf(r) {
  if (typeof r.ammoEnergyCount === 'boolean') return r.ammoEnergyCount;
  return r.ammoCount === true || r.mysticEnergy === true;
}

/**
 * Sanitize persisted settings. Retired keys `ammoCount` and `mysticEnergy` are read here and never returned.
 * @param {any} raw
 * @returns {{ bgm: number, sfx: number, voice: number, voiceLang: 'cn'|'jp'|'en'|'kr', voiceNative: boolean, voiceOverrides: Record<string, string>, muted: boolean, damageNumbers: boolean, officialDamageNumbers: boolean, ammoEnergyCount: boolean, fullscreenWakeLock: boolean, bondTimers: boolean, combatMetrics: boolean, prepDeployFold: boolean, quality: 'low'|'medium'|'high'|'ultra'|'extreme', officialFx: 'auto'|'off'|'lite'|'full', otherSkins: boolean,
 *   textSize: 'sm'|'md'|'lg'|'xl', compatMode: 'auto'|'smooth'|'hd', classicUi: boolean, regulationTheme: 'initial'|'closure', keys: Record<'buy'|'refresh'|'freeze'|'levelUp'|'retreat'|'sell'|'ready', string> }}
 */
export function sanitizeSettings(raw) {
  const r = isObj(raw) ? raw : {};
  const vol = (v, d) => (Number.isFinite(v) ? clamp(Math.round(v * 100) / 100, 0, 1) : d);
  return {
    bgm: vol(r.bgm, DEFAULT_SETTINGS.bgm),
    sfx: vol(r.sfx, DEFAULT_SETTINGS.sfx),
    voice: vol(r.voice, DEFAULT_SETTINGS.voice),
    voiceLang: VOICE_LANGS.includes(r.voiceLang) ? r.voiceLang : DEFAULT_SETTINGS.voiceLang,
    voiceNative: r.voiceNative === true,
    voiceOverrides: sanitizeVoiceOverrides(r.voiceOverrides),
    muted: typeof r.muted === 'boolean' ? r.muted : DEFAULT_SETTINGS.muted,
    damageNumbers: typeof r.damageNumbers === 'boolean' ? r.damageNumbers : DEFAULT_SETTINGS.damageNumbers,
    officialDamageNumbers: typeof r.officialDamageNumbers === 'boolean' ? r.officialDamageNumbers : false,
    ammoEnergyCount: ammoEnergyCountOf(r),
    bondTimers: r.bondTimers === true,
    combatMetrics: typeof r.combatMetrics === 'boolean' ? r.combatMetrics : DEFAULT_SETTINGS.combatMetrics,
    prepDeployFold: typeof r.prepDeployFold === 'boolean' ? r.prepDeployFold : true,
    fullscreenWakeLock: typeof r.fullscreenWakeLock === 'boolean' ? r.fullscreenWakeLock : DEFAULT_SETTINGS.fullscreenWakeLock,
    quality: QUALITIES.includes(r.quality) ? r.quality : DEFAULT_SETTINGS.quality,
    officialFx: OFFICIAL_FX_MODES.includes(r.officialFx) ? r.officialFx : DEFAULT_SETTINGS.officialFx,
    otherSkins: r.otherSkins !== false,
    textSize: TEXT_SIZES.includes(r.textSize) ? r.textSize : DEFAULT_SETTINGS.textSize,
    compatMode: COMPAT_MODES.includes(r.compatMode) ? r.compatMode : DEFAULT_SETTINGS.compatMode,
    uiSkin: UI_SKINS.includes(r.uiSkin) ? r.uiSkin : DEFAULT_SETTINGS.uiSkin,
    // 经典界面: the remake's own 规程 screens only when the player asks for them (the upstream look is the default).
    // A 盟约 match never reads this — the upstream look is gated on the lobby's `data-season`.
    classicUi: r.classicUi === true,
    // 规程主题: `initial` (no art, this build's own look) unless the profile names `closure`. Junk and a missing key
    // stay `initial`. A 盟约 match never reads this — the skin is keyed on `data-theme`, which only a 规程 root carries.
    regulationTheme: REGULATION_THEMES.includes(r.regulationTheme) ? r.regulationTheme : DEFAULT_SETTINGS.regulationTheme,
    keys: sanitizeHotkeys(r.keys),
  };
}
