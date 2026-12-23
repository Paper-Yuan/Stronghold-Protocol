// test/ui/duelx-bar.test.js — 决斗模拟 M5#10：牌库顶头栏 / 魔陷卡面 / 伊比利亚字段的静态契约。
//
// 这些是纯前端模块，运行时依赖浏览器（Preact + fetch）。沿用 test/ui/duelx-guards.test.js 的做法：把**必须成立的
// 形状与判据**钉在源码文本上（改坏了这里先红），行为层由 duelx-actions / duelx-guards 与手测覆盖。

import { test } from 'node:test';
import { spellFixture } from '../helpers/duelSpells.js';
import { operatorFixture } from '../helpers/duelOperators.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELD_TABLE } from '../../server/duelx/fields.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const DECK_CARDS = 'public/js/ui/duelx/deckCards.js';
const BAR = 'public/js/ui/duelx/duelxBar.js';
const DETAIL = 'public/js/ui/detailPanel.js';
const CSS = 'public/css/screens/duelx.css';
const I18N = ['en', 'ja', 'ko', 'zh-TW'].map((l) => `public/i18n/${l}.json`);

test('决斗房干员详情中的装备魔法显示各自决斗效果，保留两个装配位', async () => {
  const { ChessDetail } = await import('../../public/js/ui/detailPanel.js');
  const duelItems = JSON.parse(read('data/duelx/items.json'));
  const chess = JSON.parse(read('data/duelx/chess.json'))['p3:char_1027_greyy2'];
  const items = ['p3:chess_item_1_01_e_a', 'p3:chess_item_1_03_e_a'].map((id, uid) => ({ id, uid: uid + 1 }));
  const piece = { kind: 'chess', uid: 3, id: chess.chessId, items };
  const blocks = ChessDetail({ chess, piece, duelItems, editable: false });
  const equip = blocks.find((v) => v?.key === 'equip');
  assert.equal(equip.props.micro, 'EQUIP 2/2');
  function* walk(node) {
    if (Array.isArray(node)) { for (const child of node) yield* walk(child); }
    else if (node?.props) { yield node; yield* walk(node.props.children); }
  }
  const rows = [...walk(equip)].filter((v) => v.props.itemId).map((v) => [...walk(v.type(v.props))]);
  assert.deepEqual(rows.map((row) => row.find((v) => v.type === 'b').props.children), ['维式重锤的荣光', '盟约之币']);
  assert.deepEqual(rows.map((row) => row.find((v) => v.props.class === 'ditem__desc').props.text), [duelItems[items[0].id].desc, duelItems[items[1].id].desc]);
});

test('17 个声明字段与服务器一致，伊比利亚、乌萨斯和莱塔尼亚使用既有主题色', () => {
  const src = read(DECK_CARDS);
  const fields = src.slice(src.indexOf('export const DUEL_FIELDS'), src.indexOf(']);', src.indexOf('export const DUEL_FIELDS')));
  const list = [...fields.matchAll(/'([a-zA-Z]+Ship)'/g)].map((m) => m[1]);
  assert.equal(list.length, 17);
  assert.deepEqual(list.slice(-3), ['iberiaShip', 'ursusShip', 'lethaniaShip']);
  assert.deepEqual(list.sort(), [...FIELD_TABLE].sort());
  const colors = src.slice(src.indexOf('export const FIELD_COLORS'), src.indexOf('});', src.indexOf('export const FIELD_COLORS')));
  assert.deepEqual([...colors.matchAll(/(\w+Ship):/g)].map((m) => m[1]).sort(), list);
  assert.match(colors, /iberiaShip:\s*'var\(--inf-300\)'/);
  assert.match(colors, /ursusShip:\s*'var\(--red\)'/);
  assert.match(colors, /lethaniaShip:\s*'var\(--inf-500\)'/);
});

test('魔陷辨识：cardOf 透传 itemType；deckKindOf 把 `duelx:*` 当 item（池子未到货时也不误判）', () => {
  const src = read(DECK_CARDS);
  assert.match(src, /itemType:\s*kind === 'item'\s*\?\s*\(rec\?\.duelCardType \|\| rec\?\.itemType \|\| null\)\s*:\s*null/, 'cardOf 透传 itemType');
  const bar = read(BAR);
  assert.match(bar, /id\.startsWith\('duelx:'\) \|\| id\.replace\(\/\^p\[123\]:\/, ''\)\.startsWith\('chess_item'\) \? 'item' : 'chess'/, 'deckKindOf 认 duelx:*');
  // 卡面：data-item-type + 魔陷角标换成卡种（不再是「阶 —」）
  assert.match(bar, /card\.dataset\.itemType = face\.itemType/, '卡面写入 data-item-type');
  assert.match(bar, /face\.spellType === 'EQUIP' \? t\('装备魔法'\)/);
  assert.match(bar, /face\.itemType === 'SPELL' \? t\('魔法'\)/, 'SPELL 角标是「魔法」');
  assert.match(bar, /face\.itemType === 'TRAP' \? t\('陷阱'\)/, 'TRAP 角标是「陷阱」');
});

test('牌库顶头栏：两个真按钮 + 徽标 + 回调注入，且不动外壳高度', () => {
  const bar = read(BAR);
  assert.match(bar, /className = 'duelx-decktop__head'/, '头栏容器存在');
  for (const act of ['shuffle', 'extraDraw']) assert.match(bar, new RegExp(`\\['${act}', t\\('`), `${act} 按钮存在`);
  assert.match(bar, /btn\.type = 'button'/, '按钮是真 <button type="button">');
  assert.match(bar, /export function setDecktopHandlers/, '回调注入口存在');
  // 外壳高度仍是 2.44rem + 3px（+ .2rem bottom = 2.64rem + 3px）
  const css = read(CSS);
  assert.match(css, /\.duelx-root \{[^}]*height: calc\(2\.44rem \+ 3px\)/, '外壳高度不回退');
  assert.match(css, /\.duelx-decktop__btn/, '按钮样式存在');
  // 魔陷配色只用既有 token
  assert.match(css, /\.duelx-card\[data-item-type="SPELL"\][\s\S]{0,80}var\(--inf-400\)/, 'SPELL 用 --inf-400');
  assert.match(css, /\.duelx-card\[data-item-type="TRAP"\][\s\S]{0,80}var\(--amber\)/, 'TRAP 用 --amber');
});

test('详情面板：SPELL / TRAP 不标成「装备」，底部提示改成决斗语义', () => {
  const src = read(DETAIL);
  const chunk = src.slice(src.indexOf("item.itemType === 'MAGIC' ? t('奇术')"), src.indexOf("item.itemType === 'MAGIC' ? t('奇术')") + 260);
  assert.match(chunk, /itemType === 'SPELL' \? t\('魔法'\)/, 'SPELL 徽标');
  assert.match(chunk, /itemType === 'TRAP' \? t\('陷阱'\)/, 'TRAP 徽标');
  assert.match(src, /整备阶段消耗资金或达成条件后可发动，用后送入墓地/, '魔法提示');
  assert.match(src, /整备阶段消耗资金后蓄势，本回合战斗中触发，用后送入墓地/, '陷阱提示');
});

test('新词条在四语包里齐全（i18n check --all --strict 的另一半）', () => {
  const keys = ['洗切', '额外抽', '魔法', '陷阱', '通常召唤', '特殊召唤', '发动效果', '召唤 {used}/{limit}', '墓 {n}', '除 {n}', '炎层 {n}', '弹药 {n}', '炼金 {n}/6', '冻结 {n}', '本回合已洗切', '本回合已额外抽'];
  for (const pack of I18N) {
    const json = JSON.parse(read(pack));
    const bag = json.messages && typeof json.messages === 'object' ? json.messages : json;
    for (const k of keys) assert.equal(typeof bag[k], 'string', `${pack} 缺 ${k}`);
  }
});

test('M5#11：DuelxRoot 透传洗切/额抽/拒绝/选卡回调，dockSel 带 token，禁用按钮本地早退', () => {
  const idx = read('public/js/ui/duelx/index.js');
  for (const prop of ['onRefresh', 'onExtraDraw', 'refreshBusy', 'onRefuse', 'onOfferPick']) {
    assert.match(idx, new RegExp(`${prop} = (null|false)`), `DuelxRoot 收到 ${prop}`);
    assert.match(idx, new RegExp(`${prop}[,\s]`), `${prop} 被继续传递`);
  }
  const game = read('public/js/screens/game.js');
  assert.match(game, /token: selEntry\.piece\.kind === 'token'/, 'dockSel 带 token');
  assert.match(game, /onOfferPick=\$\{\(idx\) => actions\.reward\(idx\)\}/, '选卡派发 g.reward');
  const bar = read(BAR);
  // 禁用按钮不发网络请求：先看 onRefuse
  const clickAt = bar.indexOf("if (btn.getAttribute('aria-disabled') === 'true'");
  assert.ok(clickAt > 0, '禁用早退存在');
  const branch = bar.slice(clickAt, clickAt + 220);
  assert.match(branch, /onRefuse/, '禁用态走 onRefuse');
  assert.match(branch, /return;/, '并早退');
});

test('M5#11：抽屉 / 浮条 / 效果区的 DOM 与 CSS 都落在决斗界面内且守守卫', () => {
  const bar = read(BAR);
  for (const cls of ['duelx-zonepop', 'duelx-offer', 'duelx-decktop__meta', 'duelx-decktop__btns']) {
    assert.ok(bar.includes(cls) || read(CSS).includes(cls), `${cls} 存在`);
  }
  const css = read(CSS);
  for (const cls of ['.duelx-zonepop', '.duelx-offer', '.duelx-fxrow', '.duelx-decktop__btns']) {
    assert.ok(css.includes(cls), `${cls} 有样式`);
  }
  // 守卫：不出现 :has() / @container / @layer；外壳高度不变（注释先剔掉，判据只看真规则）
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/:has\(/.test(code), false, 'no :has()');
  assert.equal(/@container|@layer/.test(code), false, 'no @container / @layer');
  assert.match(css, /height: calc\(2\.44rem \+ 3px\)/);
  const auto = code.match(/pointer-events: auto/g) || [];
  assert.equal(auto.length, 1, '仍只有一条 pointer-events: auto');
});

test('M5#11：详情面板的「可发动效果」只在决斗房传入（官方房 null ⇒ 不渲染）', () => {
  const d = read(DETAIL);
  assert.match(d, /duelEffects = null/, '面板接收 duelEffects');
  assert.match(d, /if \(duelEffects\) out\.splice\(1, 0,/, '只有传入时才插入这一段');
  assert.ok(d.includes('effects.filter((e) => sameSource(e, piece))'), '按棋子 uid 或区域和原下标过滤');
  const game = read('public/js/screens/game.js');
  assert.match(game, /duelEffects=\$\{duelRoom \? \(priv\?\.duel\?\.effects \|\| null\) : null\}/, '官方房传 null');
  assert.doesNotMatch(game + d, /onActivateEffect/);
  assert.doesNotMatch(d.slice(d.indexOf('function DuelEffectsSection'), d.indexOf('function DuelCardReader')), /onClick|<button|Button/);
});

test('M5#12 effectText：17 种 op 全部有玩家文案，绝不输出裸 id / JSON', async () => {
  const { formatDuelEffect } = await import('../../public/js/ui/duelx/effectText.js');
  const ops = [
    { kind: 'search', field: 'yanShip', n: 3, pick: 1 }, { kind: 'draw', n: 2 }, { kind: 'summon', tokenId: 't' },
    { kind: 'deploySelf' }, { kind: 'bounceHand', field: 'yanShip' }, { kind: 'bounceDeck' },
    { kind: 'revive', field: 'egirShip', hpRatio: 0.5 }, { kind: 'funds', n: 2 }, { kind: 'buffAtk', field: 'yanShip', pct: 0.25 },
    { kind: 'buffDef', field: 'kjeragShip', pct: 0.15 }, { kind: 'buffRange', field: 'egirShip', n: 1 },
    { kind: 'trapLeak', dmg: 60, slowPct: 0.3 }, { kind: 'damage', target: 'nearest', n: 3, pct: 1.2 },
    { kind: 'heal', target: 'allies', pct: 0.15 }, { kind: 'stun', n: 1 }, { kind: 'slow', slowPct: 0.4 },
    { kind: 'addCounter', key: 'ammo', n: 1 }, { kind: 'freezeCard', scope: 'hand', bonus: 'funds' },
    { kind: 'mill', n: 2 }, { kind: 'addAlchemy', unit: 'corrode' }, { kind: 'transmuteAlchemy', minUnits: 2 },
    { kind: 'summonDragon', dragonId: 'enemy_9012_acloon' }, { kind: 'extraSummon', n: 1 },
  ];
  for (const op of ops) {
    const out = formatDuelEffect({ id: 'duelx.op_x_y', cost: { funds: 1 }, op, limit: { per: 'turn', n: 1 } });
    assert.ok(out.title && out.title.length > 1, `${op.kind} 有标题`);
    assert.equal(/duelx\.|"kind"|\{"/.test(out.title + out.costText + out.limitText), false, `${op.kind} 文案不含 id / JSON`);
    assert.equal(out.costText, '资金 1', `${op.kind} 费用可读`);
    assert.equal(out.limitText, '每回合 1 次');
  }
  // 未知 kind 也不裸奔
  assert.equal(formatDuelEffect({ op: { kind: '???' } }).title, '特殊效果');
});

test('16D-1d/2b：五种语言逐条渲染 76 张魔陷的 87 条效果，以及炎 21 名干员的 32 条历史测试样例', async () => {
  const { formatDuelEffect } = await import('../../public/js/ui/duelx/effectText.js');
  const { getLang, setLang, setMessages, t } = await import('../../public/shared/i18n.js');
  const cards = Object.values(spellFixture(JSON.parse(read('data/duelx/items.json')))).filter((c) => c.id.startsWith('duelx:'));
  const effects = cards.flatMap((c) => c.effects);
  assert.equal(cards.length, 76);
  assert.equal(effects.length, 87);
  assert.equal(effects.filter((ef) => ef.regions?.includes('grave')).length, 11);
  const yan = Object.values(operatorFixture(JSON.parse(read('data/duelx/chess.json')))).filter((c) => c.bonds.includes('yanShip'));
  const operators = yan.flatMap((c) => c.effects);
  assert.equal(yan.length, 21);
  assert.equal(operators.length, 32);
  const original = getLang();
  try {
    for (const path of [null, ...I18N]) {
      if (path) {
        const lang = path.split('/').pop().split('.')[0];
        const pack = JSON.parse(read(path));
        setMessages(lang, pack.messages ?? pack);
        setLang(lang);
        assert.equal(getLang(), lang);
      }
      for (const ef of operators) {
        const out = formatDuelEffect(ef);
        const label = getLang() + ' ' + ef.id;
        assert.ok(out.title.trim() && out.limitText, label);
        assert.ok(!out.title.includes(t('特殊效果')), label);
        assert.doesNotMatch(Object.values(out).join(' '), /\[PLACEHOLDER|duelx[.:]|[{}]|\w+Ship|undefined|NaN|【】/, label);
        if (ef.cost) assert.ok(out.costText, label);
        if (ef.costOptions) assert.match(out.costText, / \/ /, label);
        if (ef.limit.passive) assert.match(out.title, /[56]%/, label);
      }
      for (const ef of effects) {
        const out = formatDuelEffect(ef);
        const label = getLang() + ' ' + ef.id;
        assert.ok(out.title.trim(), label);
        assert.ok(out.title.startsWith('【' + t(ef.regions?.includes('grave') ? '墓地' : '手牌') + '】'), label);
        assert.ok(!out.title.includes(t('特殊效果')), label);
        assert.doesNotMatch(Object.values(out).join(' '), /\[PLACEHOLDER|duelx[.:]|[{}]|\w+Ship|undefined|NaN|【】/, label);
        if (ef.limit.sharedGroup) assert.match(out.limitText, /①.*②.*1/, label);
        if (ef.cost) assert.ok(out.costText, label);
        if (ef.condition) assert.ok(out.cond, label);
      }
    }
  } finally {
    setLang(original);
  }
});

test('16D-1d：分支费用和自肃仅随对应选项显示，墓地代价、陷阱数值与区域可读', async () => {
  const { formatDuelEffect } = await import('../../public/js/ui/duelx/effectText.js');
  const items = spellFixture(JSON.parse(read('data/duelx/items.json')));
  const fx = (id, i = 0) => formatDuelEffect(items['duelx:' + id].effects[i]);
  const poly = fx('spell_lethaniaShip_3');
  assert.equal(poly.costText, '');
  const branches = poly.title.split(' / ');
  assert.equal(branches.length, 3);
  assert.doesNotMatch(branches.slice(0, 2).join(''), /资金|全回合/);
  assert.match(branches[2], /≥4.*资金 1.*全回合.*≥4阶.*莱塔尼亚/);
  assert.match(fx('spell_iberiaShip_3').title, /≥3.*原生炼金师.*发动后/);
  assert.match(fx('spell_iberiaShip_3', 1).title, /70%.*每人每战限 1 次/);
  const ice = fx('spell_kjeragShip_4', 1);
  assert.equal(ice.costText, '除外此卡');
  assert.match(ice.title, /普通除外区.*谢拉格.*1 回合/);
  assert.equal(ice.limitText, fx('spell_kjeragShip_4').limitText);
  assert.match(fx('staple_8').costText, /设置代价.*资金 1.*弃牌 1/);
  assert.match(fx('trap_sargonShip_3').title, /60.*10.*萨尔贡.*最多 50/);
  assert.match(fx('trap_iberiaShip_4').title, /1\.5.*6 秒.*40.*25%/);
  const example = formatDuelEffect({
    regions: ['board', 'exile'], cost: { returnSelfDeckBottom: true, reveal: { n: 2, field: 'yanShip', kind: 'chess' } },
    op: { kind: 'draw', n: 1 }, limit: { passive: true },
  });
  assert.match(example.title, /场上.*除外区/);
  assert.match(example.costText, /牌库底.*展示.*2.*炎.*干员/);
  assert.equal(example.limitText, '永续');
  assert.match(formatDuelEffect({ cost: { setFunds: 2, setDiscard: 1 } }).costText, /设置代价.*资金 2.*弃牌 1/);
});

test('M5#12：纯 search 不再进选靶态；game.js 接了 duelAim 与 Esc', async () => {
  const { duelAimStep } = await import('../../public/js/screens/game.js');
  assert.equal(duelAimStep({ op: { kind: 'search' } }), null);
  for (const kind of ['revive', 'bounceHand', 'summon', 'deploySelf']) assert.ok(duelAimStep({ op: { kind } }));
  const game = read('public/js/screens/game.js');
  for (const fn of ['duelAimStart', 'duelAimPiece', 'duelAimTile', 'duelAimCancel', 'duelAimActive']) {
    assert.ok(game.includes(`export function ${fn}(`), `${fn} 存在`);
  }
  assert.match(game, /if \(duelAimActive\(\)\) \{ duelAimPiece\(e, duelAimApi\); return; \}/, 'pieceClick 接管');
  assert.match(game, /if \(duelAimActive\(\)\) \{ duelAimTile\(t, duelAimApi\); return; \}/, 'tileClick 接管');
  assert.ok(game.includes("if (act === 'escape') { duelAimCancel(duelAimApi)"));
});

test('M5#12-fix：抽屉 Esc 可重复触发，选靶有可见取消横幅', () => {
  // ② 抽屉 Esc：关闭只摘监听、保留引用；打开时重新注册
  const bar = read(BAR);
  assert.equal(/pop\._onKey = null/.test(bar), false, '不再把 _onKey 置空');
  assert.match(bar, /document\.removeEventListener\('keydown', pop\._onKey\)/, '关闭摘监听');
  assert.match(bar, /document\.addEventListener\('keydown', pop\._onKey\)/, '打开重新注册（不带 once）');
  // ③ 常驻横幅 + 阶段清理
  const game = read('public/js/screens/game.js');
  assert.match(game, /data-testid="duel-aim"/, '选靶横幅存在');
  assert.match(game, /data-testid="duel-aim-cancel"/, '横幅里有取消按钮');
  assert.match(game, /if \(!editable \|\| pub\?\.phase !== PHASE\.PREP\) \{ duelAimCancel\(duelAimApi\); \}/, '阶段切换自动退出选靶');
});

test('M5#13：头栏实时计数、抽屉倒序+中文原因+详情回调、效果前移、选靶步骤守序与绿框', () => {
  const bar = read(BAR);
  assert.ok(bar.includes("t('墓 {n}', { n })") && bar.includes("t('除 {n}', { n })"), '墓 / 除 按钮带实时计数');
  assert.match(bar, /const ZONE_REASONS = Object\.freeze\(\{/, '中文原因表存在');
  assert.match(bar, /for \(let i = rows\.length - 1; i >= 0; i -= 1\)/, '倒序展示');
  assert.ok(bar.includes('onInspectCard'), '点击行打开详情');
  // 效果前移 + 相位/条件
  const d = read(DETAIL);
  assert.match(d, /out\.splice\(1, 0, html`<\$\{DuelEffectsSection\}/, '效果区提到 head 之后');
  assert.match(d, /duelx-fxrow__phase/, '效果行有相位标');
  const fx = read('public/js/ui/duelx/effectText.js');
  assert.match(fx, /ef\.phase === 'combat' \? t\('蓄势'\) : t\('整备'\)/, '相位短标');
  assert.match(fx, /export function conditionText/, '条件摘要');
  // 选靶：步骤守序 + 绿框 + 字段核对
  const game = read('public/js/screens/game.js');
  assert.match(game, /if \(cost\.discard > 0 && a\.discardUids\.length < cost\.discard\) return true;/, '落点步骤守序');
  assert.match(game, /api\.highlight\?\.\(api\.aimLegal\?\.\(duelAim\.active\)\)/, '进入选格点亮绿框');
  assert.match(game, /view\.highlightTiles\(null, null\)/, '取消/完成清空绿框');
  assert.match(game, /该干员不属于对应字段/, 'bounceHand 字段核对');
  assert.match(game, /「\{name\}」触发：\{fx\}/, '被动触发轻提示');
  // 服务端流水
  const duel = read('server/match/player/duel/traps.js') + read('server/match/player/duel/spells.js');
  assert.match(duel, /_logDuelTrigger\(p, ef\)/, '触发写流水');
  assert.match(duel, /phase: ef\.phase, trigger: ef\.trigger/, 'effectsView 带 phase');
});

test('M5#13b：inspect 透传、日志游标用 ref、三期池兜底、绿框用 boardTargets、可发清单与取消清框', () => {
  const idx = read('public/js/ui/duelx/index.js');
  assert.ok(idx.includes('onInspectCard = null'), 'DuelxRoot 接收 onInspectCard');
  assert.ok(idx.includes('onInspectCard: ctx.onInspectCard'), '并交给 head 处理器');
  assert.doesNotMatch(idx, /onActivateEffect/);
  const game = read('public/js/screens/game.js');
  assert.match(game, /duelLogSeenRef = useRef\(\{ round: 0, seq: 0 \}\)/, '日志游标是 ref（不随重渲染归零）');
  assert.match(game, /seen\.round !== roundNow/, '切回合重置');
  assert.ok(game.includes('duelPool()'), '三期池兜底');
  assert.match(game, /aimLegal: \(a\) =>/, '合法格集合');
  assert.match(game, /boardTargets\(placeCtx, a\.uid\)/, 'deploySelf / summon 走 boardTargets');
  assert.match(game, /请选择高亮的合法位置/, '非法格拦截并留在选格步');
  assert.match(game, /onClick=\$\{\(\) => \{ duelAimCancel\(duelAimApi\)/, '横幅取消熄灭绿框');
  const bar = read(BAR);
  assert.ok(bar.includes("t('可发 {n}', { n: 0 })"), '可发按钮');
  assert.ok(bar.includes('duelx-fxpop'), '清单浮层');
  assert.ok(bar.includes('hh.onInspectCard(view)'), '清单只选中卡片');
});

test('M5#14：献祭后接力点亮绿框、fxpop 只认 Esc、两浮层互斥、苏生选卡传 graveIdx、态势胶囊', () => {
  const game = read('public/js/screens/game.js');
  assert.match(game, /export function duelAimNextStep\(a\)/, '下一步解析器');
  assert.ok(game.includes('duelAim.active.step = duelAimNextStep(duelAim.active)'), '收下一枚就推进步骤');
  assert.match(game, /if \(!legal\.some\(\(\[r, c\]\) => r === tile\.row && c === tile\.col\)\)/, '非法格一律拦截（含 legal 为空）');
  assert.match(game, /export function duelAimChooseGrave\(idx, api\)/, '墓地选卡入口');
  assert.match(game, /if \(Number\.isInteger\(a\.graveIdx\)\) msg\.graveIdx = a\.graveIdx;/, 'graveIdx 随消息下发');
  assert.match(game, /class="duelx-gravepick"/, '选卡浮条在 DOM 里');
  const bar = read(BAR);
  assert.match(bar, /if \(!e \|\| e\.key !== 'Escape'\) return;/, 'fxpop 只认 Esc');
  assert.match(bar, /if \(pop\._open && zonepopTab\) \{ zonepopTab = null; paintZonepop\(\); \}/, '开清单收抽屉');
  assert.match(bar, /if \(zonepopTab\) \{\s*const fx = document\.querySelector\('\.duelx-root \.duelx-fxpop'\)/, '开抽屉收清单');
  assert.match(bar, /el\.className = 'duelx-stat'/, '态势胶囊');
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(css.includes('.duelx-stat[data-kind='), '胶囊样式');
  assert.ok(css.includes('.duelx-gravepick'), '选卡浮条样式');
  assert.match(css, /pointer-events: auto/, '唯一那条 auto 仍在');
  assert.equal(/:has\(|@container|@layer/.test(css), false, '守卫不变');
  assert.match(css, /height: calc\(2\.44rem \+ 3px\)/, '外壳高度不变');
});

test('M5#14b：浮条锚在底栏上方、按钮有 44px 地板、墓地步守序、Esc 监听不被吞', () => {
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(css.includes('bottom: calc(2.64rem + 3px + .12rem)'), '选卡浮条锚在底栏正上方');
  assert.equal(/\.duelx-gravepick \{[^}]*bottom: calc\(100%/.test(css), false, '不再用 bottom: calc(100%…)');
  assert.match(css, /\.duelx-gravepick__card \{[^}]*min-height: var\(--tap-min, 44px\)/, '卡片 44px 地板');
  assert.match(css, /\.duelx-gravepick__cancel \{[^}]*min-height: var\(--tap-min, 44px\)/, '取消键 44px 地板');
  const game = read('public/js/screens/game.js');
  assert.match(game, /if \(kind === 'revive' && !Number\.isInteger\(a\.graveIdx\)\) return true;/, '落点步守住 graveIdx');
  assert.match(game, /aimBanner && !gravePick/, '选墓地步不与 .gm__aim 撞车');
  assert.ok(game.includes('墓地中没有可苏生的干员'), '空候选直接拒并退出');
  const bar = read(BAR);
  assert.equal(bar.includes("addEventListener('keydown', pop._onKey, { once: true })"), false, '不再用 once（非 Esc 键不会吞监听）');
  assert.match(bar, /if \(!e \|\| e\.key !== 'Escape'\) return;/, '只在 Esc 时关闭');
  assert.match(bar, /if \(!editable\) \{\s*const fx0 = decktop\.closest\('\.duelx-root'\)\?\.querySelector\('\.duelx-fxpop'\)/, '非 PREP 自动收清单');
});

test('DUEL 代价选择按区域和实例复核，显式提交分支与装备，不回退自动支付', async () => {
  const { paymentChoices, paymentArgs } = await import('../../public/js/ui/duelx/payments.js');
  const { validateC2S } = await import('../../shared/protocol.js');
  const chess = Object.values(operatorFixture(JSON.parse(read('data/duelx/chess.json'))));
  const effects = chess.flatMap((c) => c.effects || []).filter((e) => e.costOptions);
  assert.equal(effects.length, 2);
  const items = { gear: { itemType: 'EQUIP' }, spell: { itemType: 'SPELL' } };
  const priv = {
    funds: 2, duel: { counters: { yan: 5 } },
    hand: [null, { kind: 'item', uid: 2, id: 'spell' }, { kind: 'item', uid: 3, id: 'gear' }],
    board: [{ kind: 'chess', items: [{ uid: 4, id: 'gear' }, { uid: 5, id: 'gear' }] }],
  };
  for (const ef of effects) {
    const choices = paymentChoices(ef, priv, items);
    const ids = ef.costOptions[1].sendEquip.from === 'hand' ? [3] : [5, 4];
    assert.equal(paymentArgs(choices, null, []), null);
    assert.equal(paymentArgs(choices, 1, []), null);
    assert.equal(paymentArgs(choices, 1, [2]), null);
    assert.equal(paymentArgs(choices, 1, [4, 4]), null);
    assert.equal(paymentArgs(choices, 1, ids.length === 1 ? [4] : [3, 4]), null);
    assert.deepEqual(paymentArgs(choices, 0, []), { branchIndex: 0 });
    assert.deepEqual(paymentArgs(choices, 1, ids), { branchIndex: 1, discardUids: ids });
    for (const args of [paymentArgs(choices, 0, []), paymentArgs(choices, 1, ids)]) {
      assert.equal(validateC2S({ t: 'g.activate', uid: 1, effectId: ef.id, row: 2, col: 3, dir: 'RIGHT', ...args }), null);
    }
    const changed = { ...priv, board: [], hand: [], duel: { counters: { yan: 2 } } };
    assert.equal(paymentArgs(paymentChoices(ef, changed, items), 1, ids), null);
    assert.equal(paymentArgs(paymentChoices(ef, changed, items), 0, []), null);
    assert.ok(paymentChoices(ef, { ...priv, funds: 1 }, items).every((choice) => !choice.enabled));
  }
});

test('DUEL 二选一先确认代价再选格，取消、非法落点或代价失效均不发包', async () => {
  const { duelAimStart, duelAimTile, duelAimCancel, duelAimActive } = await import('../../public/js/screens/game.js');
  const sent = [];
  const piece = { uid: 10 };
  const ef = { id: 'deploy', op: { kind: 'deploySelf' }, costOptions: [{ counter: { key: 'yan', n: 3 } }, { sendEquip: { from: 'hand', n: 1 } }] };
  const payment = { branchIndex: 1, discardUids: [9] };
  let banner;
  const api = {
    setDetail() {}, toast() {}, refuse() {}, setBanner: (v) => { banner = v; },
    aimLegal: () => [[2, 3]], validPayment: () => true,
    actions: { activateDuel: (msg) => sent.push(msg) },
  };
  const tile = { row: 2, col: 3 };
  try {
    assert.ok(duelAimStart(piece, ef, api));
    assert.equal(banner.step, 'payment');
    duelAimTile(tile, api);
    assert.ok(duelAimCancel(api));
    assert.equal(banner, null);
    duelAimStart(piece, ef, api, payment);
    assert.equal(banner.step, 'tile');
    duelAimTile({ row: 2, col: 4 }, api);
    assert.ok(duelAimActive());
    duelAimTile(tile, { ...api, validPayment: () => false });
    assert.ok(!duelAimActive());
    assert.deepEqual(sent, []);
    duelAimStart(piece, ef, api, payment);
    duelAimTile(tile, api);
    assert.deepEqual(sent, [{ uid: 10, effectId: ef.id, ...payment, ...tile, dir: 'RIGHT' }]);
    assert.equal(banner, null);
  } finally {
    duelAimCancel(api);
  }
});

test('DUEL 真实分支按费用、墓地不同名、自肃及合法手牌判断，隐藏信息保留待确认', async () => {
  const { branchChoices } = await import('../../public/js/ui/duelx/branches.js');
  const pool = { items: spellFixture(JSON.parse(read('data/duelx/items.json'))), chess: JSON.parse(read('data/duelx/chess.json')) };
  const spell = (field) => ({ ...pool.items['duelx:spell_' + field + 'Ship_3'].effects[0], usable: true, uid: 1 });
  const hand = ['p3:char_129_bluep', 'p3:char_1039_thorn2', 'p3:char_4046_ebnhlz'].map((id, i) => ({ id, uid: i + 2, kind: 'chess' }));
  const entries = [1, 2, 2].map((i) => ({ id: 'duelx:spell_iberiaShip_' + i, kind: 'item' }));
  const priv = { hand, board: [], funds: 1, duel: { grave: { entries } } };
  const choices = (field) => branchChoices(spell(field), priv, pool);
  assert.deepEqual(choices('iberia')[0].sources.map((p) => p.uid), [2]);
  assert.ok(choices('iberia')[1].why);
  entries.push({ id: 'duelx:spell_iberiaShip_3', kind: 'item' });
  assert.deepEqual(choices('iberia')[1].sources.map((p) => p.uid), [3]);
  assert.equal(choices('iberia')[1].why, null);
  assert.ok(choices('lethania')[1].why);
  entries.push({ id: 'duelx:spell_lethaniaShip_1', kind: 'item' });
  priv.funds = 0;
  assert.ok(choices('iberia').every((b) => b.why));
  assert.deepEqual(choices('lethania').map((b) => !!b.why), [false, false, true]);
  priv.funds = 1;
  assert.ok(choices('lethania').every((b) => !b.why && b.pending));
  priv.duel.duelSpecialSummons = [{ tier: 4, bonds: ['yanShip'], source: 'hand' }];
  assert.deepEqual(choices('lethania').map((b) => !!b.why), [false, false, true]);
  priv.duel.duelSpecialSummons[0].tier = 3;
  assert.equal(choices('lethania')[2].why, null);
  priv.duel.duelLocks = [{ fields: ['yanShip'], source: 'hand' }];
  assert.ok(choices('lethania')[2].why);
});

test('DUEL 分支只提交选中项，覆盖立即、弃牌、献祭、弹回、苏生、回收、手牌特召与过期取消', async () => {
  const game = await import('../../public/js/screens/game.js');
  const { branchChoices } = await import('../../public/js/ui/duelx/branches.js');
  const { validateC2S } = await import('../../shared/protocol.js');
  const piece = { uid: 1, kind: 'item' };
  const unit = { uid: 2, kind: 'chess', id: 'unit' };
  const host = { ...unit, uid: 3 };
  const grave = { entries: [{ ...unit, revived: 1 }, unit] };
  const priv = { funds: 1, hand: [piece, unit], board: [host], duel: { grave } };
  const branches = [
    { op: { kind: 'search' } }, { op: { kind: 'recover' } },
    { cost: { funds: 1 }, op: { kind: 'summonHand' } },
    { cost: { discard: 1 }, op: { kind: 'draw' } },
    { cost: { sacrifice: 1 }, op: { kind: 'deploySelf' } },
    { op: { kind: 'bounceHand' } }, { op: { kind: 'revive' } },
  ];
  const ef = { uid: 1, id: 'duelx.branch', usable: true, op: { kind: 'choose', branches } };
  const sent = [];
  let banner;
  const api = {
    setDetail() {}, toast() {}, refuse() {}, setBanner: (v) => { banner = v; },
    branches: () => branchChoices(ef, priv, {}), aimLegal: () => [[2, 3]],
    pieceAt: (uid) => uid === 2 ? { area: 'hand', piece: unit } : { area: 'board', piece: host },
    actions: { activateDuel: (msg) => sent.push(msg) },
  };
  const start = (i) => {
    assert.ok(game.duelAimStart(piece, ef, api));
    assert.equal(banner.step, 'branch');
    assert.ok(game.duelAimChooseBranch(i, api));
  };
  const tile = { row: 2, col: 3 };
  const location = { ...tile, dir: 'RIGHT' };
  try {
    start(0);
    start(1);
    game.duelAimChooseGrave(1, api);
    start(2);
    game.duelAimTile(tile, api);
    assert.equal(banner.step, 'source');
    game.duelAimPiece(unit, api);
    assert.equal(banner.step, 'tile');
    game.duelAimTile(tile, api);
    start(3);
    game.duelAimPiece(unit, api);
    start(4);
    game.duelAimPiece(host, api);
    game.duelAimTile(tile, api);
    start(5);
    game.duelAimPiece(host, api);
    start(6);
    game.duelAimChooseGrave(1, api);
    game.duelAimTile(tile, api);
    const args = [{}, { graveIdx: 1 }, { sourceUid: 2, ...location }, { discardUids: [2] },
      { sacrificeUids: [3], ...location }, { targetUid: 3 }, { graveIdx: 1, ...location }];
    assert.deepEqual(sent, args.map((params, branchIndex) => ({ uid: 1, effectId: ef.id, branchIndex, ...params })));
    for (const msg of sent) assert.equal(validateC2S({ t: 'g.activate', ...msg }), null);
    start(2);
    game.duelAimPiece(unit, api);
    priv.funds = 0;
    game.duelAimTile(tile, api);
    assert.equal(game.duelAimActive(), false);
    game.duelAimStart(piece, ef, api);
    assert.equal(game.duelAimChooseBranch(2, api), false);
    assert.ok(game.duelAimCancel(api));
    assert.equal(banner, null);
    start(1);
    grave.entries.pop();
    game.duelAimChooseGrave(1, api);
    assert.equal(sent.length, 7);
  } finally {
    game.duelAimCancel(api);
  }
});

test('DUEL 牌库选择按实际卡表提交原始位置，重排保留重复卡，堆墓不使用过滤后的序号', async () => {
  const { deckOp, deckPlan, deckSelection, moveOrder } = await import('../../public/js/ui/duelx/deckChoice.js');
  const { validateC2S } = await import('../../shared/protocol.js');
  const pool = { items: spellFixture(JSON.parse(read('data/duelx/items.json'))), chess: JSON.parse(read('data/duelx/chess.json')) };
  const effects = Object.values(pool.items).flatMap((c) => c.effects || []).filter(deckOp);
  assert.equal(effects.length, 7);
  assert.equal(Object.values(pool.chess).flatMap((c) => c.effects || []).filter(deckOp).length, 0);
  const [s, p, k] = ['p3:char_127_estell', 'p2:char_1021_kroos2', 'p3:char_1014_nearl2'];
  const priv = { funds: 1, hand: [], duel: { top: [s, p, s], size: 3 } };
  const plan = (id, candidates) => deckPlan({ ...effects.find((e) => e.id === 'duelx.spell_' + id), usable: true, candidates }, priv, pool);
  const args = (model, picks) => deckSelection(model, model, { picks })?.args;
  const scope = plan('preciShip_1_1', priv.duel.top);
  assert.deepEqual(scope.cards.map((c) => c.enabled), [false, true, false]);
  assert.equal(args(scope, [0]), undefined);
  assert.deepEqual(args(scope, [1]), { pickIndices: [1] });
  assert.equal(plan('preciShip_1_1', [s]), null);
  assert.equal(plan('preciShip_1_1', []), null);
  const road = plan('sargonShip_1_1', priv.duel.top);
  assert.deepEqual(args(road, [2]), { pickIndices: [2] });
  const mill = plan('kazimierzShip_1_1', [{ id: k, deckIdx: 8 }, { id: k, deckIdx: 22 }]);
  assert.deepEqual(args(mill, [22]), { deckIdx: 22 });
  assert.equal(args(mill, [1]), undefined);
  const sort = plan('preciShip_3_1');
  const original = [0, 1, 2];
  const order = moveOrder(original, 2, 0);
  assert.deepEqual(original, [0, 1, 2]);
  assert.deepEqual(args(sort, order), { order: [2, 0, 1] });
  assert.equal(args(sort, [0, 0, 2]), undefined);
  assert.equal(args(sort, [1, 0]), undefined);
  assert.equal(args(sort, [1, 0, 3]), undefined);
  priv.duel.size = 4;
  assert.equal(plan('preciShip_3_1'), null);
  const msg = { t: 'g.activate', uid: 4, effectId: 'duelx.probe' };
  for (const fields of [{ order }, { pickIndices: [2, 0] }, { deckIdx: 500 }]) {
    assert.equal(validateC2S({ ...msg, ...fields }), null);
  }
  for (const fields of [{ order: [2, 0] }, { order: [1, 1] }, { pickIndices: [] }, { pickIndices: [0, 0] }, { deckIdx: 501 }]) {
    assert.ok(validateC2S({ ...msg, ...fields }));
  }
});

test('DUEL 溯源双墓地支付和选格，灼沙可选特召及墓地重排，过期和取消零发包', async () => {
  const game = await import('../../public/js/screens/game.js');
  const { deckPlan, deckSelection, deckTiles } = await import('../../public/js/ui/duelx/deckChoice.js');
  const { validateC2S } = await import('../../shared/protocol.js');
  const pool = { items: spellFixture(JSON.parse(read('data/duelx/items.json'))), chess: JSON.parse(read('data/duelx/chess.json')) };
  const source = 'p3:char_127_estell';
  const other = 'p3:char_4054_malist';
  const entries = [source, source, other].map((id) => ({ kind: 'chess', id }));
  const top = [source, other, source];
  const priv = { funds: 1, hand: [{ kind: 'chess', id: source, uid: 9 }], board: [],
    deployCount: 0, deployCap: 3, duel: { grave: { entries }, top, size: 3 } };
  const spell = (i, j = 0) => ({ ...pool.items['duelx:spell_sargonShip_' + i].effects[j], usable: true });
  const tiles = (p) => p.id === source ? [[9, 3]] : [[9, 3], [9, 4]];
  const sent = [];
  let banner;
  const api = {
    setDetail() {}, refuse() {}, highlight() {}, setBanner: (v) => { banner = v; },
    deckPlan: ({ ef }) => deckPlan(ef, priv, pool, tiles),
    actions: { activateDuel: (msg) => sent.push(msg) },
  };
  const start = (ef) => {
    assert.ok(game.duelAimStart({ uid: 4 }, ef, api));
    assert.equal(banner.step, 'deck');
    return banner;
  };
  const tile = { row: 9, col: 3 };
  try {
    const dig = { ...spell(2), candidates: [...top] };
    const aim = start(dig);
    assert.equal(deckSelection(aim.plan, aim.plan, { picks: [0], graves: [0, 1] }), null);
    game.duelAimConfirmDeck(aim, { picks: [2], graves: [1, 2] }, api);
    game.duelAimTile({ row: 9, col: 4 }, api);
    assert.equal(sent.length, 0);
    game.duelAimTile(tile, api);
    assert.deepEqual(sent[0], { uid: 4, effectId: dig.id, pickIndices: [2], graveIdx: 1, targetZoneIdx: 2, tiles: [tile] });
    const multi = { ...dig, cost: null, op: { ...dig.op, pick: 2 } };
    const pair = start(multi);
    const selection = { picks: [1, 0] };
    assert.deepEqual(deckTiles(deckSelection(pair.plan, pair.plan, selection).units, []), [[9, 4]]);
    game.duelAimConfirmDeck(pair, selection, api);
    game.duelAimTile({ row: 9, col: 4 }, api);
    game.duelAimTile(tile, api);
    assert.deepEqual(sent[1].tiles, [{ row: 9, col: 4 }, tile]);
    const order = [2, 1, 0];
    game.duelAimConfirmDeck(start(spell(4)), { picks: order }, api);
    assert.deepEqual(sent[2], { uid: 4, effectId: spell(4).id, order, optional: false });
    game.duelAimConfirmDeck(start(spell(4)), { picks: order, sourceUid: 9 }, api);
    game.duelAimTile(tile, api);
    assert.deepEqual(sent[3], { uid: 4, effectId: spell(4).id, order, optional: true, sourceUid: 9, ...tile, dir: 'RIGHT' });
    api.validZone = () => true;
    const grave = { ...spell(4, 1), zone: 'grave', zoneIdx: 8, candidates: top };
    game.duelAimStart({ zone: 'grave', zoneIdx: 8 }, grave, api);
    game.duelAimConfirmDeck(banner, { picks: order }, api);
    assert.deepEqual(sent[4], { zone: 'grave', zoneIdx: 8, effectId: grave.id, order });
    for (const msg of sent) assert.equal(validateC2S({ t: 'g.activate', ...msg }), null);
    const stale = start(dig);
    dig.candidates[0] = other;
    game.duelAimConfirmDeck(stale, { picks: [0], graves: [1, 2] }, api);
    assert.equal(banner, null);
    const cancelled = start(spell(4));
    assert.ok(game.duelAimCancel(api));
    assert.equal(game.duelAimConfirmDeck(cancelled, { picks: order }, api), false);
    assert.equal(sent.length, 5);
  } finally {
    game.duelAimCancel(api);
  }
});

test('DUEL 倒序抽屉沿用原下标，详情隔离同名卡、同下标异区卡和无来源卡', async () => {
  const { zonePiece, sameSource, liveEffect, activationSource } = await import('../../public/js/ui/duelx/zoneSource.js');
  const { resolveDetail } = await import('../../public/js/ui/detailPanel.js');
  const pool = { items: spellFixture(JSON.parse(read('data/duelx/items.json'))), chess: JSON.parse(read('data/duelx/chess.json')) };
  const item = { kind: 'item', id: 'duelx:spell_yanShip_3', round: 1 };
  const unit = { kind: 'chess', id: 'p2:char_4122_grabds' };
  const grave = { entries: [item, { ...item, round: 2 }, unit] };
  const exile = { entries: [item] };
  const effects = [{ zone: 'grave', zoneIdx: 0, usable: true, id: 'a' },
    { zone: 'grave', zoneIdx: 1, usable: false, id: 'a' }, { zone: 'exile', zoneIdx: 0, usable: true, id: 'b' },
    { uid: 1, id: 'a' }];
  const priv = { duel: { grave, exile, effects } };
  const inspect = (zone, i) => resolveDetail(zonePiece(priv, zone, i), new Map(), { priv, pool });
  const mine = (p) => effects.filter((ef) => sameSource(ef, p));
  assert.equal(inspect('grave', 2).chess.name, '小满');
  const first = inspect('grave', 0);
  assert.equal(first.item.name, '岁序旧约');
  assert.deepEqual(mine(first.piece), [effects[0]]);
  assert.deepEqual(mine(inspect('grave', 1).piece), [effects[1]]);
  assert.deepEqual(mine(inspect('exile', 0).piece), [effects[2]]);
  assert.deepEqual(mine({ uid: 1 }), [effects[3]]);
  assert.deepEqual(mine({}), []);
  assert.equal(activationSource({ zone: 'grave', zoneIdx: 501 }), null);
  assert.equal(activationSource({ zone: 'grave' }), null);
  assert.equal(liveEffect(priv, inspect('grave', 1).piece, effects[1]), null);
  grave.entries.shift();
  assert.equal(liveEffect(priv, first.piece, effects[0]), null);
  assert.equal(resolveDetail(first.piece, new Map(), { priv, pool }), null);
  const bar = read(BAR);
  assert.ok(bar.includes('zonePiece(priv, zonepopTab, i)') && bar.includes('h.onInspectCard(piece)'));
  assert.ok(bar.includes('duelx-zonepop__ready') && bar.includes('zonePiece(priv, ef.zone, ef.zoneIdx)'));
});

test('DUEL 墓地和除外发动贯穿支付、分支、选靶、苏生与自身落场，不携带 uid', async () => {
  const game = await import('../../public/js/screens/game.js');
  const z = await import('../../public/js/ui/duelx/zoneSource.js');
  const { validateC2S } = await import('../../shared/protocol.js');
  const { branchChoices } = await import('../../public/js/ui/duelx/branches.js');
  const pool = { items: spellFixture(JSON.parse(read('data/duelx/items.json'))), chess: JSON.parse(read('data/duelx/chess.json')) };
  const unit = { kind: 'chess', id: 'p2:char_4122_grabds' };
  const op = { kind: 'chess', id: 'p3:char_143_ghost' };
  const host = { ...op, uid: 5 };
  const hand = { ...unit, uid: 8 };
  const alchemist = { ...op, uid: 6, id: 'p3:char_1039_thorn2' };
  const priv = { funds: 5, board: [host, alchemist], hand: [hand], duel: {
    grave: { entries: [unit, op] }, exile: { entries: [unit] }, counters: { yan: 5 },
  } };
  const sent = [];
  const tile = { row: 9, col: 3 };
  let banner;
  let rows;
  const api = {
    setDetail() {}, toast() {}, refuse() {}, highlight() {},
    setBanner: (v) => { banner = v; }, setGravePick: (v) => { rows = v; },
    validZone: (a) => !!z.liveEffect(priv, a.piece, a.ef),
    zoneRows: (a) => z.zoneTargets(priv, pool, a),
    zoneBoard: (a) => z.boardTargetsForZone(priv, pool, a),
    pieceAt: (uid) => uid === 8 ? { area: 'hand', piece: hand } : { area: 'board', piece: host },
    aimLegal: () => [[9, 3]], validPayment: () => true,
    branches: () => branchChoices(priv.duel.effects[0], priv, pool),
    actions: { activateDuel: (msg) => sent.push(msg) },
  };
  function start(ef, zone = 'grave', payment = null) {
    const effect = { id: 'duelx.test', ...ef, zone, zoneIdx: 0, usable: true };
    priv.duel.effects = [effect];
    assert.ok(game.duelAimStart(z.zonePiece(priv, zone, 0), effect, api, payment));
  }
  const spell = (field) => {
    const id = 'duelx:spell_' + field;
    priv.duel.grave.entries[0] = { kind: 'item', id };
    start(pool.items[id].effects[1]);
  };
  try {
    start(operatorFixture(pool.chess)[unit.id].effects[1]);
    assert.equal(banner.step, 'tile');
    game.duelAimTile(tile, api);
    assert.equal(sent[0].row, 9);
    start({ cost: { discard: 1, sacrifice: 1 }, op: { kind: 'draw' } }, 'exile');
    game.duelAimPiece(hand, api);
    game.duelAimPiece(host, api);
    assert.deepEqual(sent[1].discardUids, [8]);
    assert.deepEqual(sent[1].sacrificeUids, [5]);
    start({ op: { kind: 'revive' } }, 'exile');
    game.duelAimChooseGrave(1, api);
    game.duelAimTile(tile, api);
    assert.equal(sent[2].graveIdx, 1);
    start({ op: { kind: 'choose', branches: [{ op: { kind: 'draw' } }, { op: { kind: 'bounceHand' } }] } }, 'exile');
    game.duelAimChooseBranch(1, api);
    game.duelAimPiece(host, api);
    assert.equal(sent[3].branchIndex, 1);
    assert.equal(sent[3].targetUid, 5);
    start({ op: { kind: 'draw' }, costOptions: [{ counter: { key: 'yan', n: 1 } }] }, 'exile', { branchIndex: 0 });
    assert.equal(sent[4].branchIndex, 0);
    spell('yanShip_3');
    spell('egirShip_4');
    assert.deepEqual(rows.map((p) => p.idx), [1]);
    game.duelAimChooseGrave(1, api);
    assert.equal(banner.step, 'target');
    game.duelAimPiece(host, api);
    assert.equal(sent[6].hostUid, 5);
    assert.equal(sent[6].graveIdx, 1);
    spell('iberiaShip_3');
    game.duelAimPiece(host, api);
    assert.equal(sent.length, 7);
    game.duelAimPiece(alchemist, api);
    assert.equal(sent[7].targetUid, 6);
    spell('kjeragShip_4');
    assert.ok(rows[0].projected);
    game.duelAimChooseGrave(1, api);
    assert.equal(sent[8].targetZoneIdx, 1);
    assert.ok(!Object.hasOwn(sent[8], 'graveIdx'));
    priv.duel.grave.entries.push({ kind: 'item', id: 'p3:chess_item_1_01_e_a' });
    spell('victoriaShip_3');
    game.duelAimChooseGrave(2, api);
    assert.equal(sent[9].graveIdx, 2);
    for (const [i, msg] of sent.entries()) {
      assert.equal(msg.zone, i >= 1 && i <= 4 ? 'exile' : 'grave');
      assert.equal(msg.zoneIdx, 0);
      assert.ok(!Object.hasOwn(msg, 'uid'));
      assert.equal(validateC2S({ t: 'g.activate', ...msg }), null);
    }
    start({ op: { kind: 'bounceHand' } }, 'exile');
    priv.duel.exile.entries.pop();
    game.duelAimPiece(host, api);
    assert.equal(sent.length, 10);
    assert.equal(game.duelAimActive(), false);
    spell('egirShip_4');
    game.duelAimCancel(api);
    assert.equal(rows, null);
    assert.equal(banner, null);
  } finally {
    game.duelAimCancel(api);
  }
});

test('DUEL 读卡分开显示时机、代价和分支，日志保留单行', async () => {
  const { duelCardText, formatDuelEffect } = await import('../../public/js/ui/duelx/effectText.js');
  const ef = { phase: 'prep', regions: ['hand'], cost: { funds: 1 }, op: { kind: 'choose', branches: [
    { op: { kind: 'draw', n: 1 } }, { op: { kind: 'draw', n: 2 } },
  ] } };
  const card = duelCardText(ef);
  assert.match(card.header, /手牌.*整备/);
  assert.match(card.requirement, /1/);
  assert.equal(card.body, '选择一项');
  assert.deepEqual(card.options, ['抽 1 张', '抽 2 张']);
  assert.match(formatDuelEffect(ef).title, /\(1\).*\(2\)/);
});

test('DUEL 选卡后显式选择效果，再确认一次才提交；拒绝过期选择和二次提交', async () => {
  const game = await import('../../public/js/screens/game.js');
  const sent = [];
  let banner;
  let effects;
  const api = {
    actions: { activateDuel: (msg) => sent.push(msg) }, effects: () => effects,
    setBanner: (v) => { banner = v; }, setDetail() {}, refuse() {}, validZone: () => true,
  };
  try {
    for (const source of [{ uid: 5 }, { zone: 'grave', zoneIdx: 0 }, { zone: 'exile', zoneIdx: 1 }]) {
      const effect = { ...source, id: 'draw', usable: true, op: { kind: 'draw', n: 1 } };
      effects = [effect];
      const count = sent.length;
      assert.ok(game.duelEffectOpen(source, api));
      const aim = banner;
      const [first] = game.duelEffectChoices(aim, api);
      assert.equal(game.duelEffectConfirm(aim, null, api), false);
      effects = [{ ...effect, usable: false }, { ...effect, id: 'other' }];
      assert.equal(game.duelEffectConfirm(aim, first.key, api), false);
      const [, second] = game.duelEffectChoices(aim, api);
      assert.equal(sent.length, count);
      assert.ok(game.duelEffectConfirm(aim, second.key, api));
      assert.equal(game.duelEffectConfirm(aim, second.key, api), false);
      assert.deepEqual(sent[count], { ...source, effectId: 'other' });
      assert.equal(sent.length, count + 1);
      assert.equal(banner, null);
      effects = [effect];
      game.duelEffectOpen(source, api);
      const cancelled = banner;
      game.duelAimCancel(api);
      assert.equal(game.duelEffectConfirm(cancelled, first.key, api), false);
      game.duelEffectOpen(source, api);
      assert.ok(game.duelEffectConfirm(banner, first.key, api));
      assert.deepEqual(sent[count + 1], { ...source, effectId: 'draw' });
    }
  } finally {
    game.duelAimCancel(api);
  }
});

test('设计册全部 267 条干员效果渲染正式文本', async () => {
  const { formatDuelEffect } = await import('../../public/js/ui/duelx/effectText.js');
  const effects = Object.values(JSON.parse(read('public/data/duelx/chess.json'))).flatMap((x) => x.effects);
  assert.equal(effects.length, 267);
  for (const ef of effects) {
    const { title } = formatDuelEffect(ef);
    assert.ok(title.includes(ef.op.text), ef.id);
    assert.doesNotMatch(title, /duelx[.:]|[{}]|undefined|NaN|PLACEHOLDER/);
  }
});
