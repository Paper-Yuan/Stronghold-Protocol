// test/ui/overlimit-relic-equalheight.test.js — 词条三选一卡面在**矮屏**上的等高契约（业主 2026-11-02）。
//
// 实机（792×360）：三张卡「破坏力Ⅱ / 肉体强化Ⅲ / 自体发电」各按内容高排（实测 118.1 / 164.9 / 91.8 px），整排参差；
// 「破坏力Ⅱ」的 Ⅲ 行底边与卡底边只隔 7 px（放大截图里像被切掉，DOM 量测其实是完整的一行）。业主定的方案是
// **三张卡等高**：整排按最高的那张撑满，行数少的那张在卡底留白，任何一档都不许被裁。
//
// 这条契约的落点在 public/css/screens/overlimitRelics.css 的 `@media (max-height: 520px)` 块：
//   · 为什么不在 jibian.css 的断点块里：那份文件的 (max-width: 900px) / (max-height: 520px) 被
//     test/ui/zhajing-adapt.test.js 钉成「三选一在这两个断点里一个字都不改」（惊变三选一与词条三选一共用 .zjov/.zjcard，
//     但惊变卡外面还有 .zjcardwrap + 重抽键，版式不同）；等高只是词条卡面这一屏的诉求；
//   · 为什么必须收在 @media 里：1920×1080 的卡 rect 一个字段都不许动（改前改后逐字段比对 111 项全等）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OWN = readFileSync(path.join(ROOT, 'public/css/screens/overlimitRelics.css'), 'utf8').replace(/\r\n/g, '\n');
const JIB = readFileSync(path.join(ROOT, 'public/css/screens/jibian.css'), 'utf8').replace(/\r\n/g, '\n');

/** 注释抹成空格（保留换行，行号不变）。 */
const bare = (src) => src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
/** 每个 @media 块：{ query, body }（配平花括号，嵌套 @media 也算）。 */
function mediaBlocks(src) {
  const s = bare(src);
  const out = [];
  for (let at = s.indexOf('@media '); at >= 0; at = s.indexOf('@media ', at + 1)) {
    const open = s.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < s.length; i += 1) {
      if (s[i] === '{') depth += 1;
      else if (s[i] === '}') { depth -= 1; if (depth === 0) { out.push({ query: s.slice(at + 6, open).trim(), body: s.slice(open + 1, i) }); break; } }
    }
  }
  return out;
}
/** 一个块里的选择器 → 声明体（只取最外层规则，够用）。 */
function ruleIn(body, selector) {
  const i = body.indexOf(`${selector} {`);
  if (i < 0) return null;
  return body.slice(i + selector.length + 2, body.indexOf('}', i));
}

const short = mediaBlocks(OWN).filter((b) => b.query === '(max-height: 520px)');
const block = short.find((b) => b.body.includes('.zjov--relic .zjcard')) || null;

test('矮屏块存在且只有一条：@media (max-height: 520px) —— 1920×1080 与所有 >520 高的窗口不进这一块', () => {
  assert.equal(mediaBlocks(OWN).length, 1, '补充表只有一个断点块（三选一卡面等高）');
  assert.deepEqual(mediaBlocks(OWN).map((b) => b.query), ['(max-height: 520px)']);
  assert.ok(block, '块里有词条卡面的规则');
});

test('三张卡等高：网格 align-items: stretch + 卡自身 height: 100%（行高仍由最高的那张决定）', () => {
  const grid = ruleIn(block.body, '.zjov--relic .zjov__grid');
  assert.ok(grid, '.zjov__grid 的矮屏声明');
  assert.match(grid, /align-items:\s*stretch/, '整排按最高那张撑满，而不是各按内容高');
  const card = ruleIn(block.body, '.zjov--relic .zjcard');
  assert.ok(card, '.zjcard 的矮屏声明');
  assert.match(card, /height:\s*100%/, '卡拉满行高；矮的那张在卡底留白');
});

test('任何一档都不许被裁：tiers 区 min-height: 0 + overflow-y: auto（装不下时在卡内滚动，而不是被卡底切掉）', () => {
  const tiers = ruleIn(block.body, '.zjov--relic .zjcard__tiers');
  assert.ok(tiers, '.zjcard__tiers 的矮屏声明');
  assert.match(tiers, /min-height:\s*0/, '没有 min-height: 0 的 flex 子项缩不下去，滚不起来');
  assert.match(tiers, /overflow-y:\s*auto/, '压到装不下时在卡内滚动，而不是被 .zjcard 的 overflow: hidden 切掉');
});

test('作用域只在词条浮层：每条规则都带 .zjov--relic（惊变三选一一个字节都不变）', () => {
  for (const sel of ['.zjov__grid', '.zjcard', '.zjcard__tiers']) {
    const hits = [...block.body.matchAll(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`, 'g'))];
    assert.ok(hits.length >= 1, `${sel} 在矮屏块里`);
    for (const m of hits) {
      assert.ok(block.body.slice(0, m.index).endsWith('.zjov--relic '),
        `${sel} 必须挂在 .zjov--relic 下（裸写就会波及惊变浮层）`);
    }
  }
  // 补充表在断点块之外没有 .zjcard 的版式规则（等高不能漏到桌面）
  const outside = bare(OWN).replace(block.body, '');
  assert.doesNotMatch(outside, /\.zjcard\s*\{/, '桌面（>520 高）没有 .zjcard 的补充声明');
  // 惊变那份共用样式表里，「卡是内容高」的原声明保持原样（这条修改没有反向改动它）
  assert.match(JIB, /\.zjcardwrap > \.zjcard \{ flex: none; \}/);
  assert.match(JIB, /\.zjcard \{[^}]*min-height: calc\(2\.4 \* var\(--zj-u\)\)/, '卡的设计最小高仍在 jibian.css，不复制第二份');
});
