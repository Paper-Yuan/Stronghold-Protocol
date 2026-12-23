// closure 商店收起态立绘（UI 移植 B 阶段，Lead 2026-12-06 选 ①）：只在 closure + 收起态挂载，裸加载 + 卸载时 unload。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOP_UP_SKEL, SHOP_UP_ATLAS, SHOP_UP_STATIC } from '../../public/js/ui/shopUpFigure.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('the three art files the figure names exist on disk', () => {
  for (const u of [SHOP_UP_SKEL, SHOP_UP_ATLAS, SHOP_UP_STATIC]) {
    assert.ok(u.startsWith('/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure/spine/'), u);
    assert.ok(existsSync(path.join(ROOT, 'public', u.slice(1))), u);
  }
  assert.match(SHOP_UP_SKEL, /\.json$/, 'the theme skeleton is a Spine 3.8 JSON export');
});

test('only closure mounts it; initial never loads PIXI for it', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  // not enabled → nothing rendered at all, and the effect returns before touching PIXI
  assert.match(src, /if \(!enabled\) return null;/, 'initial renders nothing');
  assert.match(src, /if \(!enabled\) \{ setFailed\(false\); return undefined; \}/, 'initial never calls ensurePixi');
  // mount 1: the collapsed tab — gated on the theme AND the collapsed state
  const shop = read('public/js/ui/shopBar.js');
  assert.match(shop, /<\$\{ShopUpFigure\} enabled=\$\{closure\} \/>/, 'shopBar passes the closure theme flag');
  // and it sits inside the collapsed branch (`if (collapsed) { … }`), so it never mounts while the bar is open
  const collapsedBranch = shop.slice(shop.indexOf('if (collapsed) {'), shop.indexOf('const hk = '));
  assert.match(collapsedBranch, /<\$\{ShopUpFigure\} enabled=\$\{closure\} \/>/, 'only in the collapsed tab');
  // mount 2: the room — only under closure, and only inside the match screen's double gate
  const room = read('public/js/ui/closureShopRoom.js');
  assert.match(room, /<\$\{ShopUpFigure\} enabled=\$\{true\} cls="croom__fig" box=\$\{ROOM_FIG\.box\} fig=\$\{ROOM_FIG\.fig\}(?: cue=\$\{[^}]+\})? \/>/);
  const game = read('public/js/screens/game.js');
  assert.match(game, /gmClosure \? html`<\$\{ClosureShopRoom\} collapsed=\$\{barCollapsed\}[^`]*\/>` : null\}/,
    'the room is behind the double gate (initial / 盟约 never mount it)');
});

test('the two mounts use their own box and feet (collapsed tab vs the room)', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  // the collapsed tab keeps iso's BOX_W / ORIGIN / SCALE as the defaults
  assert.match(src, /const TAB_BOX_W = 162;/);
  assert.match(src, /const TAB_ORIGIN = \{ x: 90, y: 220 \};/);
  assert.match(src, /const TAB_SCALE = 0\.36;/);
  // the room uses the original's box 272 and feet 171.5 / 185 at scale 0.432 (acClosureShop.js:105-112)
  assert.match(src, /const ROOM_BOX_W = 272;/);
  assert.match(src, /const ROOM_ORIGIN = \{ x: 171\.5, y: 185 \};/);
  assert.match(src, /const ROOM_SCALE = 0\.432;/);
  assert.match(src, /export const ROOM_FIG = Object\.freeze\(\{ box: ROOM_BOX_W, fig: Object\.freeze\(\{ x: ROOM_ORIGIN\.x, y: ROOM_ORIGIN\.y, scale: ROOM_SCALE \}\) \}\);/);
  // the effect keys on the geometry, so a mount point change rebuilds the skeleton instead of re-fitting the old one
  assert.match(src, /const figKey = `\$\{box\}:\$\{fig\.x\}:\$\{fig\.y\}:\$\{fig\.scale\}`;/);
  assert.match(src, /\}, \[enabled, figKey\]\);/);
});

test('lifecycle: load on mount, unload on unmount / theme switch / leaving the match', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  assert.match(src, /await PIXI\.Assets\.load\(SHOP_UP_SKEL\)/);
  assert.match(src, /globalThis\.PIXI\?\.Assets\?\.unload\?\.\(SHOP_UP_SKEL\)/, 'the skeleton is unloaded, not left resident');
  assert.match(src, /if \(app\) app\.destroy\(false, \{ children: true \}\);/);
  assert.match(src, /\}, \[enabled, figKey\]\);/, 'the effect re-runs when the theme / mount point changes');
  // the effect's cleanup is what unloads — so unmount (leaving the match) frees it too
  assert.match(src, /return \(\) => \{[\s\S]*?dead = true;[\s\S]*?unload/);
});

test('a load failure only warns and falls back to the static plate — the shop is never blocked', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  assert.match(src, /console\.warn\('\[closure shop figure\]'/);
  assert.match(src, /if \(!dead\) setFailed\(true\);/);
  // the static plate takes the same slot **and the same class** the canvas would have had, so either mount point
  // keeps its CSS size (the room's `.croom__fig` and the tab's `.shopbar-tab__figure` alike)
  assert.match(src, /if \(failed\) return html`<img class=\$\{`\$\{cls\} is-static`\} src=\$\{SHOP_UP_STATIC\}/,
    'the static plate takes the same slot');
});

test('it does NOT go through the unit-model Spine LRU (validSpine requires .skel)', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  assert.doesNotMatch(src, /assets\.spine\.acquire|assets\.spine\.release/, 'not the .skel LRU');
  // and assets.js is untouched by this feature
  assert.doesNotMatch(code('public/js/assets.js'), /shopUpFigure|SHOP_UP_SKEL/);
});
