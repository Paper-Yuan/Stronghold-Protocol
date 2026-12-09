// 规程 closure（「全能的」可露希尔）局内皮肤 —— 顶栏中段 + CRT 倒计时（UI 移植 B 阶段，Lead 2026-12-06 交办）。
//
// 门控（与 css/screens/regulation-theme.css 同一对属性，缺一不挂）：
//   `data-season === 'act3autochess'`（只有规程版本带） + `data-theme === 'ac_s_closur'`（设置「规程主题」= closure）。
// 四个盟约版本两个属性都不带 → 本模块的每个组件都返回 null，盟约局的 DOM 逐字节不变。
//
// 原版挂法（tmp/iso-server/public/js/ui-themes/20261112-r1/closure/js/ui/acClosure{Hud,Tv}.js）：
// 组件挂载时整块替换顶栏中段（`.gtopc`）与倒计时（`.ctv`），素材 1:1，坐标按 1280×720 设计网格的
// `--cp = 1rem / 66.6667`（我方 rem 口径一致，数值直接照搬）。`.gtop__left` / `.gtop__right` 与准备键 DOM 不换。
// **所有 CSS 规则一律带 `.gm[data-season="act3autochess"][data-theme="ac_s_closur"]` 前缀**（见 regulation-theme.css），
// 所以这里产出的类名本身不需要（也不允许）成为无作用域选择器。
//
// 与原版的差异（已标 [ASSUMED]）：
//   1. 首领战 / 联防 / 隐秘核心**不在原版参考录像里**（acClosureHud.js:19-20 自己标了 [ASSUMED]）：窗内沿用我方
//      `.capsule` 的内容（击杀 n/m、首领血条），只换窗底与灯色。
//   2. 阶段过场（回合开始 / 休整期 / 开始作战 的 CD、猫、蝙蝠脸）与漏怪标留到下一批；本文件只做静态三态。

import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { PHASE } from '../../../shared/constants.js';
import { html, useTicker, secondsLeft, hasDeadline } from './components.js';
import { closureVo } from './closureVoice.js';
import { ClosureBossWindow } from './closureBoss.js';
import { isCombatPhase, isBossPhase } from './gameLogic.js';
import { t } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/** 主题贴图根（原版 acTheme.js acThemeArt 的同一路径）。 */
export const CLOSURE_ART = '/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/';
const art = (name) => `${CLOSURE_ART}${name}.png`;

/** 是否启用 closure 局内件（双属性门控，缺一不启用）。 */
export function closureOn({ season, theme } = {}) {
  return season === 'act3autochess' && theme === 'ac_s_closur';
}

/**
 * 顶栏窗的种类（照原版 acClosureHud.js:48-53 closureWindowKind）：
 * 首领阶段 → boss；UNITE → unite；作战 / SETTLE → battle；其余（休整期等）→ rest。
 * @param {string|undefined|null} phase
 * @returns {'rest'|'battle'|'unite'|'boss'}
 */
export function closureWindowKind(phase) {
  if (isBossPhase(phase)) return 'boss';
  if (phase === PHASE.UNITE) return 'unite';
  if (isCombatPhase(phase) || phase === PHASE.SETTLE) return 'battle';
  return 'rest';
}

/** 窗下三台小电视屏按态换图（acClosureHud.js:160）。 */
export function closureTvSprite(kind) {
  return kind === 'boss' ? 'bg_tv_boss' : kind === 'rest' ? 'bg_tv_normal' : 'bg_tv_battle';
}

/** 窗底按态换图（acClosureHud.js:161）：休整期蓝窗、其余琥珀窗。 */
export function closureWindowBack(kind) {
  return kind === 'rest' ? 'rest_window_back' : 'battle_window_back';
}

/** 作战阶段两颗查看键隐藏（原版 acClosureHud.js:165 的 noChk）。 */
export const closureNoChk = (phase) => isCombatPhase(phase) || phase === PHASE.SETTLE;

const Img = ({ n, c }) => html`<img class=${c} src=${art(n)} alt="" draggable="false" />`;

/** 挂载时预载顶栏要用到的贴图（首帧就有图，不等 lazy 解码）。 */
const HUD_ART = ['board_main', 'board_shadow', 'bg_tv_normal', 'bg_tv_battle', 'bg_tv_boss', 'rest_window_back',
  'battle_window_back', 'rest_cat', 'rest_cat_wing_L', 'rest_cat_wing_R', 'start_battle_bat',
  'start_battle_bat_wing_L', 'start_battle_bat_wing_R', 'round_num_back', 'icon_hp', 'btn_check_myself', 'btn_check_enemy'];
let hudArtPreloaded = false;
function preloadHudArt() {
  if (hudArtPreloaded || typeof Image !== 'function') return;
  hudArtPreloaded = true;
  for (const n of HUD_ART) new Image().src = art(n);
}

/** 窗内的静态内容：休整期「休息一下」+ 带翼猫；战斗态蝙蝠 + 击杀 n/m；其余沿用我方 capsule。 */
function WindowContent({ kind, hud, capsule }) {
  if (kind === 'rest') {
    return html`<span class="gtopc__rest">
      <span class="gtopc__cat" aria-hidden="true"><${Img} n="rest_cat_wing_L" c="gtopc__wing gtopc__wing--l" /><${Img} n="rest_cat_wing_R" c="gtopc__wing gtopc__wing--r" /><${Img} n="rest_cat" c="gtopc__catbody" /></span>
      <b class="gtopc__word">${t('休息一下')}</b>
    </span>`;
  }
  if (kind === 'battle') {
    const n = hud?.resolved ?? hud?.killed ?? 0;
    return html`<span class="gtopc__fight">
      <span class="gtopc__bat" aria-hidden="true"><${Img} n="start_battle_bat_wing_L" c="gtopc__wing gtopc__wing--bl" /><${Img} n="start_battle_bat_wing_R" c="gtopc__wing gtopc__wing--br" /><${Img} n="start_battle_bat" c="gtopc__batbody" /></span>
      <span class="gtopc__kills num"><b key=${n}>${n}</b>/${hud?.total ?? '--'}</span>
    </span>`;
  }
  // 首领：换成原版 332×59 的 `.cfinal` 红窗（[ASSUMED]，原版同样无录像）；内容仍是我方的 capsule
  if (kind === 'boss') return html`<${ClosureBossWindow} capsule=${capsule} />`;
  // 联防：原版录像没有 → [ASSUMED] 沿用我方 capsule 的内容，只换窗底与灯色
  return html`<span class="gtopc__other">${capsule}</span>`;
}

/**
 * 顶栏中段（`.gtopc`）—— 替换默认的 `.gtop__center` 内部；`.gtop__left` / `.gtop__right` 保留。
 * 结构与顺序照 acClosureHud.js:165-188：投影 → 主机带 → 小电视屏 → 回合牌 → LP → 窗 → 两颗查看键。
 * @param {{ phase:string, roundText:string, lpEl:any, capsule:any, hud:any, btn:any, noChk:boolean,
 *   onLeft:Function, onRight:Function }} props
 *   btn: ui/hud.js checkButtons() 的返回值（两颗键的 label / tip / grey 与点击绑定完全沿用）。
 */
export function ClosureHudCenter({ phase, roundText, lpEl, capsule, hud, btn, noChk = false, onLeft, onRight }) {
  useEffect(preloadHudArt, []);
  const kind = closureWindowKind(phase);
  return html`<div class="gtop__center gtopc-slot"><div class=${cx('gtopc', `gtopc--${kind}`, noChk && 'is-nochk')} data-kind=${kind} data-testid="closure-hud">
    <${Img} n="board_shadow" c="gtopc__shadow" />
    <${Img} n="board_main" c="gtopc__board" />
    <i class="gtopc__glow gtopc__glow--l" aria-hidden="true"></i><i class="gtopc__glow gtopc__glow--r" aria-hidden="true"></i>
    <${Img} n=${closureTvSprite(kind)} c="gtopc__tv" />
    <div class="gtopc__round">
      <span class="gtopc__roundlabel">${t('回合')}</span>
      <span class="gtopc__folder"><${Img} n="round_num_back" c="gtopc__folderimg" /><b class="gtopc__roundnum num" key=${roundText}>${roundText}</b></span>
    </div>
    <div class="gtopc__lp">${lpEl}</div>
    <div class="gtopc__win" role="status">
      <${Img} n=${closureWindowBack(kind)} c="gtopc__winback" />
      <span class="gtopc__content"><${WindowContent} kind=${kind} hud=${hud} capsule=${capsule} /></span>
    </div>
    <span class="gtopc__chkwrap gtopc__chkwrap--l">
      <button type="button" class="gtopc__chk gtopc__chk--l tapx" aria-label=${btn.left.label} data-testid="check-player" onClick=${onLeft}>
        <${Img} n="btn_check_myself" c="gtopc__chkimg" />
      </button>
    </span>
    <span class="gtopc__chkwrap gtopc__chkwrap--r">
      <button type="button" class=${cx('gtopc__chk', 'gtopc__chk--r', 'tapx', btn.right.grey && 'is-grey')} aria-label=${btn.right.label}
        aria-disabled=${btn.right.grey ? 'true' : 'false'} data-testid="check-enemy" onClick=${onRight}>
        <${Img} n="btn_check_enemy" c="gtopc__chkimg" />
      </button>
    </span>
  </div></div>`;
}

// ---- CRT 倒计时（panel_countdown；acClosureTv.js） ----------------------------------------------------

const TV_WARN_AT = 10;
const TV_GO_MS = 1500;
const TV_BOOT_MS = 260;
/** 回合开始弹窗占满屏时整台电视淡出（原版 HIDDEN_PHASES）。 */
const TV_HIDDEN_PHASES = new Set([PHASE.ROUND_START]);

/**
 * CRT 屏上显示哪一种（纯函数，照 acClosureTv.js:43-51）：
 * hidden（回合开始）| gear（无时钟）| ready（作战开场 / 结算 / 已准备等待）| count（走秒）。
 *
 * **无时钟时走 `gear`**（原版行为，Lead 2026-12-06 交办）：服务端对不限时阶段发 `deadline: 0`
 * （solo 的休整期不限时），我方 `components.js Countdown` 那时**故意渲染 null**（`remain == null`），
 * 所以默认顶栏没有倒计时；closure 的 CRT 则是齿轮屏 —— 这不是「补一个缺失的倒计时」，是主题自己的常态画面。
 * @param {{ phase:string, remain:number|null, ready?:boolean, go?:boolean, boot?:boolean }} st
 */
export function tvMode({ phase, remain, ready = false, go = false, boot = false }) {
  if (TV_HIDDEN_PHASES.has(phase)) return 'hidden';
  if (go || phase === PHASE.SETTLE) return 'ready';
  if (boot) return 'gear';
  // 已准备且还在等：▶▶ LOADING —— 但最后几秒照旧显示
  if (phase === PHASE.PREP && ready && (remain == null || remain > TV_WARN_AT)) return 'ready';
  if (remain == null) return 'gear';
  return 'count';
}

/** 位图数字：每位一个元素，`0.png … 9.png` 宽度各异（CSS `.ctv__d--N`）。 */
function Digits({ n }) {
  const s = String(Math.min(999, Math.max(0, n))).padStart(2, '0');
  return html`<span class="ctv__num" aria-hidden="true">${[...s].map((d, i) => html`<i key=${i} class=${`ctv__d ctv__d--${d}`}></i>`)}</span>`;
}

const TV_ART = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'img_tv_desc', 'img_tv_single', 'ready_arrow',
  'ready_arrow_mask', 'ready_continue', 'desc_3', 'desc_3_light', 'tv_cube_small', 'tv_cube_lower', 'img_tv', 'img_tv_last'];
let tvArtPreloaded = false;
function preloadTvArt() {
  if (tvArtPreloaded || typeof Image !== 'function') return;
  tvArtPreloaded = true;
  for (const f of TV_ART) new Image().src = art(f);
}

/**
 * 右上角的 CRT 倒计时（替换 `components.js Countdown` 的七段数码管）。
 * `data-testid="closure-tv"`；内部**不再有** `.seg` / `.seg__char`。
 * @param {{ phase:string, deadline?:number, total?:number, frozenSecs?:number|null, ready?:boolean }} props
 */
export function ClosureTv({ phase, deadline, total, frozenSecs = null, ready = false }) {
  useEffect(preloadTvArt, []);
  const live = frozenSecs == null && hasDeadline(deadline);
  useTicker(live ? 200 : 0);
  const remain = frozenSecs != null && Number.isFinite(Number(frozenSecs)) ? Math.max(0, Math.floor(Number(frozenSecs))) : live ? secondsLeft(deadline) : null;
  const combat = isCombatPhase(phase);
  // 作战开场 ▶▶（原版 GO_MS），结束后回到走秒
  const prevCombat = useRef(combat);
  const [go, setGo] = useState(false);
  useEffect(() => {
    const was = prevCombat.current;
    prevCombat.current = combat;
    if (!combat || was) return undefined;
    setGo(true);
    const id = setTimeout(() => setGo(false), TV_GO_MS);
    return () => clearTimeout(id);
  }, [combat]);
  // 回合开始淡出之后，齿轮先转一下再出秒数（原版 BOOT_MS）
  const hidden = TV_HIDDEN_PHASES.has(phase);
  const wasHidden = useRef(hidden);
  const [boot, setBoot] = useState(false);
  useEffect(() => {
    const was = wasHidden.current;
    wasHidden.current = hidden;
    if (hidden || !was) return undefined;
    setBoot(true);
    const id = setTimeout(() => setBoot(false), TV_BOOT_MS);
    return () => clearTimeout(id);
  }, [hidden]);
  // 休整期剩 10 s：可露希尔报一句「倒计时」（CN_018），每个阶段只报一次
  const warned = useRef(false);
  useEffect(() => {
    if (remain != null && remain <= TV_WARN_AT && remain > 0 && !warned.current) {
      warned.current = true;
      closureVo('countdown');
    }
    if (remain == null || remain > TV_WARN_AT) warned.current = false;
  }, [remain]);
  const mode = tvMode({ phase, remain, ready, go, boot });
  const warn = mode === 'count' && remain != null && remain <= TV_WARN_AT;
  const frac = Number.isFinite(total) && total > 0 && remain != null ? Math.max(0, Math.min(1, remain / total)) : 1;
  // 淡出时屏里留着上一屏（原版 381.5 s：▶▶ 跟着整台一起淡）
  const lastShown = useRef('gear');
  if (mode !== 'hidden') lastShown.current = mode;
  const shown = lastShown.current;
  return html`<div class=${cx('ctv', `is-${shown}`, warn && 'is-warn', mode === 'hidden' && 'is-away')} role="timer" data-testid="closure-tv"
      aria-hidden=${mode === 'hidden' ? 'true' : null}
      aria-label=${remain == null ? t('无倒计时') : t('剩余{remain}秒', { remain })}>
    <i class="ctv__back"></i>
    <i class="ctv__dots"></i>
    <i class="ctv__small"></i>
    <i class="ctv__lower"></i>
    <div class="ctv__cube"><i class="ctv__cube-light"></i></div>
    <i class="ctv__body"></i>
    <i class="ctv__front"></i>
    <div class="ctv__screen"><div class="ctv__glass">
      <div class="ctv__in" key=${shown}>
        ${shown === 'gear' ? html`<i class="ctv__gear"></i>` : null}
        ${shown === 'ready' ? html`<i class="ctv__load"></i><i class="ctv__arrow"></i>` : null}
        ${shown === 'count' ? html`<i class="ctv__desc"></i><${Digits} n=${remain} />
          <span class="ctv__bar"><i style=${`--f:${frac.toFixed(3)}`}></i></span>` : null}
      </div>
    </div></div>
    <i class="ctv__star ctv__star--a"></i><i class="ctv__star ctv__star--b"></i><i class="ctv__star ctv__star--c"></i><i class="ctv__star ctv__star--d"></i>
  </div>`;
}
