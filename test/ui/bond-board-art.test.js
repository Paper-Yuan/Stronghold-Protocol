// 盟约圆盘的官方材质（UI 移植 B 阶段，PLAN §2.2：components.js 并入 BondDisc board + bondStrip 的 bondBoardKey）。
// 两条不变量：① `bondBoardKey` 能产出的每一个 `<N>_<k>` 都有贴图；② 不传 `board` 时圆盘逐字节回到接入前
// （`.bond__ring` 仍在、无 `.bond__board`、无 `has-board`）—— 盟约四期靠这一条保持零变化。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bondBoardKey } from '../../public/js/ui/bondStrip.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const BOARD_DIR = 'public/ui-art-20261112-r1/img/official/hub/ac/battle/bond_board';

test('bondBoardKey: every key it can emit has a plate on disk', () => {
  const keys = new Set();
  // N = the members the first tier needs (capped at 4); k = members toward it; active → N_N; none → 1_0
  for (const need of [1, 2, 3, 4, 5, 6, 8, 10, 20]) {
    for (const have of [0, 1, 2, 3, 4, 5, 6, 9, 19]) {
      keys.add(bondBoardKey(have, [need], false));
      keys.add(bondBoardKey(have, [need], true));
    }
  }
  keys.add(bondBoardKey(0, [], false));
  assert.ok(keys.size >= 8, `the state space is covered (${[...keys].join(', ')})`);
  for (const k of keys) {
    assert.match(k, /^[1-4]_[0-4]$/, `a well-formed <N>_<k>: ${k}`);
    assert.ok(existsSync(path.join(ROOT, BOARD_DIR, `${k}.png`)), `plate exists: ${k}.png`);
  }
});

test('bondBoardKey: the documented states', () => {
  // no member toward it → the grey 1_0
  assert.equal(bondBoardKey(0, [1], false), '1_0');
  assert.equal(bondBoardKey(0, [3], false), '1_0');
  // active → the full N_N disc
  assert.equal(bondBoardKey(3, [3], true), '3_3');
  assert.equal(bondBoardKey(1, [1], true), '1_1');
  // toward a tier that needs more than 4: scaled into 4 segments
  assert.equal(bondBoardKey(2, [8], false), '4_1');
  // k never reaches N (an active bond is the only full disc)
  for (const need of [2, 3, 4]) for (const have of [0, 1, 2, 3, 4, 5]) {
    const [, k] = bondBoardKey(have, [need], false).split('_').map(Number);
    assert.ok(k < Math.min(4, need), `not full while inactive: need ${need} have ${have} → ${k}`);
  }
  // junk in → the grey disc, never a missing plate
  assert.equal(bondBoardKey(NaN, null, false), '1_0');
  assert.equal(bondBoardKey(-3, [], false), '1_0');
});

test('BondDisc: board draws the plate; no board is byte-for-byte the old disc', () => {
  const src = read('public/js/ui/components.js');
  // the plate is an <img class="bond__board"> in front of the ring, and only when `board` is given
  assert.match(src, /\$\{board \? html`<img class="bond__board" src=\$\{board\} alt="" draggable=\$\{false\} aria-hidden="true" \/>` : null\}/);
  assert.match(src, /onClick && 'is-clickable', board && 'has-board', cls\)\}/);
  // without a board the ring stays and no plate / class appears — so every existing caller is unchanged
  assert.match(src, /<svg class="bond__ring" viewBox="-50 -50 100 100" aria-hidden="true">/);
  assert.match(src, /export function BondDisc\(\{\s*\n\s*name = '', icon, count, layers, temporaryLayers = 0, tier = 0/);
  // 临时层数 shows as an orange +N beside the stack (iso initial)
  assert.match(src, /temporaryLayers > 0\s*\n\s*\? html`<b style="color:#ff9d45" (?:title="临时层数"|title=\$\{t\('临时层数'\)\})>\+\$\{temporaryLayers\}<\/b>` : null/);
});

test('the strip hands the plate to BondDisc, and the Node import stays safe', () => {
  const src = read('public/js/ui/bondStrip.js');
  assert.match(src, /board=\$\{boardUrl\(bondBoardKey\(b\.count, th, !!b\.active\)\)\}/);
  assert.match(src, /board=\$\{boardUrl\('1_0'\)\} tier=\$\{0\}/, 'an off bond gets the grey plate');
  // the art root must NOT be a module-level `new URL(…, location.origin)` — Node has no `location`, and
  // test/ui imports this module directly (it turned 46 bond tests red once).
  assert.doesNotMatch(src, /^const BOARD = new URL\(/m, 'no module-level new URL');
  assert.match(src, /const boardRoot = \(\) => \(globalThis\.location\?\.origin \|\| ''\) \+ '\/ui-art-20261112-r1\/img\/official\/hub\/ac\/battle\/bond_board\/';/);
});
