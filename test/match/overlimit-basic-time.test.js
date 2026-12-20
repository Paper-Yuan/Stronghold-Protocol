import { composeRoomData } from '../../server/modes/index.js';
// test/match/overlimit-basic-time.test.js — 「超限模式的基本时间 +15 秒」（业主 2026-11-02）。
//
// 「基本时间」= 一回合的**作战基本时限**（= 玩家顶栏那枚七段倒计时 / 战斗硬时限；数据源
// `config.modes[m].rounds[r].combatTimeLimit`，引擎侧见 `gamedata.combatTimeLimit` = `combatTimeLimitReal × combatTimeScale`）。
//
// 断言三件事：
//   ① 超限模拟（solo_infinite / coop_infinite）：每一回合的 wave.timeLimit = 原值 + 15 真实秒（× combatTimeScale = +30 游戏秒），
//      所以倒计时初始值比改动前多 15 秒（R1：45 → 60）；
//   ② 普通 / 湮灭 / 炸惊 / 同盟：wave.timeLimit 与 `gd.combatTimeLimit(r)` **逐字节相等**（不改任何其它模式的时间）；
//   ③ 「+15」是**显式一处**：常量在 shared/infiniteMode.js，叠加点只有 server/match/match/phases.js 的 startRound。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeMatch, DATA } from './harness.js';
import { GameData } from '../../server/match/gamedata.js';
import { OVERLIMIT_TIME_BONUS_MS, OVERLIMIT_TIME_BONUS_SEC } from '../../shared/infiniteMode.js';

const SCRIPT = () => ({ duration: 2, leaks: {}, bossDps: 1e9 });
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

/** 走到 R{r} 的 COMBAT，返回这个回合的时限与倒计时初始值（秒）。 */
function combatClock(label, make, r) {
  const h = make();
  const m = h.m;
  h.toPrep(r);
  h.drive(() => m.phase === 'COMBAT' && m.round === r, { maxSteps: 4e6 });
  assert.equal(m.phase, 'COMBAT', `${label} R${r}: 没进到 COMBAT（phase ${m.phase}）`);
  const out = {
    waveTimeLimit: m.wave ? m.wave.timeLimit : null,
    countdown: Math.round((m.deadline - h.sched.now()) / 1000),
    gameSpeed: m.gameSpeed,
  };
  m.dispose();
  return out;
}

const infiniteMatch = (mode = 'solo_infinite', humans = 1) => () => makeMatch({
  mode, difficulty: 'ABYSS', humans, seed: 11, fake: true, instant: false, script: SCRIPT,
}).start();

// ─────────────────────────────────────────────────────────────────────────────
// ① 超限：R1–R15 来自数据，R16+ 来自无尽合成时限，两条路都 +15 真实秒
// ─────────────────────────────────────────────────────────────────────────────
test('① 超限·单人 R1–R15：作战时限 = data 原值 + 15 真实秒（倒计时 45 → 60 / 55 → 70）', () => {
  const gd = new GameData(DATA, 'mode_single_abyss', { overlimit: true });
  const scale = gd.combatTimeScale;
  assert.equal(scale, 2, '战斗时限是游戏秒 = 真实秒 × 2');
  // 改动前的显示秒数（= data combatTimeLimitReal，docs/BALANCE.md §2.1）
  const EXPECTED = { 1: [45, 60], 2: [45, 60], 5: [55, 70], 11: [115, 130] };
  for (const [rStr, [before, after]] of Object.entries(EXPECTED)) {
    const r = Number(rStr);
    const got = combatClock('超限·单人', infiniteMatch(), r);
    assert.equal(gd.combatTimeLimitReal(r), before, `R${r}: 改前的基础时间应当是 ${before} 秒`);
    assert.equal(got.waveTimeLimit, gd.combatTimeLimit(r) + OVERLIMIT_TIME_BONUS_SEC * scale, `R${r}: wave.timeLimit 少了 +15 s`);
    assert.equal(got.waveTimeLimit, before * scale + OVERLIMIT_TIME_BONUS_SEC * scale, `R${r}: 90+30 game s`);
    assert.equal(got.countdown, after, `R${r}: 倒计时初始值应当是 ${after} 秒（改前 ${before}）`);
    assert.equal(got.countdown - before, 15, `R${r}: 差值必须正好 15 秒`);
  }
});

test('① 超限·单人 R16+（无尽合成时限）：同样 +15 真实秒（改前 99 game s → 改后 129）', () => {
  for (const r of [16, 17]) {
    const got = combatClock('超限·单人 R16+', infiniteMatch(), r);
    // buildInfiniteNormalWave 的时限 = 最后一只的出场时间 + 60 游戏秒（server/match/infiniteWaves.js 的 `march`）
    const raw = got.waveTimeLimit - OVERLIMIT_TIME_BONUS_SEC * got.gameSpeed;
    assert.equal(got.waveTimeLimit - raw, 30, `R${r}: 合成时限 +30 游戏秒`);
    // 倒计时（真实秒）= 游戏秒 / gameSpeed；改前 = raw / 2
    assert.equal(got.countdown, Math.round(got.waveTimeLimit / got.gameSpeed), `R${r}: 倒计时 = 时限 / 倍速`);
    assert.equal(got.countdown - Math.round(raw / 2), 15, `R${r}: 差值必须正好 15 秒`);
  }
});

test('① 超限·同盟（coop_infinite）：与单人同一套加时（R1 45 → 60、R5 55 → 70）', () => {
  for (const [r, before, after] of [[1, 45, 60], [5, 55, 70]]) {
    const got = combatClock('超限·同盟', infiniteMatch('coop_infinite', 2), r);
    assert.equal(got.countdown, after, `coop R${r}: 倒计时 ${after} 秒（改前 ${before}）`);
    assert.equal(got.countdown - before, 15);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ② 其它模式逐字节不变
// ─────────────────────────────────────────────────────────────────────────────
test('② 普通单人 / 普通同盟 / 湮灭 / 炸惊：wave.timeLimit 与 gd.combatTimeLimit(r) 严格相等（不加 15 s）', () => {
  const cases = [
    ['普通·单人·绝境', { mode: 'solo', difficulty: 'ABYSS', humans: 1 }, 'mode_single_abyss'],
    ['普通·同盟·绝境', { mode: 'coop', difficulty: 'ABYSS', humans: 2 }, 'mode_multi_abyss'],
    ['湮灭·单人', { mode: 'solo', difficulty: 'ANNIHILATION', humans: 1 }, 'mode_single_annihilation'],
    ['炸惊·单人', { mode: 'solo', difficulty: 'ZHAJING', humans: 1 }, 'mode_single_zhajing'],
  ];
  for (const [label, opts, modeId] of cases) {
    const gd = new GameData(composeRoomData(opts, DATA), modeId);
    for (const r of [1, 2]) {
      const got = combatClock(label, () => makeMatch({ ...opts, seed: 11, fake: true, instant: false, script: SCRIPT }).start(), r);
      assert.equal(got.waveTimeLimit, gd.combatTimeLimit(r), `${label} R${r}: wave.timeLimit 必须与改动前逐字节相同`);
      assert.equal(got.countdown, gd.combatTimeLimitReal(r), `${label} R${r}: 倒计时必须还是 data 的原值`);
    }
  }
});

test('② Boss 轮（R14 最终攻势 / 超限 R20）：bossLevelTime 与 wave 都不变', () => {
  const gdInf = new GameData(DATA, 'mode_single_abyss', { overlimit: true });
  assert.equal(gdInf.bossLevelTime(14), 120, 'R14 的 120 s 倒计时不变');
  assert.equal(gdInf.bossLevelTime(20), 120, '超限 R20 的合成时钟不变（本次不动 Boss 轮）');
  assert.equal(gdInf.bossLevelTime(25), 130);
  // Boss 轮没有 this.wave（战斗时限 Infinity），叠加点自动跳过
  const h = infiniteMatch('solo_infinite', 1)();
  h.toPrep(14);
  assert.equal(h.m.wave, null, 'Boss 轮没有普通波次');
  assert.equal(h.m.bossWaves.length > 0, true);
  h.m.dispose();
});

// ─────────────────────────────────────────────────────────────────────────────
// ③ 显式一处：常量 + 唯一叠加点
// ─────────────────────────────────────────────────────────────────────────────
test('③ 常量是 15000 ms / 15 s，且全仓只有一处叠加（server/match/match/phases.js）', () => {
  assert.equal(OVERLIMIT_TIME_BONUS_MS, 15000);
  assert.equal(OVERLIMIT_TIME_BONUS_SEC, 15);
  const phases = read('server/match/match/phases.js');
  assert.match(phases, /OVERLIMIT_TIME_BONUS_SEC \* this\.gd\.combatTimeScale/, '叠加点用 combatTimeScale 换算游戏秒');
  assert.match(phases, /if \(this\.isInfinite && this\.wave && Number\.isFinite\(this\.wave\.timeLimit\)/, '门是 isInfinite（超限两个房间模式）');
  // 唯一性：除 phases.js 与常量定义处之外，server/ 里没有任何地方读这个常量
  for (const p of ['server/match/gamedata.js', 'server/match/infiniteWaves.js', 'server/match/match/combat.js',
    'server/match/match/bossRounds.js', 'server/match/match/unitePhase.js', 'server/match/waves.js']) {
    assert.ok(!read(p).includes('OVERLIMIT_TIME_BONUS'), `${p} 不该再有自己的 +15 叠加`);
  }
  assert.match(read('shared/infiniteMode.js'), /export const OVERLIMIT_TIME_BONUS_MS = 15000;/);
});

test('③ 客户端倒计时的量表分母（phaseTotalSeconds）只对超限局 +15，其它模式读原值', async () => {
  const { phaseTotalSeconds } = await import('../../public/js/ui/gameLogic/phases.js');
  // 客户端拿到的是 data/config.json 本身（server 的 getData() 产物不带 modes 表）
  const CONFIG = JSON.parse(readFileSync(new URL('../../data/config.json', import.meta.url), 'utf8'));
  const base = { phase: 'COMBAT', round: 1, modeId: 'mode_single_abyss' };
  assert.equal(phaseTotalSeconds({ ...base, isInfinite: false }, CONFIG), 45, '普通局：量表分母仍是 data 的 45');
  assert.equal(phaseTotalSeconds({ ...base, isInfinite: true }, CONFIG), 60, '超限局：量表分母跟着 45 → 60');
  const normalMode = { phase: 'COMBAT', round: 1, modeId: 'mode_single_normal' };
  assert.equal(phaseTotalSeconds(normalMode, CONFIG), 45, '普通模式的模式表不变');
  assert.equal(phaseTotalSeconds({ ...normalMode, isInfinite: true }, CONFIG), 60);
});
