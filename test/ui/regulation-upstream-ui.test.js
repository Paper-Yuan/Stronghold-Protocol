// 规程版本限定的上游界面代（task-7 阶段 A）—— 门控与「盟约不变」的静态证明。
// 业主 2026-12-06 裁决：上游 v0.4.2 的规程界面代只在规程版本生效，盟约四期的 DOM / 样式 / 行为逐字节不变。
// 门控是 lobby 根的 `data-season`（seasonOf(version)）加设置「经典界面」(settings.classicUi)：只有规程版本带
// data-season="act3autochess"，上游 CSS 的 `.lobby-hub[data-season=…]` 作用域因此天然不匹配盟约大厅。
// handoff/regulation-upstream-ui/INVENTORY.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../public/js/ui/gameLogic/settings.js';
import { seasonOf } from '../../public/js/versions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
/**
 * The tree this build's own files are compared against: the **merge base** (f07b89650, pre-0.4.2), NOT HEAD — the
 * stage-A checkpoint cd40c5082 committed these very files, so a HEAD comparison would see this build's own work and
 * report it as a collision.
 */
const BASE = 'f07b89650';
const head = (p) => execFileSync('git', ['cat-file', 'blob', `${BASE}:${p}`], { cwd: ROOT, maxBuffer: 1e8, encoding: 'utf8' });
const tag = (p) => execFileSync('git', ['cat-file', 'blob', `v0.4.2:${p}`], { cwd: ROOT, maxBuffer: 1e8, encoding: 'utf8' });
const LOBBY = 'public/js/screens/lobby-classic.js';
const LOBBY_SHELL = 'public/js/screens/lobby.js';
const CSS = 'public/css/screens/lobby.css';
const SETTINGS = 'public/js/ui/gameLogic/settings.js';
/**
 * The upstream block inside our lobby.css. It is deliberately placed AHEAD of this file's own last reduce-motion block
 * (so it does not run to EOF), and it contains `/* ====` banners of its own — so it is located by its header and the
 * byte length of the v0.4.2 source it was ported from, not by the next banner.
 */
const upstreamBlockText = (() => {
  const src = tag('public/css/screens/lobby.css');
  const lines = src.split('\n');
  return lines.slice(lines.findIndex((l) => l.includes('规程·序列Ⅰ') && l.startsWith('/*'))).join('\n').replace(/\s*$/, '');
})();
const appended = () => {
  const s = read(CSS);
  const from = s.indexOf('规程 lobby — upstream v0.4.2');
  return s.slice(from, from + upstreamBlockText.length + 600);
};
const selectors = (css) => [...css.matchAll(/^([^{}\n][^{}]*)\{/gm)].map((m) => m[1].trim()).filter((s) => !s.startsWith('@') && !s.startsWith('/*'));

test('data-season: only a 规程 version carries act3autochess; the four 盟约 versions never do', () => {
  // seasonOf() is the registry's own season (shared/versions.js): 第一期 / 第二期 / 规程
  for (const id of ['act2autochess', 'act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) {
    assert.notEqual(seasonOf(id), 'act3autochess', `${id}: a covenant season never wears the regulation look`);
  }
  assert.equal(seasonOf('act3autochess@V3_1_1'), 'act3autochess', '第三期下半 is the registered 规程 version');
  // 第三期上半 (act3autochess@V3_1) is NOT registered in this build, so seasonOf() falls back to the default season —
  // it must therefore never be treated as 规程 (a later registration would need its data built first).
  assert.notEqual(seasonOf('act3autochess@V3_1'), 'act3autochess', 'an unregistered 规程 id never wears the regulation look');
  // the lobby root writes the upstream look's season (and nothing at all in classic mode / for a 盟约 version)
  assert.match(read(LOBBY), /data-season=\$\{lookSeason\}/);
  assert.match(read(LOBBY), /const season = useStore\(\(s\) => seasonOf\(lobbyVersion\(s\)\)\);/);
});

test('settings.classicUi: added without touching a pre-existing key; default OFF (the upstream look)', () => {
  assert.equal(DEFAULT_SETTINGS.classicUi, false, 'the owner asked for the original regulation look by default');
  assert.equal(sanitizeSettings({}).classicUi, false, 'a profile without the key stays off');
  assert.equal(sanitizeSettings({ classicUi: true }).classicUi, true, 'only an explicit true turns it on');
  assert.equal(sanitizeSettings({ classicUi: 'yes' }).classicUi, false, 'junk stays off');
  assert.equal(sanitizeSettings({ classicUi: false }).classicUi, false);
  // additive: stage A only ever ADDED classicUi. The baseline is the stage-A parent commit (435622ef8) — the checkpoint
  // cd40c5082 committed these very files, so HEAD already contains them, and the merge base f07b89650 predates this
  // build's own compatMode / uiSkin keys. Keys added by LATER tasks (task-9 阶段 2's regulationTheme) are not stage A's
  // and are named out here; the theme gate has its own test (test/ui/regulation-theme.test.js).
  const def = (src) => src.slice(src.indexOf('export const DEFAULT_SETTINGS'), src.indexOf('\n', src.indexOf('export const DEFAULT_SETTINGS')));
  const pairs = (line) => [...line.matchAll(/(\w+): ([^,}]+)/g)].map((m) => `${m[1]}: ${m[2].trim()}`);
  const before = pairs(def(execFileSync('git', ['cat-file', 'blob', '435622ef8:public/js/ui/gameLogic/settings.js'], { cwd: ROOT, maxBuffer: 1e8, encoding: 'utf8' })));
  const after = pairs(def(read(SETTINGS)));
  // every key the pre-stage-A tree had keeps its exact value
  for (const p of before) assert.ok(after.includes(p), `pre-existing key unchanged: ${p}`);
  // and stage A introduces exactly one new key, defaulting to false
  const LATER = ["regulationTheme: 'initial'"];
  assert.deepEqual(after.filter((p) => !before.includes(p) && !LATER.includes(p)), ['classicUi: false'], 'exactly one key added by stage A');
  // and the sanitizer's behaviour for the other keys is untouched: the same input yields the same object minus classicUi
  const probe = { bgm: 0.3, textSize: 'lg', quality: 'ultra', uiSkin: 'crimson-troupe', otherSkins: false };
  const a = sanitizeSettings(probe), b = sanitizeSettings(probe);
  assert.deepEqual(a, b);
  assert.equal(a.bgm, 0.3);
  assert.equal(a.textSize, 'lg');
  assert.equal(a.quality, 'ultra');
  assert.equal(a.uiSkin, 'crimson-troupe');
  assert.equal(a.otherSkins, false);
});

test('the appended lobby.css block: no bare :root override, and no selector this build already used', () => {
  const block = appended();
  assert.ok(block.length > 30000, `the upstream block is appended (${block.length} bytes)`);
  const bareRoot = block.split('\n').filter((l) => /^\s*:root\b/.test(l));
  assert.deepEqual(bareRoot, [], 'no bare :root override — the mint→red swap stays inside the season scope');
  assert.ok(block.includes('--mint-400: var(--reg-red-hi)'), 'the block does carry the regulation token swap');
  // every token redefinition sits under a data-season rule
  const inSeasonRule = /\[data-season="act3autochess"\]\s*\{[^}]*--reg-red:/;
  assert.match(block, inSeasonRule, 'the --reg-* tokens are declared inside .lobby-hub[data-season="act3autochess"]');
  // no selector collides with ours
  const ours = new Set(selectors(head(CSS)));
  const clash = [...new Set(selectors(block))].filter((s) => ours.has(s));
  assert.deepEqual(clash, [], 'the appended selectors never collide with the ones this build already had');
  // and every appended selector is either season-scoped or a class only the regulation paths emit
  const risky = [...new Set(selectors(block))].filter((s) => !/data-season|\.hub-reg|\.rp-|\.reg-|\.hub-center__fist|\.proto-reg-art|\.proto__body\.rp|\.hub-entries--reg/.test(s));
  assert.deepEqual(risky, [], 'nothing in the block can match a 盟约 lobby');
  for (const c of ['hub-center__fist', 'proto-reg-art', 'proto__body.rp', 'hub-entries--reg']) {
    assert.ok(!head(CSS).includes(c), `.${c} is absent from HEAD's sheet — nothing of ours could match it`);
  }
});

test('classicUi fully rolls the upstream look back: the root attribute follows `official`, not the season alone', () => {
  const src = read(LOBBY);
  assert.match(src, /const official = season === REGULATION && !classicUi;/);
  // the attribute the upstream CSS scope keys on must be OFF in classic mode, or the red ground / mint→red tokens stay
  assert.match(src, /const lookSeason = official \? season : null;/, 'the root attribute is the upstream look, not the season');
  assert.match(src, /data-season=\$\{lookSeason\}/);
  assert.match(src, /<\$\{HubBackdrop\} season=\$\{lookSeason\} \/>/);
  assert.match(src, /<\$\{HubTitle\} season=\$\{lookSeason\} \/>/);
  // and nothing else still reads the raw season for the look
  assert.doesNotMatch(src, /data-season=\$\{season\}/, 'the raw season never reaches the root attribute');
});

test('the 规程 briefing keeps 准备就绪 reachable: the enemy list scrolls inside the side column, the ready block is pinned', () => {
  // Owner 2026-12-06: 「规程局内的『准备就绪』被挡住」. Upstream's `.brief--reg .brief__side` is a fixed-height
  // `overflow: hidden` flex column, and a 规程 enemy list runs past 2800px — it pushed `.lo-entry` / `.reg-ready`
  // out of the column while `body` is `overflow: hidden`, so the button could never be reached.
  const css = read('public/css/screens/briefing.css');
  // the enemy list is the scroll container of that column
  assert.match(css, /\.brief--reg \.brief__side > \.brief-enemies \{ flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto;/,
    'the enemy list scrolls inside the side column');
  // and the blocks around it do not shrink, so the ready button stays at the bottom of the visible column
  assert.match(css, /\.brief--reg \.brief__side > \.reg-stage,\s*\n\.brief--reg \.brief__side > \.lo-entry,\s*\n\.brief--reg \.brief__side > \.reg-ready \{ flex: none; \}/,
    'stage / 干员调配 / 准备就绪 keep their height');
  // EVERY rule this fix added is scoped to `.brief--reg`: a 盟约 briefing (`.screen.brief`) matches none of them
  const added = execFileSync('git', ['diff', '--', 'public/css/screens/briefing.css'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 })
    .split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1).trim())
    .filter((l) => l && !l.startsWith('/*') && !l.startsWith('*') && !l.startsWith('//'));
  const unscoped = added.filter((l) => /[^{}]*\{/.test(l) && !/^\.brief--reg\b/.test(l) && l !== '}' && !/^\s/.test(l));
  assert.deepEqual(unscoped, [], 'no rule of this fix can match a 盟约 briefing');
  // and nothing before it moved: the ported upstream block is still intact above
  assert.match(css, /\.brief--reg \.brief__side \{\s*\n\s*display: flex; flex-direction: column; gap: \.06rem; overflow: hidden;/,
    'the ported upstream rule is still there, unchanged');
});

test('the two lobbies never coexist: classic cards are the else branch of the season gate', () => {
  const src = read(LOBBY);
  assert.match(src, /const official = season === REGULATION && !classicUi;/, 'the gate is season AND not classicUi');
  const at = src.indexOf('${official');
  const reg = src.indexOf('<${RegulationEntries}', at);
  const classic = src.indexOf('data-testid="hub-entries-classic"', at);
  assert.ok(at >= 0 && reg > at && classic > reg, 'RegulationEntries first, the classic three cards as the else branch');
  // the backdrop and the title fall through to this build's own markup for every 盟约 version
  assert.match(src, /if \(season === REGULATION\) return html`<\$\{RegulationBackdrop\} \/>`;\s*return html`<div class="hub-bg"/);
  assert.match(src, /if \(season === REGULATION\) return html`<\$\{RegulationTitle\} \/>`;/);
  // and the regulation-only helpers do nothing at import time
  const i = src.indexOf('export function RegulationEntries');
  assert.ok(i > 0);
  assert.doesNotMatch(src.slice(i, i + 900), /document\.|window\./, 'no import-time DOM side effect');
});

test('the briefing gate: upstream RegulationBriefing only for the 规程 data, and only while 经典界面 is off', () => {
  const dispatch = read('public/js/screens/briefing.js');
  assert.match(dispatch, /if \(classicUi\) return html`<\$\{ClassicBriefingScreen\} \/>`;/);
  const lobbyDispatch = read(LOBBY_SHELL);
  assert.match(lobbyDispatch, /if \(classicUi\) return html`<\$\{ClassicLobbyScreen\} \/>`;/);
  assert.match(lobbyDispatch, /data-season=\$\{seasonAttr\}/);
  const src = read('public/js/screens/briefing-classic.js');
  // both conditions on the one branch; our own BondGroupPicker sits after it, so the two pickers never render together
  assert.match(src, /if \(!classicUi && regulationBriefingLayout\(gd\.config\)\) \{/, 'season gate AND classicUi off');
  const at = src.indexOf('if (!classicUi && regulationBriefingLayout');
  const mine = src.indexOf('<${BondGroupPicker}', at);
  assert.ok(at > 0 && mine > at, 'the upstream briefing returns first; our BondGroupPicker is the fall-through');
  // the upstream picker is the one the regulation briefing uses, and it sends the same g.bondGroup
  assert.match(src, /pickGroup=\$\{\(idx\) => actions\.bondGroup\(idx, pub\.setupRevision \?\? 0\)\}/);
  // regulationBriefingLayout is the data's own family, never a bond id or a mode id
  const layout = read('public/js/ui/regulationBriefing.js');
  assert.match(layout, /export function regulationBriefingLayout\(config\) \{\s*return config\?\.version\?\.family === 'regulation';/);
});

test('the ported files come from the v0.4.2 tag', () => {
  assert.equal(read('public/js/ui/regulationLobby.js'), tag('public/js/ui/regulationLobby.js'), 'regulationLobby.js is byte-identical to v0.4.2');
  // regulationBackdrop keeps the tag's RegulationBackdrop body; the opening-film half is deliberately not ported (C stage)
  const body = (src) => { const i = src.indexOf('export function RegulationBackdrop()'); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
  assert.equal(body(read('public/js/ui/regulationBackdrop.js')), body(tag('public/js/ui/regulationBackdrop.js')));
  assert.doesNotMatch(read('public/js/ui/regulationBackdrop.js'), /^import .*(regulationFilm|prefab\/)/m, 'no art-dependent import in stage A');
  assert.match(read('public/js/ui/regulationBackdrop.js'), /export const REGULATION = 'act3autochess';/);
});

test('no art is required: the regulation ground and glyphs are CSS / inline SVG, absent art just drops out', () => {
  const bd = read('public/js/ui/regulationBackdrop.js');
  // every layer is a localAsset that is null without the extraction, and each is guarded
  for (const name of ['bkg_season_on', 'bg_season_on', 'bg_front_season_on']) {
    assert.ok(bd.includes(`art('${name}')`), `${name} is read through localAsset`);
  }
  assert.match(bd, /\$\{ground \? html`<img[^`]*\/>` : null\}/, 'the ground layer is guarded');
  assert.match(bd, /\$\{pic \? html`<img[^`]*\/>` : null\}/, 'the key art is guarded');
  assert.match(bd, /\$\{skyline \? html`<img[^`]*\/>` : null\}/, 'the skyline is guarded');
  // the drawn layers are always there
  assert.match(bd, /<span class="hub-reg__rays"><\/span>/);
  assert.match(bd, /<span class="hub-reg__scan"><\/span>/);
  // the mode glyphs are inline SVG, never an image
  const lobby = read('public/js/ui/regulationLobby.js');
  assert.match(lobby, /export function RegModeGlyph/, 'RegModeGlyph exists');
  assert.match(lobby, /<svg class=\$\{`rp-glyph/, 'the glyph is an inline svg');
  // this machine has no regulation art group at all
  const groups = JSON.parse(read('data/local-assets.json')).groups || {};
  assert.equal(groups['ui/season/act3autochess'], undefined, 'no regulation art is extracted here — the fallbacks are what shows');
});
