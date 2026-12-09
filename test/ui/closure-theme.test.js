// closure 局内皮肤（UI 移植 B 阶段，Lead 2026-12-06 交办）：ui/closureTheme.js 的纯函数 + 顶栏 / CRT / 准备键的接线契约。
// 门控口径与 test/ui/regulation-theme.test.js 相同：双属性（data-season + data-theme），盟约四期零变化。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closureOn, closureWindowKind, closureTvSprite, closureWindowBack, closureNoChk, tvMode } from '../../public/js/ui/closureTheme.js';
import { seasonOf } from '../../public/js/versions.js';
import { PHASE } from '../../shared/constants.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const ART = 'public/ui-art-20261112-r1/img/official/hub/ac/theme/almighty_closure';

test('closureOn: only 规程 + closure turns the in-match parts on', () => {
  assert.equal(closureOn({ season: 'act3autochess', theme: 'ac_s_closur' }), true);
  assert.equal(closureOn({ season: 'act3autochess', theme: null }), false, 'initial: nothing');
  assert.equal(closureOn({ season: 'act3autochess' }), false);
  assert.equal(closureOn({ season: null, theme: 'ac_s_closur' }), false, 'a 盟约 match, even with the skin selected');
  for (const id of ['act2autochess', 'act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) {
    assert.equal(closureOn({ season: seasonOf(id), theme: 'ac_s_closur' }), false, id);
  }
  assert.equal(closureOn({}), false);
  assert.equal(closureOn(), false);
});

test('the top-bar window kind follows the original closureWindowKind (acClosureHud.js:48-53)', () => {
  assert.equal(closureWindowKind(PHASE.FINAL_ASSAULT), 'boss');
  assert.equal(closureWindowKind(PHASE.HIDDEN_CORE), 'boss');
  assert.equal(closureWindowKind(PHASE.UNITE), 'unite');
  assert.equal(closureWindowKind(PHASE.COMBAT), 'battle');
  assert.equal(closureWindowKind(PHASE.SETTLE), 'battle');
  assert.equal(closureWindowKind(PHASE.PREP), 'rest');
  assert.equal(closureWindowKind(PHASE.ROUND_START), 'rest');
  assert.equal(closureWindowKind(undefined), 'rest');
});

test('the three little TVs and the window plate switch per kind (SPEC §5 P3 / B2 / S2)', () => {
  assert.equal(closureTvSprite('rest'), 'bg_tv_normal');
  assert.equal(closureTvSprite('battle'), 'bg_tv_battle');
  assert.equal(closureTvSprite('unite'), 'bg_tv_battle');
  assert.equal(closureTvSprite('boss'), 'bg_tv_boss');
  assert.equal(closureWindowBack('rest'), 'rest_window_back');
  assert.equal(closureWindowBack('battle'), 'battle_window_back');
  assert.equal(closureWindowBack('unite'), 'battle_window_back');
  assert.equal(closureWindowBack('boss'), 'battle_window_back');
  for (const n of ['bg_tv_normal', 'bg_tv_battle', 'bg_tv_boss', 'rest_window_back', 'battle_window_back']) {
    assert.ok(existsSync(path.join(ROOT, ART, `${n}.png`)), n);
  }
});

test('the two 🔍 buttons hide in combat, as the original does (noChk; SPEC B3 / S7)', () => {
  assert.equal(closureNoChk(PHASE.COMBAT), true);
  assert.equal(closureNoChk(PHASE.UNITE), true);
  assert.equal(closureNoChk(PHASE.FINAL_ASSAULT), true);
  assert.equal(closureNoChk(PHASE.SETTLE), true);
  assert.equal(closureNoChk(PHASE.PREP), false);
  assert.equal(closureNoChk(PHASE.ROUND_START), false);
});

test('the CRT screen mode: count / gear / ready / hidden (acClosureTv.js:43-51)', () => {
  assert.equal(tvMode({ phase: PHASE.PREP, remain: 30 }), 'count');
  // **no clock → the gear** (the server sends deadline 0 for untimed phases: our Countdown renders null then)
  assert.equal(tvMode({ phase: PHASE.PREP, remain: null }), 'gear');
  assert.equal(tvMode({ phase: PHASE.COMBAT, remain: 60, go: true }), 'ready', 'the battle opening plays ▶▶ once');
  assert.equal(tvMode({ phase: PHASE.SETTLE, remain: 0 }), 'ready', 'SETTLE: ▶▶, not the digits');
  assert.equal(tvMode({ phase: PHASE.PREP, remain: 60, ready: true }), 'ready', 'ready and waiting: ▶▶ LOADING');
  assert.equal(tvMode({ phase: PHASE.PREP, remain: 5, ready: true }), 'count', 'but the last 10 s still count');
  assert.equal(tvMode({ phase: PHASE.ROUND_START, remain: 30 }), 'hidden', 'the round popup owns the screen');
  assert.equal(tvMode({ phase: PHASE.PREP, remain: 30, boot: true }), 'gear', 'the gear boots briefly after that');
});

test('the CRT replaces the 7-segment countdown only under closure, and keeps the ready button DOM', () => {
  const hud = read('public/js/ui/hud.js');
  assert.match(hud, /closure \? html`<\$\{ClosureHudCenter\}/, 'the centre has a closure branch');
  assert.match(hud, /noChk=\$\{closureNoChk\(phase\)\}/);
  assert.match(hud, /closure \? html`<\$\{ClosureTv\}/, 'the clock has a closure branch');
  // the default band / countdown stay exactly where they were (the `html` fallback of the same ternary)
  assert.match(hud, /: html`\s*\n\s*<div class=\$\{cx\('gtop__center'/, 'the default centre is the ternary fallback');
  assert.match(hud, /: frozenSecs != null\s*\n\s*\? html`<\$\{Countdown\}/, 'the default countdown is the ternary fallback');
  // the chevrons of the default clock stay on the default path only (closure's CRT has its own ▶▶)
  assert.match(hud, /\$\{!closure && fx\.kind === 'clash' \? html`<\$\{ClockChevrons\}/);
  // the ready toggle is NOT swapped: same button, same aria / disabled, only a class hook
  assert.match(hud, /const btn = html`<button type="button" class=\$\{cx\('readybtn', 'tapx', closure && 'cready', ready && 'is-on', busy && 'is-busy'\)\}/);
  assert.match(hud, /aria-pressed=\$\{ready \? 'true' : 'false'\}/, 'aria-pressed unchanged');
  assert.match(hud, /class=\$\{cx\('readywrap', closure && 'creadywrap'\)\}/);
  // the match screen hands down the same double gate
  assert.match(read('public/js/screens/game.js'), /live=\$\{liveLpNow\} spectator=\$\{spectator\} closure=\$\{gmClosure\}/);
  // the CRT module never draws seven-segment chars
  const tv = read('public/js/ui/closureTheme.js');
  const tvCode = tv.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(tvCode, /class=.seg\b|seg__char|SevenSeg/, 'no seven-segment element in the CRT');
  assert.match(tvCode, /class=\$\{`ctv__d ctv__d--\$\{d\}`\}/, 'each digit is its own bitmap element');
});

test('every bitmap digit the CRT can show has a rule and a file (SPEC P8)', () => {
  const css = read('public/css/screens/regulation-theme.css');
  for (let d = 0; d <= 9; d++) {
    assert.match(css, new RegExp(`\\.ctv__d--${d} \\{[^}]*almighty_closure/${d}\\.png`), `digit ${d} rule`);
    assert.ok(existsSync(path.join(ROOT, ART, `${d}.png`)), `digit ${d} file`);
  }
  // ≤10 s swaps the plate
  assert.match(css, /\.ctv\.is-warn \.ctv__front \{ background-image: url\('[^']*img_tv_last\.png'\); \}/);
});

test('the ready button is dressed by CSS only: btn_ready / btn_cancel + icon_ready / icon_cancel (SPEC P9)', () => {
  const css = read('public/css/screens/regulation-theme.css');
  assert.match(css, /\.readybtn\.cready \{[\s\S]*?border-image: url\('[^']*btn_ready\.png'\) 2 30 2 46 fill/);
  assert.match(css, /\.readybtn\.cready::after \{[\s\S]*?btn_ready_light\.png'\) 10 38 10 54 fill/);
  assert.match(css, /\.readybtn\.cready \.readybtn__box \{[\s\S]*?icon_ready\.png/);
  assert.match(css, /\.readybtn\.cready\.is-on \{[\s\S]*?border-image: url\('[^']*btn_cancel\.png'\) 9 38 9 54 fill/);
  assert.match(css, /\.readybtn\.cready\.is-on \.readybtn__box \{ background-image: url\('[^']*icon_cancel\.png'\)/);
  // the hotkey chip is hidden in the skin (as the original does) but the button keeps its label
  assert.match(css, /\.readybtn\.cready \.readybtn__key \{ display: none !important; \}/);
});

test('the top bar keeps the two 🔍 test ids and the LP tower semantics', () => {
  const tv = read('public/js/ui/closureTheme.js');
  // same test ids as the default HUD, so every e2e that clicks them keeps working
  assert.match(tv, /data-testid="check-player"/);
  assert.match(tv, /data-testid="check-enemy"/);
  assert.match(tv, /aria-label=\$\{btn\.left\.label\}/, 'the left button keeps the default label');
  assert.match(tv, /aria-label=\$\{btn\.right\.label\}/);
  assert.match(tv, /btn\.right\.grey && 'is-grey'/);
  // the LP tower is the same component (its danger / team / pending tones stay), only re-dressed
  assert.match(tv, /<div class="gtopc__lp">\$\{lpEl\}<\/div>/);
  const css = read('public/css/screens/regulation-theme.css');
  assert.match(css, /\.gtopc__lp \.lp--danger \.lp__val \{ color: #ff5a62;/);
  assert.match(css, /\.gtopc__lp \.lp__pend::before \{[\s\S]*?hp_miss_back\.png/, 'the −N sits on hp_miss_back');
});

test('the closure components mount only under the skin: the gate is the theme (2026-12-07 ruling)', () => {
  // hud.js only branches on the `closure` prop the match screen computes — and since the owner's 2026-12-07 ruling the
  // skin follows the player's setting alone (upstream's closure is a UI profile, not a property of the version), so a
  // 盟约 match may wear it. The default theme still mounts none of it.
  const game = read('public/js/screens/game.js');
  assert.match(game, /const gmClosure = gmThemeAttr === 'ac_s_closur';/);
  assert.match(game, /const gmThemeAttr = gmTheme;/);
  // and the theme's own classes never appear as a bare selector in the sheet
  const css = read('public/css/screens/regulation-theme.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/^([^{}@]+)\{/gm)) {
    const sel = m[1].trim();
    if (!/^\.(gtopc|ctv|cready)/.test(sel)) continue;
    assert.match(sel, /data-season="act3autochess"\]\[data-theme="ac_s_closur"\]/, `scoped: ${sel.slice(0, 70)}`);
  }
});

test('all play modes adapt under closure: overlimit speed, zhajing forge packrail, annihilation codex, multi-team HUD', () => {
  const game = read('public/js/screens/game.js');
  const rail = read('public/js/ui/packRail.js');
  const multi = read('public/js/ui/multiHud.js');
  const css = read('public/css/screens/regulation-theme.css');

  // 炸惊：closure 下顶栏胶囊关闭后，PackRail 承担锻造器开关 + 未决定红点；多人房亦保留 packrail
  assert.match(rail, /data-testid="pack-dot"/);
  assert.match(game, /open=\$\{packId === 'zhajing' \? \(forgeInfo \? zjForgeOpen : zjToolsOpen\)/);
  assert.match(game, /alert=\$\{packId === 'zhajing' && !!zjRolledKey\}/);
  assert.match(game, /onOpen=\$\{packId === 'zhajing' \? \(forgeInfo \? toggleForgeHud :/);
  assert.match(game, /<\$\{MultiHud\} pub=\$\{pub\} myId=\$\{myId\} packrail=\$\{packrailEl\} \/>/);
  assert.match(multi, /packrail = null/);

  // 超限 / 湮灭 / 8·12人多人房：closure 下倍速开关退至 CRT 下方、蚀流/图鉴/队伍框/联防条配色统一且全带双属性作用域
  assert.match(css, /\.gtop--closure \.gtop__clock \{ order: 1;/);
  assert.match(css, /\.gtop--closure \.gspeed \{[\s\S]*?order: 2;/);
  assert.match(css, /\.gm__erosion:not\(\.is-endless\)/);
  assert.match(css, /\.rlcodex-btn__mark/);
  assert.match(css, /\.gm-teams \{ --rs-lit: #59F3FE; \}/);
  assert.match(css, /\.gm-unite \{[\s\S]*?--rs-lit: #59F3FE;/);
});
