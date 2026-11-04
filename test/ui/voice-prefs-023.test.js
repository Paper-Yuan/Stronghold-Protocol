import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSettings } from '../../public/js/ui/gameLogic/settings.js';
import { sanitizeVoiceOverrides, voiceLangFor, onlyDub, voiceSlotsOf, VOICE_PICKS } from '../../public/js/voicePrefs.js';
import { AudioManager, voiceLine } from '../../public/js/audio.js';
const a = 'char_263_skadi', b = 'char_103_angel';
test('old settings migrate to inherit, malformed or prototype entries are discarded', () => {
  assert.deepEqual(sanitizeSettings({ voiceLang: 'jp' }).voiceOverrides, {});
  assert.deepEqual(sanitizeVoiceOverrides(Object.assign(Object.create({ [b]: 'jp' }), { [a]: 'jp', bad: 'cn', char_1_no: 'xx' })), { [a]: 'jp' });
  assert.deepEqual(sanitizeVoiceOverrides({ [a]: 'en', [b]: 'native', char_9_kr: 'kr' }), { [a]: 'en', [b]: 'native', char_9_kr: 'kr' });
  assert.deepEqual([...VOICE_PICKS], ['cn', 'jp', 'en', 'kr', 'native']);
  for (const raw of [null, [], 1, 'jp']) assert.deepEqual(sanitizeVoiceOverrides(raw), {});
});
test('per-character override survives persistence; deletion restores the current global setting', () => {
  const settings = sanitizeSettings(JSON.parse(JSON.stringify({ voiceLang: 'cn', voiceOverrides: { [a]: 'jp', [b]: 'cn' } })));
  const manager = new AudioManager();
  manager.setVoiceLang(settings.voiceLang, settings.voiceOverrides);
  assert.equal(voiceLangFor(a, manager.voiceLang, manager.voiceOverrides), 'jp');
  manager.setVoiceLang('jp');
  assert.equal(voiceLangFor(b, manager.voiceLang, manager.voiceOverrides), 'cn');
  delete settings.voiceOverrides[b];
  manager.setVoiceLang('jp', settings.voiceOverrides);
  assert.equal(voiceLangFor(b, manager.voiceLang, manager.voiceOverrides), 'jp');
  assert.equal(voiceLangFor('unknown', 'cn', manager.voiceOverrides), 'cn');
});
test('voiceLangFor with a manifest: own choice, then 本土语言, then the global dub, then 中文', () => {
  const audio = {
    voice: { [a]: { select: '/cn.mp3' }, [b]: { select: '/b-cn.mp3' } },
    voiceJp: { [a]: { select: '/jp.mp3' } },
    voiceEn: { [a]: { select: '/en.mp3' } },
    voiceNative: { [a]: { select: '/native.mp3' } },
  };
  assert.equal(voiceLangFor(a, 'cn', { [a]: 'en' }, { audio }), 'en', 'the operator\'s own choice wins when that tree is here');
  assert.equal(voiceLangFor(a, 'jp', { [a]: 'native' }, { audio, native: false }), 'native', 'an own native pick wins even with the switch off');
  assert.equal(voiceLangFor(a, 'jp', { [a]: 'kr' }, { audio, native: true }), 'native', 'a choice whose tree is missing falls through to 本土语言');
  assert.equal(voiceLangFor(a, 'en', {}, { audio, native: true }), 'native', '本土语言 beats the global dub');
  assert.equal(voiceLangFor(a, 'en', {}, { audio }), 'en', 'the global dub when the switch is off and there is no own choice');
  assert.equal(voiceLangFor(b, 'en', {}, { audio }), 'cn', 'a global dub this operator lacks falls back to 中文');
  assert.equal(voiceLangFor(b, 'jp', {}, { audio, native: true }), 'cn', 'no native tree and no JP tree: 中文');
  assert.equal(voiceLangFor(a, 'en', { [a]: 'jp' }), 'jp', 'without audio the old cn/jp rule stands, and en is not a global');
  assert.equal(voiceLangFor(a, 'en', { [a]: 'en' }), 'cn', 'without audio an en override does not win');
  assert.equal(voiceLangFor(a, 'kr', {}), 'cn');
});
test('the per-operator JP preference retains the existing per-slot Chinese fallback', () => {
  const tree = { voice: { [a]: { select: '/cn.mp3' } }, voiceJp: { [a]: { skill1: '/jp.mp3' } } };
  assert.equal(voiceLine(tree, a, 'select', voiceLangFor(a, 'cn', { [a]: 'jp' })).url, '/cn.mp3');
  assert.equal(voiceLine(tree, a, 'skill1', voiceLangFor(a, 'cn', { [a]: 'jp' })).url, '/jp.mp3');
});
test('默认 日本語 (0.3.3): an operator whose own recording is a 中文方言 (CN_TOPOLECT) defaults to 中文 instead', () => {
  const audio = {
    voice: { char_dialect: { select: '/d-cn.mp3' }, char_plain: { select: '/p-cn.mp3' } },
    voiceJp: { char_dialect: { select: '/d-jp.mp3' }, char_plain: { select: '/p-jp.mp3' } },
    voiceNative: { char_dialect: { select: '/d-native.mp3' } },
    voiceNativeLangType: { char_dialect: 'CN_TOPOLECT' },
  };
  assert.equal(voiceLangFor('char_dialect', 'jp', {}, { audio }), 'cn', '跟着默认的 日本語 会是日配，但这几位默认说中文');
  assert.equal(voiceLangFor('char_plain', 'jp', {}, { audio }), 'jp', '其它干员跟着默认的 日本語');
  assert.equal(voiceLangFor('char_dialect', 'cn', {}, { audio }), 'cn', '中文自不必说');
  assert.equal(voiceLangFor('char_dialect', 'en', {}, { audio }), 'cn', '没有英语这一档时回它的中配');
  assert.equal(voiceLangFor('char_dialect', 'kr', {}, { audio }), 'cn');
  assert.equal(voiceLangFor('char_dialect', 'jp', { char_dialect: 'jp' }, { audio }), 'jp', '玩家在这位身上单选 日本語，照样生效');
  assert.equal(voiceLangFor('char_dialect', 'jp', { char_dialect: 'native' }, { audio }), 'native', '单选本土语言 = 方言录音');
  assert.equal(voiceLangFor('char_dialect', 'jp', {}, { audio, native: true }), 'native', '本土语言开关优先于「默认中文」');
  assert.equal(voiceLangFor('char_dialect', 'jp', {}, { audio: { ...audio, voiceNativeLangType: {} } }), 'jp', '没有方言记录的干员不受影响');
});
test('a 联动 (LINKAGE) operator has no 中配 tree: the one dub it was recorded in plays instead of silence (結城理 / 丰川祥子)', () => {
  // The official charword table lists LINKAGE alone for these operators and the manifest files their lines under
  // voiceJp; audio.voice has no entry at all, so 中文 was never a fallback they had. Before this rule, opening one of
  // their cards said nothing in any phase and 试听 refused outright.
  const link = 'char_link';
  const audio = {
    voice: { [a]: { select: '/a-cn.mp3' } },
    voiceJp: { [a]: { select: '/a-jp.mp3' }, [link]: { select: '/link-jp.mp3', start: '/link-start.mp3' } },
  };
  assert.equal(onlyDub(audio, link), 'jp');
  assert.equal(onlyDub(audio, a), 'cn', '中文 first when the operator has it');
  assert.equal(onlyDub(audio, 'char_none'), null, 'no line at all: the stand-ins, 盟约·辅助干员, summons');
  for (const globalLang of ['cn', 'jp', 'en', 'kr']) {
    assert.equal(voiceLangFor(link, globalLang, {}, { audio }), 'jp', `语音语言 ${globalLang}: the dub this operator has`);
  }
  assert.equal(voiceLangFor(a, 'cn', {}, { audio }), 'cn', 'an operator with 中配 is untouched');
  assert.equal(voiceLangFor(a, 'en', {}, { audio }), 'cn', 'a global dub it lacks still falls back to its 中配');
  assert.equal(voiceLangFor('char_none', 'cn', {}, { audio }), 'cn', 'no line at all keeps 中文 (and stays silent: voiceLine)');
  assert.deepEqual(voiceLine(audio, link, 'select', voiceLangFor(link, 'cn', {}, { audio }), () => 0), { url: '/link-jp.mp3', fallback: null },
    'its own official line — never a Chinese substitute (there is none to copy)');
  // 试听 and the roster read the slots of the tree that will play, not the Chinese one
  assert.deepEqual(voiceSlotsOf(audio, link, 'jp'), { select: '/link-jp.mp3', start: '/link-start.mp3' });
  assert.deepEqual(voiceSlotsOf(audio, link, 'en'), { select: '/link-jp.mp3', start: '/link-start.mp3' }, 'a dub it lacks: the only tree it has');
  assert.deepEqual(voiceSlotsOf(audio, a, 'cn'), { select: '/a-cn.mp3' });
  assert.equal(voiceSlotsOf(audio, 'char_none', 'cn'), null);
});
