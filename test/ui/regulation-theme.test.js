// 规程主题（task-9 阶段 2）：initial / closure 两套皮肤的 data-season + data-theme 门控。
// 业主 2026-12-06 裁决：`initial` = 原版无皮肤默认外观（不套任何贴图，保持本作自己的规程外观）；`closure` 套
// ui-art-20261112-r1 的 almighty_closure 整套贴图；`iron` 只有缩略图，本轮不接。盟约四期必须逐字节不变。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS, sanitizeSettings, REGULATION_THEMES } from '../../public/js/ui/gameLogic/settings.js';
import { seasonOf } from '../../public/js/versions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const THEME_CSS = 'public/css/screens/regulation-theme.css';

test('settings.regulationTheme: two options, defaults to initial, and junk never turns closure on', () => {
  assert.deepEqual([...REGULATION_THEMES], ['initial', 'closure'], 'only the two skins the owner ruled on');
  assert.equal(DEFAULT_SETTINGS.regulationTheme, 'initial');
  assert.equal(sanitizeSettings({}).regulationTheme, 'initial', 'a profile without the key stays initial');
  assert.equal(sanitizeSettings({ regulationTheme: 'closure' }).regulationTheme, 'closure');
  assert.equal(sanitizeSettings({ regulationTheme: 'iron' }).regulationTheme, 'initial', 'iron is not offered');
  assert.equal(sanitizeSettings({ regulationTheme: true }).regulationTheme, 'initial', 'junk stays initial');
  // additive: the keys that were already there keep their values
  for (const k of ['bgm', 'sfx', 'voice', 'voiceLang', 'uiSkin', 'classicUi', 'textSize', 'compatMode']) {
    assert.equal(sanitizeSettings({})[k], DEFAULT_SETTINGS[k], `pre-existing key unchanged: ${k}`);
  }
});

test('the skin is keyed on BOTH attributes: every styled rule needs data-season AND data-theme; zero bare :root', () => {
  const css = read(THEME_CSS);
  // `@keyframes` 内部的百分比步骤（`0%` / `50%` / `from` / `to`）是**动画关键帧**，不是选择器：它们只在
  // `@keyframes` 块里出现，永远不可能匹配任何元素，也不会作用于盟约局。单独剥掉再判作用域。
  const noKeyframes = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const body = noKeyframes;
  const sels = [...body.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((x) => x && !x.startsWith('@'));
  const styled = sels.filter((x) => x !== '@font-face');
  assert.ok(styled.length > 0, 'the file has styled rules');
  const unscoped = styled.filter((x) => !/data-season="act3autochess"\]\[data-theme="ac_s_closur"\]/.test(x));
  assert.deepEqual(unscoped, [], 'no rule can match a 盟约 screen');
  assert.equal(sels.filter((x) => /^:root\b/.test(x)).length, 0, 'no bare :root override');
  // the theme's own custom properties, if any, are declared on a scoped selector, never on :root
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /:root\s*\{/);
  // the closure components' own classes (.gtopc / .ctv / .croom) are scoped too — never a bare selector
  for (const own of ['.gtopc', '.ctv', '.cready']) {
    const ownRules = styled.filter((x) => x.includes(own));
    assert.ok(ownRules.length > 0, `${own} has rules in the sheet`);
    for (const s of ownRules) assert.match(s, /data-season="act3autochess"\]\[data-theme="ac_s_closur"\]/, `${own} rule is scoped: ${s.slice(0, 80)}`);
  }
});

test('every url() in the theme points at an art file that exists, and the fonts stay out of fonts.css', () => {
  const css = read(THEME_CSS);
  const urls = [...css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(urls.length > 0);
  for (const u of urls) {
    assert.ok(u.startsWith('/ui-art-20261112-r1/') || u.startsWith('/closure-shop-revision/'),
      `the theme only references the two art roots: ${u}`);
    assert.ok(existsSync(path.join(ROOT, 'public', u.slice(1))), `art file exists: ${u}`);
  }
  // the theme fonts are declared here only — the repo's own fonts.css is untouched
  assert.doesNotMatch(read('public/fonts/fonts.css'), /ac-closur/, 'fonts.css never learns the theme families');
  for (const fam of [...css.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1])) {
    assert.match(fam, /^ac-closur-/, `theme font families carry the prefix: ${fam}`);
  }
});

test('the canvas material layer is gone for good: no module, no mount, no rule (QA I-5 / SPEC E6·E7)', () => {
  // The layer's canvas measured [0,0,1388,704] with parent `.gm__hud` — outside `.shopbar`, under the opaque
  // `.shopbar__row` background = the 灰块 the owner reported. The original closure paints cards with CSS
  // (`.scard__bg` / `.scard::before`), so the whole canvas approach was dropped (Lead 2026-12-06).
  assert.equal(existsSync(path.join(ROOT, 'public/js/ui/canvasShop.js')), false, 'the module is deleted');
  assert.equal(existsSync(path.join(ROOT, 'test/ui/canvas-shop.test.js')), false, 'its test is deleted');
  const game = read('public/js/screens/game.js');
  assert.doesNotMatch(game, /<\$\{ShopMaterialLayer\}/, 'nothing mounts the layer');
  assert.doesNotMatch(game, /from '\.\.\/ui\/canvasShop\.js'/, 'nothing imports the module');
  assert.doesNotMatch(read(THEME_CSS), /cshop-material/, 'no rule styles the layer');
  // and the shop revision's own pieces are not left unreferenced by the CSS either
  for (const f of ['bg_empty.png', 'frozen_bg_normal.png', 'frozen_bg_unlock.png', 'refresh_bg_normal.png', 'refresh_icon.png']) {
    const n = (read(THEME_CSS).match(new RegExp(f.replace('.', '\\.'), 'g')) || []).length;
    assert.ok(n <= 1, `${f} is referenced at most once (${n})`);
  }
  // the CSS carries no rules for classes the DOM does not have: since the 2026-12-07 component swap the closure shop is
  // rendered by ui/closureShop.js (its own containers) with the card pieces handed in by ui/shopBar.js
  const shop = read('public/js/ui/closureShop.js');
  const bar = read('public/js/ui/shopBar.js');
  for (const cls of ['cshop__head', 'cshop__tools', 'cshop__status', 'cshop__remain', 'cshop__row']) {
    assert.match(shop, new RegExp(String.raw`class="[^"]*\b${cls}\b`), `closureShop.js renders ${cls}`);
    assert.match(read(THEME_CSS), new RegExp(String.raw`\.${cls}[\s,{:.]`), `the sheet styles ${cls}`);
  }
  for (const cls of ['cshop__cards', 'cshop__item']) {
    assert.match(bar, new RegExp(`'${cls}'`), `shopBar.js hands ${cls} to the closure shop`);
  }
  assert.doesNotMatch(read(THEME_CSS), /cshop__(?:refresh|reload)/, 'no rules for classes the DOM does not have');
});

test('data-theme follows the skin: the lobby gates it by season, the match screen by the setting (2026-12-07)', () => {
  // task-21 (UI port): the lobby's default look is isomerpoi's `initial` shell and the former screen lives on as the
  // 经典界面 fallback (screens/lobby-classic.js, a byte-for-byte copy). The classic assertions below are kept as they
  // were and read that file; the new entry (screens/lobby.js) carries the same gate and is asserted right after, so the
  // rule holds under BOTH looks instead of being relaxed.
  const lobby = read('public/js/screens/lobby-classic.js');
  // the lobby: the attribute is null unless the season is 规程
  assert.match(lobby, /const regTheme = useStore\(\(s\) => \(s\.regulationTheme === 'closure' \? 'ac_s_closur' : null\), Object\.is, settingsStore\);/);
  assert.match(lobby, /const themeAttr = season === REGULATION \? regTheme : null;/, 'a 盟约 lobby never carries data-theme');
  assert.match(lobby, /data-season=\$\{lookSeason\} data-theme=\$\{themeAttr\}/);
  // the default (iso initial) lobby: same two attributes on its root, same gate — data-season is null for a 盟约
  // version (seasonOf(id) is 'act3autochess' only for 规程), and data-theme is the closure skin or null
  const shell = read('public/js/screens/lobby.js');
  assert.match(shell, /const seasonAttr = seasonOf\(lobbyVersion\(store\.get\(\)\)\) === 'act3autochess' \? 'act3autochess' : null;/,
    'the iso shell writes data-season only for a 规程 version');
  assert.match(shell, /const themeAttr = useStore\(\(s\) => \(s\.regulationTheme === 'closure' \? 'ac_s_closur' : null\), Object\.is, settingsStore\);/);
  assert.match(shell, /data-season=\$\{seasonAttr\} data-theme=\$\{themeAttr\}/);
  // and the classic look is what 经典界面 brings back
  assert.match(shell, /if \(classicUi\) return html`<\$\{ClassicLobbyScreen\} \/>`;/, 'classicUi returns the classic lobby');
  // the match screen (owner's ruling of 2026-12-07: the skin follows the player's setting alone, as upstream's closure is a
  // UI profile rather than a property of the version — so a 盟约 match may wear it too). `data-season` stays the skin's
  // scope name: the pair is written whenever that skin is on, and a match without the skin carries neither attribute.
  const game = read('public/js/screens/game.js');
  assert.match(game, /const gmSeasonVersion = gd\.config\?\.version\?\.family === 'regulation' \? 'act3autochess' : null;/);
  assert.match(game, /const gmThemeAttr = gmTheme;/);
  assert.match(game, /const gmSeason = gmSeasonVersion \|\| \(gmThemeAttr \? 'act3autochess' : null\);/,
    'the skin writes the pair for any version, the default theme writes neither');
  assert.match(game, /const gmClosure = gmThemeAttr === 'ac_s_closur';/, 'closure is the theme alone');
  assert.match(game, /data-camera=\$\{pen \? 'pen' : camKind\} data-season=\$\{gmSeason\} data-theme=\$\{gmThemeAttr\}/);
  // the four 盟约 versions still carry no 规程 season of their own
  for (const id of ['act2autochess', 'act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) {
    assert.notEqual(seasonOf(id), 'act3autochess', id);
  }
});

test('initial applies no art: with no data-theme the theme sheet matches nothing', () => {
  // the sheet is linked from index.html, but nothing in it can apply without both attributes
  assert.match(read('public/index.html'), /<link rel="stylesheet" href="\/css\/screens\/regulation-theme\.css" \/>/);
  const css = read(THEME_CSS);
  // no rule keys on data-season alone (that would paint a 规程 screen even on initial);
  // `@keyframes` 步骤（0% / 50% / from / to）不是选择器，先剥掉
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const sels = [...body.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim())
    .filter((x) => x && x !== '@font-face' && !x.startsWith('@'));
  for (const s of sels) {
    assert.match(s, /data-theme="ac_s_closur"/, `initial (no data-theme) never matches: ${s}`);
  }
  // the settings entry offers exactly the two skins, with the selector's own thumbnails
  const settings = read('public/js/ui/settings.js');
  assert.match(settings, /thumbnail_ac_n_initial\.png/);
  assert.match(settings, /thumbnail_ac_s_closur\.png/);
  assert.doesNotMatch(settings, /thumbnail_ac_n_iron\.png/, 'iron is not offered');
  assert.match(settings, /仅规程/, 'the hint says it only affects 规程');
});
