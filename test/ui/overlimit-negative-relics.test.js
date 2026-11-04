// test/ui/overlimit-negative-relics.test.js — 超限「负面词条」的局内两处界面（业主 2026-10-31 第二批）。
//
// 契约（与 test/ui/overlimit-relics.test.js / overlimit-relic-panel.test.js 同一套读法，纯视图当函数画）：
//   ① 三选一浮层复用同一套 .zjov / .zjcard，但**要有明显区分**：浮层带 .zjov--neg、眉题是 OVERLIMIT // NEGATIVE、
//      卡面带 .zjcard.is-neg 与 data-negative、分组 data-group="neg"（警示红）；档位（Ⅰ–Ⅴ，业主 2026-11-03
//      从 Ⅰ–Ⅲ 扩档）只在**名字末尾**
//      （业主 2026-11-01 收尾：卡面那枚 .zjcard__tier 小片与名字重复，已撤掉，数据字段 tierLabel 不用来画小片）；
//      **带档位的条目按档拆行**（业主 2026-11-01）：卡面画 Ⅰ / Ⅱ / Ⅲ / Ⅳ / Ⅴ 五行，每行 = 档位标记 + 该档
//      自己的 effect（desc 里 ` / ` 分段，ui/overlimitRelics.js tierTexts），当前这一档 is-cur；没档位的照旧整段 desc。
//   ② 不新增任何 t('…')：负面浮层用的每个 msgid 都必须是四语包里已有的（这里逐条查 en.json）；
//   ③ 已选面板把负面词条**列在同一块列表里**（业主未定，先按同一面板 + 分组色区分做）：顺序 = 饰品在前、负面在后，
//      顺序各自 = 服务端 picked / negPicked 的顺序；合计 = 两段之和；空态仍是既有的 `t('还没有选过词条')`；
//      每行都要画 effect 全文（业主 2026-11-01「已选看不到效果」），带档位的同样按 Ⅰ–Ⅴ 拆行、拥有的那档 is-cur；
//      行内那枚 .zjsel__tier 小片同批撤掉（名字已带档，档位只留在行首标记上）。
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
const { OverlimitRelicDraftView, OverlimitRelicPanelView, overlimitRelicsOf, pickedNegativeRows, tierName, tierClause, tierTexts } = await import('../../public/js/ui/overlimitRelics.js');
const { normalizeSp } = await import('../../public/js/ui/gameLogic/draft.js');
const { phaseBanner } = await import('../../public/js/ui/gameLogic/phases.js');
const { PHASE } = await import('../../shared/constants.js');

const NEG = JSON.parse(read('data/relicsOverlimitNegative.json')).entries;
const negById = new Map(NEG.map((e) => [e.id, e]));

// 纯函数组件按函数画出来再走一遍（与 test/ui/overlimit-relics.test.js 同一套读法）：卡面与图鉴详情抬头
// （Hero）都是这种组件，不展开就读不到里面的 class / 文案。
const PLAIN = ['RelicCard', 'Hero'];
function* walk(v) {
  if (Array.isArray(v)) { for (const x of v) yield* walk(x); return; }
  if (!v || typeof v !== 'object') return;
  yield v;
  if (typeof v.type === 'function' && PLAIN.includes(v.type.name)) { yield* walk(v.type(v.props)); return; }
  yield* walk(v.props?.children);
}
const find = (tree, pred) => [...walk(tree)].filter(pred);
const hasClass = (v, c) => typeof v?.props?.class === 'string' && v.props.class.split(/\s+/).includes(c);
const byClass = (tree, c) => find(tree, (v) => hasClass(v, c));
const byTestId = (tree, id) => find(tree, (v) => v.props?.['data-testid'] === id)[0];
const textOf = (v) => (v == null || typeof v === 'boolean' ? '' : typeof v !== 'object' ? String(v) : Array.isArray(v) ? v.map(textOf).join('') : textOf(v.props?.children));

/** 服务端的负面三选一（solo → untimed，轮到我；三张都来自负面表，带档位）。 */
const negDraft = (over = {}) => normalizeSp({
  family: 'overlimit', relicKind: 'negative', negative: true, round: 5, untimed: true, turn: 'me', order: ['me'], picks: {},
  cards: [
    { idx: 0, kind: 'overlimit', negative: true, id: 'LC-D01', name: NEG[0].name, desc: NEG[0].desc, group: 'neg', impl: 'fund_cut', icon: NEG[0].icon, tierLabel: 'Ⅱ', tierIndex: 1, tierValues: { funds: -4 } },
    { idx: 1, kind: 'overlimit', negative: true, id: 'LC-D10', name: negById.get('LC-D10').name, desc: negById.get('LC-D10').desc, group: 'neg', impl: 'undying_hits', icon: negById.get('LC-D10').icon, tierLabel: null, tierIndex: null, tierValues: null },
    { idx: 2, kind: 'overlimit', negative: true, id: 'LC-D15', name: negById.get('LC-D15').name, desc: negById.get('LC-D15').desc, group: 'neg', impl: 'future_dodge', icon: negById.get('LC-D15').icon, tierLabel: null, tierIndex: null, tierValues: null },
  ],
  ...over,
});

test('① 负面三选一：同一套浮层 + 警示色区分（.zjov--neg / OVERLIMIT // NEGATIVE / is-neg / data-group=neg / 无档位小片）', () => {
  const tree = OverlimitRelicDraftView({ sp: negDraft(), myId: 'me', solo: true });
  const ov = byClass(tree, 'zjov')[0];
  assert.ok(ov, '浮层本体仍是 .zjov');
  assert.ok(hasClass(ov, 'zjov--relic'), '与饰品词条同一套修饰类（尺寸 / 缩放都继承）');
  assert.ok(hasClass(ov, 'zjov--neg'), '负面专用修饰类（警示色规则挂在这下面）');
  assert.equal(ov.props['data-negative'], 'true');
  assert.equal(textOf(byClass(tree, 'zjov__micro')[0]), 'OVERLIMIT // NEGATIVE', '眉题与饰品那一档区分（技术字，不是 i18n）');
  assert.equal(textOf(byClass(tree, 'zjov__title')[0]), '词条抉择', '标题仍是既有 msgid');
  const cards = byClass(tree, 'zjcard');
  assert.equal(cards.length, 3);
  assert.ok(cards.every((c) => hasClass(c, 'is-neg')), '每张卡都带 is-neg（警示描边 / 编号色）');
  assert.deepEqual(cards.map((c) => c.props['data-group']), ['neg', 'neg', 'neg']);
  assert.deepEqual(cards.map((c) => c.props['data-negative']), ['true', 'true', 'true']);
  // 档位小片已收掉（业主 2026-11-01 收尾）：名字自带当前档（下面断言「破坏力Ⅱ」），编号旁不再画第二枚档位；
  // 档位只剩分档五行（Ⅰ–Ⅴ）的行首标记（区分各行的唯一标识，必须还在）。
  assert.equal(byClass(tree, 'zjcard__tier').length, 0, '卡面不再画档位小片（名字已带当前档，再说一遍是重复信息）');
  assert.equal(byTestId(tree, 'relic-tier-0'), undefined, '那枚小片的 testid 一起撤掉');
  assert.deepEqual(byClass(tree, 'zjcard__tierlab').map(textOf), ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'], '分档五行的行首标记仍在');
  // 卡面文案逐字来自数据；**名字按当前这一档显示**（业主 2026-11-01）：D01 这张是 Ⅱ 档 ⇒ 「破坏力Ⅱ」，
  // 不是数据里连写的「破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ」。期望值按数据推导（名字去掉档位尾巴 + tiers[1].label）。
  assert.deepEqual(byClass(tree, 'zjcard__rarity').map(textOf), ['LC-D01', 'LC-D10', 'LC-D15']);
  const d01Base = NEG[0].name.slice(0, NEG[0].name.indexOf('Ⅰ'));
  assert.deepEqual(byClass(tree, 'zjcard__name').map(textOf),
    [`${d01Base}${NEG[0].tiers[1].label}`, negById.get('LC-D10').name, negById.get('LC-D15').name]);
  assert.equal(textOf(byClass(tree, 'zjcard__name')[0]), '破坏力Ⅱ', 'D01 的 Ⅱ 档 = 破坏力Ⅱ（数据推导同上）');
  assert.deepEqual(byClass(tree, 'zjcard__name').map(textOf).slice(1),
    [negById.get('LC-D10').name, negById.get('LC-D15').name], '无档位条目（D09–D16B）一个字节都不动');
  // 悬停的 title / 无障碍名也换成分档后的名字，不残留「Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ」
  const cardEls = byClass(tree, 'zjcard');
  assert.match(cardEls[0].props.title, /^破坏力Ⅱ\n/, 'title 首行 = 分档名');
  assert.equal(cardEls[0].props['aria-label'], '破坏力Ⅱ');
  assert.ok(!cardEls[0].props.title.includes('Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ'), 'title 里不再出现连写的档位');
  // 档位拆行（业主 2026-11-01）：带档位的卡**不再**画合并 desc，改成每档一行（档位标记 + 该档自己的 effect）；
  // 没档位的两张照旧走整段 RichText。期望值按数据推导：D01 的经费 -2 / -4 / -6 / -8 / -10 就是 tiers[].v.funds。
  const funds = NEG[0].tiers.map((t) => t.v.funds);
  assert.deepEqual(funds, [-2, -4, -6, -8, -10], 'D01 的五档数值来自数据');
  const tierLines = byClass(tree, 'zjcard__tierline');
  assert.equal(tierLines.length, 5, '三张卡里只有 LC-D01 有档位：五档五行');
  assert.deepEqual(byClass(tree, 'zjcard__tierlab').map(textOf), ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'], '档位标记逐字来自 tiers[].label');
  const lineText = (v) => find(v, (x) => x.type?.name === 'RichText')[0].props.text;
  assert.deepEqual(tierLines.map(lineText), funds.map((v) => `我方每回合发放的经费 ${v}`),
    '每行是该档自己的 effect 文案（按档切开，不再合并成一条）');
  assert.equal(byTestId(tree, 'relic-tierline-0-Ⅰ') != null, true, '每行各自的 testid');
  assert.equal(byTestId(tree, 'relic-tierline-0-Ⅴ') != null, true, 'Ⅴ 档那一行的 testid 也在');
  // 当前这一档 is-cur（这一张是 Ⅱ 档），其余四档不隐藏、只是压暗
  assert.deepEqual(tierLines.map((v) => v.props['data-cur']), [null, 'true', null, null, null]);
  assert.deepEqual(tierLines.map((v) => hasClass(v, 'is-cur')), [false, true, false, false, false]);
  // 没档位的卡：整段 desc 原样交给 RichText（与改动前一致）
  assert.deepEqual(byClass(tree, 'zjcard__desc').map((v) => v.props.text),
    [negById.get('LC-D10').desc, negById.get('LC-D15').desc], '无档位条目仍是整段文案');
});

test('①b 高档卡面 / 面板：Ⅳ 档名字「破坏力Ⅳ」、is-cur 落在第 4 行（Ⅴ 同理落在第 5 行）', () => {
  const d01 = negById.get('LC-D01');
  /** 把 D01 摆到指定档（其余两张照旧）：模拟无限段 R80 起抽到的那一手。 */
  const draftAt = (tierIndex) => negDraft({
    round: 85,
    cards: [
      { idx: 0, kind: 'overlimit', negative: true, id: 'LC-D01', name: d01.name, desc: d01.desc, group: 'neg', impl: 'fund_cut', icon: d01.icon, tierLabel: d01.tiers[tierIndex].label, tierIndex, tierValues: d01.tiers[tierIndex].v },
      { idx: 1, kind: 'overlimit', negative: true, id: 'LC-D10', name: negById.get('LC-D10').name, desc: negById.get('LC-D10').desc, group: 'neg', impl: 'undying_hits', icon: negById.get('LC-D10').icon, tierLabel: null, tierIndex: null, tierValues: null },
      { idx: 2, kind: 'overlimit', negative: true, id: 'LC-D15', name: negById.get('LC-D15').name, desc: negById.get('LC-D15').desc, group: 'neg', impl: 'future_dodge', icon: negById.get('LC-D15').icon, tierLabel: null, tierIndex: null, tierValues: null },
    ],
  });
  for (const [tierIndex, label, funds] of [[3, 'Ⅳ', -8], [4, 'Ⅴ', -10]]) {
    const tree = OverlimitRelicDraftView({ sp: draftAt(tierIndex), myId: 'me', solo: true });
    // 名字 = 数据原名剥掉档位尾巴 + 当前档（业主：是什么阶段的就是什么阶段）
    assert.equal(textOf(byClass(tree, 'zjcard__name')[0]), `破坏力${label}`, `Ⅳ/Ⅴ 档卡面名字 = 破坏力${label}`);
    assert.match(byClass(tree, 'zjcard')[0].props.title, new RegExp(`^破坏力${label}\\n`), 'title 首行同款');
    // 五行都画出来，is-cur 只落在当前这一行
    const lines = byClass(tree, 'zjcard__tierline');
    assert.equal(lines.length, 5, `${label} 档仍是五行`);
    assert.deepEqual(lines.map((v) => v.props['data-cur']), [0, 1, 2, 3, 4].map((i) => (i === tierIndex ? 'true' : null)),
      `${label} 档的 is-cur 落在第 ${tierIndex + 1} 行`);
    const texts = lines.map((v) => find(v, (x) => x.type?.name === 'RichText')[0].props.text);
    assert.equal(texts[tierIndex], `我方每回合发放的经费 ${funds}`, `${label} 行文案 = 该档数值`);
    // 已选面板同口径：名字「破坏力Ⅳ」、拥有的那一档 is-cur
    const rows = pickedNegativeRows(NEG, [{ id: 'LC-D01', tier: tierIndex }]);
    assert.equal(rows[0].name, `破坏力${label}`);
    assert.equal(rows[0].tier, label);
    assert.deepEqual(rows[0].tiers.map((x) => x.cur), [0, 1, 2, 3, 4].map((i) => i === tierIndex));
    const panel = OverlimitRelicPanelView({ picked: [], negPicked: [{ id: 'LC-D01', tier: tierIndex }] });
    assert.equal(textOf(byClass(panel, 'zjsel__name')[0]), `破坏力${label}`);
    assert.deepEqual(byClass(panel, 'zjsel__tierline').map((v) => v.props['data-cur']),
      [0, 1, 2, 3, 4].map((i) => (i === tierIndex ? 'true' : null)), `面板 ${label} 档 is-cur`);
  }
});

test('② 一个字节的新文案都没有：负面浮层 / 面板用到的 msgid 都在四语包里', () => {
  const src = read('public/js/ui/overlimitRelics.js');
  const used = [...src.matchAll(/(?<![\w$.])t\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(used.length > 0);
  for (const lang of ['en', 'zh-TW', 'ja', 'ko']) {
    const pack = JSON.parse(read(`public/i18n/${lang}.json`));
    const strings = pack.strings || pack;
    for (const key of used) assert.ok(Object.prototype.hasOwnProperty.call(strings, key), `${lang}: t('${key}') 必须已存在`);
  }
  // 眉题是技术字（不是 t('…')）
  assert.match(src, /OVERLIMIT \/\/ NEGATIVE/);
});

test('③ 阶段横幅：负面三选一的眉题是 NEGATIVE、色调走警示红；标题仍是既有 msgid', () => {
  const banner = phaseBanner(PHASE.SP_DRAFT, { sp: { family: 'overlimit', negative: true, cards: [] } });
  assert.equal(banner.title, '词条抉择');
  assert.equal(banner.micro, 'NEGATIVE');
  assert.equal(banner.tone, 'red');
  const relic = phaseBanner(PHASE.SP_DRAFT, { sp: { family: 'overlimit', cards: [] } });
  assert.equal(relic.micro, 'RELIC', '饰品那一档不变');
  assert.equal(relic.tone, 'mint');
});

test('④ 已选面板：同一块列表里列出负面词条（饰品在前、负面在后，分组色 neg，无档位小片）', () => {
  const picked = ['LC-001', 'FGO-01'];
  const negPicked = [{ id: 'LC-D01', tier: 1 }, { id: 'LC-D10', tier: null }];
  const tree = OverlimitRelicPanelView({ picked, negPicked });
  const rows = byClass(tree, 'zjsel');
  assert.equal(rows.length, 4, '两段加在一起');
  assert.deepEqual(rows.map((r) => r.props['data-group']), ['lc', 'fgo', 'neg', 'neg']);
  assert.deepEqual(byClass(tree, 'zjsel__rarity').map(textOf), ['LC-001', 'FGO-01', 'LC-D01', 'LC-D10']);
  // 抬头两枚合计（业主 2026-11-02）：蓝 = 正面条数，红 = 负面条数，零值那一侧不画
  assert.equal(textOf(byTestId(tree, 'overlimit-relic-total-pos')), '2', '蓝 = 正面条数');
  assert.equal(textOf(byTestId(tree, 'overlimit-relic-total-neg')), '2', '红 = 负面条数');
  // 负面行的警示样式；档位小片已收掉（业主 2026-11-01 收尾）—— 档位只出现在名字末尾与分档五行（Ⅰ–Ⅴ）的行首标记上
  assert.equal(byClass(tree, 'zjsel--neg').length, 2);
  assert.equal(byClass(tree, 'zjsel__tier').length, 0, '面板行内不再画档位小片（名字已带当前档）');
  // 行内名称按**它实际所在的档**显示（业主 2026-11-01）：D01@Ⅱ ⇒「破坏力Ⅱ」，D10（无档位）⇒ 原样「底力」；
  // 行的 title 也用同一个 name（悬停不再看到「Ⅰ/Ⅱ/Ⅲ」）。
  assert.deepEqual(byClass(tree, 'zjsel__name').map(textOf),
    ['竟然是炎鳞？！', '旧き過去を紡ぐ糸', '破坏力Ⅱ', negById.get('LC-D10').name]);
  // 效果全文（业主 2026-11-01）：没档位的负面行画整段 desc；带档位的 D01（已拥有 Ⅱ）按 Ⅰ–Ⅴ 拆五行，
  // 拥有的那一档 is-cur —— 与三选一卡面同一份文案、同一套拆法。
  const negRows = byClass(tree, 'zjsel--neg');
  assert.equal(negRows.length, 2);
  assert.deepEqual(find(negRows[1], (v) => hasClass(v, 'zjsel__desc')).map((v) => v.props.text),
    [negById.get('LC-D10').desc], '无档位负面行：整段 effect 在行里');
  const tierLines = byClass(tree, 'zjsel__tierline');
  assert.equal(tierLines.length, 5, 'D01 在面板里也是五档五行');
  assert.deepEqual(tierLines.map((v) => find(v, (x) => x.type?.name === 'RichText')[0].props.text),
    negById.get('LC-D01').tiers.map((t) => `我方每回合发放的经费 ${t.v.funds}`), '每行是该档自己的 effect');
  assert.deepEqual(tierLines.map((v) => v.props['data-cur']), [null, 'true', null, null, null], '拥有的 Ⅱ 档 is-cur');
  assert.equal(find(negRows[0], (v) => hasClass(v, 'zjsel__desc')).length, 0, '带档位的行不画合并 desc');
  // 行的 title 用的也是分档后的名字（悬停不再看到「Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ」）
  assert.match(negRows[0].props.title, /^破坏力Ⅱ\n/, 'title 首行 = 分档名');
  assert.ok(!negRows[0].props.title.includes('Ⅰ/Ⅱ/Ⅲ'));
  assert.equal(negRows[1].props.title.split('\n')[0], negById.get('LC-D10').name, '无档位行原样');
  // 图标：负面行读的是负面表里的 icon
  const srcs = find(tree, (v) => v.type?.name === 'Img').map((v) => v.props?.src);
  assert.equal(srcs[2], negById.get('LC-D01').icon);
  assert.equal(srcs[3], negById.get('LC-D10').icon);
  // 只有负面 / 只有饰品都画得出来；两段都空才是空态
  const negOnly = OverlimitRelicPanelView({ picked: [], negPicked });
  assert.equal(byClass(negOnly, 'zjsel').length, 2);
  // 抬头两枚合计的零值规则（业主 2026-11-02）：只有负面 ⇒ 只画红那枚
  assert.equal(byTestId(negOnly, 'overlimit-relic-total-pos'), undefined, '正面 0 ⇒ 不画蓝那枚');
  assert.equal(textOf(byTestId(negOnly, 'overlimit-relic-total-neg')), '2', '红 = 负面条数');
  const posOnly = OverlimitRelicPanelView({ picked, negPicked: [] });
  assert.equal(byClass(posOnly, 'zjsel').length, 2);
  assert.equal(textOf(byTestId(posOnly, 'overlimit-relic-total-pos')), '2', '蓝 = 正面条数');
  assert.equal(byTestId(posOnly, 'overlimit-relic-total-neg'), undefined, '负面 0 ⇒ 不画红那枚');
  assert.equal(byTestId(OverlimitRelicPanelView({ picked: [], negPicked: [] }), 'overlimit-relic-empty') != null, true);
  // 顺序稳定：反着传就反过来
  assert.deepEqual(byClass(OverlimitRelicPanelView({ picked: [], negPicked: [...negPicked].reverse() }), 'zjsel__rarity').map(textOf),
    ['LC-D10', 'LC-D01']);
});

test('⑥ tierName：名字末尾的 Ⅰ–Ⅴ 剥掉、换成当前这一档（无档位标记的名字一个字节都不动）', () => {
  // 业主 2026-11-01 的原话「是什么阶段的就是什么阶段」：卡面 / 面板的名字不显示数据里连写的档位。
  assert.equal(tierName('破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ', 'Ⅱ'), '破坏力Ⅱ');
  assert.equal(tierName('破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ', 'Ⅰ'), '破坏力Ⅰ');
  assert.equal(tierName('破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ', 'Ⅲ'), '破坏力Ⅲ');
  // 业主 2026-11-03 扩到 Ⅰ–Ⅴ：Ⅳ / Ⅴ 两档也要拼得出来（卡面「破坏力Ⅳ」就是这条）
  assert.equal(tierName('破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ', 'Ⅳ'), '破坏力Ⅳ');
  assert.equal(tierName('破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ', 'Ⅴ'), '破坏力Ⅴ');
  assert.equal(tierName('底力', 'Ⅱ'), '底力', '无档位标记（D09–D16B）原样返回');
  assert.equal(tierName('AⅠ/Ⅱ', 'Ⅰ'), 'AⅠ', '两档写法也认得');
  assert.equal(tierName('AⅠ/Ⅱ', 'Ⅱ'), 'AⅡ');
  assert.equal(tierName('XⅠ/Ⅱ/Ⅲ/Ⅳ', 'Ⅳ'), 'XⅣ', '四档写法也认得');
  // 不知道是哪一档 / 名字不是字符串：都不猜，原样（保底数据原文）
  assert.equal(tierName('破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ', null), '破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ');
  assert.equal(tierName('破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ', ''), '破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ');
  assert.equal(tierName(null, 'Ⅱ'), '');
  // 只剥**末尾**那一串：名字中间带 Ⅰ 的不动
  assert.equal(tierName('Ⅰ的试炼', 'Ⅱ'), 'Ⅰ的试炼');
  // 与数据对齐：D01–D08 全部八条都按档拼得出来（不是只对 D01 硬编码），且正好是 Ⅰ–Ⅴ 五档
  for (const e of NEG.filter((x) => Array.isArray(x.tiers) && x.tiers.length)) {
    const base = e.name.slice(0, e.name.lastIndexOf('Ⅰ'));
    assert.equal(e.tiers.length, 5, `${e.id}: 数据五档`);
    for (const t of e.tiers) assert.equal(tierName(e.name, t.label), `${base}${t.label}`, `${e.id} ${t.label}`);
    assert.equal(tierName(e.name, 'Ⅴ'), `${base}Ⅴ`, `${e.id}: Ⅴ 档名字`);
  }
  assert.equal(tierName(negById.get('LC-D01').name, 'Ⅱ'), '破坏力Ⅱ', 'D01 数据原名 = 破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ');
  assert.ok(!tierName(negById.get('LC-D01').name, 'Ⅳ').includes('/'), '分档后的名字里不再有斜杠');
});

test('⑤ overlimitRelicsOf / pickedNegativeRows：负面那段容错（缺省 / 纯 id / 查不到的 id 原样回显）', () => {
  const st = overlimitRelicsOf({ relicsOverlimit: { picked: ['LC-001'], negPicked: [{ id: 'LC-D01', tier: 2 }, 'LC-D10'] } });
  assert.deepEqual(st.picked, ['LC-001']);
  assert.deepEqual(st.negPicked, [{ id: 'LC-D01', tier: 2 }, { id: 'LC-D10', tier: null }], '纯 id 也归一成 { id, tier }');
  assert.deepEqual(overlimitRelicsOf({ relicsOverlimit: { picked: [] } }).negPicked, [], '服务端还没发负面那段：空数组');
  assert.equal(overlimitRelicsOf({ relicsOverlimit: { picked: [], negPicked: [{ nope: 1 }] } }).negPicked.length, 0);
  const rows = pickedNegativeRows(NEG, [{ id: 'LC-D01', tier: 0 }, { id: 'LC-D99', tier: null }]);
  // 名称按实际档显示（业主 2026-11-01）：tier 0 ⇒ 「破坏力Ⅰ」；无档位 / 查不到的 id 原样。
  assert.equal(rows[0].name, '破坏力Ⅰ');
  assert.equal(rows[0].name, `${NEG[0].name.slice(0, NEG[0].name.indexOf('Ⅰ'))}${NEG[0].tiers[0].label}`, '按数据推导');
  assert.equal(rows[0].tier, 'Ⅰ');
  assert.equal(rows[0].tiers.length, 5, '带档位的条目按档拆行（面板与卡面同一套）');
  assert.deepEqual(rows[0].tiers.map((x) => x.cur), [true, false, false, false, false], 'tier 0 → Ⅰ 档 is-cur');
  assert.equal(rows[1].tiers, null, '查不到 / 无档位：不分档，面板画整段 desc');
  assert.equal(rows[1].name, 'LC-D99', '查不到的 id 原样回显，不编名字');
  assert.equal(rows[1].group, '');
  assert.equal(rows[1].icon, null);
});

test('⑦ tierClause 已导出（局外图鉴复用同一套切分口径，不抄第二份）', () => {
  // 单小句的 desc：tierTexts 的第 i 档就是 tierClause(desc, n, i) —— 导出的是同一个实现，不是副本。
  const d01 = negById.get('LC-D01');
  assert.equal(typeof tierClause, 'function');
  assert.equal(d01.tiers.length, 5, 'D01 数据五档');
  for (let i = 0; i < d01.tiers.length; i++) {
    assert.equal(tierClause(d01.desc, d01.tiers.length, i), tierTexts(d01.desc, d01.tiers.length)[i], `第 ${i} 档`);
  }
  // 前缀 / 后缀模板都认得（数据里 D03 的那条形状），Ⅳ 档按第 4 段取
  const d03 = negById.get('LC-D03');
  assert.equal(tierClause(d03.desc, 5, 1), `敌方获得 ${Math.round(d03.tiers[1].v.dealt * 100)}% 造成的伤害提升`);
  assert.equal(tierClause(d03.desc, 5, 3), `敌方获得 ${Math.round(d03.tiers[3].v.dealt * 100)}% 造成的伤害提升`);
  assert.equal(tierClause(d03.desc, 5, 4), `敌方获得 ${Math.round(d03.tiers[4].v.dealt * 100)}% 造成的伤害提升`);
  // 斜杠段数 ≠ 档数：原样返回，不猜
  assert.equal(tierClause('造成的伤害 + 10%', 5, 1), '造成的伤害 + 10%');
});

test('⑧ 局外图鉴（S.W.E.E.P. 词条详情）：名字不改（数据原文），效果按档拆开（与局内同一套 tierRowsOf）', async () => {
  const { RelicPanel } = await import('../../public/js/screens/sweep.js');
  const richTextOf = (v) => find(v, (x) => x.type?.name === 'RichText')[0].props.text;

  // ---- 带档位的负面词条 LC-D01：名字仍是「破坏力Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ」（业主：局外名字不改，不套 tierName）
  const d01 = negById.get('LC-D01');
  const panel = RelicPanel({ relic: d01 });
  assert.equal(textOf(byClass(panel, 'sw-hero__name')[0]), d01.name, '抬头的名字是数据原文');
  assert.ok(d01.name.includes('Ⅰ/Ⅱ/Ⅲ/Ⅳ/Ⅴ'), '数据里就是连写的五档（对照，防止数据改名后这条断言悄悄失效）');
  // 效果：Ⅰ–Ⅴ 各一行「档位标记 + 该档 effect」，期望值按数据的 tiers[].v 推导
  const lines = byClass(panel, 'sw-tiers__line');
  assert.equal(lines.length, 5, '五档五行');
  assert.deepEqual(byClass(panel, 'sw-tiers__lab').map(textOf), d01.tiers.map((t) => t.label), '行首标记逐字来自 tiers[].label');
  assert.deepEqual(lines.map(richTextOf), d01.tiers.map((t) => `我方每回合发放的经费 ${t.v.funds}`),
    '每行是该档自己的 effect（不再是一整条「-2 / -4 / -6 / -8 / -10」连写）');
  assert.equal(find(panel, (v) => v.props?.text === d01.desc).length, 0, '连写的那条整段 desc 不再画');
  assert.equal(byClass(panel, 'is-cur').length, 0, '局外没有「当前档」：五行都不高亮');
  assert.equal(byTestId(panel, 'sweep-relic-tier-Ⅱ') != null, true, '每行各自的 testid');
  assert.equal(byTestId(panel, 'sweep-relic-tier-Ⅴ') != null, true, 'Ⅴ 档那一行也有 testid');

  // ---- 多小句 + 固定片段（LC-D06：生命 / 受伤 / 造成伤害三段，最后一段与档位无关）
  const d06 = negById.get('LC-D06');
  const d06Lines = byClass(RelicPanel({ relic: d06 }), 'sw-tiers__line');
  assert.equal(d06Lines.length, d06.tiers.length);
  for (let i = 0; i < d06.tiers.length; i++) {
    const v = d06.tiers[i].v;
    const text = richTextOf(d06Lines[i]);
    assert.ok(text.includes(`+ ${Math.round(v.hp * 100)}%`), `${d06.id} ${d06.tiers[i].label}: 生命那一档`);
    assert.ok(text.includes(`- ${Math.round(v.taken * 100)}%`), `${d06.id} ${d06.tiers[i].label}: 受伤那一档`);
    assert.ok(text.includes(`+ ${Math.round(v.dealt * 100)}%`), `${d06.id} ${d06.tiers[i].label}: 固定片段五档都带`);
  }

  // ---- 无档位条目（D09–D16B，tiers: []）：照旧一条整段 desc，一个字节都不变
  const d10 = negById.get('LC-D10');
  const plain = RelicPanel({ relic: d10 });
  assert.equal(byClass(plain, 'sw-tiers__line').length, 0, '无档位：不画分档行');
  assert.deepEqual(find(plain, (v) => v.type?.name === 'RichText').map((v) => v.props.text), [d10.desc], '整段 desc 原样');
  assert.equal(textOf(byClass(plain, 'sw-hero__name')[0]), d10.name);

  // ---- 正面饰品（表里没有 tiers）：也是原来那一条
  const relic = JSON.parse(read('data/relicsOverlimit.json')).entries[0];
  const pos = RelicPanel({ relic });
  assert.equal(byClass(pos, 'sw-tiers__line').length, 0);
  assert.deepEqual(find(pos, (v) => v.type?.name === 'RichText').map((v) => v.props.text), [relic.desc]);
});
