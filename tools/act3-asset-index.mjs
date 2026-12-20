#!/usr/bin/env node
// tools/act3-asset-index.mjs — 规程（act3autochess@V3_1_1）的**资源索引**：给 B 阶段客户端回落用。
//
// 背景：规程的美术落在 public/act3autochess-v3_1-<hash>/（.gitignore 忽略，不入库）。目录名带 hash，客户端**无法先知道**
// 它，所以索引必须写到一个**稳定路径**：public/act3autochess-v3_1-index.json（先读它，再按 dir 去拿图）。版本目录里再
// 写一份同内容 asset-index.json 做冗余。
//
// 只认含 assets/char/avatar 的**主目录**：抓素材时会留下一堆只含单个文件的同前缀残片（当前 37 个目录里 36 个是残片，
// data/local-regulation-art.json 的 assets.* 路径历史上引用过这 37 个；只有含 char/avatar 的那个是完整的美术包）。
//
// `dir` 的来源 = **美术包提取目录名**（当前 act3autochess-v3_1-6b4b75a49feb），**与版本 cs / 数据 hash 无关**：
// 那串后缀不是 act3autochess@V3_1_1 的 cs16（cs 随代码与数据变，integration 2026-12-06 核过），索引里不写任何 cs / hash
// 前缀，只写目录名。客户端读稳定指针拿 dir，再按 dir 拼路径。
//
// 命名（本目录实测，见 handoff/regulation-playsets/DESIGN.md §12）：
//   char/avatar/<charId>.png      普通形头像；<charId>_2.png 精锐形头像
//   char/portrait/<charId>_1.png  普通形立绘；<charId>_2.png 精锐形立绘
// 两种形态都可能缺一（5 个 charId 只有精锐形，如 char_003_kalts）。所以 `avatar` 在普通形缺失时回退到精锐形，
// portrait1 / portrait2 各自只在文件存在时才带键 —— 客户端按「有没有这个键」判，不会去请求一个 404。
//
// 素材缺口（如实记录，不是索引漏）：chars 只有 188 个 charId（336 张 avatar = 普通 + 精锐两形态），而 act3 棋表有 193 个
// charId —— 其中 48 个在美术包里完全没有 avatar / portrait（只有 spine，如 char_127_estell）。客户端的回落链
// （closure-ui ui/assetSource.js，Lead 2026-12-06 定）：portrait1 → avatar(→ avatar2) → 职业 / 稀有度占位，不请求 404。
//
// 用法：解包美术包后运行 `node tools/act3-asset-index.mjs`（索引 json 被 .gitignore 忽略，不入库：它是按本机美术包扫出的
// 路径清单，干净 clone 没素材时只会指向 404；装包后重生成即可）。
//   node tools/act3-asset-index.mjs [--public <dir>] [--check]
//   --check  只校验现有索引与磁盘一致（不写），退出码 1 表示过期；CI / 测试用。
// 退出码：0 成功；2 找不到主目录或一个 charId 都扫不到。

import { readdirSync, statSync, existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = 'act3autochess@V3_1_1';
export const DIR_PREFIX = 'act3autochess-v3_1-';
/** The stable pointer the client reads first (relative to public/). */
export const STABLE_INDEX = `${DIR_PREFIX}index.json`;
/** The redundant copy inside the version directory. */
export const LOCAL_INDEX = 'asset-index.json';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const PUBLIC = resolve(opt('--public', join(ROOT, 'public')));
const CHECK = args.includes('--check');

/**
 * The one directory under `public` that holds the full asset tree: a `${DIR_PREFIX}*` directory with
 * `assets/char/avatar/` inside. Throws when there is none, or several (then the tree is ambiguous and a
 * human must remove the stale copy — picking one silently could index the wrong hash).
 * @param {string} publicDir @returns {string} absolute path
 */
export function findMainDir(publicDir) {
  const hits = readdirSync(publicDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith(DIR_PREFIX))
    .map((d) => join(publicDir, d.name))
    .filter((dir) => existsSync(join(dir, 'assets', 'char', 'avatar')));
  if (!hits.length) throw new Error(`no ${DIR_PREFIX}<hash>/ directory with assets/char/avatar under ${publicDir}`);
  if (hits.length > 1) throw new Error(`several candidate directories under ${publicDir}: ${hits.map((d) => relative(publicDir, d)).join(', ')} — remove the stale one`);
  return hits[0];
}

/** List the files of a directory (bare names), [] when absent. */
const names = (dir) => { try { return readdirSync(dir).filter((n) => statSync(join(dir, n)).isFile()); } catch { return []; } };
/** `<dir>/<rel>` exists and is a regular file? */
const file = (dir, rel) => { try { return statSync(join(dir, rel)).isFile(); } catch { return false; } };

/**
 * Build the index of one asset tree.
 * @param {string} publicDir @param {string} mainDir @param {{ now?: () => Date }} [o]
 * @returns {any} the index document
 */
export function buildIndex(publicDir, mainDir, { now = () => new Date() } = {}) {
  const dir = relative(publicDir, mainDir).split('\\').join('/');
  const url = (rel) => `/${dir}/${rel}`;
  const assets = join(mainDir, 'assets');
  const avatar = names(join(assets, 'char', 'avatar')).filter((n) => n.endsWith('.png')).map((n) => n.slice(0, -4));
  const portrait = names(join(assets, 'char', 'portrait')).filter((n) => n.endsWith('.png')).map((n) => n.slice(0, -4));
  const baseOf = (n) => n.replace(/_[12]$/, '');
  // a charId is every distinct base among avatars and portraits
  const ids = [...new Set([...avatar, ...portrait].map(baseOf))].sort();
  const chars = {};
  for (const id of ids) {
    const a = avatar.includes(id), a2 = avatar.includes(`${id}_2`);
    const p1 = portrait.includes(`${id}_1`), p2 = portrait.includes(`${id}_2`);
    // 普通形缺失时回退到精锐形头像（5 个 charId 只有精锐形）；`avatar2` 只在两种都有时带（客户端可区分）
    const avatarPath = a ? url(`assets/char/avatar/${id}.png`) : a2 ? url(`assets/char/avatar/${id}_2.png`) : null;
    chars[id] = {
      ...(avatarPath ? { avatar: avatarPath } : {}),
      ...(a && a2 ? { avatar2: url(`assets/char/avatar/${id}_2.png`) } : {}),
      ...(p1 ? { portrait1: url(`assets/char/portrait/${id}_1.png`) } : {}),
      ...(p2 ? { portrait2: url(`assets/char/portrait/${id}_2.png`) } : {}),
    };
  }
  // One icon per ID. Older extraction runs may lack the report's bond and band folders.
  const stem = (name) => name.slice(0, name.lastIndexOf('.'));
  const byBase = (sub, exts = ['.png', '.webp']) => Object.fromEntries(
    readdirSync(join(assets, sub), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && exts.some((x) => e.name.endsWith(x)))
      .map((e) => {
        const rel = relative(assets, join(e.parentPath ?? e.path, e.name)).split('\\').join('/');
        return [stem(e.name), url(`assets/${rel}`)];
      }),
  );
  // spines: one entry per skeleton directory → { atlas, skel, png } (or .json for the packed form)
  const kindOf = (name) => (name.endsWith('.atlas') ? 'atlas' : name.endsWith('.skel') ? 'skel' : name.endsWith('.json') ? 'json' : 'png');
  const spines = {};
  const addSpine = (relUnderAssets) => {
    const id = stem(relUnderAssets.split('/').pop());
    const key = `${relUnderAssets.replace(/\/[^/]+$/, '')}/${id}`;
    (spines[key] ||= {})[kindOf(relUnderAssets.split('/').pop())] = url(`assets/${relUnderAssets}`);
  };
  for (const e of readdirSync(join(assets, 'spine'), { recursive: true, withFileTypes: true })) {
    if (e.isFile() && /\.(atlas|skel|json|png)$/.test(e.name)) addSpine(relative(assets, join(e.parentPath ?? e.path, e.name)).split('\\').join('/'));
  }
  // some skeletons live under local/spine (packed / hashed names): indexed the same way under their own key
  for (const e of readdirSync(join(assets, 'local', 'spine'), { recursive: true, withFileTypes: true })) {
    if (e.isFile() && /\.(atlas|skel|json|png)$/.test(e.name)) addSpine(relative(assets, join(e.parentPath ?? e.path, e.name)).split('\\').join('/'));
  }
  const enemies = byBase('enemy'), tokens = byBase('token'), items = byBase('item');
  const bonds = existsSync(join(assets, 'bond')) ? byBase('bond') : {};
  const bands = existsSync(join(assets, 'band')) ? byBase('band') : {};
  // Additional report art lives outside the main package. Only index installed files.
  const reportAvatars = {}, reportIcons = {};
  const local = join(publicDir, 'data', 'local-regulation-art.json');
  if (file(publicDir, 'data/local-regulation-art.json')) {
    const entries = JSON.parse(readFileSync(local, 'utf8')).assets?.chars || {};
    for (const [id, { avatar }] of Object.entries(entries)) {
      if (chars[id]?.avatar || !/^\/(diy-operators|guicheng-)[\w/-]+\.png$/.test(avatar)) continue;
      if (file(publicDir, avatar.slice(1))) reportAvatars[id] = avatar;
    }
  }
  for (const pack of readdirSync(publicDir).filter((d) => /^guicheng-native-fx-[\da-f]+$/.test(d)).sort()) {
    for (const name of ['critic_icon', 'reborn_icon']) {
      const rel = `${pack}/ui/${name}.png`;
      if (file(publicDir, rel)) reportIcons[`enemyTypeIcon/${name}`] = `/${rel}`;
    }
  }
  return {
    version: VERSION, dir, generatedAt: now().toISOString(),
    counts: { chars: ids.length, avatars: avatar.length, portraits: portrait.length, enemies: Object.keys(enemies).length, tokens: Object.keys(tokens).length, items: Object.keys(items).length, spines: Object.keys(spines).length },
    bonds, bands, reportAvatars, reportIcons, chars, enemies, tokens, items, spines,
  };
}

/**
 * Check a written index against the disk: every `dir` entry exists, and every path's file exists.
 * @param {any} index @param {string} publicDir @returns {string[]} the problems ([] = fresh)
 */
export function verifyIndex(index, publicDir) {
  const problems = [];
  if (!index || typeof index !== 'object') return ['index is not an object'];
  if (!existsSync(join(publicDir, index.dir))) problems.push(`dir ${index.dir} missing under ${publicDir}`);
  const walk = (v, path) => {
    if (typeof v === 'string') {
      if (!v.startsWith('/')) problems.push(`${path}: "${v}" does not start with /`);
      else if (!file(publicDir, v.slice(1))) problems.push(`${path}: ${v} not on disk`);
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  for (const k of ['bonds', 'bands', 'reportAvatars', 'reportIcons', 'chars', 'enemies', 'tokens', 'items', 'spines']) walk(index[k], k);
  if (index.counts?.chars !== Object.keys(index.chars || {}).length) problems.push('counts.chars ≠ chars.length');
  return problems;
}

function main() {
  const mainDir = findMainDir(PUBLIC);
  const index = buildIndex(PUBLIC, mainDir);
  if (!index.counts.chars) { console.error(`act3-asset-index: no charId found under ${mainDir}`); process.exitCode = 2; return; }
  const stable = join(PUBLIC, STABLE_INDEX);
  const local = join(mainDir, LOCAL_INDEX);
  if (CHECK) {
    const stale = [stable, local].filter((p) => !existsSync(p)).map((p) => `${relative(PUBLIC, p)} missing`);
    for (const p of [stable, local].filter((p) => existsSync(p))) {
      const cur = JSON.parse(readFileSync(p, 'utf8'));
      for (const w of verifyIndex(cur, PUBLIC)) stale.push(`${relative(PUBLIC, p)}: ${w}`);
      if (cur.dir !== index.dir) stale.push(`${relative(PUBLIC, p)}: dir ${cur.dir} ≠ ${index.dir}`);
    }
    if (stale.length) { console.error(`act3-asset-index: stale\n  ${stale.join('\n  ')}`); process.exitCode = 1; return; }
    console.log(`act3-asset-index: fresh (${index.dir})`);
    return;
  }
  const text = `${JSON.stringify(index, null, 1)}\n`;
  for (const p of [stable, local]) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }
  console.log(`act3-asset-index: wrote ${relative(ROOT, stable)} + ${relative(ROOT, local)}`);
  console.log(`  dir ${index.dir} | ${Object.entries(index.counts).map(([k, v]) => `${k}=${v}`).join(' ')} | ${(Buffer.byteLength(text) / 1024).toFixed(1)} KB`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
