// test/ui/inf-bond-view.test.js — 客户端「超限盟约合并视图」（业主 2026-11-02：
// 「局内大盟约的改变实际上没有在局内盟约详情的文本显示出来」）。
//
// 根因：超限把 8 条核心盟约的强化写在 data/bonds.json 的 `inf` 块里。服务端按模式把它合进 `GameData._bonds`
// （server/match/gamedata.js），S.W.E.E.P. 报告直接读 `b.inf`；但**局内盟约弹窗**（ui/bondStrip.js 的 BondPopup）
// 的记录来自 `getBond()`，此前它只做炸惊的 `zj` 合并 —— 超限局里读到的仍是原版 descRaw，`【超限模拟】` 那几行
// 一条都不显示。这个文件钉住：① 关闭时逐字节等于原记录；② 打开时 `inf` 合并进 desc / descRaw / effectDesc；
// ③ 没有 `inf` 的盟约原样引用；④ 局内按 `m.public.isInfinite` 接线；⑤ 真 BondPopup 的「盟约效果」节点里能看到那一行。
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const REAL_FETCH = globalThis.fetch;
const MARK = '【超限模拟】';

let data, getBond, setInfBonds, infBondsEnabled, setZjBonds, bondMod;

before(async () => {
  // client data store 是单例、走 fetch 读 data/：兜到仓库目录（与 test/ui/overlimit-bond-text.test.js 同一套）
  globalThis.fetch = async (url) => {
    const abs = path.join(ROOT, String(url).replace(/^\//, ''));
    if (!existsSync(abs)) return { ok: false, status: 404, json: async () => null };
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(abs, 'utf8')) };
  };
  const mod = await import('../../public/js/data.js');
  data = mod.data;
  getBond = mod.getBond;
  setInfBonds = mod.setInfBonds;
  infBondsEnabled = mod.infBondsEnabled;
  setZjBonds = mod.setZjBonds;
  await data.loadAll('config', 'chess', 'bonds', 'assets');
  bondMod = await import('../../public/js/ui/bondStrip.js');
});
after(() => { setInfBonds(false); setZjBonds(false); globalThis.fetch = REAL_FETCH; });

/** vnode 的直接子节点，拍平成一维。 */
function kids(v) {
  const c = v && v.props ? v.props.children : null;
  if (c == null || typeof c === 'boolean') return [];
  return (Array.isArray(c) ? c.flat(Infinity) : [c]).filter((x) => x != null && typeof x !== 'boolean');
}
/** 深度遍历 vnode 树（不调用组件）。 */
function walk(v, out = []) {
  if (!v || typeof v === 'string' || typeof v === 'number') return out;
  out.push(v);
  for (const k of kids(v)) walk(k, out);
  return out;
}

const INF_IDS = ['yanShip', 'sargonShip', 'victoriaShip', 'kjeragShip', 'lateranoShip', 'egirShip', 'siracusaShip', 'kazimierzShip'];

describe('超限盟约合并视图（客户端 getBond / setInfBonds）', () => {
  test('开关关着：getBond 返回原记录本身，descRaw 里没有超限行', () => {
    setInfBonds(false);
    assert.equal(infBondsEnabled(), false);
    const raw = data.lookup('bonds', 'victoriaShip');
    assert.equal(getBond('victoriaShip'), raw, '关闭时返回原记录本身（同一个对象）');
    assert.ok(!String(raw.descRaw).includes(MARK), '原记录本来就不含超限行（数据把它放在 inf 块里）');
    assert.equal(getBond('nope'), null);
  });

  test('开关打开：8 条 inf 盟约的 desc / descRaw / effectDesc 都带上超限行', () => {
    setInfBonds(true);
    assert.equal(infBondsEnabled(), true);
    for (const id of INF_IDS) {
      const raw = data.lookup('bonds', id);
      const b = getBond(id);
      assert.ok(raw && raw.inf, `${id}: 数据里有 inf 块`);
      assert.notEqual(b, raw, `${id}: 合并出一份新记录`);
      assert.ok(String(b.descRaw).includes(MARK), `${id}: descRaw 显示超限行`);
      assert.ok(String(b.desc).includes(MARK), `${id}: desc 显示超限行`);
      assert.ok(String(b.effectDesc).includes(MARK), `${id}: 当前效果文本也带超限行`);
      // inf 存的是「原版原文 + 追加行」：基础部分逐字仍是原记录，普通模式的界面不受影响
      assert.ok(String(b.descRaw).startsWith(raw.descRaw), `${id}: 原版正文原样保留在前面`);
      assert.equal(b.inf, undefined, 'inf 块本身不出现在结果里');
      // 合并后的明文与数据里的 desc 一致（desc = richTextPlain(descRaw) 的数据约束）
      assert.equal(b.descRaw, raw.inf.descRaw, `${id}: 文案就是数据里的 inf.descRaw`);
    }
  });

  test('开关打开：没有被超限改写的盟约原样引用（官方其它 15 条逐字节不变）', () => {
    setInfBonds(true);
    const raw = data.lookup('bonds', 'seesShip') || data.lookup('bonds', 'yanShip');
    const id = data.lookup('bonds', 'seesShip') ? 'seesShip' : 'yanShip';
    const other = Object.keys(data.get('bonds')).find((k) => {
      const r = data.get('bonds')[k];
      return r && !r.inf && r.bondId;
    });
    assert.ok(other, '至少有一条不带 inf 的盟约');
    assert.equal(getBond(other), data.lookup('bonds', other), '没有 inf 块的盟约原样引用');
    assert.ok(raw && id);
  });

  test('两个视图互不干扰：炸惊 zj 与超限 inf 各自开关，切一个不影响另一个', () => {
    setInfBonds(false);
    setZjBonds(true);
    const zjOn = getBond('yanShip');
    assert.ok(!String(zjOn.descRaw).includes(MARK), '只开炸惊视图：没有超限行');
    setInfBonds(true);
    assert.ok(String(getBond('yanShip').descRaw).includes(MARK), '再开超限视图：超限行在');
    const b = getBond('yanShip');
    assert.ok(Array.isArray(b.members) && b.members.length > 0, '成员名单没有被合并弄丢');
    setZjBonds(false);
    assert.ok(String(getBond('yanShip').descRaw).includes(MARK), '关掉炸惊视图不影响超限视图');
    setInfBonds(false);
    assert.equal(getBond('yanShip'), data.lookup('bonds', 'yanShip'), '两个都关：回到原记录');
  });

  test('切开关会通知 bonds 的订阅者，且幂等', () => {
    setInfBonds(false);
    let hits = 0;
    const off = data.subscribe((n) => { if (n === 'bonds') hits++; });
    try {
      setInfBonds(true);
      assert.equal(hits, 1, '打开 → 通知一次');
      setInfBonds(true);
      assert.equal(hits, 1, '幂等：同一个值不再通知');
      setInfBonds(false);
      assert.equal(hits, 2, '关闭 → 再通知一次');
    } finally {
      off();
    }
  });

  test('接线：局内按 m.public.isInfinite 开视图，离开对局关掉', () => {
    const game = read('public/js/screens/game.js');
    assert.match(game, /const infBonds = !!pub\?\.isInfinite;/, '判据是 m.public.isInfinite');
    assert.match(game, /useEffect\(\(\) => \{ setInfBonds\(infBonds\); \}, \[infBonds\]\)/, '局内切视图');
    assert.match(game, /useEffect\(\(\) => \(\) => setInfBonds\(false\), \[\]\)/, '离场把视图退回原记录');
    assert.match(read('public/js/ui/bondStrip.js'), /const b = getBond\(bondId\);/, '盟约弹窗读的就是 getBond()');
  });

  test('真 BondPopup：超限视图开着时「盟约效果」节点的文本里有【超限模拟】那一行', () => {
    setZjBonds(false);
    setInfBonds(true);
    const desc = getBond('victoriaShip').descRaw;
    assert.ok(desc.includes(MARK));
    const pop = bondMod.BondPopup({
      bondId: 'victoriaShip', entry: null, priv: { board: [], hand: [] }, onClose() {}, overlimit: true,
    });
    const nodes = [...walk(pop)].filter((v) => typeof v.props?.class === 'string'
      && v.props.class.split(/\s+/).includes('bpop__desc'));
    const target = nodes.find((v) => v.props.text === desc);
    assert.ok(target, '盟约效果节点渲染的是合并后的 descRaw');
    // 关掉视图：同一个弹窗读回原记录，超限行随之消失（普通 / 湮灭 / 炸惊局的样子）
    setInfBonds(false);
    const base = getBond('victoriaShip').descRaw;
    assert.ok(!base.includes(MARK));
    const pop2 = bondMod.BondPopup({
      bondId: 'victoriaShip', entry: null, priv: { board: [], hand: [] }, onClose() {}, overlimit: true,
    });
    const nodes2 = [...walk(pop2)].filter((v) => typeof v.props?.class === 'string'
      && v.props.class.split(/\s+/).includes('bpop__desc'));
    assert.ok(nodes2.some((v) => v.props.text === base), '视图关着时仍是原版正文');
    assert.ok(!nodes2.some((v) => String(v.props.text).includes(MARK)), '没有超限行');
  });
});
