// test/ui/overlimit-mode-label.test.js — 超限模拟的**局内 / 房间 / 结算**三处模式标签（业主 2026-11-02）
//
// 业主口径：「超限模式的局内版本文字依旧是红色的终极模拟，应该是紫色的超限模拟」，随后一句「改掉」把房间的难度
// 胶囊与结算页那块官方红铭牌也一起改。超限局（solo_infinite / coop_infinite）的难度字段仍是 ABYSS（大厅建房时
// 传 difficulty: ABYSS），只有 mode 是超限——只看 difficulty 的界面就会把一局超限读成普通的终极模拟。
//
// 修法：判据统一用 `m.public.isInfinite` / `isInfiniteMode(room.mode)`（与大厅特殊难度卡同一个）：
//   · 局内 `DifficultyTag` 认 `infinite`：名字「超限模拟」、色走 --inf-* 紫、徽记换 ∞（顶栏 / 简报头 / 结算数据详情）；
//   · 房间页：页脚难度胶囊、⚙ 的「模拟难度」行、单人简报头，以及房间的 --d-color 强调色都按超限那一份；
//   · 结算页：`ModePill` 换掉官方红铭牌，改用既有的紫色 `.smode__inf` 胶囊（∞ 超限模拟）。
// 官方四档 / 非超限房 / 真正的终极局：字形、名字、颜色逐字段不变。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
// components.js → data.js 在导入时就会摸 fetch / localStorage（与 test/ui/lobby-hub.test.js 同一套桩）
globalThis.fetch = async (url) => {
  const name = String(url).split('/').pop();
  try { const body = readFileSync(path.join(ROOT, 'data', name), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(body) }; } catch { return { ok: false, status: 404, json: async () => ({}) }; }
};
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { DifficultyTag } = await import('../../public/js/ui/components.js');

function* walk(v) {
  if (Array.isArray(v)) { for (const x of v) yield* walk(x); return; }
  if (!v || typeof v !== 'object') return;
  yield v;
  yield* walk(v.props ? v.props.children : null);
}
const classList = (v) => (typeof v?.props?.class === 'string' ? v.props.class.split(/\s+/).filter(Boolean) : []);
const textOf = (v) => (v == null || typeof v === 'boolean' ? '' : typeof v !== 'object' ? String(v) : Array.isArray(v) ? v.map(textOf).join('') : textOf(v.props?.children));

test('超限局的局内标签：紫色的「超限模拟」+ ∞ 徽记，不再是红色的「终极模拟」', () => {
  const tag = DifficultyTag({ difficulty: 'ABYSS', infinite: true });
  assert.ok(classList(tag).includes('dtag'), '仍是那枚 dtag（尺寸 / 排版不动）');
  assert.ok(classList(tag).includes('is-infinite'), 'is-infinite：与大厅特殊难度卡 / 房间难度胶囊同一个 class 名');
  assert.equal(tag.props['data-infinite'], 'true');
  assert.match(tag.props.style, /--d-color:var\(--inf-400\)/, '紫：--inf-* 那一套（theme.css），不是 ABYSS 的红 #ff0024');
  const nodes = [...walk(tag)];
  assert.equal(textOf(tag), '∞超限模拟', '名字是「超限模拟」，徽记是 ∞');
  assert.ok(nodes.some((n) => classList(n).includes('dtag__inf')), '∞ 自己的字形 class（与房间胶囊 / 大厅卡同一种做法）');
  assert.equal(nodes.some((n) => typeof n.type === 'function' && n.type.name === 'DifficultyIcon'), false, '∞ 顶替难度徽记，红色的城堡图标不再出现');
});

test('官方四档逐字段不变：不传 infinite 的 DifficultyTag 仍是难度名 + 难度徽记 + DIFFICULTY_COLORS 的红', () => {
  const comp = read('public/js/ui/components.js');
  assert.match(comp, /export function DifficultyTag\(\{ difficulty, size = 'md', class: cls, code, infinite = false \}\) \{/);
  assert.match(comp, /const name = infinite \? t\('超限模拟'\) : DIFFICULTY_NAMES\[difficulty\] \? t\(DIFFICULTY_NAMES\[difficulty\]\) : difficulty \|\| '—';/);
  assert.match(comp, /const color = infinite \? 'var\(--inf-400\)' : DIFFICULTY_COLORS\[difficulty\] \|\| 'var\(--text-lo\)';/);
  assert.match(comp, /\$\{infinite \? html`<span class="dtag__inf" aria-hidden="true">∞<\/span>` : html`<\$\{DifficultyIcon\} difficulty=\$\{difficulty\} class="dtag__icon" \/>`\}/);
  assert.match(read('public/shared/constants.js'), /ABYSS: '#ff0024'/, '官方的终极模拟仍是红的');
});

test('局内三个调用点都按 m.public.isInfinite 切：顶栏（游戏 HUD）、简报 / 确认本局信息的 step header、结算数据详情', () => {
  assert.match(read('public/js/ui/hud.js'),
    /<\$\{DifficultyTag\} difficulty=\$\{pub\.difficulty\} size="sm" infinite=\$\{!!pub\?\.isInfinite\} \/>/, '顶栏');
  assert.match(read('public/js/ui/matchChrome.js'),
    /<\$\{DifficultyTag\} difficulty=\$\{pub\.difficulty\} infinite=\$\{!!pub\?\.isInfinite\} \/>/, 'step header');
  // 一局结束后的数据详情页也贴同一枚标签（r 是 gameLogic/normalizeResult 的模型，isInfinite 已在里面）
  assert.match(read('public/js/screens/result.js'),
    /<\$\{DifficultyTag\} difficulty=\$\{r\.difficulty\} size="lg" infinite=\$\{!!r\.isInfinite\} \/>/, '结算详情');
  assert.match(read('public/js/ui/gameLogic/result.js'), /^\s+isInfinite,$/m, 'normalizeResult 把 isInfinite 带进模型');
});

test('样式：∞ 徽记与紫色发光都走 --inf-* tokens（不新增颜色字面量）', () => {
  const css = read('public/css/components.css');
  assert.match(css, /\.dtag\.is-infinite \{ text-shadow: 0 0 \.18rem var\(--inf-glow\); \}/);
  assert.match(css, /\.dtag__inf \{[^}]*display: inline-grid;[^}]*color: var\(--inf-300\);[^}]*text-shadow: 0 0 \.18rem var\(--inf-glow\); \}/);
  assert.match(read('public/css/theme.css'), /--inf-400: #c988ff;/);
  assert.match(read('public/css/theme.css'), /--inf-300: #e2d4ff;/);
});

// ---- 房间页 / 结算页：另外两处会把超限读成「终极模拟」的地方 ---------------------------------------------

test('房间页也不再读「终极模拟」：页脚难度胶囊 / 同盟设置的「模拟难度」行 / 单人简报头都按 isInfiniteMode 切', () => {
  const src = read('public/js/screens/room.js');
  // 判据与大厅特殊难度卡同一个（房间的 difficulty 仍是 ABYSS，只有 mode 是 solo_infinite / coop_infinite）
  assert.match(src, /const infiniteRoom = isInfiniteMode\(room\.mode\);/);
  assert.match(src, /const info = difficultyInfo\(room\.mode, infiniteRoom \? INFINITE_OPTION : room\.difficulty, erosionLv\);/);
  // 页脚难度胶囊：∞ + 「超限模拟」+ INF-∞
  assert.match(src, /infiniteRoom \? t\('超限模拟'\) : DIFFICULTY_NAMES\[room\.difficulty\] \? t\(DIFFICULTY_NAMES\[room\.difficulty\]\) : ''/);
  // 单人简报头
  assert.match(src, /<h2>\$\{infiniteRoom \? t\('超限模拟'\)/);
  // 同盟设置（⚙）里的「模拟难度」那一行，RoomOptions 自己算一份 info
  assert.match(src, /const infinite = isInfiniteMode\(room\.mode\);\n  const info = difficultyInfo\(room\.mode, infinite \? INFINITE_OPTION : room\.difficulty\);/);
  assert.match(src, /infinite \? t\('超限模拟'\) : DIFFICULTY_NAMES\[room\.difficulty\]/);
  // 房间的强调色也跟着换紫（简报 h2 用的是 var(--d-color)），别的房照旧走官方难度色
  assert.match(src, /--d-color:\$\{infiniteRoom \? 'var\(--inf-400\)' : DIFFICULTY_COLORS\[room\.difficulty\] \|\| 'var\(--amber\)'\}/);
});

test('结算页：超限局换成紫色 .smode__inf 胶囊（∞ 超限模拟），官方红铭牌只留给真正的终极局', () => {
  const src = read('public/js/screens/settle.js');
  assert.match(src, /if \(r\.isInfinite\) \{\n    return html`<span class="smode" data-infinite="true"><span class="smode__inf">∞ \$\{t\('超限模拟'\)\}<\/span><\/span>`;\n  \}/);
  assert.match(src, /<\$\{Sprite\} k=\$\{`settle\/mode_\$\{key\}`\}/, '官方铭牌那一支保持原样（真正的终极局仍是红铭牌）');
  // 胶囊用的是 result.css 里既有的紫色款（--inf-*），不是新造一套
  const css = read('public/css/screens/result.css');
  assert.match(css, /\.smode__inf \{[^}]*var\(--inf-a35\)[^}]*var\(--inf-glow\)/s);
});
