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

test('only closure + collapsed mounts it; initial never loads PIXI for it', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  // not enabled → nothing rendered at all, and the effect returns before touching PIXI
  assert.match(src, /if \(!enabled\) return null;/, 'initial renders nothing');
  assert.match(src, /if \(!enabled\) \{ setFailed\(false\); return undefined; \}/, 'initial never calls ensurePixi');
  // the caller gates it on the theme AND the collapsed state
  const shop = read('public/js/ui/shopBar.js');
  assert.match(shop, /<\$\{ShopUpFigure\} enabled=\$\{closure\} \/>/, 'shopBar passes the closure theme flag');
  // and it sits inside the collapsed branch (`if (collapsed) { … }`), so it never mounts while the bar is open
  const collapsedBranch = shop.slice(shop.indexOf('if (collapsed) {'), shop.indexOf('const hk = '));
  assert.match(collapsedBranch, /<\$\{ShopUpFigure\} enabled=\$\{closure\} \/>/, 'only in the collapsed tab');
  // initial (closure = false) → ShopUpFigure returns null before touching PIXI (asserted above)
});

test('lifecycle: load on mount, unload on unmount / theme switch / leaving the match', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  assert.match(src, /await PIXI\.Assets\.load\(SHOP_UP_SKEL\)/);
  assert.match(src, /globalThis\.PIXI\?\.Assets\?\.unload\?\.\(SHOP_UP_SKEL\)/, 'the skeleton is unloaded, not left resident');
  assert.match(src, /if \(app\) app\.destroy\(false, \{ children: true \}\);/);
  assert.match(src, /\}, \[enabled\]\);/, 'the effect re-runs when the theme / collapsed state changes');
  // the effect's cleanup is what unloads — so unmount (leaving the match) frees it too
  assert.match(src, /return \(\) => \{[\s\S]*?dead = true;[\s\S]*?unload/);
});

test('a load failure only warns and falls back to the static plate — the shop is never blocked', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  assert.match(src, /console\.warn\('\[closure shop figure\]'/);
  assert.match(src, /if \(!dead\) setFailed\(true\);/);
  assert.match(src, /if \(failed\) return html`<img class="shopbar-tab__figure is-static" src=\$\{SHOP_UP_STATIC\}/,
    'the static plate takes the same slot');
});

test('it does NOT go through the unit-model Spine LRU (validSpine requires .skel)', () => {
  const src = code('public/js/ui/shopUpFigure.js');
  assert.doesNotMatch(src, /assets\.spine\.acquire|assets\.spine\.release/, 'not the .skel LRU');
  // and assets.js is untouched by this feature
  assert.doesNotMatch(code('public/js/assets.js'), /shopUpFigure|SHOP_UP_SKEL/);
});
