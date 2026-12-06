// 规程「策略主动技能」面板（协议 2b，handoff/repo-isomerpoi/PROTOCOL-2B.md §6）。
// 面板**只读**服务端字段（usable / reason / usesLeft / cooldownLeft / targets），不自己算任何规则；
// 只发 `g.bandSkill`，**不发 `g.command`**；与 ui/commandPanel.js 同时刻只渲染一套（game.js 挂载处保证）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bandSkillOf, bandSkillMessage, bandSkillMeta, needsTarget } from '../../public/js/ui/bandSkill.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

/** The real shape the server publishes (PROTOCOL-2B §3.3), as captured live from a 规程 PREP frame. */
const ACTIVE = {
  effectId: 'aceffect_band_22', skillId: 'aceffect_band_22', type: 'ACTIVE', bandId: 'band_amiya',
  active: true, level: 1, levels: 1, name: '阿米娅', desc: '【众志合一】…', descRaw: '【众志合一】…',
  cost: 2, availType: 'ROUND_RESET', left: 2, usesLeft: 2, max: 2, cooldownLeft: 0,
  unlocked: true, unlockText: null, unlockHint: null, specialRecruit: false,
  targetType: 'COMMON_CHESS', targetFilter: null, targetFilterType: null, targetTip: '选择一名干员',
  targetScope: null, targets: { uids: [7, 9] }, usable: true, reason: null, seq: 0,
};

test('bandSkillOf: only a real snapshot counts; 盟约 / 无主动技能 give null', () => {
  assert.equal(bandSkillOf({ bandSkill: ACTIVE }), ACTIVE);
  assert.equal(bandSkillOf({ bandSkill: null }), null, 'no active skill → null');
  assert.equal(bandSkillOf({}), null, 'a 盟约 match has no such key');
  assert.equal(bandSkillOf({ bandSkill: {} }), null, 'a snapshot without effectId is not one');
  assert.equal(bandSkillOf({ bandSkill: { effectId: 1 } }), null, 'effectId must be a string');
  assert.equal(bandSkillOf(null), null);
  assert.equal(bandSkillOf(undefined), null);
});

test('g.bandSkill carries EXACTLY the fields its targetType allows (§3.1); a mix is refused', () => {
  assert.deepEqual(bandSkillMessage('NO_TARGET'), {}, 'NO_TARGET sends an empty object');
  assert.deepEqual(bandSkillMessage('NO_TARGET', { uid: 7 }), {}, 'NO_TARGET ignores any pick');
  assert.deepEqual(bandSkillMessage('COMMON_CHESS', { uid: 7 }), { uid: 7 });
  assert.deepEqual(bandSkillMessage('SHOP_SLOT', { slot: 3 }), { slot: 3 });
  assert.deepEqual(bandSkillMessage('MAP_TILE', { row: 4, col: 5 }), { row: 4, col: 5 });
  // the wrong kind of field, or a missing / partial pick, never becomes a message
  assert.equal(bandSkillMessage('SHOP_SLOT', { uid: 7 }), null, 'uid is not a SHOP_SLOT field');
  assert.equal(bandSkillMessage('COMMON_CHESS', { slot: 3 }), null, 'slot is not a COMMON_CHESS field');
  assert.equal(bandSkillMessage('MAP_TILE', { row: 4 }), null, 'a tile needs both row and col');
  assert.equal(bandSkillMessage('COMMON_CHESS'), null);
  assert.equal(bandSkillMessage('COMMON_CHESS', {}), null);
  assert.equal(bandSkillMessage('WEIRD', { uid: 1 }), null, 'an unknown targetType sends nothing');
  assert.equal(bandSkillMessage(null, { uid: 1 }), null);
  // a field the server would read as out of range is not produced here either
  assert.equal(bandSkillMessage('COMMON_CHESS', { uid: 1.5 }), null, 'uid must be an integer');
  assert.equal(bandSkillMessage('COMMON_CHESS', { uid: -1 }), null);
  assert.equal(bandSkillMessage('COMMON_CHESS', { uid: 64 }), null, 'uid is bounded by the protocol (0..63)');
  assert.equal(bandSkillMessage('SHOP_SLOT', { slot: -1 }), null);
  assert.equal(bandSkillMessage('SHOP_SLOT', { slot: 16 }), null, 'this build\'s shop is 0..15');
  assert.equal(bandSkillMessage('MAP_TILE', { row: -1, col: 0 }), null);
  assert.equal(bandSkillMessage('MAP_TILE', { row: 0, col: 256 }), null, 'row/col are bounded by the protocol (0..255)');
  // the bounds themselves are accepted
  assert.deepEqual(bandSkillMessage('SHOP_SLOT', { slot: 0 }), { slot: 0 });
  assert.deepEqual(bandSkillMessage('SHOP_SLOT', { slot: 15 }), { slot: 15 });
  assert.deepEqual(bandSkillMessage('MAP_TILE', { row: 0, col: 255 }), { row: 0, col: 255 });
});

test('needsTarget: only an ACTIVE skill that is not NO_TARGET', () => {
  assert.equal(needsTarget(ACTIVE), true);
  assert.equal(needsTarget({ ...ACTIVE, targetType: 'NO_TARGET' }), false);
  assert.equal(needsTarget({ ...ACTIVE, type: 'PASSIVE', targetType: null }), false);
  assert.equal(needsTarget({ ...ACTIVE, type: 'PASSIVE', targetType: 'COMMON_CHESS' }), false, 'a PASSIVE never asks for a target');
  assert.equal(needsTarget(null), false);
});

test('the meta line reads the server\'s counts: uses first, then cooldown, never a fake 0', () => {
  assert.match(bandSkillMeta(ACTIVE), /2/, 'the remaining uses');
  assert.match(bandSkillMeta({ ...ACTIVE, usesLeft: 0 }), /用完/);
  assert.match(bandSkillMeta({ ...ACTIVE, usesLeft: null, cooldownLeft: 3 }), /3/, 'a COOLDOWN skill shows its cooldown');
  assert.equal(bandSkillMeta({ ...ACTIVE, type: 'PASSIVE', usesLeft: null, cooldownLeft: 0 }), '', 'a PASSIVE has neither');
  assert.equal(bandSkillMeta(null), '');
});

test('the panel is read-only and sends only g.bandSkill — never g.command', () => {
  const src = read('public/js/ui/bandSkill.js');
  // every rule comes from the snapshot; the panel computes nothing
  assert.match(src, /if \(busy \|\| !s\.usable\) return;/, 'the button obeys the server\'s own usable flag');
  assert.match(src, /disabled=\$\{!s\.usable \|\| busy\}/);
  // the only message it can send is the one the action wraps
  assert.match(src, /await actions\.bandSkill\(msg\);/);
  assert.doesNotMatch(src, /actions\.command\(/, 'the new panel never sends the old intent');
  // …and it never builds the old intent either. Comments that mention the transition are fine, so the check runs on the
  // code with comments stripped.
  const code = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /act\('g\.command'/, 'nor does it build the old intent');
  assert.doesNotMatch(code, /['"`]g\.command['"`]/, 'the old intent name appears in no string literal');
  // and the action itself sends g.bandSkill only
  const act = read('public/js/ui/gameActions.js');
  assert.match(act, /bandSkill: \(msg\) => act\('g\.bandSkill', msg && typeof msg === 'object' \? msg : \{\}, \{ sfx: 'confirm' \}\)/);
  // a target-needing skill never fires blind
  assert.match(src, /if \(needsTarget\(s\)\) \{ onAim\?\.\(s\); return; \}/);
  // nothing renders without a snapshot
  assert.match(src, /if \(!s\) return null;/);
});

test('the panel imports nothing closure-ui owns (hud.js / components.js are read-only for me)', () => {
  const src = read('public/js/ui/bandSkill.js');
  assert.doesNotMatch(src, /from '\.\/hud\.js'/, 'no dependency on hud.js');
  // components.js / gameComponents.js are used through their existing exports only
  assert.match(src, /import \{ html, Icon, MicroLabel \} from '\.\/components\.js';/);
  assert.match(src, /import \{ BandIcon, RichText \} from '\.\/gameComponents\.js';/);
});

test('the failure codes are the existing ones: the panel forwards the server\'s code, it invents none', () => {
  const src = read('public/js/ui/bandSkill.js');
  assert.match(src, /onError\?\.\(e\?\.code \|\| 'BAD_MSG'\);/, 'the server\'s own code is surfaced');
  // §6.1: ALREADY / RATE / NO_FUNDS / WRONG_PHASE / BAD_TARGET / BAD_TILE / BAD_MSG — no new code is minted here
  for (const code of ['ALREADY', 'RATE', 'NO_FUNDS', 'WRONG_PHASE', 'BAD_TILE']) {
    assert.doesNotMatch(src, new RegExp(`['"\`]${code}['"\`]`), `the panel never mints ${code}`);
  }
});
