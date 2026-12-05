// test/match/zhajing-zhuiji.test.js — 炸惊模拟 惊变「追忆」(jibian_zhuiji)。
//
// 卡面：「你和你的队伍在第十三回合结束时不进入第十四回合，变为进入第十回合整备阶段，**之后该惊变失效**」。
// 派发点 = Match.startRound 的 `onRoundWouldStart`（可写事件：handler 把 ev.round 从 14 改成 10）。
// 业主 2026-11-03 报的 bug：「炸惊追忆重复触发」—— 卡只改写了回合号，却没有任何地方记录「已经用掉」，
// 于是每打回第 14 回合就又回一次第 10 回合，整局卡在 10→14 的循环里。
// 口径（同日业主两次确认）：「就是按卡数量」—— 一张卡失效一次，四人房四人各一张就依次回退四次，**不**合并成全场
// 一次（合并是错的）。所以这里的多人用例断言 4 张 = 4 次回退，第 5 次到 14 才正常进入。
// 这条用例从真实 Match 走（不是 mock ctx）：第一次到 14 → 10，第二次到 14 必须**不再改写**。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch } from './harness.js';

const CARD = 'jibian_zhuiji';
const KEY = `jibian:${CARD}`;

/** 一名玩家的对局，走到 PREP(r)。 */
function atPrep({ mode = 'solo', difficulty = 'ZHAJING', round = 1 } = {}) {
  const h = makeMatch({ mode, difficulty, seed: 7, fake: true }).start();
  h.toPrep(round);
  return h;
}

/** 给玩家一张惊变卡（形状与 choices.addRef 一致，服务端权威字段直接写）。 */
function giveCard(ps, id = CARD, name = '追忆') {
  const ref = { id: `jibian:${id}#1`, key: `jibian:${id}`, name, desc: '回到第 10 回合', battle: true, params: {} };
  ps.effects.push(ref);
  return ref;
}

describe('炸惊模拟 · 追忆', () => {
  test('进入第 14 回合 → 改写成第 10 回合，且只发生一次（第二次到 14 不再回退）', () => {
    const h = atPrep();
    const ps = h.ps('p_0');
    giveCard(ps);

    // 第 13 回合结束、即将进入第 14 回合
    h.m.startRound(14);
    assert.equal(h.m.round, 10, 'R14 被改写成 R10');
    const toasts = h.allTo('p_0', 'm.toast').filter((m) => String(m.text || '').includes('追忆'));
    assert.equal(toasts.length, 1, '玩家收到一条「追忆：回到第 10 回合」');

    // 打回 10 → 11 → 12 → 13，再一次进 14：卡已失效，不许再改写（业主报的「重复触发」）
    h.m.startRound(14);
    assert.equal(h.m.round, 14, '第二次到达 R14 不再改写');
    const again = h.allTo('p_0', 'm.toast').filter((m) => String(m.text || '').includes('追忆'));
    assert.equal(again.length, 1, '不再重复播报');

    // 卡留在惊变列表里（一次性但**不销毁**），只是失效
    assert.ok(ps.effects.some((e) => e && e.key === KEY), '卡仍在 effects 里');
    assert.equal(ps.counters[`jibian:consumed:${CARD}`], 1, '消耗记录落在玩家级 counters 上');
    h.dispose?.();
  });

  test('没有这张卡：startRound(14) 逐字节不变（不改写、不播报）', () => {
    const h = atPrep();
    h.m.startRound(14);
    assert.equal(h.m.round, 14, '没卡 ⇒ 照常进第 14 回合');
    assert.equal(h.allTo('p_0', 'm.toast').filter((m) => String(m.text || '').includes('追忆')).length, 0);
    h.dispose?.();
  });

  test('别的回合一律不动', () => {
    const h = atPrep();
    const ps = h.ps('p_0');
    giveCard(ps);
    for (const r of [1, 10, 13, 15]) {
      h.m.startRound(r);
      assert.equal(h.m.round, r, `round ${r} 不该被改`);
    }
    assert.equal(ps.counters[`jibian:consumed:${CARD}`], undefined, '没触发 ⇒ 不写消耗记录');
    h.dispose?.();
  });

  test('端到端：第 13 回合的下一回合回到第 10 回合；第二圈真的能进第 14 回合', () => {
    const h = atPrep({ round: 1 });
    const ps = h.ps('p_0');
    giveCard(ps);
    h.toPrep(13);
    assert.equal(h.m.round, 13);
    // 第 13 回合结束 → 不是 14，而是回到 10 的整备阶段（走的是真实 settle → startRound 链）
    assert.ok(h.drive(() => h.m.phase === 'PREP' && h.m.round === 10), '第 13 回合之后回到第 10 回合');
    // 第二圈：10→11→12→13 之后**真的**进入第 14 回合（修复前这里会永远回到 10）
    assert.ok(h.drive(() => h.m.phase === 'PREP' && h.m.round === 14), '卡已失效 ⇒ 第二圈正常进入 14');
    h.dispose?.();
  });

  test('多人：按卡数量触发 —— 四个人各持一张「追忆」，就依次回退四次', () => {
    const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING', humans: 4, seed: 7, fake: true }).start();
    h.toPrep(1);
    const ids = ['p_0', 'p_1', 'p_2', 'p_3'];
    for (const id of ids) giveCard(h.ps(id));

    // 业主口径（2026-11-03「就是按卡数量」）：一张卡失效一次，多张就多回退几次
    for (let lap = 1; lap <= ids.length; lap++) {
      h.m.startRound(14);
      assert.equal(h.m.round, 10, `第 ${lap} 张「追忆」把队伍送回第 10 回合`);
    }
    // 四张都用完：第 5 次到 14 不再回退
    h.m.startRound(14);
    assert.equal(h.m.round, 14, '四张都失效后正常进入第 14 回合');

    const toasts = ids.flatMap((id) => h.allTo(id, 'm.toast')).filter((m) => String(m.text || '').includes('追忆'));
    assert.equal(toasts.length, 4, '每张卡各播报一次');
    assert.deepEqual(ids.map((id) => h.ps(id).counters[`jibian:consumed:${CARD}`]), [1, 1, 1, 1], '四个人各自记了一次账');
    h.dispose?.();
  });

  /** 8 / 12 人房（多队）：`maxSeats` 走 Match 的 multiTeam 分支（lobby 的 4 人闸只拦真实房间，不拦这里）。 */
function atMultiPrep(n) {
  const h = makeMatch({ mode: 'coop', difficulty: 'ZHAJING', humans: n, maxSeats: n, seed: 7, fake: true }).start();
  h.toPrep(1);
  return h;
}

// 业主 2026-11-03「8人 12人房同理」：多人（含多队）房一样是**按卡数量**，有多少张「追忆」就回退几次，
// 不按队伍数 / 人数合并，也不因为跨队就失效。
for (const n of [8, 12]) {
  test(`${n} 人房：每人一张 ⇒ 依次回退 ${n} 次，全部用完后正常进 14`, () => {
    const h = atMultiPrep(n);
    const pids = [...h.m.players.keys()];
    assert.equal(pids.length, n);
    for (const pid of pids) giveCard(h.ps(pid));

    for (let lap = 1; lap <= n; lap++) {
      h.m.startRound(14);
      assert.equal(h.m.round, 10, `第 ${lap}/${n} 张「追忆」把队伍送回第 10 回合`);
    }
    h.m.startRound(14);
    assert.equal(h.m.round, 14, `${n} 张都失效后正常进入第 14 回合`);

    const toasts = pids.flatMap((pid) => h.allTo(pid, 'm.toast')).filter((m) => String(m.text || '').includes('追忆'));
    assert.equal(toasts.length, n, '每张卡各播报一次');
    assert.deepEqual(pids.map((pid) => h.ps(pid).counters[`jibian:consumed:${CARD}`]), new Array(n).fill(1), `${n} 个人各记一次账`);
    h.dispose?.();
  });
}

test('12 人房：只有 2 张（还分属不同队）⇒ 只回退 2 次，与人数 / 队伍数无关', () => {
  const h = atMultiPrep(12);
  const pids = [...h.m.players.keys()];
  giveCard(h.ps(pids[3]));    // 队 0
  giveCard(h.ps(pids[9]));    // 队 2

  h.m.startRound(14);
  assert.equal(h.m.round, 10, '第一张（队 0）回退');
  h.m.startRound(14);
  assert.equal(h.m.round, 10, '第二张（队 2）回退 —— 跨队不影响');
  h.m.startRound(14);
  assert.equal(h.m.round, 14, '两张都用完 ⇒ 正常进入第 14 回合（第 3 次不再回退）');

  const counters = pids.map((pid) => h.ps(pid).counters[`jibian:consumed:${CARD}`] ?? 0);
  assert.equal(counters.filter((v) => v === 1).length, 2, '只有持卡的那两个人记账');
  h.dispose?.();
});

test('用过的卡不会再被抽到（已消耗的 id 进草稿排除集合）', () => {
    const h = atPrep();
    const ps = h.ps('p_0');
    giveCard(ps);
    h.m.startRound(14);
    assert.ok(typeof h.m._jibianOwned === 'function', '有草稿排除集合');
    assert.equal(h.m._jibianOwned(ps).has(CARD), true, '已拥有 / 已消耗 ⇒ 不再发这张卡');
    h.dispose?.();
  });
});
