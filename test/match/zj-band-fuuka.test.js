// 炸惊模拟 · 策略「山岸风花」(`band_zj_fuuka`【神通法】) 的整条链 —— `test/match/zj-band-fuuka.test.js`.
//
// 业主报「山岸风花【神通法】整条零效果」。根因（代码级，只有一处）：`server/sim/content/bands/battle.js` 的 `BY_KEY`
// 表里**没有** `zj_fuuka_sees_deploy` —— 数据里这条策略唯一的 buff 挂在战斗侧（`bbStr.key`），而 `install(battle)`
// 按 `bbKey` 查 `BY_KEY`，查不到就 `continue`，于是整条策略一个 handler 都没装上：
//   · `hasBattlePart('band_zj_fuuka') === false`（`BATTLE_BUFF_KEYS` 里没有这个键）；
//   · 局内【S.E.E.S】干员部署时，层数一点不加。
// 另一处「同款 bug」的 **不是** 这条：`bandMetaHandler('band_zj_fuuka')` 在原包里同样返回 null（`modref/v2.1/
// server/sim/content/bands/meta.js` 的 `K` 表也没有它）—— 神通法没有任何整备期效果，整备侧本来就不该注册。
// 本文件按链钉住：
//   ① 接线：数据里这条策略的每个 buff 键都有战斗侧 handler，`hasBattlePart` 为真；
//   ② 效果真的发生：同一场战斗，选它 ⇒ 【S.E.E.S】层数 +`mult × 调度中心等级`，不选 ⇒ 一点不加；
//   ③ 数值全来自 data/bands.json（`bb.mult` / `data/bonds.json` 的 `base_atk` 等），换数据断言跟着走；
//   ④ 非炸惊房间一条不装：`bandAllowed` 把 `zjOnly` 策略挡在官方模式外，`g.band` 直接拒绝。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, chessRec } from '../helpers/battleHarness.js';
import { makeMatch, zhajingData, give, legalTileFor } from './harness.js';
import { withZjView } from '../../server/sim/content/support/index.js';
const DATA = zhajingData();
import { BATTLE_BUFF_KEYS, hasBattlePart, install } from '../../server/sim/content/bands/battle.js';
import { bandMetaHandler } from '../../server/sim/content/bands/meta.js';

const BAND = 'band_zj_fuuka';
const BUFF_KEY = 'zj_fuuka_sees_deploy';
const SEES = 'seesShip';
/** 黑码（data/bands.json）：`bb.mult` = 2 —— 「2 倍调度中心等级」。不写死，从这里读。 */
const MULT = DATA.bands[BAND].buffs.find((b) => b.key === BUFF_KEY).bb.mult;

/** 一名【S.E.E.S】干员 / 一名别盟约干员的合成记录（只关心 `bonds`，不动任何数值）。 */
const SEES_CHESS = 'test_sees_a';
const PLAIN_CHESS = 'test_plain_a';
const DEFS = {
  chess: {
    [SEES_CHESS]: chessRec({ id: SEES_CHESS, profession: 'MEDIC', bonds: [SEES], stats: { atk: 0 } }),
    [PLAIN_CHESS]: chessRec({ id: PLAIN_CHESS, profession: 'WARRIOR', bonds: ['yanShip'], stats: { atk: 0 } }),
  },
};

/**
 * 一场合成战斗：`units` 里每个 `[chessId, row, col]` 是玩家 p1 的一名干员（战斗开始即部署）。
 * `band` = 选中的策略（null = 没选）；`shopLevel` = 调度中心等级（生产里由 support/meta.js 的
 * `global:contentb_info` 写进 `input.contentInfo.shopLevel`，这里照同一形状给）。
 */
function field({ band = BAND, shopLevel = 3, bonds = { [SEES]: { count: 2, active: true, tier: 1, layers: 0 } }, units = [[SEES_CHESS, 10, 5]] } = {}) {
  const h = makeBattle({
    modeId: 'mode_single_zhajing',
    defs: DEFS,
    players: [{
      playerId: 'p1', seat: 0, side: 'L', colOffset: 0,
      units: units.map(([chessId, row, col], i) => ({ uid: i + 1, kind: 'chess', chessId, row, col })),
      bonds,
      bandId: band,
      contentInfo: { shopLevel },
      playerEffects: [],
    }],
    enemies: [],
    timeLimit: 5,
    seed: 7,
  });
  return h;
}

const layersOf = (h) => {
  const st = h.b.getPlayer('p1').bonds[SEES];
  return st && typeof st.layers === 'number' ? st.layers : 0;
};

// ---------------------------------------------------------------------------------------------------------------
// ① 接线：这条策略的每个 buff 键都有战斗侧 handler

test('山岸风花 root cause: the band has a battle handler, so its one buff key is installed at all', () => {
  const rec = DATA.bands[BAND];
  assert.ok(rec, 'data/bands.json 有 band_zj_fuuka');
  assert.equal(rec.zjOnly, true, '炸惊专属策略');
  assert.equal(rec.effectName, '神通法');
  // 每个 buff 键都要有归属，否则「一个都不认识」⇒ install 里一个 handler 都不装 ⇒ 整条策略空转（本 issue 的根因）
  for (const b of rec.buffs) {
    assert.ok(BATTLE_BUFF_KEYS.includes(b.key), `buff 键 ${b.key} 有战斗侧 handler`);
    assert.equal(b.bbStr && b.bbStr.key, b.key, `${b.key}: bbStr.key 就是 install 的查表键`);
  }
  assert.equal(BATTLE_BUFF_KEYS.includes(BUFF_KEY), true, 'BATTLE_BUFF_KEYS 含 zj_fuuka_sees_deploy');
  assert.equal(withZjView({ data: DATA }, () => hasBattlePart(BAND)), true, 'hasBattlePart(band_zj_fuuka) 为真');
  assert.deepEqual(Object.keys(rec.params), ['mult'], '参数只有 mult（没有第二个黑码）');
  assert.equal(MULT, 2, 'data/bands.json: bb.mult = 2（「2 倍调度中心等级」）');
  // 整备侧：神通法没有整备期效果，原包（modref/v2.1 meta.js 的 K 表）同样没有它 —— 这里**必须**仍是 null，
  // 补一个空 handler 只会让「有没有整备期效果」这条判断失真，效果一点不会多。
  assert.equal(bandMetaHandler(BAND, DATA.bands[BAND]), null, 'bandMetaHandler(band_zj_fuuka) 为 null（没有整备期效果，原包同）');
});

// ---------------------------------------------------------------------------------------------------------------
// ② 效果真的发生：选它 ⇒ 每次【S.E.E.S】干员部署 +mult×调度中心等级；不选 ⇒ 一点不加

test('神通法: a 【S.E.E.S】 operator deployed in battle gains mult × 调度中心等级 layers — with the band selected, and only then', () => {
  for (const shopLevel of [1, 3, 5]) {
    const on = field({ shopLevel });
    on.run(0.1);
    assert.equal(layersOf(on), MULT * shopLevel, `调度中心 ${shopLevel} 级: ${MULT}×${shopLevel} 层`);
    const off = field({ shopLevel, band: null });
    off.run(0.1);
    assert.equal(layersOf(off), 0, `不选策略: 一层都不加（调度中心 ${shopLevel} 级）`);
  }
});

test('神通法: only 【S.E.E.S】 operators count — another bond\'s operator adds nothing', () => {
  const both = field({ shopLevel: 3, units: [[SEES_CHESS, 10, 5], [PLAIN_CHESS, 10, 6]] });
  both.run(0.1);
  assert.equal(layersOf(both), MULT * 3, '炎国干员部署不加【S.E.E.S】层数');
  const plainOnly = field({ shopLevel: 3, units: [[PLAIN_CHESS, 10, 6]] });
  plainOnly.run(0.1);
  assert.equal(layersOf(plainOnly), 0, '场上没有【S.E.E.S】干员 ⇒ 一层都不加');
});

test('神通法: each deployment pays again (two operators ⇒ twice), and an INACTIVE 【S.E.E.S】 pays nothing', () => {
  const two = field({ shopLevel: 2, units: [[SEES_CHESS, 10, 5], [SEES_CHESS, 11, 6]] });
  two.run(0.1);
  assert.equal(layersOf(two), 2 * MULT * 2, '两名干员各自部署一次 ⇒ 两次');
  // 「获得【S.E.E.S】层数」按文案要求盟约已激活（gainLayers 的 requireActive；原包同）
  const inactive = field({ shopLevel: 3, bonds: { [SEES]: { count: 2, active: false, tier: 0, layers: 0 } } });
  inactive.run(0.1);
  assert.equal(layersOf(inactive), 0, '未激活 ⇒ 不加层');
});

test('神通法: install(battle) is what does it — a battle built without the band installs no handler', () => {
  // 同一份输入、同一次 install：有策略 / 没策略，唯一差别就是这条 handler
  const withBand = field({ shopLevel: 4 });
  const without = field({ shopLevel: 4, band: null });
  assert.deepEqual(withBand.b.players[0].input.bandId, BAND);
  assert.equal(without.b.players[0].input.bandId, null);
  withBand.run(0.1);
  without.run(0.1);
  assert.equal(layersOf(withBand) - layersOf(without), MULT * 4, `差值就是这一条 handler 的效果（${MULT}×4）`);
  // install 是幂等的入口（registerMeta 只装整备侧；战斗侧靠它）
  assert.equal(typeof install, 'function');
});

// ---------------------------------------------------------------------------------------------------------------
// ③ 生产路径：真炸惊局里选完策略，真战斗（`_normalBattle`）里真的加层

/** 一场停在 PREP R1 的真炸惊局，并在策略抓取阶段选中山岸风花。 */
function zjMatchWithBand(band = BAND, seed = 7) {
  const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', humans: 1, bots: 0, seed });
  h.start();
  const ok = h.drive(() => h.m.phase === 'PREP' && h.m.round === 1, { ready: false, band });
  assert.ok(ok, `没有走到 PREP（停在 ${h.m.phase} R${h.m.round}）`);
  assert.equal(h.m.modeId, 'mode_single_zhajing');
  const ps = h.ps('p_0');
  assert.equal(ps.bandId, band, '策略已在抓取阶段选中');
  return { h, m: h.m, ps };
}

/** 摆 n 名【S.E.E.S】干员上场（炸惊包里的四人），返回摆上的 id。 */
function fieldSees(m, ps, n) {
  const ids = ['chess_zj_60_2_a', 'chess_zj_60_3_a', 'chess_zj_60_4_a', 'chess_zj_60_5_a'].slice(0, n);
  for (const id of ids) {
    const tile = legalTileFor(m, ps, id);
    assert.ok(tile, `${id} 有合法格子`);
    give(m, ps, id, 'board', tile);
  }
  ps.recompute();
  return ids;
}

test('炸惊局内：选完「山岸风花」后，真战斗里【S.E.E.S】干员部署真的加层（对照：不选策略的同一场）', () => {
  const { m, ps } = zjMatchWithBand();
  fieldSees(m, ps, DATA.bonds[SEES].activeCount || 2);
  const lv = ps.shop.level;
  assert.ok(lv >= 1, `调度中心等级 ${lv}`);
  // 对照先跑（同一 seed、同一棋盘）：把策略摘掉再建一次战斗
  const run = (bandId) => {
    const saved = ps.bandId;
    ps.bandId = bandId;
    const b = m._normalBattle(ps);
    ps.bandId = saved;
    for (let i = 0; i < 3; i++) b.step();
    const st = b.getPlayer(ps.playerId).bonds[SEES] || {};
    return { layers: st.layers || 0, active: !!st.active };
  };
  const off = run(null);
  const on = run(BAND);
  assert.equal(on.active, true, '【S.E.E.S】在局内是激活的（否则按文案不加层，这条断言就失去意义）');
  const deploys = on.layers - off.layers;
  assert.ok(deploys > 0, `选完策略后层数真的动了（+${deploys}）`);
  assert.equal(deploys % (MULT * lv), 0, `差额是 ${MULT}×${lv} 的整数倍（每名部署的干员各一份）`);
});

// ---------------------------------------------------------------------------------------------------------------
// ④ 非炸惊房间一条不装

test('非炸惊房间：bandAllowed 拦掉 zjOnly 策略，g.band 也直接拒绝', () => {
  // 官方单人局：策略列表里根本没有它
  const h = makeMatch({ mode: 'solo', difficulty: 'NORMAL', humans: 1, bots: 0, seed: 7, fake: true });
  h.start();
  const m = h.m;
  assert.equal(m.gd.zhajing, false, '官方局不是炸惊');
  assert.equal(m.gd.bandAllowed(BAND), false, 'bandAllowed(band_zj_fuuka) 为假');
  assert.equal(m.gd.bandIds().includes(BAND), false, '策略列表里没有它');
  // 即便硬发一条 g.band 也是拒绝（不是静默生效）
  const r = m.handle('p_0', { t: 'g.band', bandId: BAND });
  assert.notEqual(r.ok, true, `g.band 被拒绝（${JSON.stringify(r)}）`);
  // 炸惊局里则相反：能选、能进列表
  const zj = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', humans: 1, bots: 0, seed: 7, fake: true });
  zj.start();
  assert.equal(zj.m.gd.zhajing, true);
  assert.equal(zj.m.gd.bandAllowed(BAND), true, '炸惊局里允许');
  assert.ok(zj.m.gd.bandIds().includes(BAND), '炸惊局的策略列表里有它');
});
