// 画布商店骨架（task-9 阶段 2）：门控、素材回落、以及「绝不与 DOM 商店同时渲染两套」。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOP_ART, shouldUseCanvasShop, frameSrcFor } from '../../public/js/ui/canvasShop.js';
import { seasonOf } from '../../public/js/versions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

test('the canvas shop is gated on BOTH the 规程 version and the closure skin', () => {
  assert.equal(shouldUseCanvasShop({ season: 'act3autochess', theme: 'ac_s_closur' }), true);
  // initial: the unskinned default, no art at all
  assert.equal(shouldUseCanvasShop({ season: 'act3autochess', theme: null }), false);
  assert.equal(shouldUseCanvasShop({ season: 'act3autochess' }), false);
  // a 盟约 match, even with the skin selected in settings
  for (const id of ['act2autochess', 'act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) {
    assert.equal(shouldUseCanvasShop({ season: seasonOf(id), theme: 'ac_s_closur' }), false, id);
  }
  assert.equal(shouldUseCanvasShop({ season: null, theme: 'ac_s_closur' }), false);
  assert.equal(shouldUseCanvasShop({}), false);
  assert.equal(shouldUseCanvasShop(), false);
});

test('the frame is chosen by tier, and every art file the shop names exists', () => {
  assert.equal(frameSrcFor(1), SHOP_ART.frame);
  assert.equal(frameSrcFor(4), SHOP_ART.frame);
  assert.equal(frameSrcFor(5), SHOP_ART.frameT5);
  assert.equal(frameSrcFor(6), SHOP_ART.frameT6);
  assert.equal(frameSrcFor(7), SHOP_ART.frameT6, 'above t6 keeps the t6 frame');
  for (const [k, url] of Object.entries(SHOP_ART)) {
    assert.ok(url.startsWith('/closure-shop-revision/img/'), `${k} comes from the shop revision: ${url}`);
    assert.ok(existsSync(path.join(ROOT, 'public', url.slice(1))), `${k} exists on disk: ${url}`);
  }
});

test('no art → no canvas shop: the loader reports null and the caller falls back to the DOM shop', () => {
  const src = read('public/js/ui/canvasShop.js');
  // a failed image resolves to null rather than rejecting, and any missing piece drops the whole layer
  assert.match(src, /img\.onerror = \(\) => resolve\(null\);/, 'a failed image never throws');
  assert.match(src, /if \(imgs\.some\(\(i\) => !i\)\) return null;/, 'one missing texture → the whole layer is off');
  // the module draws ONLY a material layer: it never builds shop DOM, so it cannot render a second shop
  assert.doesNotMatch(src, /class=.?shopbar/, 'the module never renders its own shop DOM');
  assert.doesNotMatch(src, /createElement\(['"](?:section|div|button)['"]\)/, 'no DOM shop is constructed here');
  // and it touches no geometry: only drawImage calls
  const draws = [...src.matchAll(/ctx\.drawImage\(/g)].length;
  assert.ok(draws >= 2, `the layer only paints textures (${draws} drawImage calls)`);
});

test('the shop never renders twice: the DOM shop stays the only shop, the canvas is its material layer', () => {
  // game.js still mounts exactly one ShopBar; the canvas layer is not a second shop
  const game = read('public/js/screens/game.js');
  const mounts = (game.match(/<\$\{ShopBar\}/g) || []).length;
  assert.equal(mounts, 1, 'exactly one shop component is mounted');
  assert.doesNotMatch(game, /<\$\{CanvasShop\}/, 'the canvas layer is not mounted as a shop');
});

test('the wiring: the material layer is mounted beside the DOM shop, gated on the same two attributes', () => {
  const game = read('public/js/screens/game.js');
  // it sits in the same showShop branch, right after the DOM shop — never instead of it
  assert.match(game, /onArm=\$\{setArmedCard\} \/>\s*\n\s*<\$\{ShopMaterialLayer\} season=\$\{gmSeason\} theme=\$\{gmThemeAttr\} \/>` : null\}/,
    'the layer follows the DOM shop inside the same branch');
  // and it is handed exactly the two attributes the gate reads — no other condition can turn it on
  assert.match(game, /const gmSeason = gd\.config\?\.version\?\.family === 'regulation' \? 'act3autochess' : null;/);
  assert.match(game, /const gmThemeAttr = gmSeason \? gmTheme : null;/);
  // the layer itself refuses to render unless both are right AND the art loaded
  const shop = read('public/js/ui/canvasShop.js');
  assert.match(shop, /if \(!enabled \|\| !art\) return null;/, 'no art or no gate → nothing rendered at all');
  // and it is inert: aria-hidden, no pointer events (so the DOM shop keeps every click)
  assert.match(shop, /class="cshop-material" ref=\$\{ref\} aria-hidden="true"/);
  const css = read('public/css/screens/regulation-theme.css');
  assert.match(css, /\.gm\[data-season="act3autochess"\]\[data-theme="ac_s_closur"\] \.cshop-material \{\s*\n\s*position: absolute; inset: 0; width: 100%; height: 100%;\s*\n\s*pointer-events: none; z-index: 0;/,
    'the layer takes no pointer events, so the DOM shop keeps every hit area');
  // every card frame is drawn where its own .scard already is — no new layout
  assert.match(shop, /for \(const card of host\.querySelectorAll\('\.scard'\)\)/);
  assert.match(shop, /x: r\.left - base\.left, y: r\.top - base\.top, w: r\.width, h: r\.height, tier,/);
});
