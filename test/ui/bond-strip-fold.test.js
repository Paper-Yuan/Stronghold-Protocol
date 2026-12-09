// test/ui/bond-strip-fold.test.js — 局内盟约栏的收起（组件换成原版的 `BondDock`：`.bstrip-dock` + 那颗三角键）。
//
// 历史：0.2.x 的「整条 hidden」大收、上一轮重写的「小收」（只留圆盘）、0.3.1 原样（根本没有收起键）、
// 以及本仓自造的 `.bonds-toggle`（裸箭头，`.gm__bond-list[hidden]`）都在这条线上。2026-12-07 按上游整块换组件：
// `ui/bondStrip.js` 的 `BondStrip` 现在自己套 `BondDock`，收起态是 `.bstrip-dock.is-folded`（条体留在 DOM 里，
// 横向滚动位置与实时层数都不丢），键是 `.bstrip-dock__toggle`（三角 + 「盟约」标签）。
// 收起偏好存在 store 的 `bondStripFolded`（原版同键）。
//
// 横向滚动（原生 + 鼠标拖 + 两端淡出）在 bond-strip-scroll.test.js；这里只守收起。

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

describe('the bond strip folds through the original BondDock', () => {
  const css = read('public/css/screens/game.css');
  const skin = read('public/css/iso-skin/game.css');
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const js = read('public/js/ui/bondStrip.js');
  const game = read('public/js/screens/game.js');

  test('the dock owns the fold state, the panel stays mounted and the key carries the labels', () => {
    assert.match(js, /export function BondDock\(\{ children \}\)/);
    assert.match(js, /useState\(\(\) => loadPref\('bondStripFolded', false\) === true\)/);
    assert.match(js, /savePref\('bondStripFolded', next\)/);
    assert.match(js, /class=\$\{cx\('bstrip-dock', folded && 'is-folded'\)\}/);
    assert.match(js, /<div class="bstrip-dock__panel" inert=\$\{folded\} aria-hidden=\$\{folded \? 'true' : null\}>/);
    assert.match(js, /class="bstrip-dock__toggle" aria-expanded=\$\{!folded\}/);
    assert.match(js, /aria-label=\$\{folded \? t\('展开盟约栏'\) : t\('收起盟约栏'\)\}/);
    assert.match(js, /<span class="bstrip-dock__triangle" aria-hidden="true"><\/span><span class="bstrip-dock__label">\$\{t\('盟约'\)\}<\/span>/);
    // the strip keeps its own scroll box inside the dock, and the empty state is docked too
    assert.match(js, /return html`<\$\{BondDock\}>`?\$\{body\}<\//);
    assert.match(js, /return html`<\$\{BondDock\}><div class=\$\{cx\('bstrip', 'bstrip--empty'/);
    // the screen no longer owns a second fold: no self-made toggle, no hidden attribute on a list wrapper
    assert.doesNotMatch(game, /bonds-toggle|bondsCollapsed|match-bond-strip/);
    assert.match(game, /<div class="gm__bonds">\n {8}<\$\{BondStrip\}/);
  });

  test('the collapsed CSS folds the panel only', () => {
    assert.match(skin, /\.bstrip-dock\.is-folded \.bstrip-dock__panel \{/);
    assert.match(skin, /\.gm__bonds \.bstrip-dock__toggle \{/);
    assert.match(skin, /\.gm__bonds \.bstrip-dock\.is-folded \.bstrip-dock__toggle \{ left: ?var\(--bstrip-dock-x\); top: ?var\(--bstrip-dock-y\); width: ?72px; \}/);
    assert.doesNotMatch(bare, /\.bonds-toggle/);
    assert.doesNotMatch(bare, /\.gm__bond-list\[hidden\]/);
    for (const token of ['--bonds-peek', '--bslot-w', '--bslot-gap', '--bonds-visible', '--fade-w']) {
      assert.equal(bare.includes(token), false, `${token} left in game.css`);
    }
    // the shop's own fold is `.gm.is-collapsed` and is independent of the bond strip
    assert.doesNotMatch(bare, /\.gm\.is-collapsed \.gm__bonds/);
  });

  test('the strip keeps the 0.3.1 geometry in the open state', () => {
    assert.match(css, /\.gm__bonds \{ position: absolute; left: 50%; transform: translateX\(-50%\); top: 1\.36rem;/);
    assert.match(css, /\.bslot \{ position: relative; display: flex; flex-direction: column; align-items: center; width: \.74rem; \}/);
    assert.match(css, /\.bslot \.bond \{ --disc: \.52rem; \}/);
  });

  test('the strip still scrolls while open (the ‹ › keys are gone, the native box and the mouse drag stay)', () => {
    assert.doesNotMatch(game, /t\('向左滚动盟约'\)|t\('向右滚动盟约'\)/);
    assert.doesNotMatch(js, /bstrip-scroll__arrow/);
    assert.match(css, /\.gm__bonds \.bstrip-scroll \.bstrip \{[^}]*overflow-x: auto/);
    assert.match(css, /\.bstrip-scroll\.is-dragging \{ cursor: grabbing; \}/);
  });
});
