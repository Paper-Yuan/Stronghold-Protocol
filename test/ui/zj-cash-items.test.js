import { modeTable } from '../helpers/modeTable.js';
// test/ui/zj-cash-items.test.js — 炸惊两张「可兑现」道具（板藤 chess_item_jibian_banteng / 高卢银行支票
// chess_item_jibian_gaoluzhipiao）的**客户端入口**（2026-12-18 第五批）。
//
// 服务端的兑现早就在（server/match/player/economy.js 的 sell：仅炸惊房、仅这两张、仅手牌 / 临时整备区，卖 = 把计数器
// 兑现并清零），但客户端一个入口都没有：两张卡在 items.json 里 price = 0、没有 sellPrice，出售键的金额恒为 +0，而且
// 道具卡走的是 ItemDetail —— 那颗出售键（ChessDetail 的 blocks.actions）根本不在它们身上。这一片补的就是这条链：
//
//   ① server/match/player/views.js 的 pieceView：本局 zhajing 且正是这两张之一时增发 `cash`（= 玩家计数器里的整数，
//      ≥ 0）。其它局 / 其它道具**不增发这个键** ⇒ 官方四档 / 湮灭 / 超限 / 决斗的私有视图逐字节不变。
//   ② public/js/ui/detailPanel.js：出售键的条件 `piece.kind !== 'item' || cash > 0`、金额 `cash > 0 ? +cash : +sell`；
//      道具卡（ItemDetail）在 `piece.cash > 0` 时画「出售 +N」而不是「销毁道具」。
//   ③ public/js/screens/game.js 的 sellPiece：`piece.cash > 0` 走 g.sell（兑现），不走 g.destroy（销毁 = 白扔）。
//   ④ public/js/ui/facing.js 的 underframeActions：带 cash 的 loose item 在菱形上给「出售 +N」，不再给「销毁」。
//
// 读法沿用 test/ui/zhajing-loadout.test.js：能真跑就跑真（服务端用 test/match/harness.js 起一局，客户端把组件当纯函数
// 画成 vnode 再走），源码断言只钉住「哪条分支在、哪个键没有」这种渲染层看不见的东西。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

const BANTENG = 'chess_item_jibian_banteng';
const CHEQUE = 'chess_item_jibian_gaoluzhipiao';
const BANTENG_KEY = 'jibian:banteng:value';
const CHEQUE_KEY = 'jibian:gaoluzhipiao:value';
const PLAIN_ITEM = 'chess_item_1_01_e_a';

// the browser data store reads the real data files from disk (detail panel renders below)
globalThis.fetch = async (url) => {
  const name = String(url).split('/').pop();
  try {
    const dir = ['chess.json', 'bonds.json', 'items.json'].includes(name) ? 'data/modes/zhajing' : 'data';
    const body = dir === 'data' ? readFileSync(path.join(ROOT, dir, name), 'utf8') : JSON.stringify(modeTable('zhajing', name.slice(0, -5)));
    return { ok: true, status: 200, json: async () => JSON.parse(body) };
  } catch {
    return { ok: false, status: 404, json: async () => ({}) };
  }
};
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const { data } = await import('../../public/js/data.js');
await data.loadAll('chess', 'bonds', 'assets', 'items');
const { ChessDetail, ItemDetail, resolveDetail } = await import('../../public/js/ui/detailPanel.js');
const { underframeActions, itemDestroyable } = await import('../../public/js/ui/facing.js');
const { zhajingData, makeMatch, giveItem } = await import('../match/harness.js');
const { JIBIAN_CASH_ITEMS } = await import('../../server/sim/content/jibian.js');

const VIEWS_JS = read('server/match/player/views.js');
const DETAIL_JS = read('public/js/ui/detailPanel.js');
const GAME_JS = read('public/js/screens/game.js');
const FACING_JS = read('public/js/ui/facing.js');
const ECONOMY_JS = read('server/match/player/economy.js');

// ---- vnode helpers ----------------------------------------------------------------------------------
function* walk(v) {
  if (Array.isArray(v)) { for (const x of v) yield* walk(x); return; }
  if (!v || typeof v !== 'object') return;
  yield v;
  yield* walk(v.props?.children);
}
const find = (tree, pred) => [...walk(tree)].filter(pred);
const hasClass = (v, c) => typeof v?.props?.class === 'string' && v.props.class.split(/\s+/).includes(c);
const byClass = (tree, c) => find(tree, (v) => hasClass(v, c));
const textOf = (v) => (v == null || typeof v === 'boolean' ? '' : typeof v !== 'object' ? String(v) : Array.isArray(v) ? v.map(textOf).join('') : textOf(v.props?.children));
const block = (blocks, key) => (Array.isArray(blocks) ? blocks : [blocks]).find((b) => b?.key === key) ?? null;

/** 起一局到 PREP 第 1 回合，并把手牌塞进给定道具。 */
function room(difficulty) {
  const h = makeMatch({ data: zhajingData(), mode: 'coop', difficulty });
  h.start().toPrep(1);
  return { h, ps: [...h.m.players.values()][0] };
}

// =====================================================================================================
// ① views.js：cash 只在本局 zhajing 且正是这两张道具时增发
// =====================================================================================================
test('① views 源码: cashKey 的门是「item + 本局 zhajing + 两张道具」，没有命中就连键都不展开', () => {
  assert.match(VIEWS_JS, /import \{ JIBIAN_CASH_ITEMS \} from '\.\.\/\.\.\/sim\/content\/jibian\.js';/,
    '白名单与 economy.js 的兑现门读同一张表（server/sim/content/jibian.js）');
  assert.match(VIEWS_JS, /const cashKey = p\.kind === 'item' && this\.gd && this\.gd\.zhajing \? JIBIAN_CASH_ITEMS\[p\.id\] : null;/);
  // 展开式：cashKey 为 null 时对象字面量里一个键都不多（官方四档逐字节不变）
  assert.match(VIEWS_JS, /\.\.\.\(cashKey \? \{ cash: Math\.max\(0, Math\.trunc\(Number\(this\.counters\[cashKey\]\) \|\| 0\)\) \} : \{\}\),/);
  assert.equal((VIEWS_JS.match(/\bcash:/g) || []).length, 1, '视图里只有这一处发 cash');
  // 与服务端的兑现门是同一张表、同一批计数器键
  assert.deepEqual(Object.entries(JIBIAN_CASH_ITEMS), [[BANTENG, BANTENG_KEY], [CHEQUE, CHEQUE_KEY]]);
  assert.match(ECONOMY_JS, /const cashKey = loc\.piece\.kind === 'item' && this\.gd\.zhajing \? JIBIAN_CASH_ITEMS\[loc\.piece\.id\] : null;/);
});

test('① views 实测: 炸惊局两张道具带 cash（= 计数器里的整数），其它道具 / 官方局一个键都不多', () => {
  const { h, ps } = room('ZHAJING');
  const banteng = giveItem(h.m, ps, BANTENG, 'hand');
  const cheque = giveItem(h.m, ps, CHEQUE, 'hand');
  const plain = giveItem(h.m, ps, PLAIN_ITEM, 'hand');
  ps.counters[BANTENG_KEY] = 4;
  ps.counters[CHEQUE_KEY] = 37;
  assert.equal(ps.pieceView(banteng).cash, 4, '板藤：计数器 4');
  assert.equal(ps.pieceView(cheque).cash, 37, '支票：计数器 37');
  assert.ok(!('cash' in ps.pieceView(plain)), '炸惊房里的普通道具没有 cash');
  // 空计数器 / 负值都不会漏出负数（economy.js 兑现时也是 max(0, trunc)）
  ps.counters[BANTENG_KEY] = -3;
  assert.equal(ps.pieceView(banteng).cash, 0);
  ps.counters[CHEQUE_KEY] = undefined;
  assert.equal(ps.pieceView(cheque).cash, 0);
  // 真走到 m.private：手牌那一栏带的就是这个数字
  ps.counters[BANTENG_KEY] = 12;
  const hand = ps.privateView().hand;
  assert.equal(hand.find((x) => x && x.uid === banteng.uid).cash, 12);

  const official = room('NORMAL');
  const op = giveItem(official.h.m, official.ps, BANTENG, 'hand');
  official.ps.counters[BANTENG_KEY] = 4;
  const opv = official.ps.pieceView(op);
  assert.ok(!('cash' in opv), '官方四档：同一张板藤不带 cash');
  assert.ok(!JSON.stringify(official.ps.privateView()).includes('"cash"'), '官方私有视图里没有 cash 这个键（逐字节不变）');
});

// =====================================================================================================
// ② detailPanel.js：出售键的条件 + 金额
// =====================================================================================================
test('② detailPanel 源码: 条件放行 cash > 0 的道具，金额有 cash 时取 cash', () => {
  assert.match(DETAIL_JS, /const cash = piece && Number\.isFinite\(piece\.cash\) \? Math\.max\(0, Math\.trunc\(piece\.cash\)\) : 0;/);
  assert.match(DETAIL_JS, /blocks\.actions = piece && editable && !noSell && \(piece\.kind !== 'item' \|\| cash > 0\) \? html`<div key="actions" class="dactions">/,
    'ChessDetail 的出售键：item 只在 cash > 0 时出现');
  assert.match(DETAIL_JS, /<span class="dsell num">\+\$\{cash > 0 \? cash : sell\}<\/span>/, '金额：有 cash 走 cash，否则沿用 sellPriceOf 的 sell');
  // 道具卡（ItemDetail）：cash > 0 画出售、不画销毁
  assert.match(DETAIL_JS, /export function ItemDetail\(\{ item, piece, editable, onDestroy, onSell = null,/);
  assert.match(DETAIL_JS, /cash > 0 && typeof onSell === 'function'/);
  assert.match(DETAIL_JS, /data-testid="item-cash" onClick=\$\{\(\) => onSell\(piece, item\)\}>/, 'ItemDetail 的兑现键接到 onSell（g.sell），不是 onDestroy');
  assert.match(DETAIL_JS, /onDestroy=\$\{destroyIt\} onSell=\$\{sellIt\}/, 'DetailPanel 把同一个 sellIt 交给 ItemDetail');
});

test('② detailPanel 实测: 可兑现道具的卡画「出售 +12」，普通干员仍是 +sellPrice，道具在官方局没有出售键', () => {
  const { h, ps } = room('ZHAJING');
  const banteng = giveItem(h.m, ps, BANTENG, 'hand');
  ps.counters[BANTENG_KEY] = 12;
  const itemView = ps.pieceView(banteng);
  const chess = data.lookup('chess', 'chess_char_1_01_a');
  assert.ok(chess, 'a real chess record');
  const sold = [];
  // 这条分支的入口在 ChessDetail（ItemDetail 是另一条，见下一条测试）
  const blocks = ChessDetail({ chess, piece: itemView, editable: true, onSell: (p) => sold.push(p), bonds: [], loadout: null });
  const actions = block(blocks, 'actions');
  assert.ok(actions, 'cash > 0 的道具在 ChessDetail 上有出售键');
  assert.equal(textOf(byClass(actions, 'dsell')[0]), '+12', '金额是计数器里的 12，不是数据表的 0');
  byClass(actions, 'dpanel__sell')[0].props.onClick();
  assert.deepEqual(sold.map((p) => p.uid), [banteng.uid], '点下去把这张道具交给 onSell（→ g.sell）');
  // 同样的 piece 但没有 cash（官方局）：没有出售键 —— 这正是官方四档今天的样子
  const official = room('NORMAL');
  const op = giveItem(official.h.m, official.ps, BANTENG, 'hand');
  official.ps.counters[BANTENG_KEY] = 12;
  const offView = official.ps.pieceView(op);
  assert.equal(block(ChessDetail({ chess, piece: offView, editable: true, onSell: () => {}, bonds: [], loadout: null }), 'actions'), null);
  // 普通干员照旧：+sellPrice
  const chessPiece = { uid: 7, kind: 'chess', id: chess.chessId, golden: false, items: [] };
  const sellTxt = textOf(byClass(block(ChessDetail({ chess, piece: chessPiece, editable: true, onSell: () => {}, bonds: [], loadout: null }), 'actions'), 'dsell')[0]);
  assert.equal(sellTxt, `+${chess.sellPrice ?? 1}`, '没有 cash 时仍是 sellPrice');
});

test('② ItemDetail 实测: cash > 0 只画「出售」不画「销毁道具」；没有 cash 的道具照旧只有销毁', () => {
  const be = data.lookup('items', BANTENG);
  assert.ok(be, 'the item record');
  const { h, ps } = room('ZHAJING');
  const piece = giveItem(h.m, ps, BANTENG, 'hand');
  ps.counters[BANTENG_KEY] = 9;
  const view = ps.pieceView(piece);
  const sold = [];
  const cashCard = ItemDetail({ item: be, piece: view, editable: true, onDestroy: () => {}, onSell: (p) => sold.push(p) });
  const sellBtn = byClass(cashCard, 'dpanel__sell');
  assert.equal(sellBtn.length, 1, '兑现键在');
  assert.equal(textOf(byClass(sellBtn[0], 'dsell')[0]), '+9');
  assert.ok(!textOf(cashCard).includes('销毁道具'), '兑现唯一的道具不再画销毁键（两颗键做同一件事只会误导）');
  sellBtn[0].props.onClick();
  assert.deepEqual(sold.map((p) => p.uid), [piece.uid]);
  // 没有 cash：与改动前逐字相同
  const plain = ItemDetail({ item: data.lookup('items', PLAIN_ITEM), piece: { uid: 3, kind: 'item', id: PLAIN_ITEM }, editable: true, onDestroy: () => {}, onSell: () => {} });
  assert.equal(byClass(plain, 'dpanel__sell').length, 0, '普通道具没有出售键');
  assert.ok(textOf(plain).includes('销毁道具'), '普通道具仍只有销毁');
  // 手牌里的道具 detail 走 ItemDetail（这才是玩家真正点开的那张卡），piece.cash 一路透传
  const d = resolveDetail({ kind: 'piece', uid: piece.uid }, new Map([[piece.uid, { piece: view, area: 'hand', idx: 0 }]]));
  assert.equal(d.type, 'item');
  assert.equal(d.piece.cash, 9, 'detail.piece 带着 cash');
});

// =====================================================================================================
// ③ 派发：game.js 的 sellPiece 与 facing.js 的菱形
// =====================================================================================================
test('③ 派发源码: sellPiece 对 cash > 0 的 item 走 g.sell，菱形对它给「出售 +N」而不是销毁', () => {
  const at = GAME_JS.indexOf('if (piece.kind === \'item\') {');
  assert.ok(at > 0, 'the item branch of sellPiece is there');
  // the cash branch runs before the destroy confirm (the branch is bounded by the lock check that follows it)
  const branch = GAME_JS.slice(at, GAME_JS.indexOf('if (!itemDestroyable(live.current.placeCtx, piece.uid))', at));
  assert.match(branch, /if \(piece\.cash > 0\) \{/, 'cash 分支是 item 分支的第一件事（先于销毁确认）');
  assert.match(branch, /await actions\.sell\(piece\.uid\)/, '兑现用 g.sell');
  assert.ok(!branch.includes('actions.destroy'), '兑现那一支不得调用 actions.destroy');
  // 菱形：带 cash 的 loose item 给出售 +N、不给销毁；没有 cash 的照旧只有销毁
  assert.match(FACING_JS, /const cash = Number\.isFinite\(p\.cash\) \? Math\.trunc\(p\.cash\) : 0;/);
  assert.match(FACING_JS, /if \(cash > 0\) return \{ retreat: false, sell: cash, destroy: false \};/);
  const ctx = (piece) => ({ pieces: new Map([[piece.uid, { piece, area: 'hand', idx: 0 }]]) });
  const cashPiece = { uid: 41, kind: 'item', id: BANTENG, cash: 12 };
  assert.deepEqual(underframeActions(ctx(cashPiece), 41), { retreat: false, sell: 12, destroy: false });
  const plainPiece = { uid: 42, kind: 'item', id: PLAIN_ITEM };
  assert.deepEqual(underframeActions(ctx(plainPiece), 42), { retreat: false, sell: null, destroy: true }, '普通道具：仍是销毁');
  assert.deepEqual(underframeActions(ctx({ ...cashPiece, cash: 0 }), 41), { retreat: false, sell: null, destroy: true }, 'cash 为 0：照旧销毁');
  // 已配发的带 cash 卡也不能动（服务端 sell 只放行 hand / temp）
  const equipped = { uid: 43, kind: 'item', id: BANTENG, cash: 12 };
  const ectx = { pieces: new Map([[43, { piece: equipped, area: 'hand', idx: 0 }], [44, { piece: { uid: 44, kind: 'chess', id: 'chess_char_1_01_a', items: [equipped] } }]]) };
  assert.equal(itemDestroyable(ectx, 43), false);
  assert.equal(underframeActions(ectx, 43), null, '装上了就没有兑现键（服务端也会拒）');
});

// =====================================================================================================
// i18n：这一片没有新增字面量（出售 / 销毁道具 都是既有 msgid）
// =====================================================================================================
test('i18n: 兑现键复用既有的「出售」，没有新增 msgid', () => {
  const zh = JSON.parse(read('public/i18n/en.json'));
  for (const k of ['出售', '销毁道具']) assert.equal(typeof zh[k], 'string', `${k} 在英文包里已有译文`);
  // 两颗新键的文案都是既有的 t('出售')（第三处是出售精锐的确认框 okText，早就在了）
  assert.equal((DETAIL_JS.match(/\$\{t\('出售'\)\}<span class="dsell num">/g) || []).length, 2, 'ChessDetail 与 ItemDetail 各一颗，都走 t()');
});
