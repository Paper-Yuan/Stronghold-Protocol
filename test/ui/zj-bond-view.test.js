// test/ui/zj-bond-view.test.js — 客户端「炸惊盟约合并视图」（业主 2026-11-01：S.E.E.S 相关效果在 S.W.E.E.P. 报告里没有）。
//
// 根因（与参考包 0.3.1-mod.4 的差异）：参考包 `public/js/data.js` 有 `setZjBonds` / `zjBondsEnabled` / `getBond`
// 三个导出，`getBond` 在开关打开时返回 **`zj` 块合并后的记录**；本仓 0.3.3 只把合并做在服务端（GameData），
// 浏览器侧 `getBond` 一直是 `data.lookup('bonds', id)` —— 于是 5 条 `zjOnly` 盟约（岁 / 企鹅物流 / 医师 /
// S.E.E.S / 颂乐人偶）在界面上读到的是**空壳基础记录**（`desc: ''`、`members: []`），报告页与局内弹窗
// 因此「没有效果」。这个文件钉住合并视图本身 + 界面接线。
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { data, getBond, setZjBonds, zjBondsEnabled } from '../../public/js/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/**
 * A fixture shaped like data/bonds.json: one plain bond, and one `zjOnly` stub whose whole content lives in `zj`
 * (exactly the shape of the real `seesShip` / `suiShip` / `penguinShip` / `physicianShip` / `mujicaShip` records).
 */
const BONDS = {
  yanShip: {
    bondId: 'yanShip', name: '炎', isCore: true, thresholds: [3, 6], activeCount: 3,
    desc: '【炎】干员…', descRaw: '【炎】干员…', members: ['chess_a'], visibleMembers: ['chess_a'],
    bb: { base_atk: 0.1 },
  },
  seesShip: {
    bondId: 'seesShip', name: 'S.E.E.S', isCore: false, zjOnly: true, thresholds: [2, 5], activeCount: 2,
    desc: '', descRaw: '', effectDesc: '', members: [], visibleMembers: [], bb: {},
    zj: {
      bondType: 'REGULAR', activeType: 'BATTLE', countMode: 'BOARD', noStack: false,
      thresholds: [2, 5], maxCount: 5,
      members: ['chess_zj_60_2_a', 'chess_zj_60_3_a', 'chess_zj_60_4_a', 'chess_zj_60_5_a'],
      bb: { base_atk: 0.1, atk_per_stack: 0.0025 },
      desc: '【S.E.E.S】成员攻击力提升（受层数影响）。',
      descRaw: '【S.E.E.S】成员攻击力提升（受层数影响）。',
      buffsAll: [{ key: 'env_gbuff_new', bb: { base_atk: 0.1, atk_per_stack: 0.0025 }, bbStr: { key: 'act1autochess_bond_eff_sees' } }],
    },
  },
};

const install = () => data.setContent({ id: 'cs-zj-bond-view', values: { bonds: BONDS } });

describe('炸惊盟约合并视图（客户端 getBond / setZjBonds，参照包 public/js/data.js）', () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => ({
    ok: true, status: 200, json: async () => JSON.parse(read(String(url).replace(/^\//, ''))),
  });
  after(() => {
    setZjBonds(false);
    data.setContent(null);
    globalThis.fetch = originalFetch;
  });

  test('开关关着：getBond 逐字节等于 data.lookup（官方 / 湮灭 / 非炸惊局不受影响）', () => {
    setZjBonds(false);
    install();
    assert.equal(zjBondsEnabled(), false);
    assert.equal(getBond('seesShip'), data.lookup('bonds', 'seesShip'), '关闭时返回原记录本身（同一个对象）');
    assert.equal(getBond('seesShip').desc, '', '空壳基础记录（S.E.E.S 的 desc 本来就是空的）');
    assert.deepEqual(getBond('seesShip').members, []);
  });

  test('开关打开：getBond 返回 `zj` 块合并后的记录 —— 描述、成员、阈值、数值袋都在', () => {
    install();
    setZjBonds(true);
    assert.equal(zjBondsEnabled(), true);
    const b = getBond('seesShip');
    assert.notEqual(b, data.lookup('bonds', 'seesShip'), '不再返回原记录（合并出一份新记录）');
    assert.equal(b.desc, '【S.E.E.S】成员攻击力提升（受层数影响）。', '描述来自 zj 块（这就是「sweep 里没有 S.E.E.S 效果」的修复点）');
    assert.equal(b.descRaw, b.desc, 'zj 只写 desc 时 descRaw 跟着换（界面读 Raw || 普通）');
    assert.deepEqual(b.members, ['chess_zj_60_2_a', 'chess_zj_60_3_a', 'chess_zj_60_4_a', 'chess_zj_60_5_a'], '成员名单来自 zj 块');
    assert.equal(b.maxCount, 5);
    assert.deepEqual(b.thresholds, [2, 5]);
    assert.equal(b.bb.atk_per_stack, 0.0025, '合并后的数值袋');
    assert.equal(b.zj, undefined, 'zj 块本身不出现在结果里');
  });

  test('开关打开：没有被覆盖块的盟约原样返回（官方 23 条逐字节不变）', () => {
    install();
    setZjBonds(true);
    assert.equal(getBond('yanShip'), data.lookup('bonds', 'yanShip'), '没有 zj 块的盟约原样引用');
    assert.equal(getBond('yanShip').desc, '【炎】干员…');
  });

  test('切开关会通知 bonds 的订阅者（useData(\'bonds\') 因此重绘），且幂等', () => {
    install();
    setZjBonds(false);
    let hits = 0;
    const off = data.subscribe((n) => { if (n === 'bonds') hits++; });
    try {
      setZjBonds(true);
      assert.equal(hits, 1, '打开 → 通知一次');
      setZjBonds(true);
      assert.equal(hits, 1, '幂等：同一个值不再通知');
      setZjBonds(false);
      assert.equal(hits, 2, '关闭 → 再通知一次');
    } finally {
      off();
    }
  });

  test('接线守卫：界面读盟约一律走 getBond，S.W.E.E.P. 报告带「普通 / 炸惊」切换', () => {
    for (const [file, pattern] of [
      ['public/js/ui/bondStrip.js', 'const rec = getBond(b.bondId)'],
      ['public/js/ui/bondStrip.js', 'const b = getBond(bondId)'],
      ['public/js/ui/detailPanel.js', 'const rec = getBond(id)'],
    ]) {
      assert.ok(read(file).includes(pattern), `${file} 应当用 getBond() 读盟约记录`);
    }
    const sweep = read('public/js/screens/sweep.js');
    assert.ok(sweep.includes("import { data, useData, getBond, setZjBonds, zjBondsEnabled } from '../data.js'"), '报告页用合并视图的三个入口');
    assert.ok(sweep.includes('const bond = getBond(bondSel)'), '左栏读当前视图的记录');
    assert.ok(/function ZjSwitch\(\)/.test(sweep), '盟约报告带「普通 / 炸惊」切换（参考包同位置）');
    assert.ok(sweep.includes('useEffect(() => () => { setZjBonds(false); }, [])'), '关掉报告时把视图退回普通（参考包 __zjReset）');
    const game = read('public/js/screens/game.js');
    assert.ok(/useEffect\(\(\) => \{ setZjBonds\(zjBonds\); \}, \[zjBonds\]\)/.test(game), '局内按本局难度切视图');
  });
});
