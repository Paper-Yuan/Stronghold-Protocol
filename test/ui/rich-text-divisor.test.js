// 盟约效果文案里的 `divisor`（DATA.md §3）：「已触发 {3:0} 次」印的是**触发次数**，不是层数本身。
//
// 官方案例 —— data/bonds.json 的 seesShip（炸惊视图 `zj` 块）第 3 行：
//   「<每叠加<@ba.vup>100</>层>【S.E.E.S】成员技力需求-1（已触发 {3:0} 次）」
//   effectDescParams[3] = { index:3, format:'0', base:'sees_milestone'(0), perStack:'sees_milestone_per'(1),
//                           divisor:100 }
// ⇒ 200 层是 floor((0 + 1×200)/100) = **2** 次；修好前 formatBondEffect 只算 `base + perStack×L`，印成 200。
//
// 服务端口径（同一份语义，以它为准）：server/sim/content/bonds/addon/zjbonds.js 的
//   `const times = Math.floor(L / 100) * m;` —— `m` 是「人格面具召唤器让**效果量**翻倍」的每干员系数
//   （`const m = wearsItem(u, 'chess_item_sees_evoker') ? 2 : 1;`），**不**进弹窗的触发次数，所以这里不乘。

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatBondEffect, fillPlaceholders, richTextPlain } from '../../public/js/ui/richText.js';
import { overlayBondView } from '../../shared/zjBonds.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const load = (f) => JSON.parse(readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const BONDS = load('bonds.json');
// 弹窗实际收到的那份记录：服务端 GameData 对炸惊做 `zj` 合并（server/match/gamedata.js → shared/zjBonds.js），
// S.E.E.S 的「已触发 {3:0} 次」只出现在合并后的 `effectDescRaw` 里。
const ZJ = overlayBondView(BONDS, 'zj', { merge: true });
const VIEWS = {
  base: BONDS,
  zj: ZJ,
  ann: overlayBondView(BONDS, 'ann', { merge: true }),
  inf: overlayBondView(BONDS, 'inf', { merge: true }),
};

/** 文案里「已触发 n 次」的 n（没有这句 → null）。 */
const triggerCount = (txt) => {
  const m = richTextPlain(txt).match(/已触发 (\d+) 次/);
  return m ? Number(m[1]) : null;
};

/** 改动前的算法（richText.js 2026-11-01 之前）：`base + perStack × L`，概率夹到 100 %，不读 `divisor`。 */
function formatBeforeDivisor(bond, layers) {
  const src = bond.effectDescRaw || bond.effectDesc || '';
  const params = Array.isArray(bond.effectDescParams) ? bond.effectDescParams : [];
  const bb = bond.bb && typeof bond.bb === 'object' ? { ...bond.bb } : {};
  const L = Number.isFinite(Number(layers)) ? Math.max(0, Number(layers)) : 0;
  const values = [];
  const formats = [];
  for (const p of params) {
    if (!p || !Number.isInteger(p.index)) continue;
    const base = Number(bb[p.base]) || 0;
    const per = Number(bb[p.perStack]) || 0;
    const chance = /prob/i.test(`${p.base}|${p.perStack}`);
    values[p.index] = chance ? Math.max(0, Math.min(1, base + per * L)) : base + per * L;
    formats[p.index] = p.format || '0';
  }
  return fillPlaceholders(src, values, formats);
}

const declaresDivisor = (rec) => (Array.isArray(rec?.effectDescParams) ? rec.effectDescParams : [])
  .some((p) => p && Number(p.divisor) > 1);

describe('seesShip「已触发 n 次」= floor((base + perStack×L) / divisor)', () => {
  const rec = ZJ.seesShip;
  const p3 = (rec.effectDescParams || []).find((p) => p && p.index === 3);

  test('data: {3} 是计数占位符，divisor 与文案里的「每叠加100层」一致', () => {
    assert.deepEqual(p3, {
      index: 3, format: '0', base: 'sees_milestone', perStack: 'sees_milestone_per', divisor: 100,
    });
    assert.equal(rec.bb.sees_milestone, 0);
    assert.equal(rec.bb.sees_milestone_per, 1);
    const line = rec.effectDescRaw.split('\n').find((s) => s.includes('技力需求'));
    const everyLayers = Number(line.match(/每叠加<@ba\.vup>(\d+)<\/>层/)[1]);
    assert.equal(everyLayers, p3.divisor, '「每叠加 N 层」的 N 必须就是 divisor');
  });

  test('0 / 199 / 200 / 250 / 1000 层 → 0 / 1 / 2 / 2 / 10 次', () => {
    const got = [0, 199, 200, 250, 1000].map((L) => triggerCount(formatBondEffect(rec, L)));
    assert.deepEqual(got, [0, 1, 2, 2, 10]);
  });

  test('200 层那一行整行文本', () => {
    const line = richTextPlain(formatBondEffect(rec, 200)).split('\n').find((s) => s.includes('技力需求'));
    assert.equal(line, '<每叠加100层>【S.E.E.S】成员技力需求-1（已触发 2 次）');
  });

  test('基础记录（未合并 zj）：官方 effectDescRaw 没有「已触发」这句 → 不印计数，也不留占位符', () => {
    const txt = richTextPlain(formatBondEffect(BONDS.seesShip, 200));
    assert.equal(triggerCount(txt), null);
    assert.ok(!/\{\d+(:[^}]*)?\}/.test(txt), txt);
  });

  test('召唤器 ×2 只翻倍**效果量**，不翻倍触发次数（不自行改倍率）', () => {
    // 服务端 zjbonds.js：`times = Math.floor(L / 100) * m`，m = 2 仅对装备者本人、且作用在 spCostFlat 上；
    // 弹窗这句是「这条盟约触发了几次」，与装备者无关 —— 200 层永远是 2，不是 4。
    for (const L of [100, 200, 300, 500]) assert.equal(triggerCount(formatBondEffect(rec, L)), Math.floor(L / 100));
    // 数据侧没有「倍率」字段：{3} 的参数只有 index / format / base / perStack / divisor 五个键。
    assert.deepEqual(Object.keys(p3).sort(), ['base', 'divisor', 'format', 'index', 'perStack']);
    // ×2 写在道具文案里（数据不动）：人格面具召唤器「使装备者获得的【S.E.E.S】盟约效果翻倍」。
    const evoker = load('items.json').chess_item_sees_evoker_a;
    assert.equal(evoker.name, '人格面具召唤器');
    assert.equal(evoker.desc, '使装备者获得的【S.E.E.S】盟约效果翻倍');
  });
});

describe('divisor 的边界：只对声明的占位符生效', () => {
  test('数据里带 divisor 的占位符只有这五处（新增一处就要重新核对显示）', () => {
    const found = [];
    for (const [view, map] of Object.entries(VIEWS)) {
      for (const [id, rec] of Object.entries(map)) {
        for (const p of rec?.effectDescParams || []) {
          if (p && p.divisor !== undefined) found.push(`${view}/${id}#${p.index}:${p.divisor}`);
        }
      }
    }
    assert.deepEqual([...new Set(found)].sort(), [
      'ann/seesShip#3:100', 'base/seesShip#3:100', 'inf/seesShip#3:100', 'zj/seesShip#3:100', 'zj/visiShip#0:10',
    ]);
  });

  test('divisor 为 1 / 缺省：全部盟约、全部视图的输出与改动前逐字节相同', () => {
    const LAYERS = [0, 1, 7, 25, 99, 199, 200, 250, 999];
    let checked = 0;
    let withDivisor = 0;
    for (const [view, map] of Object.entries(VIEWS)) {
      for (const [id, rec] of Object.entries(map)) {
        if (!rec) continue;
        if (declaresDivisor(rec)) { withDivisor++; continue; }
        for (const L of LAYERS) {
          assert.equal(
            formatBondEffect(rec, L),
            formatBeforeDivisor(rec, L),
            `${view}/${id} @ ${L} 层`,
          );
          checked++;
        }
      }
    }
    assert.equal(withDivisor, 5, '带 divisor 的记录：四个视图里的 seesShip（ann/inf 没有自己的覆盖块，记录同 base）+ zj 的 visiShip');
    assert.ok(checked > 900, `checked ${checked}`);
    // divisor === 1 显式写出来时也按 1 处理（不走整除）
    const one = { effectDesc: 'x{0:0}', effectDescParams: [{ index: 0, format: '0', base: 'a', perStack: 'b', divisor: 1 }], bb: { a: 1, b: 2 } };
    assert.equal(formatBondEffect(one, 2), 'x5');
    // 非整数 / 0 / 负数 / 非数 → 按 1（保持既有行为，不除）
    for (const bad of [0, -10, NaN, 'nope', null]) {
      const odd = { effectDesc: 'x{0:0}', effectDescParams: [{ index: 0, format: '0', base: 'a', perStack: 'b', divisor: bad }], bb: { a: 1, b: 2 } };
      assert.equal(formatBondEffect(odd, 2), 'x5', `divisor=${String(bad)}`);
    }
  });

  test('floor 只发生在 divisor 上：其它整数格式仍是四舍五入（format 未变）', () => {
    // 萨尔贡 {0:0} 在 25 层 = 10.5 → '11'（toFixed 四舍五入）；若误把全部整数格式改成 floor 会变 '10'。
    const sargon = BONDS.sargonShip;
    const p = sargon.effectDescParams.find((q) => q.index === 0);
    const v = (Number(sargon.bb[p.base]) || 0) + (Number(sargon.bb[p.perStack]) || 0) * 25;
    assert.equal(v, 10.5);
    assert.ok(richTextPlain(formatBondEffect(sargon, 25)).includes('11'), richTextPlain(formatBondEffect(sargon, 25)));
  });
});

// 2026-11-01 补上的数据缺口（原「已知缺口」段）：远见炸惊文案里的「（已触发 {0:0} 次）」分子是 `bb.visi_hits` /
// `bb.visi_hits_per`，两边都没有时恒印 0。官方表（.cache/gamedata/excel/activity_table.json）**没有**这两个键 ——
// `bondInfoDict.visiShip` 连 bb 都没有，`effectInfoDataDict.bondeffect_visi` 的 effectDesc 里也没有「已触发」这句
// （全表 grep「已触发」/`visi_hits` 均 0 命中），所以 build-data 由官方表算出的 `visiShip.bb` 永远不会有它们。
// 值来自炸惊来源包的基础记录（modref/v2.1/data/bonds.json：`visiShip.bb = { …, visi_hits: 0, visi_hits_per: 1 }`），
// tools/extract-zhajing-research.mjs 把「zj 占位符引用、zj.bb 与本仓基础 bb 都没有、包内基础 bb 有」的键并进 zj 覆盖块，
// data/bonds.json 的 `visiShip.zj.bb` 因此带着这两个键（补键仍走 research → npm run build-data，不手改 data/**）。
describe('visiShip「已触发 n 次」= floor(L / 10)：zj.bb 里的计数键', () => {
  const rec = ZJ.visiShip;

  test('bb 里确有 visi_hits / visi_hits_per，取值 = 来源包的基础记录', () => {
    const p = rec.effectDescParams[0];
    assert.deepEqual(p, { index: 0, format: '0', base: 'visi_hits', perStack: 'visi_hits_per', divisor: 10 });
    assert.equal(rec.bb[p.base], 0);
    assert.equal(rec.bb[p.perStack], 1);
    // 数据侧：计数键写在 zj 覆盖块里（官方表没有它们，基础记录不该冒出来）
    assert.deepEqual(BONDS.visiShip.zj.bb, { layer2: 200, visi_hits: 0, visi_hits_per: 1 });
    assert.equal(Object.hasOwn(BONDS.visiShip.bb, 'visi_hits'), false);
    assert.equal(Object.hasOwn(BONDS.visiShip.bb, 'visi_hits_per'), false);
  });

  test('0 / 9 / 10 / 11 / 250 / 1000 层 → 0 / 0 / 1 / 1 / 25 / 100 次', () => {
    const got = [0, 9, 10, 11, 250, 1000].map((L) => triggerCount(formatBondEffect(rec, L)));
    assert.deepEqual(got, [0, 0, 1, 1, 25, 100]);
  });

  test('250 层那一行整行文本，且 divisor 就是文案里的「每叠加10层」', () => {
    const srcLine = rec.effectDescRaw.split('\n')[0];
    const everyLayers = Number(srcLine.match(/每叠加<@autochess\.dgreen>(\d+)<\/>层/)[1]);
    assert.equal(everyLayers, 10);
    assert.equal(everyLayers, rec.effectDescParams[0].divisor, '「每叠加 N 层」的 N 必须就是 divisor');
    assert.equal(
      richTextPlain(formatBondEffect(rec, 250)).split('\n')[0],
      '<每叠加10层>获得一次2资金（已触发 25 次）',
    );
  });

  test('基础记录（未合并 zj）：没有「已触发」这句 → 不印计数，也不留占位符', () => {
    const txt = richTextPlain(formatBondEffect(BONDS.visiShip, 250));
    assert.equal(triggerCount(txt), null);
    assert.ok(!/\{\d+(:[^}]*)?\}/.test(txt), txt);
    assert.equal(txt.split('\n')[0], '<每叠加10层>获得一次2资金');
  });
});
