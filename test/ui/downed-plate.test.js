// 「协议已失效」 (ui/downedPlate.js, css/screens/game.css .downm): when it is due, the official art, the project's Modal,
// the wiring in screens/game.js and the stylesheet's rules. In a browser: test/ui/downed-plate.e2e.test.js.
//
// UI 移植 B 阶段（整组件替换，Lead 2026-12-06 裁决 ①，参照 REFERENCE）：iso initial 版用**官方贴图**取代我方原先
// 自绘的像素脸（`PIX` / `pixPath` 两个导出随之删除，全仓无其它 import 方），并加入两段式时序
// （`DOWNED_WAIT_MS` / `DOWNED_GAP_MS`）与 `holdBlob` 预载。这是「按原版」的有意变更，不是回归。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const D = await import('../../public/js/ui/downedPlate.js');

const pub = (others) => ({ players: [{ playerId: 'me', alive: false }, ...others] });

test('downedDue: the own alive turning false with a teammate still in; not a reload, a spectator seat or the team\'s end', () => {
  const mate = [{ playerId: 'b', alive: true }];
  assert.equal(D.downedDue({ was: true, alive: false, spectator: false, pub: pub(mate), myId: 'me' }), true);
  assert.equal(D.downedDue({ was: undefined, alive: false, spectator: false, pub: pub(mate), myId: 'me' }), false, 'a reload that finds me out');
  assert.equal(D.downedDue({ was: false, alive: false, spectator: false, pub: pub(mate), myId: 'me' }), false, 'already out');
  assert.equal(D.downedDue({ was: true, alive: true, spectator: false, pub: pub(mate), myId: 'me' }), false);
  assert.equal(D.downedDue({ was: true, alive: false, spectator: true, pub: pub(mate), myId: 'me' }), false, 'a spectator seat');
  assert.equal(D.downedDue({ was: true, alive: false, spectator: false, pub: pub([{ playerId: 'b', alive: false }]), myId: 'me' }), false, 'nobody left: the match ends');
});

test('the faces are the official art now, not our own pixel drawings (the whole-component replacement)', () => {
  // the two self-drawn exports are gone with the component
  assert.equal(D.PIX, undefined, 'our PIX table is gone');
  assert.equal(D.pixPath, undefined, 'our pixPath is gone');
  // and nothing else in the repo imported them (checked across public/js and test/ui)
  const js = read('public/js/ui/downedPlate.js');
  assert.doesNotMatch(js, /Object\.freeze\(\{[\s\S]*?calm:/, 'no pixel-face table in the module');
  assert.doesNotMatch(js, /<path d=\$\{pixPath/, 'no pixel path rendered');
  // iso's own two-stage timing is exported
  assert.equal(typeof D.DOWNED_WAIT_MS, 'number');
  assert.equal(typeof D.DOWNED_GAP_MS, 'number');
});

test('the official map, the project\'s Modal, no drawn crest; not ready without the art', () => {
  const js = read('public/js/ui/downedPlate.js');
  assert.ok('settle/settlemen_personal_fail' in JSON.parse(read('data/assets.json')).ui);
  // UI 移植 B 阶段：iso 那版的 Modal 多带 `closeOnBackdrop=${false}`（点背景不关）与 `tone="red"`，
  // 并且把两颗按钮放在 Modal **外面**（`.downm__btns`），所以 `onClose` 仍是 `watch`。
  assert.match(js, /<\$\{Modal\} open=\$\{open\} onClose=\$\{watch\} closeOnBackdrop=\$\{false\}/, 'focus trap and Esc, backdrop does not close');
  assert.match(js, /data-autofocus=\$\{true\} onClick=\$\{watch\}/, '继续观战 has the focus');
  // the face is official art now (robo_head + icon_dead), set as CSS custom properties from ui-art
  assert.match(js, /'--down-head': 'outer\/robo_head'/, 'the calm face is the official robo_head');
  assert.match(js, /'--down-dead': 'battle\/icon_dead'/, 'the knocked-out face is the official icon_dead');
  assert.equal(D.downedArtReady(), false, 'in Node (no Image) it never turns ready');
});

test('screens/game.js: the dialog once the own alive turns false from real data; 离开模拟 opens the exit dialog', () => {
  const g = read('public/js/screens/game.js');
  assert.match(g, /if \(!spectator && !priv && !meP\) return;/);
  assert.match(g, /if \(downedArtReady\(\) && downedDue\(\{ was, alive, spectator, pub, myId \}\)\) setDowned\(true\);/);
  assert.match(g, /<\$\{DownedPlate\} open=\$\{downed\} onWatch=\$\{\(\) => setDowned\(false\)\} onLeave=\$\{\(\) => \{ setDowned\(false\); setExitOpen\(true\); \}\} \/>/);
});

test('the stylesheet: keyframes defined, text follows 文字大小, reduced motion stops it, the project\'s rules', () => {
  const css = read('public/css/screens/game.css');
  // The plate's own rules, by selector: game.css's later sections (the 超限 HUD) keep the px chrome sizes that
  // test/ui/text-scale.test.js leaves alone, and where a section ends is not this test's business.
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(([, selector, body]) => ({ selector: selector.trim(), body }))
    .filter((r) => /(^|[\s,])\.(modal\.downm-veil|modal__box\.downm|downm|downm__[\w-]+)/.test(r.selector));
  assert.ok(rules.length >= 10, `the plate's rules (${rules.length})`);
  for (const n of ['downm-shake', 'downm-in']) assert.match(css, new RegExp(`@keyframes ${n} \\{`), n);
  for (const r of rules) {
    for (const m of r.body.matchAll(/font-size:\s*([^;]+);/g)) assert.match(m[1], /var\(--t\)/, `${r.selector}: ${m[1]}`);
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n\s+\.downm__face\.is-out, \.downm__title \{ animation: none; \}/);
  assert.doesNotMatch(rules.map((r) => r.body).join('\n'), /!important|:has\(|--t\s*:/);
});
