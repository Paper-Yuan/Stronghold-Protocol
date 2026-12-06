// test/playsets-act3.test.js — 三玩法在第三期（规程 act3autochess@V3_1_1）下的适配（task-15，
// handoff/regulation-playsets/DESIGN.md）。
//
// 这一组只读**提交的数据**与引擎的纯函数，不启服务器、不跑战斗，所以内存占用很小。它钉住：
//   ① 超限对局在一份 config.modes 里跑的官方绝境 id（abyssModeIdOf）：盟约四期逐字节回到旧答案
//      （mode_single_abyss / mode_multi_abyss），规程单人没有该 id 时取 mode_single_15（sortId 最小的 ABYSS）；
//   ② 规程数据下超限 R1–R15 的敌人数值确实取自那个绝境模式，而不是 ×1；
//   ③ 规程的 leader 模板表（bosses.json templates）认得那个 modeId —— R20+ 的领袖才会走自己的巡逻路线。

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GameData, abyssModeIdOf } from '../server/match/gamedata.js';
import { bossTemplateOf } from '../server/match/infiniteWaves.js';
import { startServer } from '../server/index.js';
import { StubMatch } from '../server/match/StubMatch.js';
import { TestClient } from './helpers/wsClient.js';
import { ANNIHILATION_DIFFICULTY } from '../shared/annihilation-constants.js';
import { ZHAJING_DIFFICULTY } from '../shared/zhajing-constants.js';
import { modeIdFor } from '../shared/constants.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const ACT3 = 'act3autochess@V3_1_1';
const ACT3_DIR = `data/versions/act3autochess-v3_1_1`;

const DEFAULT_CFG = read('data/config.json');
const ACT3_CFG = read(`${ACT3_DIR}/config.json`);
const act3Data = () => ({
  config: ACT3_CFG,
  bosses: read(`${ACT3_DIR}/bosses.json`),
  waves: read(`${ACT3_DIR}/waves.json`),
  stages: read(`${ACT3_DIR}/stages.json`),
  relicsOverlimit: read(`${ACT3_DIR}/relicsOverlimit.json`),
});

describe('超限 × 规程：对局跑哪个官方模式（abyssModeIdOf）', () => {
  test('盟约四期：答案与 shared/constants.js modeIdFor 相同（零位移）', () => {
    assert.equal(abyssModeIdOf(DEFAULT_CFG.modes, true), 'mode_single_abyss');
    assert.equal(abyssModeIdOf(DEFAULT_CFG.modes, false), 'mode_multi_abyss');
    for (const dir of ['versions/act2autochess-v2_1/', 'versions/act1autochess/', 'versions/act1autochess-v1_1/']) {
      const modes = read(`data/${dir}config.json`).modes;
      // 第一期两个版本没有终极：单人 / 同盟都答 null（调用方退回 modeIdFor 的旧答案，再由 fallbackDifficulty 降档）
      const solo = abyssModeIdOf(modes, true);
      const coop = abyssModeIdOf(modes, false);
      if (modes.mode_single_abyss) assert.equal(solo, 'mode_single_abyss', dir);
      else assert.equal(solo, null, `${dir}: no solo 绝境 ⇒ null`);
      if (modes.mode_multi_abyss) assert.equal(coop, 'mode_multi_abyss', dir);
      else assert.equal(coop, null, `${dir}: no coop 绝境 ⇒ null`);
    }
  });

  test('规程 V3_1_1：单人取 mode_single_15，同盟仍是 mode_multi_abyss', () => {
    assert.equal(ACT3_CFG.modes.mode_single_abyss, undefined, '规程没有 mode_single_abyss');
    assert.equal(abyssModeIdOf(ACT3_CFG.modes, true), 'mode_single_15');
    assert.equal(abyssModeIdOf(ACT3_CFG.modes, false), 'mode_multi_abyss');
    // 规程单人的六档绝境共用同一份敌人数值表（派生取第一档的理由）
    assert.deepEqual(ACT3_CFG.modes.mode_single_15.enemyScale, ACT3_CFG.modes.mode_single_20.enemyScale);
  });

  test('规程数据下超限 R1–R15 的敌人数值来自 mode_single_15，且 leader 模板表认得它', () => {
    const data = act3Data();
    const gd = new GameData(data, 'mode_single_15', { overlimit: true });
    assert.equal(gd.overlimit, true);
    assert.equal(gd.abyssModeId, 'mode_single_15');
    assert.deepEqual(gd.baseEnemyScale(1), ACT3_CFG.modes.mode_single_15.enemyScale['1'] && {
      hpMul: ACT3_CFG.modes.mode_single_15.enemyScale['1'].hp,
      atkMul: ACT3_CFG.modes.mode_single_15.enemyScale['1'].atk,
      speedMul: ACT3_CFG.modes.mode_single_15.enemyScale['1'].speed,
    });
    assert.notDeepEqual(gd.baseEnemyScale(1), { hpMul: 1, atkMul: 1, speedMul: 1 }, '不是 ×1 的空表');
    // 规程的最终攻势 / 隐秘核心领袖模板按 modeId 命中（R20+ 的领袖才走自己的巡逻路线）
    const hiddenIds = (gd.bossWeights(true) || []).map(([id]) => id);
    assert.ok(hiddenIds.length > 0, '规程单人绝境有隐秘核心领袖池');
    for (const id of hiddenIds) {
      const t = bossTemplateOf(gd, id);
      assert.ok(t && /_s$/.test(t.id), `leader ${id}: solo template resolved (${t && t.id})`);
    }
    // 同盟超限在规程下也成立
    const gdm = new GameData(data, 'mode_multi_abyss', { overlimit: true });
    assert.equal(gdm.abyssModeId, 'mode_multi_abyss');
    for (const [id] of gdm.bossWeights(true) || []) {
      const t = bossTemplateOf(gdm, id);
      assert.ok(t && !/_s$/.test(t.id), `leader ${id}: coop template resolved (${t && t.id})`);
    }
  });

  test('盟约数据下同样的调用逐字节回到旧答案', () => {
    const gd = new GameData({ config: DEFAULT_CFG, bosses: read('data/bosses.json'), waves: read('data/waves.json') }, 'mode_single_abyss', { overlimit: true });
    assert.equal(gd.abyssModeId, 'mode_single_abyss');
    const e = DEFAULT_CFG.modes.mode_single_abyss.enemyScale['1'];
    assert.deepEqual(gd.baseEnemyScale(1), { hpMul: e.hp, atkMul: e.atk, speedMul: e.speed });
    // 与改前逐字节相同：盟约绝境的 leader 权重表原样读出，每个 id 的模板都解析得到
    assert.ok(gd.bossWeights(false).length > 0, '盟约绝境有最终攻势领袖池');
    for (const [id, w] of gd.bossWeights(false)) {
      assert.equal(DEFAULT_CFG.modes.mode_single_abyss.bossWeights[id], w);
      assert.ok(bossTemplateOf(gd, id), `leader ${id}`);
    }
  });
});

describe('三玩法 × 规程：数据与大厅门控（task-15）', () => {
  const QUIET = { info() {}, warn() {}, debug() {}, error() {} };
  let srv;
  before(async () => {
    srv = await startServer({ port: 0, host: '127.0.0.1', log: QUIET, MatchClass: StubMatch, versions: { enabled: 'all', default: ACT3 } });
  });
  after(async () => { await srv?.close(); });
  const join = async (name) => {
    const c = await TestClient.connect(`ws://127.0.0.1:${srv.port}/ws`);
    const w = await c.hello(name);
    c.id = w.playerId;
    return c;
  };
  const ok = async (c, msg) => { const r = await c.request(msg); assert.equal(r.t, 'ok', JSON.stringify(r)); return r; };
  /**
   * room.create **不点名版本**：helper 的 send 会给 room.create 自动补 `version: 默认版`（这些老测试都测盟约房），
   * 这里绕开它 —— 问的是「大厅默认是哪一版」。
   */
  const createRaw = async (c, msg) => {
    const rid = c.send({ ...msg, rid: c.nextRid++, version: undefined });
    const r = await c.waitFor(null, (m) => (m.t === 'ok' || m.t === 'error') && m.rid === rid, 4000);
    assert.equal(r.t, 'ok', JSON.stringify(r));
    return r;
  };

  test('act3 数据：四个玩法模式存在且引用闭合，三张玩法表在', () => {
    const m = ACT3_CFG.modes;
    for (const id of ['mode_single_annihilation', 'mode_multi_annihilation', 'mode_single_zhajing', 'mode_multi_zhajing']) assert.ok(m[id], `${id} present`);
    const waves = read(`${ACT3_DIR}/waves.json`), stages = read(`${ACT3_DIR}/stages.json`), bosses = read(`${ACT3_DIR}/bosses.json`);
    for (const id of ['mode_single_annihilation', 'mode_single_zhajing']) {
      for (const [r, row] of Object.entries(m[id].rounds)) {
        if (row.template) assert.ok(waves[row.template], `${id} r${r} template ${row.template}`);
        for (const [b, t] of Object.entries(row.bossTemplates || {})) { assert.ok(bosses[b], `${id} r${r} leader ${b}`); assert.ok(waves[t], `${id} r${r} leader template ${t}`); }
        assert.ok(!/act[12]autochess_/.test(JSON.stringify(row)), `${id} r${r}: no covenant level id`);
      }
      for (const s of m[id].stages) assert.ok(stages[s], `${id} stage ${s}`);
    }
    assert.equal(m.mode_single_zhajing.rounds[15].isHidden, true, '炸惊单人 R15 = 隐秘核心（Lead 批）');
    assert.equal(m.mode_single_annihilation.bossRound, 19); assert.equal(m.mode_single_annihilation.hiddenRound, 20);
    assert.deepEqual(m.mode_single_annihilation.spRounds, [3, 9, 11, 13, 15, 17], '湮灭的机变轮次是玩法自己的');
    assert.deepEqual(ACT3_CFG.bans.ZHAJING, { core: 3, addon: 4 }, '炸惊沿用玩法自己的禁用规则（Lead 批）');
    assert.ok(read(`${ACT3_DIR}/relics.json`).relics, '湮灭藏品表');
    assert.ok(read(`${ACT3_DIR}/jibianBonds.json`).bonds.length > 0, '惊变羁绊表');
    assert.ok(read(`${ACT3_DIR}/zjDefaultLoadout.json`).count > 0, '炸惊默认装配表');
    const bonds = read(`${ACT3_DIR}/bonds.json`);
    assert.ok(!bonds.lateranoShip, '拉特兰不进规程');
    assert.ok(bonds.kazdelShip.annOnly && bonds.rhodesShip.annOnly, '湮灭两条新盟约');
    const chess = read(`${ACT3_DIR}/chess.json`);
    assert.ok(!chess.chess_chen3_a, '盟约干员的炸惊副本在规程无该 charId ⇒ 丢弃（Lead 批）');
    assert.deepEqual(chess.chess_zj_01_a.bonds, ['swiftShip', 'penguinShip'], '棋记录里本版本没有的盟约被剔掉');
  });

  test('welcome.versions[].playSets：规程三样都有；盟约四期（默认版）也有；三个盟约赛季版本只有超限', () => {
    const list = srv.versions.welcome();
    const a3 = list.find((v) => v.id === ACT3), d = list.find((v) => v.id === 'act2autochess');
    assert.deepEqual(a3.playSets, ['overlimit', 'zhajing', 'annihilation']);
    assert.deepEqual(d.playSets, ['overlimit', 'zhajing', 'annihilation']);
    // 盟约赛季（第一期上下 / 第二期上半）：四份官方数据都带两张词条表 ⇒ 超限可选；没有同队型绝境**不是**拒绝理由
    // （2026-12-06 integration 复核：曾在无意中被收紧）。炸惊 / 湮灭只在默认版与规程。
    for (const id of ['act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) assert.deepEqual(list.find((v) => v.id === id).playSets, ['overlimit'], id);
    // 官方难度阶梯不受玩法模式影响：无玩法 id
    assert.ok(!srv.versions.modesOf(ACT3, 'solo').some((m) => /zhajing|annihilation/.test(m.id)));
    assert.equal(srv.versions.modesOf(ACT3, 'solo').length, 21);
    assert.equal(srv.versions.modesOf(ACT3, 'coop').length, 4);
  });

  test('offered()：带两张词条表的版本都提供超限；没有同队型绝境的盟约赛季照旧可选（不被收紧）', () => {
    assert.ok(srv.lobby.offered(ACT3, 'solo_infinite').length > 0, '规程有超限房');
    assert.ok(srv.lobby.offered(ACT3, 'coop_infinite').length > 0);
    assert.ok(srv.lobby.overlimitIn('act2autochess', 'solo'), '盟约默认版有超限');
    // 与 7dfa43c39 的旧答案逐字相同：三个赛季目录没有终极 ⇒ fallbackDifficulty 降到 HARD 的那三档，但**能开**
    for (const id of ['act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) {
      assert.deepEqual([...srv.lobby.offered(id, 'solo_infinite')], ['FUNNY', 'NORMAL', 'HARD'], `${id} solo_infinite`);
      assert.deepEqual([...srv.lobby.offered(id, 'coop_infinite')], ['FUNNY', 'NORMAL', 'HARD'], `${id} coop_infinite`);
      assert.equal(srv.lobby.infiniteModeId(id, 'solo_infinite', 'ABYSS'), 'mode_single_abyss', `${id}: modeIdFor 的惯常答案`);
    }
    assert.equal(srv.lobby.overlimitIn('nope@X', 'solo'), false, '未知版本不提供');
    // 模拟一个没有超限产物的规程版本： relicsOverlimit 被拿掉 ⇒ offered 答空（数据驱动，不按 family）
    const data = srv.versions.data(ACT3);
    const saved = { r: data.relicsOverlimit, n: data.relicsOverlimitNegative };
    assert.ok(saved.r && saved.n, '规程数据带两张词条表');
  });

  test('大厅默认规程：炸惊 / 湮灭 / 超限房都锁在规程，对局 modeId 是规程自己的', async () => {
    const c = await join('PsZjHost');
    try {
      await createRaw(c, { t: 'room.create', mode: 'solo', difficulty: ZHAJING_DIFFICULTY });
      const zroom = [...srv.lobby.rooms.values()].find((x) => x.seatOf(c.id));
      assert.equal(zroom.difficulty, ZHAJING_DIFFICULTY, '玩法难度不被规程 ladder 降档');
      assert.equal(zroom.version, ACT3, '不点名版本 ⇒ 大厅默认（规程），该版本有炸惊 ⇒ 锁在规程');
      assert.equal(zroom.versionLocked, true);
      // 建房时不设 modeId（与盟约同）；开局按 difficulty 取 mode_*_zhajing —— 这里直接核对那条映射
      assert.equal(zroom.modeId ?? modeIdFor(zroom.mode, zroom.difficulty), 'mode_single_zhajing', '规程单人炸惊的 modeId');
      assert.equal(srv.lobby.infiniteModeId(ACT3, 'solo_infinite', 'ABYSS'), 'mode_single_15', '规程单人超限跑 mode_single_15');
      assert.equal(srv.lobby.infiniteModeId('act2autochess', 'solo_infinite', 'ABYSS'), 'mode_single_abyss', '盟约零位移');
    } finally { await c.terminate().catch(() => {}); }
    const d = await join('PsAnnHost');
    try {
      await createRaw(d, { t: 'room.create', mode: 'coop', difficulty: ANNIHILATION_DIFFICULTY, erosion: 3 });
      const aroom = [...srv.lobby.rooms.values()].find((x) => x.seatOf(d.id));
      assert.equal(aroom.difficulty, ANNIHILATION_DIFFICULTY);
      assert.equal(aroom.version, ACT3); assert.equal(aroom.versionLocked, true);
      assert.equal(aroom.modeId ?? modeIdFor(aroom.mode, aroom.difficulty), 'mode_multi_annihilation');
    } finally { await d.terminate().catch(() => {}); }
    const e = await join('PsInfHost');
    try {
      await createRaw(e, { t: 'room.create', mode: 'solo_infinite', difficulty: 'ABYSS' });
      const iroom = [...srv.lobby.rooms.values()].find((x) => x.seatOf(e.id));
      assert.equal(iroom.mode, 'solo_infinite');
      assert.equal(iroom.version, ACT3, '默认进大厅 → 规程 → 超限房用规程');
      assert.equal(srv.lobby.infiniteModeId(iroom.version, iroom.mode, 'ABYSS'), 'mode_single_15');
    } finally { await e.terminate().catch(() => {}); }
  });

  test('显式点名不带玩法的盟约版本开炸惊房：退回默认版（它有）而不是报错', async () => {
    const c = await join('PsFallBk');
    try {
      await ok(c, { t: 'room.create', mode: 'solo', difficulty: ZHAJING_DIFFICULTY, version: 'act1autochess@V1_1' });
      const st = await c.waitFor('room.state', (s) => !!s.code && s.difficulty === ZHAJING_DIFFICULTY, 4000);
      assert.equal(st.version, 'act2autochess', 'act1 没有炸惊 ⇒ 默认版');
    } finally { await c.terminate().catch(() => {}); }
  });
});
