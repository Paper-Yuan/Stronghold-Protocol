// public/js/ui/infiniteHud.js — 超限模拟（solo_infinite）的 HUD 控件
//
// 业主 2026-10-20/21 定稿：顶栏右侧一枚 1×/2× 战斗倍速开关（只改战斗推进，倒计时仍按真实秒数）。
// 样式在 public/css/screens/game.css 的 `.gspeed*` 段（含短屏与竖屏手机覆盖），这里只负责结构。
//
// 服务端数据：m.public.speedPref（1 = 基准速，2 = 双倍；非超限局恒为 1）。
// 旧版「本局词条」徽章（顶栏那一枚，读公开帧里的词条列表）已随旧版词条抉择于业主 2026-11-02 一起删除：
// 现在看本局已选词条走左下角那颗「词条」键（ui/overlimitRelics.js OverlimitRelicPanel，读 m.private.relicsOverlimit）。
// Boss 词缀 pill（狂暴 / 召唤）已于业主 2026-11-03 删除：那套「词缀」与词条（relicsOverlimit / relicDraft）无关，
// 且只有「首领攻击 +20%」真生效（生命 +10% 被共享血池吸收、「及其随从」从未实现）。

import { html } from './components.js';
import { t } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/**
 * 超限战斗倍速开关（1× / 2×）。`speed` 是 m.public.speedPref；点击发送 g.combatSpeed，服务端立即在作战阶段生效，
 * 休整期只记偏好。非超限局由调用方不渲染本组件。
 * @param {{ speed?: number, onSpeed?: (speed: number) => any }} props
 */
export function InfiniteSpeedToggle({ speed = 1, onSpeed = null }) {
  const fast = Number(speed) === 2;
  return html`<button type="button" class=${cx('gspeed', fast && 'is-fast')} aria-pressed=${fast ? 'true' : 'false'}
      title=${t('战斗倍速（只影响战斗推进，倒计时不变）')} data-testid="combat-speed"
      onClick=${() => onSpeed?.(fast ? 1 : 2)}>
    <span class="gspeed__cap">SPEED</span>
    <span class="gspeed__rail">
      <span class=${cx('gspeed__opt', !fast && 'is-on')}>1×</span>
      <span class=${cx('gspeed__opt', fast && 'is-on')}>2×</span>
      <span class="gspeed__thumb" aria-hidden="true"></span>
    </span>
  </button>`;
}
