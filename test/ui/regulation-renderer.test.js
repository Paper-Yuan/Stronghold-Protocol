// task-9 阶段 1：规程渲染器（iso render-guicheng）接进本仓的门控与无美术回退。
// 业主口径：保持本仓 19×21（不引 iso 的 36×55 复合关卡）；门控 isRegulationVersion(version)；盟约四期逐字节不变。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isRegulationVersion } from '../../public/js/ui/regulation.js';
import { seasonOf } from '../../public/js/versions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const stages = JSON.parse(read('data/stages.json'));

/**
 * regionsOf / isCompositeStage, evaluated from the iso source text. `public/client-shared/regions.js` imports its
 * siblings by the absolute browser path `/client-shared/…`, which Node would resolve to the filesystem root — so the
 * two pure functions are lifted out of the file and run here, exactly as written upstream.
 */
const regionsModule = (() => {
  const src = read('public/client-shared/regions.js');
  const body = src.slice(src.indexOf('export function regionsOf('), src.indexOf('/** A region\'s rect'));
  return new Function(`${body.replace(/export /g, '')}\nreturn { regionsOf, isCompositeStage };`)();
})();
const { regionsOf, isCompositeStage } = regionsModule;

test('regions: this repo\'s 19×21 stages carry no regions, so regionsOf is null and isCompositeStage is false', () => {
  const ids = Object.keys(stages);
  assert.ok(ids.length > 0, 'the stage table is loaded');
  for (const id of ids) {
    const s = stages[id];
    assert.equal(regionsOf(s), null, `${id}: no regions field → null`);
    assert.equal(isCompositeStage(s), false, `${id}: never a composite (arena) stage`);
  }
  // the guard itself, for the shapes that would make it true (iso's 36×55) — so a future stage change is caught here
  assert.equal(regionsOf({ regions: [{ id: 0, rect: [0, 1, 0, 1] }] }).length, 1);
  assert.equal(regionsOf({ raw: { regions: [{ id: 0 }] } }).length, 1);
  assert.equal(regionsOf({ regions: [] }), null, 'an empty list is not a composite stage');
  assert.equal(regionsOf(null), null);
  assert.equal(regionsOf('nope'), null);
});

test('the version gate: only the registered 规程 id selects the iso renderer', () => {
  assert.equal(isRegulationVersion('act3autochess@V3_1_1'), true);
  // the four 盟约 versions never do — their field view must stay on render/app.js
  for (const id of ['act2autochess', 'act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) {
    assert.equal(isRegulationVersion(id), false, id);
  }
  // 第三期上半 is not registered in this build: it must not be treated as 规程 either
  assert.equal(isRegulationVersion('act3autochess@V3_1'), false);
  assert.equal(isRegulationVersion(null), false);
  assert.equal(isRegulationVersion('nope'), false);
  // and the season the lobby keys on agrees
  assert.equal(seasonOf('act3autochess@V3_1_1'), 'act3autochess');
  for (const id of ['act2autochess', 'act2autochess@V2_1', 'act1autochess', 'act1autochess@V1_1']) {
    assert.notEqual(seasonOf(id), 'act3autochess', id);
  }
});

test('fieldHost passes the loaded version to the shared factory', () => {
  const src = read('public/js/ui/fieldHost.js');
  assert.ok(src.includes("const cfg = data.get('config');"));
  assert.ok(src.includes('const versionId = cfg?.version?.id;'));
  assert.ok(src.includes("import('../render/app.js')"));
  assert.ok(src.includes('mod.createFieldView(host, { ...opts, versionId,'));
  assert.doesNotMatch(src, /render-guicheng/);
  // the failure handling is unchanged: a missing engine still falls back to the DOM view
  assert.match(src, /if \(typeof mod\?\.createFieldView !== 'function'\) throw new Error\('createFieldView missing'\);/);
  assert.match(src, /console\.warn\('\[field\] render engine unavailable, using the simplified view:'/);
  // the gate adds no module-level dependency that a covenant page would have to resolve
  assert.doesNotMatch(src, /from '\.\.\/versions\.js'/, 'the loader does not pull versions.js into every page');
});

test('the loaded data decides: only the 规程 config names a regulation version', () => {
  // the two configs this build can load — the gate is a pure read of `version.id`
  const reg = JSON.parse(read('data/versions/act3autochess-v3_1_1/config.json'));
  assert.equal(isRegulationVersion(reg.version.id), true, 'the regulation data set selects the iso renderer');
  const def = JSON.parse(read('data/config.json'));
  assert.equal(def.version, undefined, 'the default (第二期下半) config carries no version → render/app.js');
});

test('the ported renderer resolves inside this repo: no missing module, and no art is required', () => {
  // [PORT-SHIM] the one module iso itself does not ship
  const shim = read('public/art/equipment/models.js');
  assert.match(shim, /\[PORT-SHIM\]/, 'the shim is labelled');
  assert.match(shim, /export const equipmentModels = Object\.freeze\(\{\}\);/, 'an empty model table');
  assert.match(shim, /export const equipmentArt = '';/);
  // the importer bails out on a missing stem instead of throwing (render-guicheng/equipment.js)
  const eq = read('public/js/render/themes/regulation/equipment.js');
  assert.match(eq, /const stem = equipmentModels\[info\.trapId\];/);
  assert.match(eq, /if \(!stem \|\| !this\.store\) return;/, 'no model → no draw, no throw');
});

test('the ported renderer draws this repo\'s prep pieces as they come: no prep adapter', () => {
  // Both engines derive a hand piece's slot from its ARRAY POSITION, not from an `idx` field, so the private view this
  // server publishes (uid/kind/id/golden/tier/items/count/ownerUid — no idx) is already what render-guicheng reads.
  // Verified live on 2026-12-06: a 规程 match (act3autochess_m01) mounts the iso engine and reports
  // pieceScreenRect(uid) = {x:972, y:396, w:56, h:102} for a bought operator — the same shape our engine gives.
  const iso = read('public/js/render/themes/regulation/app.js');
  assert.match(iso, /else list\.push\(\{ piece: pc, area, idx: i, uid: pc\.uid \}\);/,
    'iso derives idx from the array position, like this build');
  // a board piece needs row/col, which this server publishes — no mapping required
  assert.match(iso, /if \(!Number\.isInteger\(pc\.row\) \|\| !Number\.isInteger\(pc\.col\)\) return;/);
  // NO adapter file exists: the wire shape is unchanged
  assert.equal(existsSync(path.join(ROOT, 'public/js/ui/prep-view-adapter.js')), false,
    'no prep adapter — the pieces draw without one');
  // Old entry points must resolve to a concrete file in the shared renderer.
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = path.join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const ported = walk(path.join(ROOT, 'public/js/render-guicheng'));
  assert.equal(ported.length, 88);
  for (const f of ported) {
    const shim = readFileSync(f, 'utf8').trim();
    const target = /^export [*] from '([^']+)';$/.exec(shim)?.[1];
    assert.ok(target && existsSync(path.resolve(path.dirname(f), target)), f);
  }
});

test('without art a piece still shows: iso draws the avatar-in-rarity-diamond fallback', () => {
  // 本机没有规程美术；缺美术只让画面回落成菱形头像，绝不能让棋子消失或白屏（task-9 阶段 1 的验收项）
  const units = read('public/js/render/units.js');
  assert.match(units, /avatar-in-rarity-diamond fallback/, 'the fallback is the documented behaviour');
  // the engine never blocks on a missing model: the fallback shows at once and cross-fades when Spine lands
  assert.match(units, /The fallback shows at once and\s*\n\/\/ cross-fades to the Spine model when it has loaded/);
});

test('client-shared is iso\'s own copy: this repo\'s shared/ is not referenced by the ported renderer', () => {
  // the renderer imports /client-shared/* (iso's publish path), never this repo's /shared/*
  const app = read('public/js/render/themes/regulation/app.js');
  assert.match(app, /from '\/client-shared\/constants\.js'/);
  assert.doesNotMatch(app, /from '\/shared\//, 'the ported renderer never reaches into this repo\'s shared/');
  // and the README that keeps future maintainers from syncing the two
  const readme = read('public/client-shared/README.md');
  assert.match(readme, /勿手改/);
  assert.match(readme, /与本仓 `shared\/` 无关/);
  assert.match(readme, /升级时整目录替换/);
});
