// test/ui/duelx-guards.test.js — 决斗模拟（DUEL）界面的**护栏**：把「底栏不吃指针」「零泄漏」「尺寸不回退」
// 「出售只有一个入口」「级联顺序」这五条变成可以在 CI 里复跑的不变量。
//
// 为什么需要这一份（业主 S4 清单 A1 + 还债 6）：S3 的两次回归都不是逻辑错，而是**接线漏了**——
//   ① `.duelx-root` 哪天被加上 `pointer-events: auto`，截图一模一样，玩家却点不到棋盘 / 整备区（底栏外壳是压在那条
//      保留带上的、`.duelx-host` 更是 `inset:0` 的透明层）；
//   ② `underframeActions` 有三个调用点，S3 只给渲染与键盘那两处补了 `{ noSell }`，第三处（撤退自检）漏了 —— 今天它只
//      判 `retreat` 所以看不出问题，但下一次在它旁边加出售就是第二个入口；
//   ③ `data.lookup('chess', 'p3:…')` 查不到合并池的记录 ⇒ 决斗房的详情卡根本打不开，而脚本只打印、不判。
// 静态断言只认**源码事实**（CSS 规则与调用点原文），运行时那一半在 devtools/check-duelx-leak.mjs（官方房零泄漏）与
// devtools/render-check-duel-room.mjs 的 HIT_PROBE（棋盘 / 待部署区的 elementFromPoint 采样 + 直接读
// getComputedStyle 的 pointer-events 判据，见 `pe` 那一支）。
//
// S4 复审后有两条被实测绕过（handoff/ygo-mode/reviews/gameplay-S4.md 必修 1/2），本文件补的是其中的**静态**两条：
//   缝 3（值判据只吃一个 token）：原来的 `noSell: ([^,}\s]+)` 对 `{ noSell: L.duelRoom && false }` 取到 `L.duelRoom`
//     ⇒ 破坏性实验里 7/7 仍绿。现在要求值**整表达式**等于 `duelRoom` / `L.duelRoom`（见 noSellViolations），
//     并把 duelx-actions.test.js 的两条逐字正则（渲染 / 键盘调用点）并进来 —— 任一处被改坏，两个套件都红。
//   缝 4（级联绕过）：`.gm__hud > * { pointer-events: auto }`（screens/game.css:50、iso-skin/game.css:55，同为
//     (0,1,0)）今天靠「duelx.css 后加载」才输给 `.duelx-root { pointer-events: none }`。顺序一挪两级护栏都不报，
//     所以这里加一条顺序断言，并顺带检查「排在 duelx.css 之后」的样式表里不再声明 `.gm__hud` 的 auto。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (rel) => fileURLToPath(new URL(`../../${rel}`, import.meta.url));
const DUELX_CSS = path('public/css/screens/duelx.css');
const GAME_PANELS_CSS = path('public/css/screens/game-panels.css');
const GAME_JS = path('public/js/screens/game.js');
const DETAIL_JS = path('public/js/ui/detailPanel.js');
const FACING_JS = path('public/js/ui/facing.js');
const INDEX_HTML = path('public/index.html');

/** 去掉注释（本文件的注释里有大量中文与反引号，不先剥掉会把规则和注释混在一起）。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * 去掉 JS 的 `//` 与块注释，**保留**字符串 / 模板串里的内容（game.js 的注释里就引用着
 * `underframeActions(ctx, uid, { noSell })` 这种形状 —— 不剥注释就会把注释放当成调用点）。
 * @param {string} src
 * @returns {string}
 */
function stripJsComments(src) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += n ?? ''; i += 2; continue; }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; out += c; i++; continue; }
    out += c;
    i++;
  }
  return out;
}

/**
 * 最小的 CSS 规则扫描器：返回 `{ cond, selectors, body }`，@media / @supports / @layer 的分组会递归展开（cond 记层）。
 * 只服务本文件的两条断言（选择器与声明），不追求完整语法。
 * @param {string} src
 * @returns {{ cond: string, selectors: string[], body: string }[]}
 */
function parseCss(src) {
  const out = [];
  const walk = (text, cond) => {
    let i = 0;
    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i])) i++;
      if (i >= text.length) break;
      if (text[i] === '}') { i++; continue; }
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const prelude = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      for (; j < text.length; j++) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') { depth--; if (!depth) break; }
      }
      const body = text.slice(open + 1, j);
      i = j + 1;
      if (prelude.startsWith('@')) {
        if (/^@(media|supports|layer|scope)/i.test(prelude)) walk(body, [...cond, prelude]);
        continue;                                   // @font-face 之类没有嵌套选择器，跳过
      }
      out.push({ cond: cond.join(' '), selectors: prelude.split(',').map((s) => s.trim()).filter(Boolean), body });
    }
  };
  walk(stripComments(src), []);
  return out;
}

/** 一条规则里的某个声明值（'' = 没声明）。 */
const decl = (body, prop) => {
  const m = new RegExp(`(?:^|[;{\\s])${prop.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}\\s*:\\s*([^;]+)`, 'i').exec(body);
  return m ? m[1].trim() : '';
};
/** 压掉多余空白，便于比较算式。 */
const flat = (s) => String(s).replace(/\s+/g, ' ').trim();

/**
 * `noSell:` 的**整表达式**审计（S4 缝 3）：把合法的 `noSell: duelRoom` / `noSell: L.duelRoom` 抹成占位符，
 * 剩下的任何 `noSell:` 都是「值不是那一个标识符」。
 *
 * 为什么不能只取一个 token：改坏法 `{ noSell: L.duelRoom && false }` 里，旧判据 `[^,}\s]+` 取到的是 `L.duelRoom`，
 * 于是「来源只能是 duelRoom 判据」这条断言在**语义完全反了**的代码上仍然成立（S4 复审的破坏性实验实测 7/7 绿）。
 * 把整段值当成黑名单比对，`&& false` / `|| true` / `!duelRoom` / `Boolean(...)` 一律落网。
 * @param {string} src 已剥注释的源码
 * @returns {{ total: number, violations: string[] }} total = 合法值的处数，violations = 违例值的原文
 */
function noSellCallValues(src) {
  const legal = /noSell\s*:\s*(?:duelRoom|L\.duelRoom)\s*(?=[,}])/g;
  const total = (src.match(legal) || []).length;
  // 占位符整段替掉（不能留 `noSell:` 前缀，否则下面的扫描会把合法处也当成违例）
  const stripped = src.replace(legal, '__NO_SELL_OK__');
  const violations = [...stripped.matchAll(/noSell\s*:\s*([^\n]*)/g)]
    .map((m) => m[1].replace(/\s+/g, ' ').trim().slice(0, 60));
  return { total, violations };
}

const CSS = parseCss(readFileSync(DUELX_CSS, 'utf8'));
const PANELS_CSS = parseCss(readFileSync(GAME_PANELS_CSS, 'utf8'));

test('`.duelx-root` 永远不许出现 pointer-events: auto —— 外壳只吃 none，不吃待部署区的命中区', () => {
  const rootRules = CSS.filter((r) => r.selectors.includes('.duelx-root'));
  assert.ok(rootRules.length > 0, 'duelx.css 里必须有 .duelx-root 的规则');
  const values = rootRules.map((r) => decl(r.body, 'pointer-events')).filter(Boolean).map((v) => v.replace(/;$/, ''));
  assert.ok(values.length > 0, '.duelx-root 必须显式声明 pointer-events（不许靠继承自 .gm__hud > * 的 auto）');
  for (const v of values) assert.equal(flat(v), 'none', `.duelx-root 的 pointer-events 只能是 none，实见 ${v}`);
  // 锚点 `.duelx-host` 是 inset:0 的透明层：它要是 auto，整块棋盘都被吃掉（比外壳更严重）
  const hostRules = CSS.filter((r) => r.selectors.includes('.duelx-host'));
  assert.ok(hostRules.length > 0, 'duelx.css 里必须有 .duelx-host 的规则');
  for (const r of hostRules) {
    const v = decl(r.body, 'pointer-events');
    assert.equal(flat(v), 'none', `.duelx-host 的 pointer-events 必须是 none，实见 ${v || '(未声明)'}`);
  }
});

test('duelx.css 里唯一允许的 pointer-events: auto 只钉在敌情按钮和底栏可交互子元素上', () => {
  const ALLOWED = ['.duelx-wave button', '.duelx-root button', '.duelx-root [role="button"]', '.duelx-root .duelx-act'];
  const autoRules = CSS.filter((r) => /(?:^|[;\s])pointer-events\s*:\s*auto/i.test(r.body));
  assert.equal(autoRules.length, 1, `只允许一条规则声明 pointer-events: auto（可交互子元素的复位），实见 ${autoRules.length} 条`);
  const [reset] = autoRules;
  assert.deepEqual(reset.selectors, ALLOWED, '复位规则的选择器：敌情按钮 / button / [role="button"] / .duelx-act');
  // 命中区 44px 与焦点环也钉在同一条规则族里（10-ui-review.md P1-1 / P1-4：行内小按钮也要 ≥44 CSS px）
  assert.match(reset.body, /min-width:\s*var\(--tap-min,\s*44px\)/, '可交互子元素的命中区下限取 --tap-min');
  assert.match(reset.body, /min-height:\s*var\(--tap-min,\s*44px\)/, '可交互子元素的命中区高度下限取 --tap-min');
  const focus = CSS.filter((r) => r.selectors.some((s) => s.includes(':focus-visible')));
  assert.ok(focus.length > 0, '焦点环规则在（:focus-visible 单独一条选择器表，见文件头）');
  for (const r of focus) {
    assert.ok(r.selectors.every((s) => s.startsWith('.duelx-')), '焦点环只挂在 .duelx-* 上');
    assert.ok(!/pointer-events\s*:\s*auto/i.test(r.body), '焦点环那条选择器表不得顺带复位指针');
  }
});

test('duelx.css 的每条规则都带 duelx 选择器 —— 官方房一个元素都命中不了（零泄漏的静态半边）', () => {
  assert.ok(CSS.length > 20, '解析到 duelx.css 的规则（自检：扫描器没瞎）');
  for (const r of CSS) {
    for (const sel of r.selectors) {
      assert.match(sel, /duelx/i, `选择器「${sel}」不含 duelx ⇒ 它可能在官方房命中别的元素`);
    }
  }
});

test('底栏总高与坞宽算式不回退：2.64rem + 3px / max(设计宽, 3 × --tap-min + .4rem + 1px)', () => {
  const base = CSS.find((r) => r.selectors.includes('.duelx-root') && !r.cond);
  assert.ok(base, '.duelx-root 的基础规则在');
  // 高度：外壳 2.44rem + 3px，再由 bottom 补 .2rem ⇒ 2.64rem + 3px（= HUD_REM.shopBarTop / fieldHost.js）
  assert.equal(flat(decl(base.body, 'height')), 'calc(2.44rem + 3px)', 'height 必须是 calc(2.44rem + 3px)');
  assert.equal(flat(decl(base.body, 'bottom')), 'calc(.2rem - var(--sa-b, 0px))', 'bottom 必须补上 .2rem（安全区同 devices.css）');
  // 坞列宽：宽档 3.6rem、窄档 4.4rem，两档都带 max() 命中区地板（S3b 高 1）
  const floor = 'max(3.6rem, calc(3 * var(--tap-min, 44px) + .4rem + 1px)) minmax(0, 1fr)';
  assert.equal(flat(decl(base.body, 'grid-template-columns')), floor, '宽档坞列宽算式');
  const narrow = CSS.find((r) => r.selectors.includes('.duelx-root') && /max-width:\s*860px/.test(r.cond));
  assert.ok(narrow, '窄档（≤860px）的 .duelx-root 规则在');
  assert.equal(flat(decl(narrow.body, 'grid-template-columns')),
    'max(4.4rem, calc(3 * var(--tap-min, 44px) + .4rem + 1px)) minmax(0, 1fr)', '窄档坞列宽算式');
  // 只改列宽，不改高度：窄档那块里不许再出现 height / bottom
  assert.equal(decl(narrow.body, 'height'), '', '窄档不许改 height（否则底栏总高回退）');
  assert.equal(decl(narrow.body, 'bottom'), '', '窄档不许改 bottom');
});

test('duelx.css 仍然排在 devices.css 之前、devices.css 仍是最后一个样式表', () => {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const at = (href) => html.indexOf(href);
  assert.ok(at('/css/screens/duelx.css') > 0, 'index.html 必须注册 duelx.css');
  assert.ok(at('/css/screens/duelx.css') < at('/css/devices.css'), 'duelx.css 必须在 devices.css 之前');
  const links = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(links[links.length - 1], '/css/devices.css', 'devices.css 必须是最后一个样式表（test/client-static.test.js 同一条口径）');
});

test('underframeActions 的**每个**调用点都带 noSell（第三处旁路：撤退自检）', () => {
  const src = stripJsComments(readFileSync(GAME_JS, 'utf8'));
  const calls = [...src.matchAll(/underframeActions\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map((m) => m[1]);
  assert.ok(calls.length >= 3, `game.js 里至少三处调用（渲染 / 键盘 / 撤退自检），实见 ${calls.length}`);
  for (const args of calls) {
    assert.match(args, /noSell\s*:/, `调用点必须传 noSell（否则就是第二个出售入口）：underframeActions(${args})`);
  }
  // 判据来源只能是 duelRoom / L.duelRoom —— 硬编码、取反、直接调 isDuelRoom 都不许（官方房零变化）。
  // S4 缝 3：值的判据是**整表达式**（`noSell: L.duelRoom && false` 这种必须落网），不是前缀匹配。
  const { total, violations } = noSellCallValues(src);
  assert.deepEqual(violations, [],
    `noSell 的值只能是 duelRoom / L.duelRoom 这**一个标识符**（不许 && / || / ! / 其它包装），实见 ${JSON.stringify(violations)}`);
  assert.equal(total, calls.length, `每个调用点各一处合法 noSell（调用 ${calls.length} 处、合法值 ${total} 处）`);
  // 撤退自检那一处：只判 retreat，且门控是 L.duelRoom
  assert.match(src, /if \(pieceActionBusy\.current \|\| !underframeActions\(L\.placeCtx, uid, \{ noSell: L\.duelRoom \}\)\?\.retreat\) return;/,
    '撤退自检必须读同一份 { noSell: L.duelRoom }');
  // 官方房零影响：opts 缺省为空（noSell 不成立），且 noSell 只把 sell 置空 —— 撤退 / 销毁一个不动
  const facing = readFileSync(FACING_JS, 'utf8');
  assert.match(facing, /export function underframeActions\(ctx, uid, opts = \{\}\)/, 'underframeActions 的第三参缺省为空对象');
  assert.match(facing, /const noSell = opts\?\.noSell === true;/, '只有显式 true 才掐出售（官方房不传即原样）');
  assert.match(facing, /sell: noSell \? null : /, 'noSell 只把出售置空，撤退 / 销毁不变');
});

test('决斗房的详情卡按合并池记录解析；官方房传 null（行为零变化）', () => {
  const detail = readFileSync(DETAIL_JS, 'utf8');
  // resolveDetail 接受 pool，且 chess / items 两条 lookup 都优先池
  assert.match(detail, /export function resolveDetail\(target, pieces, \{ priv = null, backups = data\.get\('backups'\), pool = null \} = \{\}\)/,
    'resolveDetail 必须能收到 pool（决斗房的合并池）');
  assert.match(detail, /const lookupChess = \(id\) => \(pool && pool\.chess && pool\.chess\[id\]\) \|\| data\.lookup\('chess', id\);/,
    'chess 查不到池内记录时回落到官方表');
  assert.match(detail, /const lookupItem = \(id\) => \(pool && pool\.items && pool\.items\[id\]\) \|\| data\.lookup\('items', id\);/,
    'items 查不到池内记录时回落到官方表');
  // 棋子 / 卡 / 装备 / 场上单位四条分支都走这层（漏一条就是一个打不开的入口）
  for (const call of ['lookupChess(p.id)', 'lookupChess(target.id)', 'lookupChess(u.defId)', 'lookupItem(p.id)', 'lookupItem(target.id)', 'lookupItem(u.defId)']) {
    assert.ok(detail.includes(call), `resolveDetail 的 ${call} 分支必须走池优先的 lookup`);
  }
  // game.js 只在决斗房传池子：官方房 null ⇒ 解析路径逐字等于改动前
  const game = readFileSync(GAME_JS, 'utf8');
  assert.match(game, /import \{ duelPool \} from '\.\.\/ui\/duelx\/deckCards\.js';/, 'game.js 从 deckCards.js 取池子');
  assert.match(game, /pool: duelRoom \? duelPool\(\) : null,/, '只有 isDuelRoom 为真时才把池子交给详情卡');
  // 出售仍然不画：DetailPanel 既没收到 editable、也没有 onSell，且 noSell 继续生效
  assert.match(game, /noSell=\$\{duelRoom\}/, 'DetailPanel 收到 noSell=${duelRoom}');
  assert.ok(!/DetailPanel[^]*?editable=/.test(game.slice(game.indexOf('<${DetailPanel}'), game.indexOf('<${DetailPanel}') + 600)),
    'DetailPanel 仍然不接收 editable（官方房那张卡今天就没有 actions 块，接上会改变官方房行为）');
});

// ---- S4 缝 3（下半）：把 duelx-actions.test.js 的**逐字**正则并进护栏 ------------------------------
// 为什么两处都要有：值判据（上一条）只钉「值是不是那一个标识符」，钉不住「调用点整行长什么样」；
// 而 duelx-actions.test.js:136-150 的逐字正则可以被人「顺手放宽」而不会被本文件发现。两处都跑，一处被改坏即红。
test('渲染 / 键盘两处调用点逐字钉住（duelx-actions 的逐字正则并入护栏）', () => {
  const src = stripJsComments(readFileSync(GAME_JS, 'utf8'));
  assert.match(src, /const ufActionsShown = sel \? underframeActions\(placeCtx, sel\.uid, \{ noSell: duelRoom \}\) : null;/,
    '渲染路径必须逐字是 noSell: duelRoom');
  assert.match(src, /const available = underframeActions\(L\.placeCtx, uid, \{ noSell: L\.duelRoom \}\);/,
    '键盘路径必须逐字是 noSell: L.duelRoom');
  // 出售的派发点只有一个（sellOwnPiece），且键盘那一支的守卫读的就是上面这份 available
  assert.match(src, /else if \(act === 'sell' && available\?\.sell != null\) await sellOwnPiece\(uid\);/,
    '键盘的成交条件读 available.sell —— 与渲染同一份判据');
});

// ---- S4 缝 4：级联顺序 ------------------------------------------------------------------------------
// 事实：`.gm__hud > * { pointer-events: auto }`（screens/game.css:50）与 `.duelx-root { pointer-events: none }`
// 同为 (0,1,0)，**同分看先后** —— 今天 `none` 赢，唯一原因是 duelx.css 在 game.css 之后加载。
// 把 duelx.css 挪到前面（或把 game.css 挪到后面），外壳就变回 auto，而静态断言 1 与运行时 HIT 采样**都不查级联**。
// 所以这里把顺序本身变成判据，并顺带扫一遍「排在 duelx.css 之后」的样式表。
test('级联顺序：game.css / iso-skin/game.css 必须排在 duelx.css 之前，之后不再有 .gm__hud 的 auto', () => {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const links = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  const ix = (href) => links.indexOf(href);
  const duelAt = ix('/css/screens/duelx.css');
  assert.ok(duelAt > 0, 'index.html 必须注册 duelx.css');
  // 前提（这条断言是缝 4 的因果，不是装饰）：那两个文件里真的有一条 (0,1,0) 的 auto
  for (const href of ['/css/screens/game.css', '/css/iso-skin/game.css']) {
    const src = readFileSync(path(`public${href}`), 'utf8');
    const hazard = parseCss(src).filter((r) => r.selectors.some((s) => /\.gm__hud\s*>\s*\*/.test(s)));
    assert.ok(hazard.length > 0, `${href} 里必须仍有一条 .gm__hud > * 的规则（缝 4 的前提）`);
    assert.ok(hazard.some((r) => flat(decl(r.body, 'pointer-events')).toLowerCase() === 'auto'),
      `${href} 的 .gm__hud > * 声明了 pointer-events: auto —— 它就是与非 none 外壳同分的那条`);
    // 顺序：必须在 duelx.css 之前（同分时后者赢）
    assert.ok(ix(href) >= 0, `${href} 必须注册`);
    assert.ok(ix(href) < duelAt, `${href} 必须排在 duelx.css 之前（同分 (0,1,0) 时后加载者赢，挪前就把 .duelx-root 变回 auto）`);
  }
  // 排在 duelx.css 之后的样式表里也不许再出现 `.gm__hud` 的 auto：那样等于把顺序检查绕过去
  for (const href of links.slice(duelAt + 1)) {
    if (!href.startsWith('/css/')) continue;
    let src = '';
    try { src = readFileSync(path(`public${href}`), 'utf8'); } catch { continue; }
    for (const r of parseCss(src)) {
      for (const sel of r.selectors) {
        if (!/\.gm__hud\b/.test(sel)) continue;
        assert.notEqual(flat(decl(r.body, 'pointer-events')).toLowerCase(), 'auto',
          `${href} 的「${sel}」声明了 pointer-events: auto，且它排在 duelx.css 之后 —— 会盖掉 .duelx-root 的 none`);
      }
    }
  }
  // duelx.css 自己也不许碰 `.gm__hud`（另一条断言已要求每条选择器都含 duelx；这里把原因写清楚）
  const own = readFileSync(DUELX_CSS, 'utf8');
  for (const r of parseCss(own)) {
    for (const sel of r.selectors) assert.ok(!/\.gm__hud\b/.test(sel), `duelx.css 不许写 .gm__hud 的规则（实见「${sel}」）`);
  }
});

// ---- S4d：可点性护栏（S4c 暴露的真实缺陷：几何全绿、玩家点不到）----------------------------------------
// 缺陷（handoff/ygo-mode/integration/shots/s4c-crop-dock-behind-panel-792.png、s4c-summary.md）：792×360 下选中
// 场上单位、详情卡打开后，`.dpanel`（z-index 9）压住 `.duelx-root` 的坞（z-index 2）——三个 44px 动作项各 44px、
// 坞 0 溢出、底栏总高不变，**几何判据三档全绿**，但每项 82% 的高度被卡盖住（1280 下是每项顶部 40%）。
// 下面四条把「这件事不会再发生」拆成静态可查的事实：
//   ① 修点在 game-panels.css，且**只**挂在 `.gm.is-duel` 上（官方房没有这个类 ⇒ 层叠结果逐字不变）；
//   ② 让开保留带的算式与底栏上沿严格相等（2.44rem + 3px + .2rem − --sa-b），底栏总高不许跟着动；
//   ③ 模式标记由 game.js 的 `duelRoom`（= isDuelRoom）加在 `.gm` 上，且名字不许带 "duelx"
//     （devtools/check-duelx-leak.mjs 用 `[class*="duelx"]` 统计决斗界面元素并要求它们全在 `.duelx-host` 里）；
//   ④ duelx.css 依旧不写 `.gm__hud` / `.dpanel`：官方组件与决斗界面的边界不动。
// 运行时那一半在 devtools/render-check-duel-room.mjs 的 DOCK_TAP_PROBE（坞里每个 `.duelx-act` 的盒心问
// elementFromPoint，详情卡打开 / 关闭两个状态各一遍，进 exit code 的 `okTap`）。
test('pointer-events 只许 none（复位那条 auto）：`.duelx-*` 上不许出现 all / painted / visible*', () => {
  const RESET = ['.duelx-wave button', '.duelx-root button', '.duelx-root [role="button"]', '.duelx-root .duelx-act'];
  // 只盯「值」不看「谁」会漏：`pointer-events: all` 与 `painted` 一样吃指针，只是换了个词。
  const ILLEGAL = /^(all|painted|visible|visiblepainted|visiblefill|visiblestroke|fill|stroke|bounding-box)$/i;
  const seen = [];
  const violations = [];
  for (const r of CSS) {
    const raw = decl(r.body, 'pointer-events');
    if (!raw) continue;
    const v = flat(raw).replace(/;$/, '').toLowerCase();
    const where = r.selectors.join(', ');
    seen.push(`${where} → ${v}`);
    if (v === 'none') continue;
    if (v === 'auto') {
      // 唯一的合法 auto：S2 那条「可交互子元素复位」规则（上面一条断言已把它的选择器钉死）
      if (!(r.selectors.length === RESET.length && r.selectors.every((s) => RESET.includes(s)))) violations.push(`${where} → auto（auto 只允许出现在可交互子元素的复位规则上）`);
      continue;
    }
    if (ILLEGAL.test(v)) { violations.push(`${where} → ${v}（all / painted / visible* 都会吃指针）`); continue; }
    violations.push(`${where} → ${v}（只许 none 或复位用的 auto）`);
  }
  assert.ok(seen.length >= 2, `自检：duelx.css 里应当至少有两处 pointer-events（外壳 none + 子元素复位），实见 ${seen.length}`);
  assert.deepEqual(violations, [], `pointer-events 违例：${JSON.stringify(violations)}`);
  // 伪元素这一支单独钉一次：`::before` 的 44px 隐形热区（css/devices.css 的写法）在 duelx.css 里一旦
  // 写成 auto / all，热区就会替整条底栏吃掉待部署区的命中区，而外壳仍然是 none（HIT_PROBE 采样也抓不到）。
  const pseudo = [];
  for (const r of CSS) {
    for (const sel of r.selectors) {
      if (!/::?(before|after)\b/.test(sel)) continue;
      const v = flat(decl(r.body, 'pointer-events')).replace(/;$/, '').toLowerCase();
      if (v && v !== 'none') pseudo.push(`${sel} → ${v}`);
    }
  }
  assert.deepEqual(pseudo, [], `伪元素不许吃指针（只许 none）：${JSON.stringify(pseudo)}`);
});

test('S4d：详情卡只在 `.gm.is-duel` 下让开底栏保留带（官方房逐字不变）', () => {
  const isGated = (r) => r.selectors.every((s) => /^\.gm\.is-duel\b/.test(s));
  const withBottom = PANELS_CSS.filter((r) => decl(r.body, 'bottom') && r.selectors.some((s) => /\.dpanel\b/.test(s)));
  const gated = withBottom.filter(isGated);
  const ungated = withBottom.filter((r) => !isGated(r));
  // 不带门控的只能是改造前就有的三条槽位规则（左槽位 / 右槽位 / 右槽位在商店条之上）—— 一行都没有多改
  const base = new Set(['.dpanel', '.dpanel--right', '.dpanel--right.is-shop']);
  for (const r of ungated) {
    assert.ok(r.selectors.length === 1 && base.has(r.selectors[0]),
      `.dpanel 的 bottom 不许在门控之外新增/改写（实见「${r.selectors.join(', ')}」）`);
  }
  assert.equal(gated.length, 1, `让开保留带的规则只能有一条（实见 ${gated.length} 条：${JSON.stringify(gated.map((r) => r.selectors))}）`);
  const [fix] = gated;
  // 左槽位专属：右槽位在决斗房下面压着的是只读的牌库顶预览，不该跟着缩（`.is-shop` 的 3.78rem 也不能被盖掉）
  assert.deepEqual(fix.selectors, ['.gm.is-duel .dpanel:not(.dpanel--right)'], '让开保留带的左槽位选择器');
  // 算式：与 `.duelx-root` 的上沿严格相等 —— `.2rem − --sa-b`（底栏自己的 bottom）+ `2.44rem + 3px`（底栏高），
  // 再留 .06rem 的缝。底栏总高（2.44rem + 3px，见 duelx.css）一个像素都不动。
  assert.equal(flat(decl(fix.body, 'bottom')), 'calc(.2rem - var(--sa-b, 0px) + 2.44rem + 3px + .06rem)',
    '让开保留带的 bottom 算式（.2rem − --sa-b + 2.44rem + 3px + .06rem）');
  assert.equal(decl(fix.body, 'height'), '', '这条规则不许改 height（底栏总高是按 -root 的算式量的）');
  // 门控本身：game.js 只在 isDuelRoom 为真时加这个类；名字里不许带 duelx
  const game = stripJsComments(readFileSync(GAME_JS, 'utf8'));
  assert.match(game, /duelRoom && 'is-duel'/, "模式标记必须是 `duelRoom && 'is-duel'`（= isDuelRoom(pub)）");
  assert.ok(!/'is-duelx'/.test(game), "标记名不许带 duelx：check-duelx-leak.mjs 的 `[class*=\"duelx\"]` 会把 .gm 算成决斗界面元素");
  // 官方房零影响（静态半边）：上面那条「不带门控的只能是三条既有槽位规则」已经把「多出来的改写」堵住了；
  // 这一条再钉住 @media 里也没有第二条 —— parseCss 会把分组展开，所以 cond 里出现过的槽位改写同样会被上面抓到。
  const inMedia = withBottom.filter((r) => r.cond && !isGated(r));
  assert.deepEqual(inMedia.map((r) => `${r.cond} :: ${r.selectors.join(', ')}`), [],
    '媒体查询里也不许出现没门控的 .dpanel bottom 改写');
});

test('duelx.css 不碰 `.gm__hud` / `.dpanel`：模式标记挂在 `.gm` 上，别把官方组件写进决斗界面', () => {
  const own = parseCss(readFileSync(DUELX_CSS, 'utf8'));
  for (const r of own) {
    for (const sel of r.selectors) {
      assert.ok(!/\.gm__hud\b/.test(sel), `duelx.css 不许写 .gm__hud 的规则（实见「${sel}」）`);
      assert.ok(!/\.dpanel\b/.test(sel), `duelx.css 不许写 .dpanel 的规则（实见「${sel}」）：让开保留带那条在 game-panels.css`);
    }
  }
  // 标记只在 `.gm` 这一个位置上（不许顺手挂到 `.gm__hud` / `.duelx-root` 上，那会让上面的边界失效）
  const game = stripJsComments(readFileSync(GAME_JS, 'utf8'));
  const tags = game.match(/is-duel/g) || [];
  assert.equal(tags.length, 1, `is-duel 在 game.js 里只许出现一次（加在 .gm 上），实见 ${tags.length} 处`);
});
