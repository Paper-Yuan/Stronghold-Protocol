// 局内「玩法包栏」`.gm__packrail`（HOME-17 定稿方案，2026-12-07）：左列、队伍面板末行正下方的一枚**包键**（44×44）
// 与可空的**读数条**（64×18）。一局只有一个包，所以只画当前玩法的键，不画空槽。
//
// 与 `.gm__erosion` 家族的分工（避免同一信息画两遍）：徽记回答「我是谁」（包名 + 档/层，左上 fixed，不可点）；
// 包键回答「打开这个包的东西」（图标 + 包色描边 + 角标，44×44，可点）；读数条回答「进程还剩多少」（一行数字，
// 只在战斗相位挂，`pointer-events: none`）。颜色取包色的亮化版：湮灭 `#c2313d`（大厅列表左缘条现用色）、
// 炸惊 `#17d9a0`、超限 `#c988ff`（`--inf-400`）。
//
// 尺寸地板：包键 `max(44px, 44cp)`（844×390 时 --cp = 0.6px，44cp 只有 26px）；窄屏（宽 ≤900 或高 ≤500）
// **不渲染读数条**（由 JS 判，不用 `:has()`，也不用 media 猜）。

import { useEffect, useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { GIcon } from './gameComponents.js';
import { N_, t } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/** 三个玩法包的视觉与角标口径（icon 用现有图标名，不新增美术件）。 */
export const PACKS = Object.freeze({
  annihilation: { color: '#c2313d', label: N_('湮灭'), icon: 'skull' },
  zhajing: { color: '#17d9a0', label: N_('炸惊'), icon: 'forge' },
  overlimit: { color: '#c988ff', label: N_('超限'), icon: 'bolt' },
});

/** 本局的玩法包（按 modeId 判），没有包的对局返回 null。 */
export function packOfMode(modeId) {
  const id = String(modeId || '');
  if (/_annihilation$/.test(id)) return 'annihilation';
  if (/_zhajing$/.test(id)) return 'zhajing';
  if (/_infinite$/.test(id)) return 'overlimit';
  return null;
}

/**
 * The pack rail: one key (the pack's entry) and, in battle phases only, one readout line.
 * @param {{ pack: keyof typeof PACKS, badge?: string|number|null, read?: string|null, narrow?: boolean,
 *   open?: boolean, alert?: boolean, onOpen?: (() => void)|null, title?: string | null }} props
 */
export function PackRail({ pack, badge = null, read = null, narrow = false, open = false, alert = false, onOpen = null, title = null }) {
  const def = PACKS[pack];
  if (!def) return null;
  const label = title || t(def.label);
  return html`<div class="gm__packrail" style=${`--pack-color:${def.color}`} data-pack=${pack}>
    <button type="button" class=${cx('gm__packrail__key', open && 'is-on', alert && 'has-alert')} data-testid="pack-key" aria-haspopup="dialog"
      aria-expanded=${open ? 'true' : 'false'} aria-label=${label} title=${label}
      onClick=${onOpen || undefined} disabled=${!onOpen}>
      <${GIcon} name=${def.icon} class="gm__packrail__icon" />
      ${badge != null && badge !== '' ? html`<b class="gm__packrail__badge num" aria-hidden="true">${badge}</b>` : null}
      ${alert ? html`<span class="gm__packrail__dot" data-testid="pack-dot" aria-hidden="true"></span>` : null}
    </button>
    ${!narrow && read ? html`<span class="gm__packrail__read" data-testid="pack-read" title=${label}>${read}</span>` : null}
  </div>`;
}

/** 窄屏判定：宽 ≤900 或高 ≤500（HOME-17 §4.4）。读数条由 JS 决定不渲染，不用 `:has()` / media 猜。 */
const narrowNow = () => (typeof window !== 'undefined' && (window.innerWidth <= 900 || window.innerHeight <= 500));

/**
 * The rail in a live match: it follows the viewport (the rail itself is a flow child of `.team`).
 * @param {{ pack: keyof typeof PACKS, badge?: string|number|null, read?: string|null, open?: boolean, alert?: boolean, onOpen?: Function|null }} props
 */
export function PackRailSlot(props) {
  const [narrow, setNarrow] = useState(narrowNow);
  useEffect(() => {
    const on = () => setNarrow(narrowNow());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return html`<${PackRail} ...${props} narrow=${narrow} />`;
}
