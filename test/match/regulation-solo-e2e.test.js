// test/match/regulation-solo-e2e.test.js — 发版前的服务端 e2e 证据：规程（act3autochess@V3_1_1）单人一局，从建房
// （INFO_CHECK）走到结算（victory），中间必须真正经过 CUSTOM_CHECK（选择自编）与一次 g.bandSkill 使用（协议 2b）。
//
// 用 test/match/harness 的 fake 战斗（script: 每回合 1 s、boss 池高 DPS）把 14 个回合跑完；策略取 band_price
// （天空盒，NO_TARGET 主动技能），第一次 PREP 由本测试显式发送 g.bandSkill，其余回合由 autoHumans 的自动操作使用 ——
// 于是 m.bandSkill 的 seq/round 单调性也一起得到验证。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch } from './harness.js';
import { loadData, versionDataDir, VERSION_DATA_FILES } from '../../server/data.js';

const QUIET = { info() {}, warn() {}, error() {} };
const ACT3 = loadData(versionDataDir('act3autochess@V3_1_1'), { expected: VERSION_DATA_FILES, log: QUIET });

test('规程单人 e2e：INFO_CHECK → BAND_DRAFT → CUSTOM_CHECK → PREP(bandSkill) → COMBAT → … → 结算 victory', (t) => {
  const seats = [{ seat: 0, playerId: 'p_0', name: 'P', isBot: false, connected: true }];
  const h = makeMatch({ mode: 'solo', difficulty: 'NORMAL', modeId: 'mode_single_5', data: ACT3, seats, fake: true, seed: 5,
    script: () => ({ duration: 1, bossDps: 1e9 }) });
  t.after(() => h.m.dispose());
  h.start();
  const m = h.m, ps = m.players.get('p_0');
  assert.equal(m.gd.raw.config.version.id, 'act3autochess@V3_1_1');
  assert.equal(m.modeId, 'mode_single_5');

  const seen = new Set();
  let used = false, skillResult = null, view = null;
  h.drive(() => {
    seen.add(m.phase);
    if (m.phase === 'PREP' && !used) {
      view = ps.privateView().bandSkill;
      skillResult = m.handle('p_0', { t: 'g.bandSkill' });
      used = true;
    }
    return used && m.phase !== 'PREP';
  }, { band: 'band_price' });

  // the draft, the briefing and the 自编 check all really ran before the first battle
  for (const phase of ['INFO_CHECK', 'BAND_DRAFT', 'CUSTOM_CHECK', 'BATTLE_CHECK', 'ROUND_START', 'PREP']) assert.ok(seen.has(phase), `phase ${phase}`);
  assert.ok(ps.diyBring != null, 'CUSTOM_CHECK confirmed the 自编 slots');
  // 协议 2b: the snapshot was renderable before the use, the use was accepted and broadcast
  assert.equal(view.effectId, 'aceffect_band_73');
  assert.equal(view.usable, true);
  assert.deepEqual(view.targets, {}, 'band_price is a NO_TARGET skill');
  assert.deepEqual(skillResult, { ok: true });
  assert.deepEqual(h.bc.filter((x) => x.t === 'm.bandSkill').slice(0, 1),
    [{ t: 'm.bandSkill', playerId: 'p_0', seq: 1, round: 1, effectId: 'aceffect_band_73', bandId: 'band_price', target: null }]);

  h.autoHumans();
  h.runToEnd();

  const ended = h.ended;
  assert.equal(ended.victory, true, 'the run ends in victory');
  assert.equal(ended.roundsPassed, 14);
  assert.equal(ended.errors, 0);
  assert.equal(ended.modeId, 'mode_single_5');
  assert.equal(ended.stageId, 'act3autochess_m10');
  const p = ended.players.find((x) => x.playerId === 'p_0');
  assert.equal(p.alive, true);
  assert.equal(p.lp, 28, 'no leak: LP untouched');
  assert.equal(p.stats.leaks, 0);
  assert.equal(p.stats.perfectRounds, 13);
  assert.equal(p.bandId, 'band_price');
  // m.bandSkill across the run: seq strictly increasing, round non-decreasing, one per round after the first use
  const casts = h.bc.filter((x) => x.t === 'm.bandSkill');
  assert.ok(casts.length >= 14, `at least one accepted use per round (got ${casts.length})`);
  for (let i = 1; i < casts.length; i++) {
    assert.ok(casts[i].seq > casts[i - 1].seq, 'seq strictly increases');
    assert.ok(casts[i].round >= casts[i - 1].round, 'round does not go back');
  }
  assert.equal(casts.at(-1).round, 14);
});
