// test/ui/crimson-troupe-skin.test.js — 傀影与猩红孤钻（crimson-troupe）局内皮肤：皮肤选择、作用域、几何不变。
//
// task-13（业主 2026-12-06）：把保留的傀影皮肤参照 isomerpoi 的 closure 主题做一次**增量优化**——
// 借鉴它的对比度、金属 / 玻璃质感、描边层级、动效曲线，但落地必须仍是我方视觉语言；
// 不引它的 importmap 主题机制、不引任何上游 JS、不贴任何图片（public/assets/ 已被忽略，美术不入库）。
//
// 这里钉住三件事（每一条都会在皮肤被改坏时变红）：
//   1. 皮肤选择：设置里仍是「默认 + 傀影与猩红孤钻」两项，非法 / 旧值一律回落 neutral；
//      傀影皮肤仍是我方那套入口（body[data-ui-skin="crimson-troupe"]），不是 iso 的 data-ac-terminal-theme。
//   2. 作用域：整份样式表**每一条**规则都在傀影皮肤作用域内（选择器以 body[data-ui-skin="crimson-troupe"]
//      开头，@keyframes / @media 的内层规则同样如此）——默认皮肤因此逐字节零变化。
//   3. 几何不变：皮肤只改颜色 / 背景 / 阴影 / 描边 / 圆角 / 过渡 / 滤镜；**不允许**出现会移动 rect 的声明
//      （width / height / padding / margin / font-size / border-width / inset / top / left / gap / flex / grid …）。
//      现有的几处几何声明是皮肤本来的（演员名牌外框的 padding: 1px、立绘选中态的 right/transform 等），
//      它们各自列在白名单里，逐一说明为什么不能动；新增的几何声明会让这条测试变红。
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS, UI_SKINS, sanitizeSettings } from '../../public/js/ui/gameLogic/settings.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const CSS = 'public/css/screens/crimson-troupe.css';
const raw = read(CSS);
const src = raw.replace(/\/\*[\s\S]*?\*\//g, ''); // 注释里可以引用被禁的写法
const SCOPE = 'body[data-ui-skin="crimson-troupe"]';

/** 扁平规则表：@media / @keyframes 的内层规则也走进来（与 test/client-static.test.js、text-scale.test.js 同一套解析）。 */
function cssRules(text) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) out.push({ selector: m[1].trim(), body: m[2] });
  return out;
}
/** 一条规则体里的声明：{ prop, value }。 */
function decls(body) {
  return body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const i = d.indexOf(':');
    return { prop: i < 0 ? d : d.slice(0, i).trim(), value: i < 0 ? '' : d.slice(i + 1).trim() };
  });
}

describe('皮肤选择：仍是「默认 + 傀影与猩红孤钻」，非法值回落 neutral', () => {
  test('the setting offers exactly neutral and crimson-troupe, and nothing else survives the sanitizer', () => {
    assert.deepEqual([...UI_SKINS], ['neutral', 'crimson-troupe'], '两套：默认 + 傀影与猩红孤钻');
    assert.equal(DEFAULT_SETTINGS.uiSkin, 'neutral', '默认皮肤是官方 HUD');
    assert.equal(sanitizeSettings({}).uiSkin, 'neutral');
    assert.equal(sanitizeSettings({ uiSkin: 'crimson-troupe' }).uiSkin, 'crimson-troupe');
    for (const bad of ['closure', 'initial', 'ac_s_closur', 'joklumarkar-frost', 'p3r', 'Crimson-Troupe', true, 1, null, {}]) {
      assert.equal(sanitizeSettings({ uiSkin: bad }).uiSkin, 'neutral', String(bad));
    }
  });

  test('the opt-in stylesheet is linked by both pages, and is the entry this build ships', () => {
    for (const html of ['public/index.html', 'public/dev/game-mock.html']) {
      assert.ok(read(html).includes(`/css/screens/crimson-troupe.css`), `${html} links the skin`);
    }
    assert.match(read('public/js/screens/game.js'), /const INMATCH_THEMES = new Set\(\['crimson-troupe'\]\);/, 'INMATCH_THEMES');
    assert.match(read('public/js/ui/settings.js'), /\{ id: 'crimson-troupe', label: (?:N_\()?'傀影与猩红孤钻'\)? \}/, '设置项');
    // 设置项的文案必须走 t()（四个语言包都有它）——皮肤不引入新的硬编码界面字符串
    assert.match(read('public/js/ui/settings.js'), /\$\{t\(o\.label\)\}/, '选项文案走 t()');
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      assert.ok(Object.hasOwn(JSON.parse(read(`public/i18n/${lang}.json`)), '傀影与猩红孤钻'), `${lang}: 傀影与猩红孤钻`);
    }
  });

  test('the skin never imports an upstream theme mechanism: no iso scope, no art, no upstream JS', () => {
    // closure 的主题机制是 html[data-ac-terminal-theme="ac_s_closur"] + importmap 里的 ui-themes —— 一律不引
    assert.doesNotMatch(src, /ac-terminal-theme|ac_s_closur|ui-themes|importmap|__spUI/);
    // 美术不入库：样式表里不允许出现任何 url()（图片、字体、data: SVG 一律不行；质感全部用 CSS 渐变近似）
    assert.doesNotMatch(src, /url\(/, 'no image / font / data: url in the skin');
    // 皮肤不碰战场渲染树（另一队员在做）
    assert.doesNotMatch(src, /render-guicheng|board3d|\.field__|canvas/);
  });
});

describe('作用域：每一条规则都在傀影皮肤内，默认皮肤零变化', () => {
  /**
   * 一条规则的选择器是否**全部**限定在傀影皮肤内。
   * 皮肤作用域有两种写法：普通规则是 `body[data-ui-skin="crimson-troupe"] …`；
   * 低画质那两条是 `body[data-ui-quality="low"][data-ui-skin="crimson-troupe"] …`（两个属性同在 body 上）。
   * 判定方式：选择器的每一个**顶层**逗号分段都必须以 `body[` 开头、且带 `data-ui-skin="crimson-troupe"`。
   * 顶层 = 不在 :is(…) / :not(…) / :where(…) 的括号里（那里的逗号是参数分隔符，不是选择器分段）。
   */
  function topLevelParts(selector) {
    const out = [];
    let depth = 0, start = 0;
    for (let i = 0; i < selector.length; i++) {
      const c = selector[i];
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === ',' && depth === 0) { out.push(selector.slice(start, i).trim()); start = i + 1; }
    }
    out.push(selector.slice(start).trim());
    return out.filter(Boolean);
  }
  const inSkin = (selector) => topLevelParts(selector)
    .every((s) => /^body\[/.test(s) && s.includes('data-ui-skin="crimson-troupe"'));

  test('every rule (inside @media / @keyframes too) is scoped to body[data-ui-skin="crimson-troupe"]', () => {
    const rules = cssRules(src);
    assert.ok(rules.length > 100, `样式表有 ${rules.length} 条规则`);
    const unscoped = rules
      .map((r) => r.selector)
      // @keyframes 的百分比关键帧（from / to / 55%）不是选择器：它们的名字由下面的 animation 断言钉住
      .filter((s) => !/^(from|to|\d+%)$/.test(s))
      .filter((s) => !inSkin(s));
    assert.deepEqual(unscoped, [], '每条规则都以带 data-ui-skin="crimson-troupe" 的 body 选择器开头');
  });

  test('no bare :root / html / body rule: the tokens only exist inside the skin scope', () => {
    for (const r of cssRules(src)) {
      if (/^(from|to|\d+%)$/.test(r.selector)) continue;
      for (const part of topLevelParts(r.selector)) {
        assert.doesNotMatch(part, /^:root\b/, part);
        assert.doesNotMatch(part, /^html\b/, part);
        assert.match(part, /^body\[/, part);
      }
    }
    // 每个 --sk-* token 都声明在皮肤作用域的那一块里
    const block = src.slice(src.indexOf(`${SCOPE} {`), src.indexOf('}', src.indexOf(`${SCOPE} {`)));
    for (const m of src.matchAll(/(--sk-[\w-]+)\s*:/g)) assert.ok(block.includes(`${m[1]}:`), `${m[1]} is declared inside the skin block`);
  });

  test('the keyframes are the skin\'s own, and they animate paint only (落定后不留位移)', () => {
    const names = [...src.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
    assert.deepEqual(names, ['sk-spot-in', 'sk-placard-in', 'sk-disc-glow'], '皮肤自己的三段动效，没有上游的 cfinal-* / gtopc-*');
    for (const n of names) {
      assert.ok(src.includes(`animation: ${n} `), `${n} is used by a scoped rule`);
      // 关键帧内部是 `from { … } to { … }` 的步骤块：逐块取声明（把步骤选择器当声明名会误判）。
      // 只允许动 opacity / transform / filter：三者都不改布局，落定后 rect 与静置态一致。
      const block = src.slice(src.indexOf(`@keyframes ${n}`), src.indexOf('\n}', src.indexOf(`@keyframes ${n}`)));
      const steps = [...block.matchAll(/(?:from|to|\d+%)\s*\{([^}]*)\}/g)].map((m) => m[1]);
      assert.ok(steps.length > 0, `${n} has keyframe steps`);
      for (const step of steps) {
        for (const d of decls(step)) {
          assert.ok(['opacity', 'transform', 'filter'].includes(d.prop), `${n}: ${d.prop} is paint-only`);
        }
      }
    }
  });

  test('reduced motion still switches the whole skin off (业主的口径：减动效下关闭动画)', () => {
    const i = src.indexOf('@media (prefers-reduced-motion: reduce)');
    assert.ok(i >= 0, 'the skin has its own reduce-motion block');
    const tail = src.slice(i);
    assert.match(tail, /animation: none !important; transition: none !important;/);
    // 规则必须仍然带皮肤作用域（三个选择器：* / *::before / *::after）
    for (const sel of ['*', '*::before', '*::after']) {
      assert.ok(tail.includes(`${SCOPE} ${sel}`), `${SCOPE} ${sel} is inside the reduce-motion block`);
    }
  });

  test('low quality drops only the textures, never a state', () => {
    const low = src.slice(src.indexOf('body[data-ui-quality="low"]'));
    assert.match(low, /\.shopbar__row::after \{ display: none; \}/, '低画质丢掉幕幔纹理');
    assert.match(low, /\.scard\.is-frozen::after \{ background: none; \}/, '低画质丢掉幕幔纹理');
    assert.match(low, /data-ui-skin="crimson-troupe"/, '仍带皮肤作用域');
  });
});

describe('几何不变：皮肤只改画，不改 rect', () => {
  /**
   * 会移动 rect 的属性。**真实选择器**上不允许出现白名单之外的这些声明。
   * 伪元素（::before / ::after）不参与父盒布局、也不是 DOM 节点，几何门禁比对的是真实节点的 rect，
   * 所以皮肤画在伪元素上的装饰层（演员名牌细框、落幕幕布、票根金线、幕幔纹理）不在这条检查里；
   * @keyframes 的 from / to 步骤同理（只存在于动画期间，reduced-motion 下整段关闭）。
   */
  const GEOMETRY = new Set([
    'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'top', 'right', 'bottom', 'left', 'inset',
    'font-size', 'line-height', 'letter-spacing', 'font-family', 'font-weight',
    'border', 'border-width', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'border-style', 'outline-width', 'outline-offset',
    'display', 'position', 'float', 'clear', 'overflow', 'overflow-x', 'overflow-y',
    'flex', 'flex-basis', 'flex-grow', 'flex-shrink', 'flex-direction', 'flex-wrap',
    'grid', 'grid-template-columns', 'grid-template-rows', 'gap', 'row-gap', 'column-gap',
    'align-items', 'justify-content', 'text-align', 'vertical-align',
    'transform', 'translate', 'scale', 'rotate', 'zoom', 'box-sizing', 'aspect-ratio', 'z-index',
  ]);
  /**
   * 皮肤里**已经在**的几何声明（v1 落地时业主验收过的），逐条写明为什么动不得。
   * 多一条、少一条、改一条都会被下面两条测试抓到。
   * 键是 `选择器|属性`（一个选择器可以有几个属性）。
   */
  const ALLOWED = new Set([
    // 无边框剧院台口：原生 2px 边框按业主「边框不要」的要求收成 0（.has-sprite 变体原生就是 border:0）。
    ':is(.gtop__iconbtn,.enemybtn):not(.has-sprite)|border',
    ':is(.gtop__iconbtn,.enemybtn):not(.has-sprite):hover|border',
    ':is(.gtop__iconbtn,.enemybtn).has-sprite:hover|border',
    // 给伪元素一个定位上下文（relative 不带偏移，盒模型与位置都不变）。
    '.bstrip-scroll|position',
    '.shopbar .toolbtn|position',
    '.scard__soldtxt|position',
    '.bpop__head|position',
    // 立绘选中态（.is-armed）把头图滑到中轴：只存在于第一次点击的瞬态，静置态一个像素不动。
    '.scard.is-armed .scard__art|right',
    '.scard.is-armed .scard__art|transform',
    '.scard.is-armed .scard__body|align-items',
    '.scard.is-armed .scard__body|text-align',
    '.scard.is-armed .scard__name|max-width',
    // 谢幕幕幔画在 .scard__top 之上：只抬层级，盒模型不变。
    '.scard.is-frozen .scard__top|z-index',
    // 键盘焦点环的偏移（:focus-visible 的轮廓画在盒外，不占布局）。
    ':is(button,.scard,[tabindex="0"]):focus-visible|outline-offset',
  ]);

  /** 真实选择器（去掉皮肤作用域前缀、排除伪元素与关键帧步骤）。 */
  const realRules = () => cssRules(src)
    .filter((r) => !/^(from|to|\d+%)$/.test(r.selector))
    .filter((r) => !/::(before|after)\b/.test(r.selector))
    .map((r) => ({ ...r, key: r.selector.startsWith(`${SCOPE} `) ? r.selector.slice(SCOPE.length + 1) : r.selector }));

  test('no real selector declares a geometry property that is not on the documented list', () => {
    const bad = [];
    for (const r of realRules()) {
      for (const d of decls(r.body)) {
        if (!GEOMETRY.has(d.prop)) continue;
        if (ALLOWED.has(`${r.key}|${d.prop}`)) continue;
        bad.push(`${r.selector} { ${d.prop}: ${d.value} }`);
      }
    }
    assert.deepEqual(bad, [], '皮肤不改布局几何（rect 不得位移）');
  });

  test('every documented exception is still in the file (a stale whitelist entry would hide a real change)', () => {
    const rules = realRules();
    for (const entry of ALLOWED) {
      const [key, prop] = entry.split('|');
      const hit = rules.some((r) => r.key === key && decls(r.body).some((d) => d.prop === prop));
      assert.ok(hit, `${key} { ${prop} } is still declared`);
    }
  });

  test('the frozen imprint keeps its box (visibility, never display:none) — the geometry gate compares it', () => {
    assert.match(src, new RegExp(`${SCOPE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\.scard__ice \\{ visibility: hidden; \\}`));
    assert.doesNotMatch(src, /\.scard__ice[^{]*\{[^}]*display:\s*none/, 'display:none would collapse the .3rem placeholder');
  });

  test('the file never writes a size floor, so 界面大小 / 文字大小 are untouched by the skin', () => {
    // theme.css 的两个根（--sp-ui / --t）以及它们引用的 max(<rem>, <px>) 尺寸下限：皮肤一个都不写
    assert.doesNotMatch(src, /--sp-ui|--t\b|--t-step/, 'the skin never reads or writes the size roots');
    assert.doesNotMatch(src, /\bmax\(/, 'no max(<rem>, <px>) floor in the skin');
    assert.doesNotMatch(src, /font-size/, 'no font-size at all: the skin cannot rescale text');
  });
});

describe('借鉴落地：closure 的手法只以我方视觉语言出现', () => {
  test('the two-colour halo is ours: inner antique gold + outer IS2 warm red, declared as tokens', () => {
    assert.match(src, /--sk-spark: #ab2a24;/, 'IS2 主题图取样的暖红（出处写在 token 注释里，图片不入库）');
    assert.match(src, /--sk-glow: 0 0 \.22rem rgba\(171,42,36,\.2\), 0 0 \.06rem rgba\(232,201,126,\.1\);/);
    assert.match(src, /--sk-halo-num: 0 0 \.05rem rgba\(232,201,126,\.36\), 0 0 \.14rem rgba\(171,42,36,\.32\);/);
    // 借鉴的入场曲线（closure 的 cubic-bezier(.2,.8,.3,1)）只改曲线，不改时长与终态
    assert.match(src, /--sk-ease: cubic-bezier\(\.2,\.8,\.3,1\);/);
    assert.match(src, /--sk-motion: 200ms var\(--sk-ease\);/, '时长仍是 200ms');
    // 暖黑凹槽：IS2 暗部是棕黑而不是冷紫黑
    assert.match(src, /--sk-well: #140c09;/);
  });

  test('the borrowed edge layering is drawn with box-shadow / text-shadow / gradients only', () => {
    // 借鉴的「外亮内暗」层级：键帽、标记牌、量表亮格、圆盘外光 —— 全部是 box-shadow / text-shadow
    assert.match(src, /\.shopbar \.toolbtn kbd \{[^}]*box-shadow: inset 0 1px \.04rem rgba\(0,0,0,\.5\), inset 0 -1px 0 rgba\(232,201,126,\.1\);/s);
    assert.match(src, /\.gm__effects \.effect \{[^}]*box-shadow: inset 0 1px 0 rgba\(232,201,126,\.12\), inset 0 -1px 0 rgba\(0,0,0,\.34\);/s);
    assert.match(src, /:is\(\.funds__num,\.shopbar-tab__funds b\) \{ text-shadow: var\(--sk-halo-num\); \}/);
    assert.match(src, /\.countdown__gauge i\.on \{[^}]*box-shadow: 0 0 6px rgba\(207,59,85,\.5\), 0 0 \.05rem rgba\(232,201,126,\.3\);/s);
    assert.match(src, /\.bslot \.bond\.is-active \.bond__core \{[^}]*0 0 \.16rem rgba\(171,42,36,\.36\);/s);
    assert.match(src, /\.bpop__disc\.is-active \{[^}]*0 0 \.24rem rgba\(171,42,36,\.5\);/s);
  });

  test('the semantic colours the skin must not touch are still untouched', () => {
    // is-warn 的橙色、tier--N 的稀有度薄荷、discount / premium 价签都是语义色：皮肤没有给它们写颜色
    assert.doesNotMatch(src, /\.countdown\.is-warn[^{]*\{[^}]*color/, '超时橙色不被皮肤覆盖');
    assert.doesNotMatch(src, /\.tier--\d[^{]*\{[^}]*color/, '干员星级牌的稀有度色不被覆盖');
    assert.doesNotMatch(src, /\.hex--discount[^{]*\{[^}]*--hex-c/, '折扣价签的语义色不被覆盖');
    assert.doesNotMatch(src, /\.hex--premium[^{]*\{[^}]*--hex-c/, '加价价签的语义色不被覆盖');
  });

  test('the palette stays in the theatre family: no closure cyan / magenta / purple anywhere', () => {
    // closure 的主色是 #59F3FE 青 / #E45AC8 品红 / #8B5CF6 紫；我方皮肤只走绯红 · 深红 · 夜帷黑 · 古金 · 骨纸
    for (const hex of ['59f3fe', '59F3FE', 'e45ac8', 'E45AC8', '8b5cf6', '8B5CF6', '9be7ff', '2decf6', '779dff']) {
      assert.ok(!src.toLowerCase().includes(hex.toLowerCase()), `${hex} (closure) must not appear`);
    }
  });
});
