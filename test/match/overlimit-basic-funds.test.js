// test/match/overlimit-basic-funds.test.js — 「超限模式每回合基础资金 +2」（业主 2026-11-02）。
//
// 「基础资金」= 一回合的**回合收入**那一笔（`gamedata.income(r)` = 模式经济表的 `income[r]`，官方 = min(3 + r, 12)），
// 不是利息 / 悬赏 / 出售所得（那些走 pendingFunds / 其它 reason）。断言四件事：
//   ① 超限模拟（solo_infinite / coop_infinite）：每一回合派发 onIncome 时的 ev.income = 原值 + 2；
//   ② 普通 / 湮灭 / 炸惊：ev.income 与 `gd.income(r)` **逐字节相等**（不改任何其它模式的收入）；
//   ③ +2 是**显式一处**：常量在 shared/infiniteMode.js，叠加点只有 server/match/player/round.js 的 startRound，
//      审计（server/match/audit.js）读同一个常量做期望值；
//   ④ 加成的钱真的到账：R1 整备期 funds = gd.income(1) + 2（没有悬赏 / 利息时）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeMatch } from './harness.js';
import { attachAudit } from '../../server/match/audit.js';
import { OVERLIMIT_FUNDS_BONUS } from '../../shared/infiniteMode.js';

const SCRIPT = () => ({ duration: 2, leaks: {}, bossDps: 1e9 });
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

/**
 * 跑一局，记下每次 onIncome 派发时的 { round, income, pending, funds }。
 * 在 `m.dispatch` 这一层取，拿到的是**钩子改写之前**的基础收入 —— 正是本需求的叠加点。
 */
function incomeRuns(opts, rounds) {
  const h = makeMatch({ seed: 11, fake: true, script: SCRIPT, ...opts });
  const seen = [];
  const orig = h.m.dispatch.bind(h.m);
  h.m.dispatch = (ps, hook, ev, o) => {
    if (hook === 'onIncome') seen.push({ round: h.m.round, income: ev.income, interest: ev.interest ?? 0, pending: ev.pending, funds: ps.funds });
    return orig(ps, hook, ev, o);
  };
  const prepFunds = {};
  h.start();
  for (let r = 1; r <= rounds; r++) {
    h.toPrep(r);
    prepFunds[r] = h.ps('p_0').funds;
  }
  return { h, seen, gd: h.m.gd, prepFunds };
}

// ─────────────────────────────────────────────────────────────────────────────
// ① 超限：每一回合的基础资金 = data 原值 + 2（单人 / 同盟都一样）
// ─────────────────────────────────────────────────────────────────────────────
test('① 超限·单人 R1–R3：onIncome 的 ev.income = gd.income(r) + 2，且 R1 的钱真的到账', () => {
  const { h, seen, gd, prepFunds } = incomeRuns({ mode: 'solo_infinite', difficulty: 'ABYSS', humans: 1 }, 3);
  assert.equal(seen.length, 3, '三回合各一次 onIncome');
  for (const [i, ev] of seen.entries()) {
    const r = i + 1;
    assert.equal(ev.round, r);
    assert.equal(ev.income, gd.income(r) + OVERLIMIT_FUNDS_BONUS, `R${r}: 基础资金应当是 ${gd.income(r)} + 2`);
    assert.equal(ev.income - gd.income(r), 2, `R${r}: 差值必须正好 2`);
  }
  // R1 / R2 没有悬赏 / 利息 / 词条结算（完美作战不掉钱），整备期的 funds 就是基础收入
  assert.equal(OVERLIMIT_FUNDS_BONUS, 2);
  assert.equal(gd.income(1), 4, '官方 R1 基础资金 4');
  assert.equal(prepFunds[1], 4 + 2, `R1 整备期 funds 应当是 6（实际 ${prepFunds[1]}）`);
  assert.equal(prepFunds[2], gd.income(2) + 2, `R2 整备期 funds 应当是 ${gd.income(2) + 2}（实际 ${prepFunds[2]}）`);
  h.m.dispose();
});

test('① 超限·同盟（coop_infinite）：两名玩家都拿 +2，一次不落', () => {
  const { h, seen } = incomeRuns({ mode: 'coop_infinite', difficulty: 'ABYSS', humans: 2 }, 2);
  const rounds = [...new Set(seen.map((e) => e.round))].sort((a, b) => a - b);
  assert.deepEqual(rounds, [1, 2]);
  for (const r of rounds) {
    const ofRound = seen.filter((e) => e.round === r);
    assert.equal(ofRound.length, 2, `R${r}: 两名玩家各一次`);
    for (const ev of ofRound) assert.equal(ev.income, h.m.gd.income(r) + 2);
  }
  h.m.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// ② 其它模式逐字节不变
// ─────────────────────────────────────────────────────────────────────────────
test('② 普通单人 / 普通同盟 / 湮灭 / 炸惊：ev.income 扣除利息后与 gd.income(r) 严格相等（不加 2）', () => {
  const cases = [
    ['普通·单人·绝境', { mode: 'solo', difficulty: 'ABYSS', humans: 1 }, 1],
    ['普通·同盟·绝境', { mode: 'coop', difficulty: 'ABYSS', humans: 2 }, 2],
    ['湮灭·单人', { mode: 'solo', difficulty: 'ANNIHILATION', humans: 1 }, 1],
    ['炸惊·单人', { mode: 'solo', difficulty: 'ZHAJING', humans: 1 }, 1],
  ];
  for (const [label, opts, humans] of cases) {
    const { h, seen, gd } = incomeRuns(opts, 2);
    // 每回合每名玩家各派发一次
    assert.equal(seen.length, 2 * humans, `${label}: 两回合 × ${humans} 名玩家各一次 onIncome`);
    for (const ev of seen) assert.equal(ev.income - ev.interest, gd.income(ev.round), `${label} R${ev.round}: 收入必须还是 data 原值`);
    h.m.dispose();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ③ 显式一处：常量 + 唯一叠加点（审计读同一个常量）
// ─────────────────────────────────────────────────────────────────────────────
test('③ 常量是 2，叠加点只有 player/round.js 一处', () => {
  assert.equal(OVERLIMIT_FUNDS_BONUS, 2);
  assert.match(read('shared/infiniteMode.js'), /export const OVERLIMIT_FUNDS_BONUS = 2;/, '常量在 shared/infiniteMode.js');
  const round = read('server/match/player/round.js');
  assert.match(round, /OVERLIMIT_FUNDS_BONUS/, 'startRound 叠加这个常量');
  assert.match(round, /this\.m && this\.m\.isInfinite/, '门是 Match.isInfinite（超限两个房间模式）');
  assert.match(round, /income: this\.gd\.income\(r\) \+ overlimitFunds/, '加成在派发 onIncome 之前就进了 ev.income');
  // 唯一性：除常量定义处、叠加点与审计（只读期望值）之外，server/ 里没有第二处叠加
  for (const p of ['server/match/gamedata.js', 'server/match/match/phases.js', 'server/match/match/settle.js',
    'server/match/match/combat.js', 'server/match/player/economy.js', 'server/match/Match.js']) {
    assert.ok(!read(p).includes('OVERLIMIT_FUNDS_BONUS'), `${p} 不该再有自己的 +2 叠加`);
  }
  assert.match(read('server/match/audit.js'), /OVERLIMIT_FUNDS_BONUS/, '审计读同一个常量做期望值');
});

test('③ 审计（attachAudit）在超限局跑起来不报收入违规', () => {
  const h = makeMatch({ mode: 'solo_infinite', difficulty: 'ABYSS', humans: 1, seed: 11, fake: true, script: SCRIPT });
  const audit = attachAudit(h.m);
  h.start();
  h.toPrep(3);
  assert.deepEqual(audit.violations.filter((v) => /income|round start/.test(v)), [], '收入 / 回合开始的审计必须干净');
  h.m.dispose();
});
