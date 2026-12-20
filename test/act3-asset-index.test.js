// test/act3-asset-index.test.js — 规程资源索引（tools/act3-asset-index.mjs，B 阶段客户端回落用）。
//
// 钉住的是**客户端拿它去请求图片时最怕的三件事**：
//   ① 稳定指针 public/act3autochess-v3_1-index.json 在（客户端无法先知道带 hash 的目录名）；
//   ② 索引里每一条路径都以 `/` 开头、相对 public/，且**文件真的在磁盘上**（否则就是一张张 404）；
//   ③ 只认含 assets/char/avatar 的主目录：抓素材留下的 36 个单文件残片目录绝不能被当成主目录。
// 另外对拍「索引 = 现在扫磁盘的结果」（--check 的同一条判定），所以素材重新抓过而索引没重生成时这里先红。
//
// 素材目录不入库（.gitignore）；没有它的机器上整组 skip，不让 CI 因缺素材而红。

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from '../server/data.js';
import { buildIndex, findMainDir, verifyIndex, STABLE_INDEX, LOCAL_INDEX, VERSION, DIR_PREFIX } from '../tools/act3-asset-index.mjs';

const PUBLIC = join(ROOT, 'public');
const HAVE_ASSETS = existsSync(join(PUBLIC, STABLE_INDEX));
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

describe('规程资源索引（act3-asset-index）', { skip: HAVE_ASSETS ? false : `no ${STABLE_INDEX} under public/ (assets not fetched here)` }, () => {
  test('稳定指针在 public 根，形状最小，version / dir 对', () => {
    const idx = read(join(PUBLIC, STABLE_INDEX));
    assert.equal(idx.version, VERSION);
    assert.ok(idx.dir.startsWith(DIR_PREFIX) && idx.dir.length > DIR_PREFIX.length, `dir ${idx.dir}`);
    assert.match(idx.generatedAt, /^\d{4}-\d{2}-\d{2}T/);
    for (const k of ['chars', 'enemies', 'tokens', 'items', 'spines']) assert.ok(idx[k] && typeof idx[k] === 'object' && !Array.isArray(idx[k]), k);
    assert.deepEqual(Object.keys(idx.counts).sort(), ['avatars', 'chars', 'enemies', 'items', 'portraits', 'spines', 'tokens']);
    // 版本目录里的冗余副本逐字节相同
    assert.deepEqual(read(join(PUBLIC, idx.dir, LOCAL_INDEX)), idx);
  });

  test('每条路径以 / 开头、相对 public/，且文件在磁盘上；键就是 charId（<id>.png 在 char/avatar/）', () => {
    const idx = read(join(PUBLIC, STABLE_INDEX));
    assert.deepEqual(verifyIndex(idx, PUBLIC), []);
    const ids = Object.keys(idx.chars);
    assert.ok(ids.length >= 180, `charId 数 ${ids.length}`);
    assert.equal(idx.counts.chars, ids.length);
    // 336 张 avatar = 每个 charId 的普通形 + 精锐形；索引按 charId 键，两种形态各是一个字段
    const withBoth = Object.values(idx.chars).filter((c) => c.avatar && c.avatar2 && c.portrait1 && c.portrait2).length;
    assert.ok(withBoth >= 140, `${withBoth} charId 有普通 + 精锐两套`);
    for (const [id, c] of Object.entries(idx.chars)) {
      for (const [k, p] of Object.entries(c)) {
        assert.ok(p.startsWith('/'), `${id}.${k} "${p}"`);
        assert.ok(existsSync(join(PUBLIC, p.slice(1))), `${id}.${k} ${p} not on disk`);
      }
      // 头像文件名就是 <charId>.png 或 <charId>_2.png（精锐形回退）
      if (c.avatar) assert.ok(/\/assets\/char\/avatar\/[^/]+\.png$/.test(c.avatar), `${id}.avatar ${c.avatar}`);
    }
    // 一个有普通形 / 精锐形的样本与一个只有精锐形的样本（char_003_kalts：普通形头像未抓到，avatar 回退到 _2）
    const huang = idx.chars.char_017_huang;
    assert.ok(huang && /char_017_huang\.png$/.test(huang.avatar) && /char_017_huang_2\.png$/.test(huang.avatar2), JSON.stringify(huang));
    assert.ok(/char_017_huang_1\.png$/.test(huang.portrait1) && /char_017_huang_2\.png$/.test(huang.portrait2));
    const kalts = idx.chars.char_003_kalts;
    assert.ok(kalts && /char_003_kalts_2\.png$/.test(kalts.avatar), `精锐形回退：${JSON.stringify(kalts)}`);
    assert.equal(kalts.portrait1, undefined, '普通形立绘没有 ⇒ 不带键（客户端不会去请求 404）');
  });

  test('报告按记录 ID 收录已安装的盟约与策略图标', () => {
    const idx = read(join(PUBLIC, STABLE_INDEX));
    for (const [kind, ids] of [['bond', ['ursusShip', 'iberiaShip', 'lethaniaShip', 'docShip']], ['band', ['band_ursus', 'band_iberia', 'band_lethania']]]) {
      for (const id of ids) {
        const url = `/${idx.dir}/assets/${kind}/${id}.png`;
        if (existsSync(join(PUBLIC, url))) assert.equal(idx[`${kind}s`][id], url);
      }
    }
  });

  test('敌人 / 道具 / 召唤物按记录 id 键；spine 每套给 atlas + skel + png', () => {
    const idx = read(join(PUBLIC, STABLE_INDEX));
    assert.ok(Object.keys(idx.enemies).length >= 80);
    for (const [id, p] of Object.entries(idx.enemies)) assert.ok(p.endsWith(`/${id}.png`), `${id} → ${p}`);
    assert.ok(Object.keys(idx.items).length >= 20);
    for (const [id, p] of Object.entries(idx.items)) assert.ok(p.endsWith(`/${id}.png`), `${id} → ${p}`);
    assert.ok(Object.keys(idx.spines).length >= 700);
    const full = Object.values(idx.spines).filter((s) => s.atlas && s.skel && s.png).length;
    assert.ok(full >= 700, `${full} 套完整 spine`);
  });

  test('索引与现在扫磁盘的结果一致（--check 同一条判定）；主目录只有一个，残片目录不算', () => {
    const main = findMainDir(PUBLIC);
    const idx = read(join(PUBLIC, STABLE_INDEX));
    assert.equal(join(PUBLIC, idx.dir), main);
    const now = buildIndex(PUBLIC, main);
    // generatedAt 是当下时间，比对其余全部
    const strip = (o) => { const { generatedAt: _g, ...rest } = o; return rest; };
    assert.deepEqual(strip(idx), strip(now), '索引过期：重跑 node tools/act3-asset-index.mjs');
    // 主目录下真有 char/avatar；残片目录没有
    assert.ok(statSync(join(main, 'assets', 'char', 'avatar')).isDirectory());
  });
});
