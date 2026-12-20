// S.W.E.E.P. 报告的「逐档过滤」入口 —— `test/ui/sweep-mode-extension.test.js`.
//
// 业主报的「炸惊的 S.W.E.E.P. 报告里没有 S.E.E.S」：数据一条都不缺（data/bonds.json 的 seesShip `zjOnly: true`），
// 缺的是**过滤器拿到的模式**：报告只认 `extension` prop，而它只有二级页会传；大厅那条入口传的是 undefined，
// 于是 `officialBonds(list, null)` 按官方子集过滤（23 条），炸惊的 5 条 zjOnly 盟约（S.E.E.S / 岁 / 企鹅物流 /
// 医师 / 颂乐人偶）与 2 条专属策略（山岸风花 / 祀）全被滤掉。
// `sweepModeOf` 补上「没有显式玩法包 ⇒ 用当前房间/对局的模式」这一档。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeTable } from '../helpers/modeTable.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const BONDS = Object.values(read('data/bonds.json'));
const BANDS = Object.values(read('data/bands.json'));

const { sweepModeOf } = await import('../../public/js/screens/sweep.js');
const { officialBonds, officialBands } = await import('../../public/js/ui/zjView.js');

test('sweepModeOf: an explicit 玩法包 wins, else the current room/match, else null (official subset)', () => {
  assert.equal(sweepModeOf('zhajing', 'mode_single_annihilation'), 'zhajing');
  assert.equal(sweepModeOf(null, 'mode_single_zhajing'), 'mode_single_zhajing');
  assert.equal(sweepModeOf(undefined, 'ZHAJING'), 'ZHAJING');
  assert.equal(sweepModeOf(null, null), null);
  assert.equal(sweepModeOf('', ''), null);
  assert.equal(sweepModeOf(null, undefined), null);
});

test('the 炸惊 room keeps S.E.E.S (and every other zjOnly bond) in both reports; the bare lobby keeps the official subset', () => {
  // 大厅没进房：官方子集 —— 与改动前逐字节相同
  const lobbyBonds = officialBonds(BONDS, sweepModeOf(undefined, null)).map((b) => b.bondId);
  assert.equal(lobbyBonds.includes('seesShip'), false);
  assert.equal(lobbyBonds.length, 23);
  assert.equal(officialBands(BANDS, sweepModeOf(undefined, null)).some((b) => b.bandId === 'band_zj_si'), false);

  // 炸惊房（这次修的路径）：5 条 zjOnly 都在，S.E.E.S 也在
  const zjMode = sweepModeOf(undefined, 'mode_single_zhajing');
  const zjBonds = officialBonds(Object.values(modeTable('zhajing', 'bonds')), zjMode).map((b) => b.bondId);
  assert.equal(zjBonds.includes('seesShip'), true, 'S.E.E.S is listed in the 炸惊 report');
  for (const id of ['suiShip', 'penguinShip', 'physicianShip', 'mujicaShip']) assert.equal(zjBonds.includes(id), true, id);
  assert.equal(zjBonds.length, 28);
  assert.equal(officialBands(Object.values(modeTable('zhajing', 'bands')), zjMode).some((b) => b.bandId === 'band_zj_si'), true, '祀 is listed too');

  // 湮灭房不会因此多出炸惊的东西
  const annBonds = officialBonds(Object.values(modeTable('annihilation', 'bonds')), sweepModeOf(undefined, 'mode_single_annihilation')).map((b) => b.bondId);
  assert.equal(annBonds.includes('seesShip'), false);
  assert.equal(annBonds.includes('rhodesShip'), true);
});
