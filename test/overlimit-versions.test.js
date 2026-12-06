// test/overlimit-versions.test.js — 超限模拟的数据在四个官方版本上同源（业主 2026-11-02）。
//
// 背景：超限原先只带在默认版本（第二期下半）；三个赛季版本能开局，但没有词条表 / FGO-SP 装备 / 盟约 `inf` 覆盖块。
// 现在 `tools/build-data.mjs`（有官方快照时）与 `tools/backfill-overlimit-versions.mjs`（无快照时）都走
// `tools/overlimit-data.mjs` 的同一套纯函数。这个测试把「提交的版本数据」与「从 research 重新生成的结果」逐字段对拍，
// 并钉住三件容易漂移的事：
//   ① 两张词条表在四个版本上逐字节相同（它们与版本无关）；
//   ② FGO-SP 的装备只追加一条 effect + 一条 item，官方记录一个字节不改；
//   ③ 赛季版本的 `inf` 只把「【超限模拟】…」行追加到**该版本自己的**正文后，`desc = richTextPlain(descRaw)`。
//
// 生成器的默认版本路径由 test/data.test.js（离线重建逐字节）与 test/content/overlimit_bonds.test.js 守住。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_VERSION, VERSIONS } from '../shared/versions.js';
import { richTextPlain } from '../public/js/ui/richText.js';
import {
  applyOverlimitBonds, applyOverlimitItems, buildOverlimitNegativeRelics, buildOverlimitRelics,
} from '../tools/overlimit-data.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));
const quiet = { warn() {} };

const RESEARCH = {
  bonds: read('docs/research/22-overlimit-bonds.json'),
  relics: read('docs/research/23-overlimit-relics.json'),
  negative: read('docs/research/24-overlimit-negative-relics.json'),
  items: read('docs/research/25-overlimit-items.json'),
};

const relics = buildOverlimitRelics(RESEARCH.relics, quiet);
const negative = buildOverlimitNegativeRelics(RESEARCH.negative, quiet);

test('the research builds are valid and identical to the default version\'s committed tables', () => {
  assert.deepEqual(relics.errors, []);
  assert.deepEqual(negative.errors, []);
  assert.deepEqual(relics.file, read('data/relicsOverlimit.json'), 'data/relicsOverlimit.json is the research build');
  assert.deepEqual(negative.file, read('data/relicsOverlimitNegative.json'), 'data/relicsOverlimitNegative.json is the research build');
});

for (const v of VERSIONS) {
  test(`${v.id}: the committed data is what tools/overlimit-data.mjs generates from research`, () => {
    const dir = `data/${v.dir}`;
    const committed = { bonds: read(`${dir}/bonds.json`), effects: read(`${dir}/effects.json`), items: read(`${dir}/items.json`) };
    // start from the committed data with the overlimit additions removed: exactly what build-data hands the generators
    const base = clone(committed);
    for (const b of Object.values(base.bonds)) delete b.inf;
    for (const id of Object.keys(RESEARCH.items.items?.records || {})) {
      delete base.items[id];
      for (const e of Object.values(RESEARCH.items.items?.effects || {})) if (e.effectId) delete base.effects[e.effectId];
    }
    applyOverlimitItems(base, RESEARCH.items);
    applyOverlimitBonds(base, RESEARCH.bonds, { versionData: v.id !== DEFAULT_VERSION });
    assert.deepEqual(base.effects, committed.effects, `${v.id}: effects (official records untouched, one 超限 effect added)`);
    assert.deepEqual(base.items, committed.items, `${v.id}: items (official records untouched, one 超限 item added)`);
    assert.deepEqual(base.bonds, committed.bonds, `${v.id}: bonds (only inf added)`);
    // the two tables are version-independent: the committed copies are the same bytes
    assert.deepEqual(read(`${dir}/relicsOverlimit.json`), relics.file, `${v.id}: 36 条饰品表`);
    assert.deepEqual(read(`${dir}/relicsOverlimitNegative.json`), negative.file, `${v.id}: 17 条负面表`);
    // every inf block keeps the version's own base text and satisfies the repo's text rule
    const infIds = Object.keys(committed.bonds).filter((id) => committed.bonds[id].inf);
    // 盟约四期 8 / 6；规程 V3_1_1 = 7（2026-12-06 playSets 后并入 research 22 的 8 条，规程没有 lateranoShip ⇒ 7）。
    const want = v.id === DEFAULT_VERSION || v.id === 'act2autochess@V2_1' ? 8 : v.id === 'act3autochess@V3_1_1' ? 7 : 6;
    assert.equal(infIds.length, want, `${v.id}: ${want} inf overlays`);
    for (const id of infIds) {
      const inf = committed.bonds[id].inf;
      // the default copies the research text verbatim (its effectDesc has a historical spacing quirk); the season versions
      // recompute plain from raw, so the repo's text rule holds there.
      if (v.id !== DEFAULT_VERSION) {
        assert.equal(richTextPlain(inf.descRaw), inf.desc, `${v.id} ${id}: desc = richTextPlain(descRaw)`);
        if (inf.effectDesc != null) assert.equal(richTextPlain(inf.effectDescRaw), inf.effectDesc, `${v.id} ${id}: effectDesc`);
      }
      assert.ok(inf.desc.startsWith(committed.bonds[id].desc.split('\n')[0]), `${v.id} ${id}: keeps the version's own base text`);
      assert.ok(inf.desc.includes('【超限模拟】'), `${v.id} ${id}: carries the 超限 line`);
    }
  });
}

test('the default version\'s overlays are the research text verbatim (byte-for-byte data/bonds.json)', () => {
  const committed = read('data/bonds.json');
  for (const [id, inf] of Object.entries(RESEARCH.bonds.bondInfOverrides)) {
    assert.deepEqual(committed[id].inf, inf, `${id}: the default keeps the research text`);
  }
});
