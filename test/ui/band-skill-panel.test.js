// 规程「策略主动技能」面板（协议 2b，handoff/repo-isomerpoi/PROTOCOL-2B.md §6）。
// 面板**只读**服务端字段（usable / reason / usesLeft / cooldownLeft / targets），不自己算任何规则；
// 只发 `g.bandSkill`，**不发 `g.command`**；与 ui/commandPanel.js 同时刻只渲染一套（game.js 挂载处保证）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bandSkillOf, bandSkillMessage, bandSkillMeta, needsTarget, bandSkillUse,
  bandSkillAimKind, bandSkillAimTargets, bandSkillAimOpen, bandSkillAimMessage } from '../../public/js/ui/bandSkill.js';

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

test('failures need no handling here: act() toasts the existing ERR_TEXT, and this panel adds no i18n at all', () => {
  const src = read('public/js/ui/bandSkill.js');
  // PROTOCOL-2B §6.1: ALREADY / RATE / NO_FUNDS / WRONG_PHASE / BAD_TARGET / BAD_TILE / BAD_MSG are all existing
  // entries, surfaced by `act()` → `toastError(err)` → shared/constants.js ERR_TEXT. The panel neither catches nor mints.
  assert.match(src, /try \{ await actions\.bandSkill\(msg\); \} finally \{ setBusy\(false\); \}/,
    'no catch: act() never throws, it toasts the failure itself');
  assert.doesNotMatch(src, /onError/, 'no error callback is needed');
  // the codes are named in the comments, so the check runs on the code with comments stripped
  const code = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const c of ['ALREADY', 'RATE', 'NO_FUNDS', 'WRONG_PHASE', 'BAD_TARGET', 'BAD_TILE', 'BAD_MSG']) {
    assert.doesNotMatch(code, new RegExp(`['"\`]${c}['"\`]`), `the panel never mints ${c}`);
  }
  // …and it introduces no new msgid: every label comes from COMMAND_LABELS, so `N_(` appears nowhere
  assert.doesNotMatch(src, /N_\(/, 'no new i18n entry is introduced');
  assert.match(src, /import \{ COMMAND_LABELS \} from '\.\/commandModel\.js';/);
  // the existing entries really do cover all seven codes (shared/constants.js ERR_TEXT)
  const errText = read('shared/constants.js');
  for (const code of ['ALREADY', 'RATE', 'NO_FUNDS', 'WRONG_PHASE', 'BAD_TARGET', 'BAD_TILE', 'BAD_MSG']) {
    assert.match(errText, new RegExp(`\\b${code}:`), `ERR_TEXT already has ${code}`);
  }
});

test('the broadcast is classified by playerId and seq: own use replays, a repeat is stale, others report', () => {
  // seq is the dedupe / ordering key (§6.1); a frame whose seq is not greater than the last one seen is a replay
  assert.deepEqual(bandSkillUse({ playerId: 'p1', seq: 1 }, 'p1', 0), { kind: 'mine', seq: 1 });
  assert.deepEqual(bandSkillUse({ playerId: 'p1', seq: 1 }, 'p1', 1), { kind: 'stale', seq: 1 }, 'a repeat does not replay');
  assert.deepEqual(bandSkillUse({ playerId: 'p1', seq: 2 }, 'p1', 1), { kind: 'mine', seq: 2 }, 'seq only grows');
  assert.deepEqual(bandSkillUse({ playerId: 'p2', seq: 5 }, 'p1', 0), { kind: 'other', seq: 5 });
  assert.deepEqual(bandSkillUse({}, 'p1', 0), { kind: 'stale', seq: 0 }, 'a frame without playerId is ignored');
  assert.deepEqual(bandSkillUse(null, 'p1', 0), { kind: 'stale', seq: 0 });
});

test('target selection: the four modes read the server whitelist and send only a legal pick', () => {
  const mk = (targetType, targets) => ({ effectId: 'e', type: 'ACTIVE', targetType, usable: true, targets });
  // the picker speaks the same channel as ui/commandModel.js: piece / slot / tile
  assert.equal(bandSkillAimKind(mk('COMMON_CHESS', { uids: [7] })), 'piece');
  assert.equal(bandSkillAimKind(mk('SHOP_SLOT', { slots: [3] })), 'slot');
  assert.equal(bandSkillAimKind(mk('MAP_TILE', { tiles: [{ row: 4, col: 5 }] })), 'tile');
  assert.equal(bandSkillAimKind(mk('NO_TARGET', {})), null, 'NO_TARGET needs no pick');
  assert.equal(bandSkillAimKind({ type: 'PASSIVE', targetType: 'COMMON_CHESS' }), null, 'a PASSIVE never aims');
  // the whitelist is the server's iso shape (`{uids}` / `{slots}` / `{tiles}`), read into the picker channel
  assert.deepEqual(bandSkillAimTargets(mk('COMMON_CHESS', { uids: [7, 9] })), [{ uid: 7 }, { uid: 9 }]);
  assert.deepEqual(bandSkillAimTargets(mk('SHOP_SLOT', { slots: [3] })), [{ slot: 3 }]);
  assert.deepEqual(bandSkillAimTargets(mk('MAP_TILE', { tiles: [{ row: 4, col: 5 }] })), [{ row: 4, col: 5 }]);
  assert.deepEqual(bandSkillAimTargets(mk('COMMON_CHESS', {})), [], 'no whitelist → nothing to aim at');
  // open only when usable, aiming, and the server listed something
  assert.equal(bandSkillAimOpen(mk('COMMON_CHESS', { uids: [7] })), true);
  assert.equal(bandSkillAimOpen({ ...mk('COMMON_CHESS', { uids: [7] }), usable: false }), false);
  assert.equal(bandSkillAimOpen(mk('COMMON_CHESS', { uids: [] })), false);
  // a legal pick becomes the exclusive message; anything else sends nothing
  assert.deepEqual(bandSkillAimMessage(mk('COMMON_CHESS', { uids: [7, 9] }), { uid: 7 }), { uid: 7 });
  assert.equal(bandSkillAimMessage(mk('COMMON_CHESS', { uids: [7, 9] }), { uid: 42 }), null, 'not in the whitelist');
  assert.equal(bandSkillAimMessage(mk('COMMON_CHESS', { uids: [7] }), { slot: 7 }), null, 'wrong kind of pick');
  assert.equal(bandSkillAimMessage({ ...mk('COMMON_CHESS', { uids: [7] }), usable: false }, { uid: 7 }), null);
  assert.deepEqual(bandSkillAimMessage(mk('SHOP_SLOT', { slots: [3] }), { slot: 3 }), { slot: 3 });
  assert.equal(bandSkillAimMessage(mk('SHOP_SLOT', { slots: [3] }), { slot: 4 }), null);
  assert.deepEqual(bandSkillAimMessage(mk('MAP_TILE', { tiles: [{ row: 4, col: 5 }] }), { row: 4, col: 5 }), { row: 4, col: 5 });
  assert.equal(bandSkillAimMessage(mk('MAP_TILE', { tiles: [{ row: 4, col: 5 }] }), { row: 1, col: 1 }), null);
});
