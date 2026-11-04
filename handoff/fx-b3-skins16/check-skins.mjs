#!/usr/bin/env node
// handoff/fx-b3-skins16/check-skins.mjs — the real-browser half of B3: two of the batch's skins played through the
// same `FxWiring` + `OfficialFx` a battle builds (/dev/fx-viewer.html, battle camera), once as the operator's DEFAULT
// unit and once as the skin unit, recording every `ofx.spawn` key per phase. A separate probe replays
// `wiring.unitKeyOf` on a battle-shaped info (`spine` = charId, `skin` = skinId — render/app.js's unitKey shape) to show
// the worn skin outranks the spine fallback, i.e. the skin unit is what a battle actually picks.
//
// Usage: node handoff/fx-b3-skins16/check-skins.mjs --url http://127.0.0.1:3191 [--out handoff/shots]
// Requires the server to be running (PORT=3191 node server/index.js) and CHROME_PATH or the default Windows Chrome.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const BASE = opt('url', 'http://127.0.0.1:3191').replace(/\/$/, '');
const OUT = path.resolve(ROOT, opt('out', 'handoff/shots'));
const CHROME = process.env.CHROME_PATH || 'C:/Users/J1825/AppData/Local/Google/Chrome/Application/chrome.exe';
const W = 1600;
const H = 900;
fs.mkdirSync(OUT, { recursive: true });

// the two skins: one plain (陈「岁红霞」, 20 client keys, no fake projectile) and one with the official
// `_fakeProjectileConfigs` (娜仁图亚「远行前的野餐」, 24 client keys, 2 graphic projectiles)
const CASES = [
  { unit: 'char_010_chen', skin: 'char_010_chen@nian#2', s: 2, skinFile: 'b3-chen-nian-s3.png', defaultFile: 'b3-chen-default-s3.png' },
  { unit: 'char_1016_agoat2', skin: 'char_1016_agoat2@epoque#34', s: 2, skinFile: 'b3-agoat2-epoque34-s3.png', defaultFile: 'b3-agoat2-default-s3.png' },
];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--mute-audio',
    `--window-size=${W},${H}`, '--disable-background-timer-throttling', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));

const qs = new URLSearchParams({ panel: '0', tier: 'full', speed: '1', bg: '#1b2422' });
await page.goto(`${BASE}/dev/fx-viewer.html?${qs}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__fx && (window.__fx.ready || window.__fx.error)', { timeout: 60000 });
const init = await page.evaluate(() => ({ ready: window.__fx.ready, error: window.__fx.error,
  keys: window.__fx.keys ? window.__fx.keys().length : null }));

/** One skill demo of `unitKey` (the default charId or a skin unit key); every `ofx.spawn` key is recorded per phase.
 *  `stopAt` (a frame count of the attack phase) stops the run there and renders that frame — the deterministic
 *  screenshot frame; without it the run goes 60 frames and reports the per-frame particle curve. */
async function run(unitKey, s, stopAt) {
  return page.evaluate(async (u, si, stop) => {
    const fx = window.__fx;
    const wiring = fx.wiring;
    const ofx = wiring.ofx;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    /** Let the library finish loading what the last command spawned (fetch + decode), so the frames below are real. */
    const settle = async () => {
      for (let i = 0; i < 60 && ofx.stats().pending > 0; i++) await sleep(50);
      await sleep(60);
    };
    fx.stopTicker();
    fx.clear();
    wiring.clear();
    ofx.timers = [];
    const phases = {};
    let phase = 'setup';
    const orig = ofx.spawn.bind(ofx);
    ofx.spawn = (k, ...rest) => { (phases[phase] || (phases[phase] = [])).push(String(k).toLowerCase()); return orig(k, ...rest); };
    const demo = await fx.skillDemo(u, { s: si, manual: true });
    const src = fx.skillUnits().src;
    const key = wiring.unitKeyOf(src);
    const frames = [];
    phase = 'windup';                       // 18 frames of wind-up (B0 §③'s recipe)
    for (let i = 0; i < 18; i++) fx.step(1);
    phase = 'on';
    fx.skillCmd('on');
    await settle();
    for (let i = 0; i < 6; i++) fx.step(1);
    phase = 'attack';
    fx.skillCmd('attack');
    await settle();
    const n = stop == null ? 60 : stop;
    for (let i = 0; i < n; i++) {
      if (stop != null && i === n - 1) break;      // the screenshot frame: do not advance past it
      fx.step(1);
      frames.push(ofx.stats().particles);
    }
    if (stop != null) { fx.render(); ofx.spawn = orig; return { rendered: true, frames }; }
    phase = 'render';
    fx.render();
    ofx.spawn = orig;
    const flat = (p) => [...new Set(Object.values(p).flat())].sort();
    return { sid: demo.sid, unitKeyChosen: key, phases,
      spawned: flat(phases), live: fx.liveKeys(true).map((k) => String(k).toLowerCase()).sort(), stats: fx.stats(),
      frames, peak: frames.length ? Math.max(...frames) : 0,
      peakFrame: frames.length ? frames.indexOf(Math.max(...frames)) : 0,
      tile: fx.unitTile(), proj: fx.project(fx.unitTile().col, fx.unitTile().row, 0) };
  }, unitKey, s, stopAt);
}

/** `wiring.unitKeyOf` on the battle-shaped info a battle hands it (render/app.js: spine = charId, skin = skinId). */
async function resolve(unit, skin) {
  return page.evaluate((u, worn) => {
    const w = window.__fx.wiring;
    const info = (extra) => ({ id: 99, spine: u, defId: u, side: 'ally', kind: 'op', ...extra });
    const out = {};
    w.keyCache.clear();
    out.noSkin = w.unitKeyOf({ id: 98, info: info({}) });
    w.keyCache.clear();
    out.worn = w.unitKeyOf({ id: 99, info: info({ skin: worn }) });
    w.keyCache.clear();
    out.unknownSkin = w.unitKeyOf({ id: 97, info: info({ skin: `${u}@nosuch#99` }) });
    w.keyCache.clear();
    return out;
  }, unit, skin);
}

const clipOf = (p) => {
  const width = 1040;
  const height = 640;
  return { x: Math.max(0, Math.min(W - width, Math.round(p.x - width / 2))),
    y: Math.max(0, Math.min(H - height, Math.round(p.y - height / 2))), width, height };
};

const results = [];
for (const c of CASES) {
  const base = await run(c.unit, c.s);
  const baseShot = await run(c.unit, c.s, Math.max(1, base.peakFrame + 1));
  const shotDefault = path.join(OUT, c.defaultFile);
  await page.screenshot({ path: shotDefault, clip: clipOf(base.proj) });
  const worn = await run(c.skin, c.s);
  const wornShot = await run(c.skin, c.s, Math.max(1, worn.peakFrame + 1));
  const shotSkin = path.join(OUT, c.skinFile);
  await page.screenshot({ path: shotSkin, clip: clipOf(worn.proj) });
  const resolution = await resolve(c.unit, c.skin);
  results.push({ unit: c.unit, skin: c.skin, s: c.s, default: base, worn, resolution,
    peaks: { default: base.peak, worn: worn.peak, defaultShot: baseShot.rendered, wornShot: wornShot.rendered },
    shots: { default: path.relative(ROOT, shotDefault), skin: path.relative(ROOT, shotSkin) } });
}

await browser.close();

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').toUpperCase();
const out = { base: BASE, viewer: init, errors, results };
out.shots = Object.fromEntries(results.flatMap((r) => [[r.shots.default, sha(path.join(ROOT, r.shots.default))],
  [r.shots.skin, sha(path.join(ROOT, r.shots.skin))]]));
fs.writeFileSync(path.join(ROOT, 'handoff/fx-b3-skins16/browser-check.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ viewer: init, errors, results: results.map((r) => ({
  unit: r.unit, skin: r.skin, sid: r.default.sid,
  defaultKey: r.default.unitKeyChosen, wornKey: r.worn.unitKeyChosen, resolution: r.resolution,
  defaultSpawned: r.default.spawned, wornSpawned: r.worn.spawned,
  defaultParticles: r.default.stats.particles, wornParticles: r.worn.stats.particles,
  newKeys: r.worn.spawned.filter((k) => !r.default.spawned.includes(k)),
  keptDefault: r.worn.spawned.filter((k) => r.default.spawned.includes(k)),
  shots: r.shots })), shots: out.shots }, null, 1));
process.exitCode = errors.length ? 1 : 0;
