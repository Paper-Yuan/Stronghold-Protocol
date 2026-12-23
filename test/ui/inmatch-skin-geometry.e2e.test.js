// test/ui/inmatch-skin-geometry.e2e.test.js — 局内 UI 皮肤几何回归测试（默认皮肤 vs crimson-troupe）。
// 默认关闭，需 Chrome：SP_E2E=1 node --test test/ui/inmatch-skin-geometry.e2e.test.js
// 未传 SP_BASE 时仿 devices.e2e.test.js 自动启动临时本地服务并在结束后关闭；也可传 SP_BASE 复用已有服务。
//
// 契约（见 docs/UI-SKINS.md）：
//   - 等待 game-mock.js 延迟元素（detail 500ms / settings+collapsed 400ms）挂载后再测量
//   - 逐场景断言非空与实际 data-ui 标记（iso → "iso"；classic → null）
//   - 战斗暂停使用 FINAL_ASSAULT + variant=solo,paused
//   - 双向比对 neutral ↔ crimson-troupe：|ΔX|, |ΔY|, |ΔW|, |ΔH| ≤ 0.5 CSS px，无新增溢出与非预期隐藏
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const RUN = process.env.SP_E2E === '1';
const EXTERNAL_BASE = process.env.SP_BASE || '';
const CHROME = process.env.SP_CHROME || [
  'C:/Users/J1825/AppData/Local/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p));

const TOL = 0.5;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const SELECTOR = [
  '.gm', '.gtop', '.gtop__left', '.gtop__center', '.gtop__right',
  '.gtop__iconbtn', '.enemybtn', '.countdown', '.readybtn',
  '.team', '.team__row', '.bstrip', '.bstrip-scroll', '.bslot',
  '.gm__corner', '.gm__gear', '.gm__effects', '.effect',
  '.shopbar', '.shopbar__row', '.shopbar__tools', '.shopbar__remain',
  '.shopbar__cards', '.shopbar__item', '.lvcard', '.scard', '.scard__ice',
  '.funds', '.funds__hex', '.funds__num', '.funds__label', '.funds__collapse',
  '.shopbar-tab', '.shopbar-tab__btn', '.toolbtn',
  '.modal__box', '.modal__head', '.modal__body', '.modal__actions',
  '.dpanel', '.bpop', '.draft', '.draft__main', '.settle',
].join(', ');

const CASES = [
  { mode: 'iso', classic: false, w: 1280, h: 720, phase: 'PREP', variant: 'shop', expect: '.shopbar__row .scard', minEls: 25 },
  { mode: 'iso', classic: false, w: 1280, h: 720, phase: 'PREP', variant: 'frozen', expect: '.scard.is-frozen', minEls: 25 },
  { mode: 'iso', classic: false, w: 1280, h: 720, phase: 'PREP', variant: 'collapsed', expect: '.shopbar-tab', minEls: 15 },
  { mode: 'iso', classic: false, w: 1280, h: 720, phase: 'PREP', variant: 'detail', expect: '.dpanel', minEls: 25 },
  { mode: 'iso', classic: false, w: 1280, h: 720, phase: 'PREP', variant: 'settings', expect: '.modal__box', minEls: 20 },
  { mode: 'iso', classic: false, w: 1280, h: 720, phase: 'FINAL_ASSAULT', variant: 'solo,paused', expect: '.gm', minEls: 10 },
  { mode: 'iso', classic: false, w: 844, h: 390, phase: 'PREP', variant: 'shop', expect: '.shopbar__row .scard', minEls: 25 },
  { mode: 'iso', classic: false, w: 640, h: 360, phase: 'PREP', variant: 'shop', expect: '.shopbar__row .scard', minEls: 25 },
  { mode: 'classic', classic: true, w: 1280, h: 720, phase: 'PREP', variant: 'shop', expect: '.shopbar__row .scard', minEls: 25 },
  { mode: 'classic', classic: true, w: 1280, h: 720, phase: 'FINAL_ASSAULT', variant: 'solo,paused', expect: '.gm', minEls: 10 },
];

test('in-match skin geometry matches neutral within 0.5px across ISO and classic', { skip: !RUN || !CHROME ? 'set SP_E2E=1 and ensure Chrome is installed' : false }, async () => {
  const { default: puppeteer } = await import('puppeteer-core');
  let srv = null;
  let baseUrl = EXTERNAL_BASE;
  if (!baseUrl) {
    const { startServer } = await import('../../server/index.js');
    srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
    baseUrl = `http://127.0.0.1:${srv.port}`;
  }
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--hide-scrollbars'],
  });
  const diffs = [];
  try {
    for (const c of CASES) {
      const page = await browser.newPage();
      await page.setViewport({ width: c.w, height: c.h });
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.evaluateOnNewDocument((cl) => {
        try {
          const cur = JSON.parse(localStorage.getItem('sp.pref.settings') || '{}');
          cur.classicUi = cl;
          cur.uiSkin = 'neutral';
          localStorage.setItem('sp.pref.settings', JSON.stringify(cur));
        } catch {}
      }, c.classic);
      await page.goto(`${baseUrl}/dev/game-mock.html?shot=1&phase=${c.phase}&variant=${encodeURIComponent(c.variant)}`, {
        waitUntil: 'domcontentloaded',
        timeout: 15000,
      });
      await page.waitForSelector(c.expect, { timeout: 10000 });
      // Wait for target layout to stabilize (two identical snapshots 200ms apart) before baseline comparison
      await page.evaluate(async (sel) => {
        const snap = () => [...document.querySelectorAll(sel)].map((el) => {
          const r = el.getBoundingClientRect();
          return `${Math.round(r.left * 2)},${Math.round(r.top * 2)},${Math.round(r.width * 2)},${Math.round(r.height * 2)}`;
        }).join('|');
        const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));
        const deadline = Date.now() + 5000;
        let prev = snap();
        while (Date.now() < deadline) {
          await waitMs(220);
          const cur = snap();
          if (cur === prev && cur.length > 0) break;
          prev = cur;
        }
      }, SELECTOR);
      await wait(c.variant === 'detail' ? 350 : 120);

      // Measure neutral and crimson-troupe synchronously inside the SAME JS turn
      // so game-mock.js timers cannot mutate DOM classes between the two snapshots.
      const { base, skin, baseToken, skinToken } = await page.evaluate(async (sel) => {
        const snapshot = () => {
          const items = [];
          const seen = new Map();
          for (const el of document.querySelectorAll(sel)) {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (r.width === 0 && r.height === 0 && cs.display === 'none') continue;
            const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.');
            const baseName = `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
            const idx = seen.get(baseName) || 0;
            seen.set(baseName, idx + 1);
            items.push({
              key: `${baseName}[${idx}]`,
              x: r.left, y: r.top, w: r.width, h: r.height,
              overflowX: el.scrollWidth > el.clientWidth + 1,
              vis: cs.visibility,
            });
          }
          const root = document.querySelector('.gm, .draft, .settle');
          return { dataUi: root ? root.getAttribute('data-ui') : null, items };
        };
        const swapSkin = async (id) => {
          for (const link of document.querySelectorAll('link[data-skin-sheet]')) {
            const off = link.getAttribute('data-skin-sheet') !== id;
            if (link.sheet) link.sheet.disabled = off;
            else link.disabled = off;
          }
          if (id) document.body.setAttribute('data-ui-skin', id);
          else document.body.removeAttribute('data-ui-skin');
          void document.body.offsetHeight;
          if (id && !getComputedStyle(document.body).getPropertyValue('--sk-bone').trim()) {
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            void document.body.offsetHeight;
          }
        };
        await swapSkin(null);
        const baseToken = getComputedStyle(document.body).getPropertyValue('--sk-bone').trim();
        const baseSnap = snapshot();
        await swapSkin('crimson-troupe');
        const skinToken = getComputedStyle(document.body).getPropertyValue('--sk-bone').trim();
        const skinSnap = snapshot();
        return { base: baseSnap, skin: skinSnap, baseToken, skinToken };
      }, SELECTOR);

      // Verify crimson-troupe.css is actually active on skin snapshot and absent on neutral snapshot
      assert.equal(baseToken, '', `${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} neutral must not carry --sk-bone`);
      assert.ok(skinToken.length > 0, `${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} crimson-troupe must define --sk-bone`);
      assert.equal(base.dataUi, c.classic ? null : 'iso', `${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} data-ui`);
      assert.ok(base.items.length >= c.minEls, `${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} count ${base.items.length} < ${c.minEls}`);

      const bMap = new Map(base.items.map((n) => [n.key, n]));
      const sMap = new Map(skin.items.map((n) => [n.key, n]));
      for (const [k, b] of bMap) {
        const s = sMap.get(k);
        if (!s) { diffs.push(`${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} ${k}: missing-in-skin`); continue; }
        const dx = +(s.x - b.x).toFixed(2);
        const dy = +(s.y - b.y).toFixed(2);
        const dw = +(s.w - b.w).toFixed(2);
        const dh = +(s.h - b.h).toFixed(2);
        if (Math.abs(dx) > TOL || Math.abs(dy) > TOL || Math.abs(dw) > TOL || Math.abs(dh) > TOL) {
          diffs.push(`${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} ${k}: dx=${dx} dy=${dy} dw=${dw} dh=${dh} base=(${b.x.toFixed(1)},${b.y.toFixed(1)},${b.w.toFixed(1)}x${b.h.toFixed(1)}) skin=(${s.x.toFixed(1)},${s.y.toFixed(1)},${s.w.toFixed(1)}x${s.h.toFixed(1)})`);
        }
        if (!b.overflowX && s.overflowX) diffs.push(`${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} ${k}: new-overflow`);
        if (b.vis !== 'hidden' && s.vis === 'hidden' && !k.includes('scard__ice')) {
          diffs.push(`${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} ${k}: hidden-flip`);
        }
      }
      for (const k of sMap.keys()) {
        if (!bMap.has(k)) diffs.push(`${c.mode} ${c.w}x${c.h} ${c.phase}/${c.variant} ${k}: extra-in-skin`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    await srv?.close();
  }
  assert.deepEqual(diffs, [], `geometry drift detected:\n${diffs.join('\n')}`);
});
