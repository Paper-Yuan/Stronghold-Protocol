import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dockActions, canDuelSummon } from '../../public/js/ui/duelx/actions.js';
import { PHASE } from '../../shared/constants.js';

const GAME_JS = fileURLToPath(new URL('../../public/js/screens/game.js', import.meta.url));
const DETAIL_JS = fileURLToPath(new URL('../../public/js/ui/detailPanel.js', import.meta.url));

const ctx = (over = {}) => ({ editable: true, funds: 9, phase: PHASE.PREP, equipTargets: 0, canSummon: true, ...over });
const ids = (sel, over) => dockActions(sel, ctx(over)).map((item) => item.id);

test('主动退场仅在整备阶段有额度的场上干员菜单提供', () => {
  const ready = { canRetire: true };
  assert.deepEqual(ids({ kind: 'board' }, ready), ['retire']);
  assert.deepEqual(ids({ kind: 'board' }, { ...ready, effectUsable: true }), ['effect', 'retire']);
  for (const sel of [{ kind: 'hand' }, { kind: 'board', token: true }, { kind: 'zone' }]) {
    assert.ok(!ids(sel, ready).includes('retire'));
  }
  for (const off of [{ canRetire: false }, { editable: false }, { picking: true }, { phase: PHASE.COMBAT }]) {
    assert.deepEqual(ids({ kind: 'board' }, { ...ready, ...off }), []);
  }
});

test('DUEL 指令只来自选中卡，不提供购买、出售、销毁、自由送墓', () => {
  for (const sel of [null, { kind: 'deck' }, { kind: 'hand', token: true }, { kind: 'board', token: true }]) {
    assert.deepEqual(ids(sel, { effectUsable: true }), []);
  }
  for (const kind of ['hand', 'board', 'zone']) {
    for (const sel of [{ kind }, { kind, item: true }, { kind, spell: true }]) {
      const ready = { effectUsable: true, equipTargets: 1 };
      assert.ok(ids(sel, ready).every((id) => ['effect', 'deploy', 'equip'].includes(id)));
      for (const off of [{ editable: false }, { phase: PHASE.COMBAT }, { picking: true }]) {
        assert.deepEqual(ids(sel, { ...ready, ...off }), []);
      }
    }
  }
  const src = readFileSync(GAME_JS, 'utf8');
  assert.doesNotMatch(src.slice(src.indexOf('const dockAction ='), src.indexOf('const detailTarget =')), /sellOwnPiece|actions\.destroy/);
  assert.ok(src.includes("(!duelRoom || selEntry.piece.kind === 'token')"));
});

test('手牌按类型和额度选择指令（MDPro3 式：主命令在前，效果在后），场上与区域只有效果', () => {
  const hand = { kind: 'hand' };
  const ready = { effectUsable: true };
  assert.deepEqual(ids(hand), ['deploy']);
  assert.deepEqual(ids(hand, ready), ['deploy', 'effect']);
  assert.deepEqual(ids(hand, { handFull: true }), ['deploy']);
  assert.deepEqual(ids({ ...hand, cost: 10 }), []);
  assert.deepEqual(ids(hand, { ...ready, canSummon: false }), ['effect']);
  assert.deepEqual(ids({ ...hand, item: true }), []);
  assert.deepEqual(ids({ ...hand, item: true }, { equipTargets: 1 }), ['equip']);
  for (const card of [{ ...hand, spell: true }, { kind: 'board' }, { kind: 'zone' }]) {
    assert.deepEqual(ids(card), []);
    assert.deepEqual(ids(card, ready), ['effect']);
  }
  // 标签：干员＝打出，陷阱＝盖放，魔法＝发动，装备＝装备，其余效果＝发动效果
  const labels = (sel, over) => dockActions(sel, ctx(over)).map((item) => item.label);
  assert.deepEqual(labels(hand), ['打出']);
  assert.deepEqual(labels({ ...hand, free: true }), ['特殊召唤']);
  assert.deepEqual(labels(hand, ready), ['打出', '发动效果']);
  assert.deepEqual(labels({ ...hand, spell: true }, ready), ['发动']);
  assert.deepEqual(labels({ ...hand, spell: true, trap: true }, ready), ['盖放']);
  assert.deepEqual(labels({ ...hand, item: true }, { equipTargets: 1 }), ['装备']);
});

test('通常召唤已用完、限定追加通召和免通召特召遵循不同条件', () => {
  const card = { kind: 'chess', tier: 3 };
  const rec = { bonds: ['yanShip'] };
  const duel = { summon: { used: 1, limit: 1 } };
  assert.equal(canDuelSummon(card, rec, duel), false);
  duel.summon.limit = 2;
  duel.extraNormalPermit = { remaining: 1, maxTier: 3, allowedFields: ['yanShip'] };
  assert.ok(canDuelSummon(card, rec, duel));
  assert.equal(canDuelSummon(card, { bonds: [] }, duel), false);
  assert.equal(canDuelSummon({ ...card, tier: 4 }, rec, duel), false);
  duel.summon.used = 2;
  const special = { ...card, duelFreeDeploy: true };
  assert.ok(canDuelSummon(special, rec, duel));
  duel.duelLocks = [{ fields: ['kjeragShip'] }];
  assert.equal(canDuelSummon(special, rec, duel), false);
});

test('键盘 X 不得自行判可售：两处调用点（渲染 / 键盘）读同一份 { noSell } 判据', () => {
  const src = readFileSync(GAME_JS, 'utf8');
  // 两处**决定画不画 / 成不成交**的调用点：渲染的 ufActionsShown 与键盘 X 的 available。其余调用（撤退自检）不判出售。
  const renderCall = /const ufActionsShown = sel \? underframeActions\(placeCtx, sel\.uid, \{ noSell: duelRoom \}\) : null;/;
  const keyboardCall = /const available = underframeActions\(L\.placeCtx, uid, \{ noSell: L\.duelRoom \}\);/;
  assert.match(src, renderCall, '渲染路径必须传 noSell: duelRoom');
  assert.match(src, keyboardCall, '键盘路径必须传 noSell: L.duelRoom（否则按 X 绕开坞直接成交）');
  // 出售的派发点只有一个（sellOwnPiece），且键盘那一支的守卫读的就是上面这份 available
  assert.match(src, /else if \(act === 'sell' && available\?\.sell != null\) await sellOwnPiece\(uid\);/,
    '键盘的成交条件读 available.sell —— 与渲染同一份判据');
  // 官方房零影响：noSell 只来自 duelRoom / L.duelRoom，没有第二个判据（硬编码 true / 取反 / 直接调 isDuelRoom 都不许）。
  // S4 缝 3：判据是**整表达式**——把合法的两处抹掉后，源码里不许再剩任何 `noSell:`。旧写法只取一个 token，
  // `{ noSell: L.duelRoom && false }` 会被读成 `L.duelRoom` 而在这条断言上通过（语义反了却绿）。
  const leftover = src.replace(/noSell\s*:\s*(?:duelRoom|L\.duelRoom)\s*(?=[,}])/g, '__NO_SELL_OK__');
  const noSellColon = /noSell\s*:/;
  assert.ok(!noSellColon.test(leftover),
    `noSell 的值只能是 duelRoom / L.duelRoom 这一个标识符，实见 ${JSON.stringify([...leftover.matchAll(/noSell\s*:\s*([^\n]*)/g)].map((m) => m[1].replace(/\s+/g, ' ').trim().slice(0, 60)))}`);
});

test('详情面板不画第二枚出售：noSell 传进 ChessDetail，且 onSell 漏传时不再抛 TypeError', () => {
  const src = readFileSync(DETAIL_JS, 'utf8');
  // 判据在 ChessDetail 的 blocks.actions 上（渲染层），不是靠 onClick 里早退
  // 2026-12-18：炸惊的两张可兑现道具（cash > 0）也是 item，所以判据变成 `piece.kind !== 'item' || cash > 0`；
  // 决斗房仍然不画（noSell 在前，且决斗的卡没有 cash 这个键）。
  assert.match(src, /blocks\.actions = piece && editable && !noSell && \(piece\.kind !== 'item' \|\| cash > 0\)/, '决斗房不渲染 .dpanel__sell');
  // game.js 必须把 noSell 传进 DetailPanel，否则上面那个分支永远拿不到 true
  const game = readFileSync(GAME_JS, 'utf8');
  assert.match(game, /unequipAllowed=\$\{unequipAllow\} noSell=\$\{duelRoom\}/, 'DetailPanel 收到 noSell=${duelRoom}');
  // 既有的 TypeError 缺陷：onSell 为空时点出售会崩 —— 现在直接早退（该按钮在决斗房本来就不画）
  assert.match(src, /if \(noSell \|\| typeof onSell !== 'function'\) return;/, 'onSell 缺失时 sellIt 早退而不是抛错');
});

test('决斗房 R = 洗切（派给坞的 actions.refresh），F / D 仍是禁键轻提示', () => {
  const src = readFileSync(GAME_JS, 'utf8');
  // M5#10：R 在决斗房就是「洗切」—— 直接派给 actions.refresh（服务端按 quota 再校验），不再整支短路
  const refreshAt = src.indexOf("if (L.duelRoom && act === 'refresh') { actions.refresh(); return; }");
  assert.ok(refreshAt > 0, 'R 的洗切派发存在，且只由 L.duelRoom 门控');
  const dispatchAt = src.indexOf('const reason = shopBlockReason(act, { priv: L.priv, editable: L.editable });');
  assert.ok(dispatchAt > refreshAt, '洗切在商店派发之前（决斗房没有商店，shopBlockReason 会误判）');
  // F / D 仍是禁键：不扣钱 = 不调 actions.freeze / actions.levelUp
  const shortAt = src.indexOf("if (L.duelRoom && (act === 'freeze' || act === 'levelUp')) {");
  assert.ok(shortAt > 0, 'F / D 的短路存在');
  const branch = src.slice(shortAt, shortAt + 420);
  for (const gone of ['actions.refresh', 'actions.freeze', 'actions.levelUp']) {
    assert.ok(!branch.includes(gone), `F/D 短路支不得调用 ${gone}`);
  }
  assert.match(branch, /return;/, '短路支直接 return（不落到下面的派发）');
  assert.match(branch, /L\.duelRoom &&/, '门控是 L.duelRoom（= isDuelRoom），官方房不进这一支');
});
