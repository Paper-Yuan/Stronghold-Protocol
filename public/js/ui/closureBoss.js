// 规程 closure（「全能的」可露希尔）最终攻势窗口 `.cfinal`（UI 移植 B 阶段，2026-12-06 交办）。
//
// 原版 `ac-closure-boss.js` 的 `ClosureBossWindow`：顶栏中段那一格在首领阶段换成 332×59 的红色窗口 ——
// 入场 3.56 s（begin 窗先亮 3.44 s，再 280 ms 展开成 expand 窗，内容 180 ms 淡入），窗内左侧蝙蝠徽 +
// 击杀计数、右侧两条（或一条）`boss_hp_bar_*` 血条与呼吸的末端标记。**原版录像里没有首领战**（SPEC R9 /
// 参考包自己标 `[ASSUMED]`），所以这里也是按同一套 CSS 数值落位，未与实机比对。
//
// 我方 `.capsule--boss`（击杀计数 + `.bossbars > .bossbar > .bossbar__fill`）原样作为内容传进来，只换外观。

import { useEffect, useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { t } from '../../../shared/i18n.js';

const ART = ['boss_window_back_begin', 'boss_window_back_expand', 'boss_begin_tv', 'boss_bat', 'boss_bat_light',
  'boss_begin_game_stick', 'boss_star', 'boss_battle_bat', 'boss_battle_count', 'boss_hp_bar_back',
  'boss_hp_bar_fill', 'boss_hp_mark', 'parti_triangle'];
const art = (name) => `/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/${encodeURIComponent(name)}.png`;

let ready;
/** 预载窗口贴图（时间线在贴图到位前保持暂停，与原版一致）。 */
export function preloadClosureBossArt() {
  if (!ready) {
    const held = [];
    ready = Promise.all(ART.map((name) => new Promise((resolve) => {
      const im = new Image(); held.push(im); im.onload = im.onerror = resolve; im.src = art(name);
    })));
  }
  return ready;
}

const STARS = [[-12, 15, 26, 0], [0, 42, 26, 90], [25, 16, 20, 140], [156, 19, 23, 40], [173, 9, 19, 200], [166, 43, 22, 250]];

/**
 * 首领阶段的窗口。`capsule` 是我方 `.capsule--boss`（击杀数 + 血条），原版只换皮不动数据。
 * @param {{ capsule: any }} props
 */
export function ClosureBossWindow({ capsule }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    preloadClosureBossArt().then(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, []);
  return html`<div class=${`cfinal${loaded ? '' : ' is-loading'}`} role="status" data-testid="closure-boss-window">
    <i class="cfinal__begin"></i><i class="cfinal__expanded"></i>
    <span class="cfinal__intro" aria-hidden="true">
      <i class="cfinal__tv"></i><i class="cfinal__light"></i><i class="cfinal__bat"></i>
      <i class="cfinal__stick"></i><b class="cfinal__word">${t('开始作战')}</b>
      ${STARS.map(([x, y, s, d], i) => html`<i key=${i} class="cfinal__star" style=${`--x:${x};--y:${y};--s:${s};--d:${d}ms`}></i>`)}
    </span>
    <span class="cfinal__content"><i class="cfinal__crest" aria-hidden="true"></i>${capsule}</span>
  </div>`;
}
