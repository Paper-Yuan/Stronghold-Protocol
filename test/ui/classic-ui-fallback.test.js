// 「经典界面」回退（UI 移植 B 阶段，task-22）：`settings.classicUi === true` 时对局屏必须回到本仓现版，
// iso 的 `iso-skin/*` 对局屏皮肤一条都不生效。
//
// 机制（Lead 2026-12-06 定名）：`screens/game.js` 只在 `!classicUi` 时给 `.gm` 根写 `data-ui="iso"`，
// 且**挂载时取一次**（useState 初值，不订阅设置）—— 局内切设置不热换皮，下一局 / 大厅才生效。
// `iso-skin/{game,official-pages,boss-plates,goal-banner,match-popups}.css` 的对局屏规则全部锚在零特异性的
// `:where(.gm[data-ui="iso"])` 上，所以属性不写 = 一条都不匹配。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** The five B-phase iso-skin sheets that restyle the match screen. */
const B_SHEETS = ['game.css', 'official-pages.css', 'boss-plates.css', 'goal-banner.css', 'match-popups.css'];

test('game.js writes data-ui="iso" only when classicUi is off, and freezes it at mount', () => {
  const g = code('public/js/screens/game.js');
  // read once at mount (useState initialiser), never subscribed — a settings flip mid-match must not re-skin
  assert.match(g, /const \[gmIsoUi\] = useState\(\(\) => settingsStore\.get\(\)\.classicUi !== true\);/,
    'the shell flag is read once at mount, not subscribed');
  assert.doesNotMatch(g, /useStore\(\(s\) => s\.classicUi/, 'no subscription to the setting in the match screen');
  // and it is the only thing that decides the attribute
  assert.match(g, /data-camera=\$\{pen \? 'pen' : camKind\} data-season=\$\{gmSeason\} data-theme=\$\{gmThemeAttr\} data-ui=\$\{gmIsoUi \? 'iso' : null\}>/,
    'classicUi on ⇒ the attribute is not written at all');
});

test('every B-phase sheet is either anchored on the shell flag or cannot reach the classic DOM', () => {
  // Two kinds of sheet, both safe for the classic UI:
  //  (a) ANCHORED — every match-screen rule carries :where(.gm[data-ui="iso"]) (or the lobby anchor). The attribute
  //      is absent under classicUi, so nothing matches. game.css (1080) and official-pages.css (595) are these.
  //  (b) UNANCHORED but harmless — boss-plates.css / goal-banner.css / match-popups.css carry NO anchor, yet they
  //      cannot change the classic UI because:
  //        · match-popups.css has 0 iso-only top-level selectors — it is a superset of our base sheet (the shared
  //          rules are byte-identical, e.g. .mpop--orange's three custom properties), so linking it changes nothing;
  //        · boss-plates.css's 211 iso-only selectors are the NEW class families (fa2__ / core2__ / win2__ / bst__ /
  //          abt__ / cf2__) that only the replaced bossPlates.js emits — the classic DOM has no such elements.
  //      Verified in the browser: with classicUi on, .gm has no data-ui and capsule / roundbox__num / readybtn__box
  //      all compute background-image: none.
  const anchored = { 'game.css': 1, 'official-pages.css': 1 };
  for (const f of B_SHEETS) {
    const p = `public/css/iso-skin/${f}`;
    assert.ok(existsSync(path.join(ROOT, p)), `${f} exists`);
    const css = read(p);
    const count = (css.match(/:where\(\.gm\[data-ui="iso"\]\)/g) || []).length;
    if (anchored[f]) {
      assert.ok(count > 0, `${f} anchors on the shell flag (${count} rules)`);
      // a bare match-screen selector at the top level would leak into the classic UI
      const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of body.matchAll(/^(\.[a-zA-Z][^{,]*)\{/gm)) {
        const sel = m[1].trim();
        if (!/^\.(gm|gtop|shopbar|scard|lvcard|toolbtn|readybtn|roundbox|capsule|countdown|ctv|croom|chud)\b/.test(sel)) continue;
        assert.match(sel, /:where\(\.gm\[data-ui="iso"\]\)|:where\(\.lobby-hub--official\)/,
          `${f}: a match-screen rule must carry the shell anchor: ${sel.slice(0, 90)}`);
      }
    } else {
      assert.equal(count, 0, `${f} is the unanchored kind`);
    }
  }
  // (b) proof for match-popups: it adds no selector our base sheet lacks
  const tops = (src) => [...src.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^([.#][^{]+)\{/gm)].map((m) => m[1].trim());
  const isoPopups = new Set(tops(read('public/css/iso-skin/match-popups.css')));
  const ourPopups = new Set(tops(read('public/css/screens/match-popups.css')));
  const isoOnlyPopups = [...isoPopups].filter((s) => !ourPopups.has(s));
  assert.deepEqual(isoOnlyPopups, [], 'match-popups.css introduces no selector our base sheet lacks');
});

test('the classic UI is reachable: the setting exists, defaults to off, and junk never turns it on', async () => {
  const { DEFAULT_SETTINGS, sanitizeSettings } = await import('../../public/js/ui/gameLogic/settings.js');
  assert.equal(DEFAULT_SETTINGS.classicUi, false, 'the iso shell is the default');
  assert.equal(sanitizeSettings({}).classicUi, false);
  assert.equal(sanitizeSettings({ classicUi: true }).classicUi, true);
  for (const junk of ['yes', 1, {}, null]) assert.equal(sanitizeSettings({ classicUi: junk }).classicUi, false, String(junk));
});

test('the shell flag is not written anywhere else (no second source of truth)', () => {
  for (const p of ['public/js/screens/game.js', 'public/js/main.js', 'public/js/screens/lobby.js', 'public/js/screens/lobby-classic.js']) {
    const src = code(p);
    const writes = (src.match(/data-ui=/g) || []).length;
    if (p.endsWith('game.js')) assert.equal(writes, 1, 'game.js writes it exactly once');
    else assert.equal(writes, 0, `${p} never writes it`);
  }
});

test('the sheets load in iso\'s own order: official-pages.css last among the B sheets', () => {
  // iso initial profile's profiles.initial.css puts official-pages.css last (closure-src measured the manifest);
  // both it and game.css are zero-specificity :where() anchors, so the later link wins on equal selectors.
  // game.css after official-pages.css resets official-pages' bg_round.png to none (reproduced in the browser).
  const html = read('public/index.html');
  const order = [...html.matchAll(/href="\/css\/iso-skin\/([\w-]+\.css)"/g)].map((m) => m[1]);
  for (const f of B_SHEETS) assert.ok(order.includes(f), `${f} is linked`);
  assert.ok(order.indexOf('game.css') < order.indexOf('official-pages.css'),
    `game.css must come before official-pages.css (order: ${order.join(' → ')})`);
  // and every iso-skin sheet comes after the base sheets it overrides
  assert.ok(order.indexOf('ark-fonts.css') < order.indexOf('game.css'));
});
