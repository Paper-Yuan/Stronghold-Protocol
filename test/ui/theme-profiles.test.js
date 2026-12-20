// Contract test: THEME_PROFILES in shared/uiTheme.js is the single source of truth
// for the built-in shell UI profiles (classic / iso), separate from spTheme 1 packs.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILTIN_ID,
  OFFICIAL_THEMES,
  DEFAULT_THEME_PROFILE_ID,
  THEME_PROFILES,
  themeProfileById,
  activeThemeProfile,
} from '../../shared/uiTheme.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ISO_DIR = path.join(ROOT, 'public', 'css', 'iso-skin');
const INDEX_HTML = path.join(ROOT, 'public', 'index.html');

test('THEME_PROFILES stays separate from spTheme 1 BUILTIN_ID and OFFICIAL_THEMES', () => {
  assert.equal(DEFAULT_THEME_PROFILE_ID, 'iso');
  assert.equal(themeProfileById('iso'), THEME_PROFILES.iso);
  assert.equal(themeProfileById('classic'), THEME_PROFILES.classic);
  assert.equal(themeProfileById(BUILTIN_ID), null);
  assert.equal(themeProfileById('__proto__'), null);
  assert.equal(themeProfileById(null), null);
  for (const row of OFFICIAL_THEMES) {
    assert.equal(themeProfileById(row.id), null, `official pack ${row.id} is not a shell profile`);
  }
});

test('activeThemeProfile matches classicUi fallback semantics', () => {
  assert.equal(activeThemeProfile({ classicUi: true }), THEME_PROFILES.classic);
  assert.equal(activeThemeProfile({ classicUi: false }), THEME_PROFILES.iso);
  assert.equal(activeThemeProfile({}), THEME_PROFILES.iso);
  assert.equal(activeThemeProfile(null), THEME_PROFILES.iso);
  assert.equal(activeThemeProfile({ classicUi: 'yes' }), THEME_PROFILES.iso);
  assert.equal(THEME_PROFILES.classic.dataUi, null);
  assert.equal(THEME_PROFILES.iso.dataUi, 'iso');
});

test('THEME_PROFILES.iso accounts for every css file in public/css/iso-skin/', () => {
  const disk = fs.readdirSync(ISO_DIR).filter((f) => f.endsWith('.css')).sort();
  const active = THEME_PROFILES.iso.css;
  const deferred = THEME_PROFILES.iso.deferredCss;
  const declared = [...active, ...deferred];

  assert.equal(new Set(declared).size, declared.length, 'no duplicate entries across css and deferredCss');
  assert.deepEqual([...declared].sort(), disk, 'every iso-skin css file must be listed in css or deferredCss');
});

test('public/index.html iso-skin links match THEME_PROFILES.iso.css in exact order', () => {
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  const linked = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="\/css\/iso-skin\/([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(linked, [...THEME_PROFILES.iso.css]);

  // Explicit cascade invariants inside the profile definition itself
  const order = THEME_PROFILES.iso.css;
  assert.ok(order.indexOf('ark-fonts.css') < order.indexOf('game.css'));
  assert.equal(order[order.length - 1], 'official-pages.css', 'official-pages.css must stay last');
});

test('public/shared/uiTheme.js stays in sync with shared/uiTheme.js', () => {
  const src = fs.readFileSync(path.join(ROOT, 'shared', 'uiTheme.js'));
  const dst = fs.readFileSync(path.join(ROOT, 'public', 'shared', 'uiTheme.js'));
  assert.ok(src.equals(dst), 'run node tools/sync-static-web.mjs to update public/shared/uiTheme.js');
});
