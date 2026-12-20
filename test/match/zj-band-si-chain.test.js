// 炸惊模拟 · 策略「祀」(`band_zj_si`【长兄如父】) 的整条链 —— `test/match/zj-band-si-chain.test.js`.
//
// 业主报「炸惊『祀』盟约不生效」。「祀」不是盟约，是炸惊(`zjOnly`)的**策略**：它靠一条 grant 把「只能由策略授予」的
// 精锐重岳(`chess_zj_chyue_b`，data/chess.json `grantOnly: true`) 发到手，再用累计花费换一名精锐《岁》。
//
// 根因（代码级）：`server/sim/content/bands/meta.js` 的 `K` 表对 `band_zj_si` 的三个 buff 键
// (`zj_si_grant_chyue` / `zj_si_skill_layers` / `zj_si_spend_sui`) 一个 handler 都没有；
// `bandMetaHandler`(meta.js `bandMetaHandler`) 对不认识的键 `continue`，一个都不认识就 `return null`，
// `registerMeta` 于是从不 `registry.band('band_zj_si', …)` —— 整条策略局内空转。本文件按链钉住：
//   ① 注册：`bandMetaHandler` 非空、对局 registry 里有 `band:band_zj_si`，且它的每个 buff 键都有归属
//      （meta 侧 handler，或经「棋子自带卫戍」落地的战斗键）；
//   ② R1 整备期发一名精锐重岳，一局只发一次；
//   ③ 真花掉 50 资金（走 `g.buy` / `g.refresh` 的真实 onSpend 通路）→ 一名 4 阶以上的精锐《岁》，一局一次；
//   ④ 战斗侧「其发动技能时使已激活的【炎】、【迅捷】层数+1」由重岳自己的卫戍
//      (`garrison_zj_chyue_yan` / `_swift`，`act1autochess_gar_event_useskill`) 落地：每次开技能 **各 +1**，
//      不需要也不应该再加一条 band-side handler（那会变成 +2）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch, zhajingData, legalTileFor } from './harness.js';
import { withZjView } from '../../server/sim/content/support/index.js';
const DATA = zhajingData();
import { makeBattle, enemyRec } from '../helpers/battleHarness.js';
import { bandMetaHandler } from '../../server/sim/content/bands/meta.js';
import { BATTLE_BUFF_KEYS, hasBattlePart } from '../../server/sim/content/bands/battle.js';

const BAND = 'band_zj_si';
/** 精锐重岳：`grantOnly: true`（不进卡池 / 商店 / 名册）—— 只能被策略发放。 */
const CHYUE_ELITE = 'chess_zj_chyue_b';
/** meta 侧认领这两个键（第三个键是棋子自带的卫戍，见 ④）。 */
const META_KEYS = ['zj_si_grant_chyue', 'zj_si_spend_sui'];

/** 单人炸惊局，停在 BAND_DRAFT。 */
function draft() {
  const h = makeMatch({ mode: 'solo', difficulty: 'ZHAJING', humans: 1, bots: 0, seed: 7, fake: true }).start();
  assert.ok(h.drive(() => h.m.phase === 'BAND_DRAFT'), `BAND_DRAFT reached (phase ${h.m.phase})`);
  return h;
}

const handIds = (ps) => ps.hand.filter((p) => p && p.kind === 'chess').map((p) => p.id);
/** 手上 + 溢出暂存 + 场上：`acquireChess` 在手牌满时把新棋子放进 temp（官方溢出区），发放本身仍是成功的。 */
const heldIds = (ps) => [
  ...ps.hand.filter((p) => p && p.kind === 'chess').map((p) => p.id),
  ...ps.temp.filter((p) => p && p.kind === 'chess').map((p) => p.id),
  ...[...ps.board.values()].filter((p) => p.kind === 'chess').map((p) => p.id),
];
const isGoldenSui = (m, id) => {
  if (/^chess_zj_chyue_/.test(id)) return false; // 重岳自己也是精锐《岁》，不算「花够钱发的那名」
  const c = m.gd.chess(id);
  return !!c && c.isGolden === true && Array.isArray(c.bonds) && c.bonds.includes('suiShip');
};

test('祀 root cause: the band has a meta handler, so registerMeta registers it at all', () => {
  const rec = DATA.bands[BAND];
  assert.ok(rec, 'data/bands.json 有 band_zj_si');
  assert.equal(rec.zjOnly, true, '炸惊专属策略');
  // 每个 buff 键都要有归属，否则「一个都不认识」⇒ bandMetaHandler 返回 null ⇒ 整条策略空转（本 issue 的根因）
  for (const b of rec.buffs) {
    if (b.key === 'zj_si_skill_layers') {
      // 这一条不靠 handler：重岳自己的卫戍随棋子到场（见最后一条用例）。它若也挂 meta handler 就是双算。
      assert.ok(!META_KEYS.includes(b.key), 'zj_si_skill_layers 不该有 meta handler（重岳自带卫戍）');
      continue;
    }
    const owned = META_KEYS.includes(b.key) || BATTLE_BUFF_KEYS.includes(b.key);
    assert.ok(owned, `buff 键 ${b.key} 有 handler（meta 或战斗侧）`);
  }
  const h = bandMetaHandler(BAND, DATA.bands[BAND]);
  assert.ok(h, 'bandMetaHandler(band_zj_si) 非空');
  assert.equal(typeof h.onPrepStart, 'function', 'R1 发重岳挂在整备期开始');
  assert.equal(typeof h.onSpend, 'function', '累计花费挂在 onSpend');
  // 对局里真的注册上了（registerMeta 的产物）
  const m = draft().m;
  const reg = m.registry.get(`band:${BAND}`);
  assert.ok(reg, 'registry 里有 band:band_zj_si —— 没有它，选完策略什么都不发生');
  assert.equal(typeof reg.onPrepStart, 'function');
  assert.equal(typeof reg.onSpend, 'function');
  // 第三个键：战斗侧没有 band handler，靠棋子自带的卫戍（④）
  assert.equal(withZjView({ data: DATA }, () => hasBattlePart(BAND)), false, 'band 自身没有战斗侧 handler');
  const chyue = DATA.chess[CHYUE_ELITE];
  assert.deepEqual(chyue.garrisonIds, ['garrison_zj_chyue_yan', 'garrison_zj_chyue_swift']);
});

test('祀【长兄如父】: R1 prep grants ONE elite 重岳 — and only once', () => {
  const h = draft();
  const m = h.m;
  assert.deepEqual(m.handle('p_0', { t: 'g.band', bandId: BAND }), { ok: true });
  h.toPrep(1);
  const ps = h.ps('p_0');
  assert.deepEqual(handIds(ps).filter((id) => id === CHYUE_ELITE), [CHYUE_ELITE], 'hand holds one elite 重岳');
  // 它是能真上场的干员（不是只躺在手里的死记录）
  assert.ok(legalTileFor(m, ps, CHYUE_ELITE), '重岳 has a legal tile');
  // 再一次 onPrepStart（R1 内重放）不会又发一名
  m.dispatch(ps, 'onPrepStart', { round: 1 });
  assert.equal(handIds(ps).filter((id) => id === CHYUE_ELITE).length, 1, 'still exactly one');
  h.invariants();
});

test('祀【长兄如父】: really spending 50 funds (g.buy / g.refresh) grants one elite 《岁》 of tier ≥ 4', () => {
  const h = draft();
  const m = h.m;
  assert.deepEqual(m.handle('p_0', { t: 'g.band', bandId: BAND }), { ok: true });
  h.toPrep(1);
  const ps = h.ps('p_0');
  ps.funds = 300; // 本用例只关心「花出去 50」这条通路，资金来源不参与断言
  for (let guard = 0; guard < 400 && !heldIds(ps).some((id) => isGoldenSui(m, id)); guard++) {
    const slot = ps.shop.slots.findIndex((s) => s && !s.sold && (s.basePrice ?? s.price ?? 0) <= ps.funds);
    const free = ps.hand.findIndex((x) => !x);
    if (slot >= 0 && free >= 0) { assert.deepEqual(m.handle('p_0', { t: 'g.buy', slot }), { ok: true }); continue; }
    if (ps.funds >= m.gd.refreshPrice) { m.handle('p_0', { t: 'g.refresh' }); continue; }
    ps.funds += 100;
  }
  const got = heldIds(ps).filter((id) => isGoldenSui(m, id));
  assert.equal(got.length, 1, `exactly one elite 《岁》 (held ${heldIds(ps).join(',')})`);
  const rec = m.gd.chess(got[0]);
  assert.ok(rec.tier >= 4, `tier ${rec.tier} ≥ 4`);
  assert.equal(rec.isGolden, true, '精锐');
  // 一局一次：再花一大笔也不发第二名
  m.dispatch(ps, 'onSpend', { amount: 500, reason: 'test', total: 550 });
  assert.equal(heldIds(ps).filter((id) => isGoldenSui(m, id)).length, 1, 'pays out once per match');
  assert.ok((ps.counters['band:zj_si:spent'] || 0) >= 50, `the buys really reached onSpend (counter ${ps.counters['band:zj_si:spent']})`);
  assert.ok(ps.stats.buys + ps.stats.refreshes > 0, 'bought / refreshed through the real intents');
  h.invariants();
});

test('祀【长兄如父】: 重岳 skill start gives an ACTIVE 【炎】 and 【迅捷】 exactly +1 each (his own 卫戍)', () => {
  for (const cid of [CHYUE_ELITE, 'chess_zj_chyue_a']) {
    const bag = () => enemyRec({ key: 'zj_bag', hp: 1e6, def: 0, res: 0, atk: 0, speed: 0.001 });
    const h = makeBattle({
      modeId: 'mode_single_zhajing',
      bandId: BAND, // 策略在场上：band 自身没有战斗侧 handler，靠 garrison（+1，而不是 +2）
      units: [{ chessId: cid, row: 10, col: 5 }],
      defs: { enemies: { zj_bag: bag() } },
      enemies: [{ key: 'zj_bag', time: 0, pos: [10, 7] }],
      bonds: { yanShip: { count: 2, active: true, tier: 1, layers: 0 }, swiftShip: { count: 2, active: true, tier: 1, layers: 0 } },
      seed: 7,
    });
    h.run(0.1);
    const u = h.unit(cid);
    assert.ok(u, `${cid} fielded`);
    assert.ok(u.skill, `${cid} has a skill`);
    const p = h.b.getPlayer('p1');
    const lay = (k) => p.bonds[k].layers || 0;
    const [y0, s0] = [lay('yanShip'), lay('swiftShip')];
    assert.ok(u.skill.activate('test', { free: true }), `${cid}: skill cast`);
    h.run(0.1);
    assert.deepEqual([lay('yanShip') - y0, lay('swiftShip') - s0], [1, 1], `${cid}: 炎 / 迅捷 each +1`);
  }
});
