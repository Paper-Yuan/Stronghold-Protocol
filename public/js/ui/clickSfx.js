// 原版 UI 点击音效（服主 2026-11-03「给我服务器加一个这个」，音效包 原版点击音效.rar）。
//
// 页面上任何按钮被点击时，按按钮的用途播放原版的四种点击声之一：
//   btn     ui.ON_DEFAULT_BTN_CLICK  g_ui_btn_n   普通按钮
//   back    ui.ON_CANCEL_BTN_CLICK   g_ui_back    返回 / 关闭 / 取消
//   confirm ui.ON_CONFIRM_BTN_CLICK  g_ui_confirm 确认 / 开始 / 主按钮
//   tick    ui.ON_CHECKBOX_CLICK     g_ui_tickup  勾选框 / 开关 / 切换
//
// - 走 audio.js 的音效通道（_play → sfxGain）：设置里的「音效」音量和「静音」照常生效；AudioContext 在第一次手势时
//   才创建（audio.js _unlock），之前的点击不出声。
// - 文件在 /sfx/ui-click/：不进资源清单，resource-sw.js 对 / 直接放行。
// - 一个按钮已经自己播了 UI 音效（game.js 的 audio.sfx('click' / 'back')）时不再叠一声：这次点击里游戏已出过声就不再响。
// - 关闭：localStorage 'sp.clickSfx' = 'off'。
import { audio } from '../audio.js';

const BASE = '/sfx/ui-click/';
const SND = {
  btn: BASE + 'click-default-btn-n.mp3',
  back: BASE + 'click-back-cancel.mp3',
  confirm: BASE + 'click-confirm.mp3',
  tick: BASE + 'click-checkbox-tick.mp3',
};
const VOLUME = 0.6;
const GAP_MS = 120;

const TARGET = 'button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], '
  + 'input[type="checkbox"], input[type="radio"], input[type="button"], input[type="submit"], a[href], summary, select';
const TICK_CLASS = /(^|[\s_-])(toggle|switch|vswitch|check|checkbox|tab)([\s_-]|$)/i;
const BACK_WORD = /(^|[\s_-])(back|close|cancel|dismiss|exit|quit)([\s_-]|$)/i;
const BACK_TEXT = /^(返回|关闭|取消|退出|离开|收起|稍后|算了|否|×|✕|✖|x)$/i;
const CONFIRM_CLASS = /(^|[\s_-])(primary|confirm|ready|readybtn|ok|submit|start)([\s_-]|$)/i;
const CONFIRM_TEXT = /^(确认|确定|开始|准备|出发|提交|保存|领取|购买|加入|匹配|是|好的?|同意|接受|继续)/;

let lastOurs = 0;   // our own last click sound
let lastGame = 0;   // the game's own last UI sound (audio.sfx)
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Remember every UI sound the game plays itself, so its own button sound is not doubled by ours.
const ownSfx = audio.sfx.bind(audio);
audio.sfx = (name, o) => { lastGame = now(); return ownSfx(name, o); };

function off() {
  try { return localStorage.getItem('sp.clickSfx') === 'off'; } catch { return false; }
}

function kindOf(el) {
  const role = el.getAttribute('role') || '';
  const type = (el.getAttribute('type') || '').toLowerCase();
  const cls = typeof el.className === 'string' ? el.className : '';
  const label = `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''}`;
  const text = (el.textContent || '').replace(/\s+/g, '').slice(0, 12);
  if (type === 'checkbox' || type === 'radio' || role === 'switch' || role === 'checkbox' || role === 'radio' || role === 'tab'
    || el.hasAttribute('aria-pressed') || el.hasAttribute('aria-checked') || TICK_CLASS.test(cls)) return 'tick';
  if (BACK_WORD.test(cls) || BACK_WORD.test(label) || BACK_TEXT.test(text) || /^(返回|关闭|取消)/.test(label.trim())) return 'back';
  if (type === 'submit' || CONFIRM_CLASS.test(cls) || CONFIRM_TEXT.test(text)) return 'confirm';
  return 'btn';
}

// Decide in the capture phase, before the button's own handler can disable or remove it; play once the click is
// fully dispatched, unless the game played its own UI sound for this click meanwhile.
function onClick(e) {
  try {
    if (!e.isTrusted || off()) return;
    const el = e.target?.closest?.(TARGET);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    const t = now();
    if (t - lastOurs < GAP_MS) return;   // the label → input echo of one click
    lastOurs = t;
    const url = SND[kindOf(el)];
    setTimeout(() => {
      try { if (lastGame < t) audio._play(url, { volume: VOLUME }); } catch { /* never breaks a click */ }
    }, 0);
  } catch { /* a click sound never breaks a click */ }
}

// Decode the four files right after the first gesture (the context exists from then on), so the next click is instant.
function warm() {
  if (!audio.ctx) return false;
  for (const url of Object.values(SND)) audio._buffer(url);
  return true;
}
function onFirst() {
  setTimeout(() => {
    if (warm()) for (const ev of ['pointerdown', 'keydown']) window.removeEventListener(ev, onFirst, true);
  }, 0);
}

document.addEventListener('click', onClick, true);
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, onFirst, { capture: true, passive: true });
