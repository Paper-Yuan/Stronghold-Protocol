// 版本资源回落（UI 移植 B 阶段，PLAN §4A）：规程新增、默认清单缺失的 charId 从版本资源目录取立绘 / 头像。
// 四条硬约束：只在规程版本生效、目录名只读索引的 `dir`（不是 cs）、索引缺失就整体关闭（不猜 hash / 不 HEAD / 不 404）、
// 盟约四期逐字节不变。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chessAvatarUrl, chessPortraitUrl } from '../../public/js/ui/assetUrls.js';
import { __setVersionIndex, versionSourceReady, versionAvatarUrl, versionPortraitUrl, versionAssetUrl, INDEX_URL } from '../../public/js/ui/assetSource.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const INDEX_FILE = 'public/act3autochess-v3_1-index.json';
// 索引是 playsets 生成的（装美术包后 `node tools/act3-asset-index.mjs`）；没装包时这一组用例跳过而不是红。
const INDEX = existsSync(path.join(ROOT, INDEX_FILE)) ? JSON.parse(read(INDEX_FILE)) : null;
const skip = INDEX ? false : 'act3autochess-v3_1-index.json not generated (art pack not installed)';
const DIR = INDEX?.dir;

// 默认清单：只有 245 个角色，**不含**规程新增的那些（灰喉 / 卡达 / 可露希尔）。
const MANIFEST = {
  chars: {
    char_002_amiya: { avatar: '/assets/char/avatar/char_002_amiya.png', portrait: '/assets/char/portrait/char_002_amiya_1.png' },
  },
};
const chessOf = (charId, { golden = false } = {}) => ({ charId, isGolden: golden, assets: { avatar: charId, portrait: golden ? `${charId}_2` : `${charId}_1` } });

test('规程：默认清单缺的 charId 从版本目录取到立绘与头像（灰喉 / 卡达 / 夜半 / 鸿雪 / 可露希尔）', { skip }, () => {
  __setVersionIndex(INDEX);
  assert.equal(versionSourceReady(), true);
  for (const id of ['char_367_swllow', 'char_328_cammou', 'char_185_frncat', 'char_492_quercu', 'char_4228_closur']) {
    const portrait = chessPortraitUrl(MANIFEST, chessOf(id));
    const avatar = chessAvatarUrl(MANIFEST, chessOf(id));
    assert.ok(portrait && portrait.startsWith(`/${DIR}/assets/char/portrait/`), `${id} portrait: ${portrait}`);
    assert.ok(avatar && avatar.startsWith(`/${DIR}/assets/char/avatar/`), `${id} avatar: ${avatar}`);
    // 索引里的路径真的在盘上（不是拼出来的 404）
    assert.ok(existsSync(path.join(ROOT, 'public', portrait.slice(1))), `${id} portrait on disk`);
    assert.ok(existsSync(path.join(ROOT, 'public', avatar.slice(1))), `${id} avatar on disk`);
  }
  // 精锐形取 `_2`
  assert.match(chessPortraitUrl(MANIFEST, chessOf('char_367_swllow', { golden: true })), /char_367_swllow_2\.png$/);
  assert.match(chessAvatarUrl(MANIFEST, chessOf('char_367_swllow', { golden: true })), /char_367_swllow_2\.png$/);
});

test('索引的形状：188 个 charId、字段存在才带键、只有 spine 的角色查不到也不报错', { skip }, () => {
  __setVersionIndex(INDEX);
  assert.equal(INDEX.version, 'act3autochess@V3_1_1');
  assert.equal(Object.keys(INDEX.chars).length, 188, '188 charId（336 是 avatar 文件数 = 两形态）');
  // 只有精锐形的 charId（avatar 已回退到精锐，无 portrait1）
  const kalts = INDEX.chars.char_003_kalts;
  assert.ok(kalts.avatar.endsWith('char_003_kalts_2.png'), 'avatar 回退到精锐形');
  assert.equal(kalts.portrait1, undefined);
  assert.equal(versionPortraitUrl('char_003_kalts'), kalts.portrait2, '只有精锐形时取 portrait2');
  // 只有 spine、没有 avatar/portrait 的 48 个之一：查不到 → null（调用方回落默认版资源，不请求 404）
  assert.equal(INDEX.chars.char_127_estell, undefined);
  assert.equal(versionPortraitUrl('char_127_estell'), null);
  assert.equal(versionAvatarUrl('char_127_estell'), null);
  assert.equal(chessPortraitUrl(MANIFEST, chessOf('char_127_estell')), null);
  // 其它表：enemies / items / tokens 的值就是 URL 字符串；spines 的值是 { atlas, skel, png }
  const enemyKey = Object.keys(INDEX.enemies)[0];
  assert.equal(versionAssetUrl('enemies', enemyKey), INDEX.enemies[enemyKey]);
  assert.ok(versionAssetUrl('enemies', enemyKey).startsWith(`/${DIR}/assets/enemy/icon/`));
  assert.equal(versionAssetUrl('enemies', 'no_such_enemy'), null);
  const spineKey = Object.keys(INDEX.spines)[0];
  assert.equal(versionAssetUrl('spines', spineKey, 'skel'), INDEX.spines[spineKey].skel);
  assert.ok(versionAssetUrl('spines', spineKey, 'atlas').endsWith('.atlas'));
});

test('默认清单已有的角色仍然走清单（回落不抢默认路径）', () => {
  __setVersionIndex(INDEX);
  const c = chessOf('char_002_amiya');
  assert.equal(chessPortraitUrl(MANIFEST, c), '/assets/char/portrait/char_002_amiya_1.png');
  assert.equal(chessAvatarUrl(MANIFEST, c), '/assets/char/avatar/char_002_amiya.png');
});

test('盟约四期逐字节不变：回落关闭时恒 null，即使默认清单缺这个角色', () => {
  __setVersionIndex(null);            // 非规程 / 索引缺失 → 关闭
  assert.equal(versionSourceReady(), false);
  assert.equal(versionPortraitUrl('char_367_swllow'), null);
  assert.equal(versionAvatarUrl('char_367_swllow'), null);
  assert.equal(versionAssetUrl('enemies', 'x'), null);
  // 默认清单里没有这个角色 → 仍是 null（与接入前完全一致），不会去碰版本目录
  assert.equal(chessPortraitUrl(MANIFEST, chessOf('char_367_swllow')), null);
  assert.equal(chessAvatarUrl(MANIFEST, chessOf('char_367_swllow')), null);
  // 索引整个缺失也恒 null（没装美术包 / 索引没生成）
  __setVersionIndex(undefined);
  assert.equal(versionSourceReady(), false);
  assert.equal(chessPortraitUrl(MANIFEST, chessOf('char_367_swllow')), null);
});

test('不猜 hash、不 HEAD、不从 cs 推导目录名、不拼文件名', () => {
  const src = read('public/js/ui/assetSource.js');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /method:\s*['"]HEAD['"]/, 'no HEAD probing');
  assert.doesNotMatch(code, /healthz/, 'never derives the dir from the server');
  assert.doesNotMatch(code, /act3autochess-v3_1-[a-f0-9]{12}/, 'no hardcoded dir / hash in the code');
  assert.doesNotMatch(code, /`portrait\/\$\{|`avatar\/\$\{/, 'never builds a file name — reads the index keys only');
  assert.match(code, /if \(!isRegulationVersion\(versionId\)\) \{ cached = null; return null; \}/, 'no fetch outside 规程');
  assert.equal(INDEX_URL, '/act3autochess-v3_1-index.json', 'the stable pointer (Lead 定名)');
});

test('回落只挂在取图函数上：不动 public/js/assets.js（Spine 存储线）', () => {
  const assets = read('public/js/assets.js');
  assert.doesNotMatch(assets, /assetSource|versionUrl|versionAvatarUrl|versionPortraitUrl/, 'assets.js is untouched');
  const urls = read('public/js/ui/assetUrls.js');
  assert.match(urls, /import \{ versionAvatarUrl, versionPortraitUrl \} from '\.\/assetSource\.js';/);
  assert.match(urls, /return fromManifest \|\| versionAvatarUrl\(chess\?\.charId, !!chess\?\.isGolden\) \|\| null;/);
  assert.match(urls, /const fromVersion = \(\) => versionPortraitUrl\(chess\?\.charId, !!chess\?\.isGolden\);/);
});
