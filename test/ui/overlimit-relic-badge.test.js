// test/ui/overlimit-relic-badge.test.js — 超限局左下角「词条」键的**双色角标**（业主 2026-11-01：计入，一左一右，一蓝一红）。
//
// 口径：这颗键（ui/hud.js `RelicHudButton`，screens/game.js 挂在左下角那一排）以前只画**正面饰品数**（`picked.length`），
// 负面词条没计入。现在角标 = **两枚并排**：
//   · 左 = 正面饰品数（`m.private.relicsOverlimit.picked.length`），蓝；
//   · 右 = 负面词条数（同一私有视图的 `negPicked.length`，ui/overlimitRelics.js 的 `pickedNegativeRows` 是它的
//     另一个消费方），红；
//   · 哪一侧是 0 就不画那一枚；两侧都 0 时整枚角标都不画（旧取舍：键留着、面板给空态）；
//   · 两枚小片与旧角标**同一套量**（min-width / 字号 / 行高 / 内边距 / 圆角），位置仍是同一个右上角锚点 ——
//     容器绝对定位、不参与 `.gm__corner` 的排版 ⇒ 触控目标还是 `.gm__gear` 的 32px 地板，不挤压别的角落键；
//   · 只认超限房：门仍是 `m.private.relicsOverlimit`（`overlimitRelicsOf`），普通 / 湮灭 / 炸惊连键都不渲染。
//
// 数据源在服务端（server/match/match/relicDraft.js 的 relicsOverlimitView：`{ picked, negPicked, pool, negPool,
// nextAt, negNextAt }`），本测试只钉「视图取哪两个长度、怎么画、怎么接线」，不重算服务端口径。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

globalThis.fetch = async (url) => {
  const name = String(url).split('/').pop();
  try { const body = readFileSync(path.join(ROOT, 'data', name), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(body) }; } catch { return { ok: false, status: 404, json: async () => ({}) }; }
};
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const { data } = await import('../../public/js/data.js');
await data.load('relicsOverlimit');
await data.load('relicsOverlimitNegative');
const { OverlimitRelicPanelView, overlimitRelicsOf, pickedRelicRows, pickedNegativeRows } =
  await import('../../public/js/ui/overlimitRelics.js');
const { RelicHudButton } = await import('../../public/js/ui/hud.js');

const GAME = read('public/js/screens/game.js');
const HUD = read('public/js/ui/hud.js');
const CSS = read('public/css/screens/game.css');
const JIBIAN_CSS = read('public/css/screens/jibian.css');
const NEG_ENTRIES = JSON.parse(read('data/relicsOverlimitNegative.json')).entries;

// ---- vnode helpers（与 overlimit-relic-panel.test.js 同一套读法） --------------------------------------
function* walk(v) {
  if (Array.isArray(v)) { for (const x of v) yield* walk(x); return; }
  if (!v || typeof v !== 'object') return;
  yield v;
  yield* walk(v.props?.children);
}
const find = (tree, pred) => [...walk(tree)].filter(pred);
const hasClass = (v, c) => typeof v?.props?.class === 'string' && v.props.class.split(/\s+/).includes(c);
const byClass = (tree, c) => find(tree, (v) => hasClass(v, c));
const byTestId = (tree, id) => find(tree, (v) => v.props?.['data-testid'] === id)[0];
const textOf = (v) => (v == null || typeof v === 'boolean' ? '' : typeof v !== 'object' ? String(v) : Array.isArray(v) ? v.map(textOf).join('') : textOf(v.props?.children));

/** 服务端的 `m.private.relicsOverlimit`（server/match/match/relicDraft.js relicsOverlimitView 的形状）。 */
const RELIC_VIEW = {
  picked: ['LC-001', 'FGO-01', 'LC-003'],
  negPicked: [{ id: 'LC-D01', tier: 0 }, { id: 'LC-D02', tier: 1 }],
  pool: [], negPool: [], nextAt: [8, 12, 16], nextNegAt: [11, 21],
};

// =====================================================================================================
// ① 左蓝 = 正面饰品数，右红 = 负面词条数（负数那半来自 negPicked，不是 picked）
// =====================================================================================================
test('① 左蓝 = picked.length（正面饰品），右红 = negPicked.length（负面词条）', () => {
  const v = overlimitRelicsOf({ relicsOverlimit: RELIC_VIEW });
  assert.equal(v.picked.length, 3);
  assert.equal(v.negPicked.length, 2, 'negPicked 由 overlimitRelicsOf 归一成 {id,tier}[]');

  const btn = RelicHudButton({ count: v.picked.length, neg: v.negPicked.length });
  const pos = byTestId(btn, 'zj-relics-n');
  const neg = byTestId(btn, 'zj-relics-neg-n');
  assert.ok(pos && neg, '两枚小片都在');
  assert.equal(textOf(pos), '3', '蓝 = 正面已选饰品数');
  assert.equal(textOf(neg), '2', '红 = 负面已选词条数');
  assert.ok(hasClass(pos, 'gm__relics__n') && hasClass(pos, 'gm__relics__n--pos') && hasClass(pos, 'num'));
  assert.ok(hasClass(neg, 'gm__relics__n') && hasClass(neg, 'gm__relics__n--neg') && hasClass(neg, 'num'));

  // 同一份数据的另一个消费方（面板）数出来的条数与红色那枚一致 ⇒ 角标与面板不会各数一套
  assert.equal(pickedNegativeRows(NEG_ENTRIES, v.negPicked).length, 2);
  assert.equal(pickedNegativeRows(NEG_ENTRIES, v.negPicked)[1].name, '基础威力增强Ⅱ', 'negPicked 的 tier 参与命名，角标只数条数');
  assert.equal(pickedRelicRows(JSON.parse(read('data/relicsOverlimit.json')).entries, v.picked).length, 3);
});

// =====================================================================================================
// ② 并排：同一容器、左蓝在右红之前、flex row（不换行、不竖排）
// =====================================================================================================
test('② 两数都存在时并排：同一容器、左蓝右红、flex row', () => {
  const btn = RelicHudButton({ count: 3, neg: 2 });
  const boxes = byClass(btn, 'gm__relics__badges');
  assert.equal(boxes.length, 1, '两枚小片共用一个角标容器（旧角标的位置锚点挂在它身上）');
  const box = boxes[0];
  const chips = find(box, (n) => hasClass(n, 'gm__relics__n'));
  assert.deepEqual(chips.map((c) => c.props['data-testid']), ['zj-relics-n', 'zj-relics-neg-n'],
    'DOM 顺序 = 左蓝在前、右红在后（flex row 的书写顺序就是视觉顺序）');
  assert.deepEqual(chips.map(textOf), ['3', '2']);
  // 容器在按钮内部（不是新键、不是浮层），且是绝对定位：不参与 .gm__corner 的排版
  assert.equal(btn.props['data-testid'], 'zj-relics', '键还是那一颗（没有新增触控目标）');
  assert.match(CSS, /\.gm__relics__badges \{ position: absolute;[^}]*display: flex; flex-direction: row;/,
    '并排 = flex row；absolute 让它脱离排版流');
  assert.match(CSS, /\.gm__relics__badges \{[^}]*gap: max\(calc\(2px \* var\(--sp-ui, 1\)\), \.02rem\);/, '两枚之间留一点缝，pill 不粘连');
});

// =====================================================================================================
// ③ 0 的一侧不画（只有正面时不出现红色的 0；只有负面时不出现蓝色的 0）
// =====================================================================================================
test('③ 只有正面时不画红色 0；只有负面时不画蓝色 0；两侧都 0 时整枚角标不画', () => {
  const onlyPos = RelicHudButton({ count: 3 });
  assert.equal(textOf(byTestId(onlyPos, 'zj-relics-n')), '3');
  assert.equal(byTestId(onlyPos, 'zj-relics-neg-n'), undefined, '负面 0 条 → 不画红色的 0');
  assert.equal(byClass(onlyPos, 'gm__relics__n').length, 1, '只剩一枚小片');

  const onlyNeg = RelicHudButton({ neg: 2 });
  assert.equal(byTestId(onlyNeg, 'zj-relics-n'), undefined, '正面 0 条 → 不画蓝色的 0');
  assert.equal(textOf(byTestId(onlyNeg, 'zj-relics-neg-n')), '2');

  for (const props of [{}, { count: 0, neg: 0 }, { count: -3, neg: -1 }, { count: 'x', neg: null }]) {
    assert.equal(byClass(RelicHudButton(props), 'gm__relics__badges').length, 0,
      `0 / 负数 / 非数字 → 整枚角标都不画（${JSON.stringify(props)}）`);
  }
  assert.equal(byTestId(RelicHudButton({ count: 12, neg: 7 }), 'zj-relics-n').type, 'b', '两位数原样');
  assert.equal(textOf(byTestId(RelicHudButton({ count: 12, neg: 7 }), 'zj-relics-neg-n')), '7');
});

// =====================================================================================================
// ④ 两色：底色 / 描边 / 字色都不同，且各自与旧角标同一套尺寸量
// =====================================================================================================
test('④ 蓝 / 红的底色 · 描边 · 字色各自区分，尺寸仍是旧角标那一套', () => {
  const rule = (sel) => new RegExp(`\\.gm__relics__n--${sel} \\{[^}]*\\}`).exec(CSS)[0];
  const pos = rule('pos');
  const neg = rule('neg');
  assert.match(pos, /color: #0a1c2b;/, '蓝片字色（深蓝，浅底深字，与旧角标的薄荷底同一明度策略）');
  assert.match(pos, /background: var\(--ice\);/, '蓝片底色 = 主题的 --ice(#9fd4ff)');
  assert.match(pos, /box-shadow: inset 0 0 0 1px #cfe8ff;/, '蓝片描边 = 亮蓝内描边');
  assert.match(neg, /color: #2a0603;/, '红片字色');
  assert.match(neg, /background: var\(--red-premium\);/, '红片底色 = 主题的 --red-premium(#ff5454)，与负面词条分组色同族');
  assert.match(neg, /box-shadow: inset 0 0 0 1px #ff9c9c;/, '红片描边');
  // 三色两两不同
  assert.notEqual(/color: ([^;]+);/.exec(pos)[1], /color: ([^;]+);/.exec(neg)[1], '字色不同');
  assert.notEqual(/background: ([^;]+);/.exec(pos)[1], /background: ([^;]+);/.exec(neg)[1], '底色不同');
  assert.notEqual(/box-shadow: ([^;]+);/.exec(pos)[1], /box-shadow: ([^;]+);/.exec(neg)[1], '描边不同');
  // 尺寸：两枚分色规则都不碰 metrics，尺寸只由 .gm__relics__n 给（旧角标量）
  for (const r of [pos, neg]) {
    assert.doesNotMatch(r, /min-width|padding|font-size|line-height|top:|right:/, '分色规则只改颜色，不改尺寸 / 位置');
  }
  assert.match(CSS, /\.gm__relics__n \{ min-width: max\(12px, \.14rem\);\s*\n\s*padding: 0 max\(calc\(3px \* var\(--sp-ui, 1\)\), \.02rem\); font-size: max\(10px, calc\(\.14 \* var\(--t\)\)\); line-height: max\(12px, \.16rem\);/,
    '小片量仍是旧角标那一套（min-width / padding / 字号 / 行高）');
  // 触控目标不变：键本身还是 .gm__gear（32px 地板在 devices.css），角标不撑大它
  assert.match(read('public/css/devices.css'), /\.gm__gear \{ width: max\(\.56rem, 32px, calc\(34px \* var\(--sp-ui, 1\)\)\); height: max\(\.56rem, 32px, calc\(34px \* var\(--sp-ui, 1\)\)\); \}/);
  assert.match(HUD, /class=\$\{cx\('gm__gear', 'gm__relics', open && 'is-on'\)\}/, '按钮类不变（没有为角标加宽这颗键）');
});

// =====================================================================================================
// ⑤ 接线：game.js 把两个长度分别喂给 count / neg；门还是 m.private.relicsOverlimit
// =====================================================================================================
test('⑤ 接线：count=picked.length、neg=negPicked.length，门仍是 overlimitRelics', () => {
  assert.match(GAME, /const relicPicked = overlimitRelics \? overlimitRelics\.picked : \[\];/);
  assert.match(GAME, /const relicNegPicked = overlimitRelics \? overlimitRelics\.negPicked : \[\];/);
  assert.match(GAME, /overlimitRelics \? html`<\$\{RelicHudButton\} count=\$\{relicPicked\.length\} neg=\$\{relicNegPicked\.length\}/,
    '两个数各自来自私有视图的两段已选');
  assert.match(GAME, /const overlimitRelics = overlimitRelicsOf\(spectator \? null : priv\);/,
    '门没变：只有超限局的私有视图带 relicsOverlimit，观战席不画');
  // 非超限房：私有视图没有这把钥匙 ⇒ 键都不渲染（普通 / 湮灭 / 炸惊一帧不变）
  assert.equal(overlimitRelicsOf({ jibian: { cards: [] }, relics: { owned: [] }, forge: { count: 1 } }), null);
  assert.equal(overlimitRelicsOf({ relicsOverlimit: undefined }), null);
  // 面板与键同门：面板拿的是同一对数组
  assert.match(GAME, /<\$\{OverlimitRelicPanel\} picked=\$\{relicPicked\} negPicked=\$\{relicNegPicked\}/);
  // 不新增 i18n：这颗键只用既有的 t('已选饰品')，数字本身不是文案
  const keys = [...HUD.matchAll(/(?<![\w$.])t\('([^']+)'\)/g)].map((m) => m[1]);
  const pack = JSON.parse(read('public/i18n/en.json'));
  const strings = pack.strings || pack;
  for (const k of keys) assert.ok(Object.prototype.hasOwnProperty.call(strings, k), `t('${k}') 必须是既有 msgid`);
  assert.doesNotMatch(HUD, /t\('已选负面|t\('负面词条/, '没有为红色那枚新造文案（业主口径只要求两个数字并排）');
});

// =====================================================================================================
// ⑥ 面板那侧对得上：面板合计 = 两枚角标之和，且角标在面板打开时仍可见（z-index 130 > 86）
// =====================================================================================================
test('⑥ 点开面板：抬头两枚合计 = 蓝N + 红M（与角标同数），且角落键压在面板之上（两数仍可见）', () => {
  const v = overlimitRelicsOf({ relicsOverlimit: RELIC_VIEW });
  const tree = OverlimitRelicPanelView({ picked: v.picked, negPicked: v.negPicked });
  // 业主 2026-11-02：抬头一左一右、一蓝一红，与左下角那颗键的角标**同数同色**
  assert.equal(textOf(byTestId(tree, 'overlimit-relic-total-pos')), String(v.picked.length),
    '蓝那枚 = 正面条数（与角落键左半同数）');
  assert.equal(textOf(byTestId(tree, 'overlimit-relic-total-neg')), String(v.negPicked.length),
    '红那枚 = 负面条数（与角落键右半同数）');
  const btn = RelicHudButton({ count: v.picked.length, neg: v.negPicked.length });
  assert.deepEqual([textOf(byTestId(btn, 'zj-relics-n')), textOf(byTestId(btn, 'zj-relics-neg-n'))],
    [String(v.picked.length), String(v.negPicked.length)], '同步一处：角标与抬头两处数字一致');
  assert.equal(byClass(tree, 'zjsel').length, v.picked.length + v.negPicked.length, '面板行数 = 两枚合计之和');
  // 面板打开时角落键仍在上层（.gm__corner 130 > .zjpanel 86）⇒ 面板挡住正文也挡不住那两枚数字
  const cornerZ = Number(/\.gm__corner \{ position: absolute;[^}]*z-index: (\d+);/.exec(CSS)[1]);
  const panelZ = Number(/\.zjpanel \{ position: fixed; inset: 0; z-index: (\d+);/.exec(JIBIAN_CSS)[1]);
  assert.ok(cornerZ > panelZ, `角落键 ${cornerZ} 在面板 ${panelZ} 之上`);
});

// =====================================================================================================
// ⑦ 双端：两枚并排在 792×360 与 1920×1080 都靠同一套 max(px, rem) 地板，不缩成不可读
// =====================================================================================================
test('⑦ 双端：两个视口下都靠 max() 地板保底（792×360 上不缩成 0）', () => {
  // 字号 / 行高 / 最小宽都有 px 地板（旧角标同一套），容器缝也有地板
  assert.match(CSS, /\.gm__relics__n \{[^}]*font-size: max\(10px, calc\(\.14 \* var\(--t\)\)\);/);
  assert.match(CSS, /\.gm__relics__n \{[^}]*line-height: max\(12px, \.16rem\);/);
  assert.match(CSS, /\.gm__relics__badges \{[^}]*gap: max\(calc\(2px \* var\(--sp-ui, 1\)\), \.02rem\);/,
    '缝也有 px 地板且随界面大小缩放（test/ui/ui-size.test.js 的 CSS 守卫）');
  // 两枚小片最宽（两位数）时仍在键的右侧锚点内、只向左侧生长：不会把键往右推（absolute 无布局占位）
  assert.match(CSS, /\.gm__relics__badges \{ position: absolute;[^}]*right: max\(-4px, -\.02rem\);/,
    '右锚点固定 ⇒ 数字变长只向左生长，键与右邻键的位置不受影响');
});
