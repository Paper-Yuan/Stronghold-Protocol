import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as modules from 'node:module';
import { resolveRenderTheme } from '../../public/js/render/themes/index.js';
import { UnitView, FORMS } from '../../public/js/render/units.js';

const version = 'act3autochess@V3_1_1';

test('the registered regulation season alone selects the frozen regulation strategy', () => {
  const covenant = resolveRenderTheme();
  const regulation = resolveRenderTheme(version);
  for (const id of ['act1autochess', 'act1autochess@V1_1', 'act2autochess', 'act2autochess@V2_1', 'act3autochess@V3_1', null]) {
    assert.equal(resolveRenderTheme(id), covenant);
  }
  assert.equal(covenant.id, 'covenant');
  assert.equal(regulation.id, 'regulation');
  assert.ok(Object.isFrozen(covenant) && Object.isFrozen(regulation));
  assert.equal(covenant.loadScene(), null);
});

test('a late regulation import leaves existing and subsequent covenant views intact', {
  skip: !modules.registerHooks && 'browser URL resolution needs Node 22.15+',
}, async (t) => {
  const hooks = modules.registerHooks({
    resolve(specifier, context, next) {
      return next(specifier.startsWith('/') ? new URL('../../public' + specifier, import.meta.url).href : specifier, context);
    },
  });
  t.after(() => hooks.deregister());
  const previous = globalThis.location;
  globalThis.location = { origin: 'http://localhost' };
  t.after(() => { if (previous) globalThis.location = previous; else delete globalThis.location; });

  const first = Object.create(UnitView.prototype);
  const pending = resolveRenderTheme(version).loadScene();
  const second = resolveRenderTheme('act2autochess');
  const scene = await pending;
  assert.equal(typeof scene.mountScene, 'function');
  const legacy = await import('../../public/js/render-guicheng/units.js');
  const other = Object.create(legacy.UnitView.prototype);
  assert.ok(other instanceof UnitView);
  assert.equal(other.visuals.theme, resolveRenderTheme(version));
  assert.ok(other.visuals.FORMS.char_4217_makoto);
  assert.equal(FORMS.char_4217_makoto, undefined);
  assert.equal(first.visuals.theme, second);
  assert.equal(first.visuals.theme, resolveRenderTheme());
  assert.equal(first.visuals.EquipmentBody, undefined);
  assert.equal(typeof other.visuals.EquipmentBody, 'function');
  assert.notEqual(first.visuals.fxAtlas, other.visuals.fxAtlas);
  const chest = { defId: 'enemy_9038_achest' };
  assert.equal(other.visuals.theme.showBars(chest), false);
  assert.equal(first.visuals.theme.showBars(chest), true);
});

const themes = async (path) => Promise.all([
  import('../../public/js/render/' + path),
  import('../../public/js/render-guicheng/' + path),
]);

test('legacy effects share methods but retain per-theme budgets and projectile speeds', async (t) => {
  const [base, reg] = await themes('fx.js');
  const [a, b] = [base, reg].map(({ FxSystem }) =>
    Object.assign(Object.create(FxSystem.prototype), { ctx: { settings: { quality: 'extreme' } } }));
  for (const method of ['particle', '_stepShot', 'number', 'ring', 'zone']) {
    assert.equal(typeof a[method], 'function');
    assert.equal(a[method], b[method]);
  }
  assert.deepEqual([a.maxParticles, b.maxParticles], [2400, 1400]);
  t.after(() => { base.setSimProjectileSpeeds(null); reg.setSimProjectileSpeeds(null); });
  base.setSimProjectileSpeeds({ orb: 7 });
  reg.setSimProjectileSpeeds({ orb: 11 });
  assert.deepEqual([a.projectileSpeed('orb'), b.projectileSpeed('orb'), a.projectileSpeed('orb')], [7, 11, 7]);
  const [core, legacy] = await themes('style.js');
  assert.equal(core.TILEKEY_GLYPH.tile_speedup, undefined);
  assert.equal(legacy.TILEKEY_GLYPH.tile_speedup, 'u');
  assert.equal(legacy.GLYPH.u.mat, 'road');
});

test('board loads, mount corrections and material diagnostics stay local to each theme', async (t) => {
  const [base, reg] = await themes('boardArt.js');
  t.after(() => { base.resetBoardArt(); reg.resetBoardArt(); });
  const first = base.loadBoardArt(null);
  assert.notEqual(first, reg.loadBoardArt(null));
  reg.resetBoardArt();
  assert.equal(first, base.loadBoardArt(null));
  await first;
  const [oldIndex, newIndex] = await themes('vfx/mounts.js');
  const skin = { points: { Hit: { front: { pos: [2, 0, -1] } } } };
  t.after(() => newIndex.setIndexVersion(1));
  newIndex.setIndexVersion(2);
  assert.deepEqual(oldIndex.skinShift(skin), [-2, 0.9, 0]);
  assert.equal(newIndex.skinShift(skin), null);
  const [a, b] = await themes('vfx/materials.js');
  const before = a.fallbackLog();
  b.familyOf('unknown-regulation-shader');
  assert.ok(b.fallbackLog().some(([name]) => name === 'unknown-regulation-shader'));
  assert.deepEqual(a.fallbackLog(), before);
});
