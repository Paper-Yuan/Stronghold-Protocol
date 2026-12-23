// devtools/check-duelx-leak.mjs — 决斗模拟（DUEL）界面的**零泄漏**自查（S4 A3）。
//
// 一个独立的小脚本，只证明一件事：`public/css/screens/duelx.css` 与 `public/js/ui/duelx/*` 这一整套界面
// **只在决斗房存在**，官方房一个元素都不命中、一条规则都不生效。
//
// 判据（两间房各一遍，同一份页面探针）：
//   官方房（NORMAL，官方数据）：
//     ① DOM 里 `[class*="duelx"]` 的元素数 = 0；
//     ② `duelx.css` 的**每一条**规则：递归遍历 `document.styleSheets`（含 @media / @supports / @layer 分组），
//        把选择器里的伪元素去掉后 `document.querySelectorAll(sel)` 的命中数 = 0。
//   决斗房（DUEL）：
//     ③ `[class*="duelx"]` 的元素数 > 0（证明样式表真的加载了、探针不是瞎的），且**全部**落在 `.duelx-host`
//        （插件自己的锚点）里面 —— 「泄漏仅底栏自身」。
//     ④ 同样的规则遍历在这里必须**有**命中（≥1 条），否则 ② 的 0 是空转（样式表没加载也会是 0）。
//
// 跑法（服务端要先起来，脚本自己不起服务）：
//     $env:PORT='3020'; node server/index.js                       # 另开一个终端
//     $env:SP_BASE='http://127.0.0.1:3020'; node devtools/check-duelx-leak.mjs
//   可选环境变量：SP_CHROME / SP_BASE / SP_VIEWPORT（缺省 1280x800）/ SP_ONLY（duel,normal）/ SP_DRIVE_TIMEOUT
//
// 退出码：0 = 全部判据成立；1 = 有泄漏或探针没跑起来（缺样式表 / 缺底栏）。
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CHROME_CANDIDATES = [
  process.env.SP_CHROME,
  process.env.CHROME_PATH,
  'C:/Users/J1825/AppData/Local/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => existsSync(p)) || CHROME_CANDIDATES[0];
const BASE = process.env.SP_BASE || 'http://127.0.0.1:3000';
const DRIVE_TIMEOUT = Math.max(20000, Number(process.env.SP_DRIVE_TIMEOUT) || 120000);
const [VW, VH] = (process.env.SP_VIEWPORT || '1280x800').split('x').map((n) => Math.round(Number(n) || 0));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 两间房：决斗房（应该命中，但只命中底栏自己）与官方房（应该一条都不命中）。 */
const ROOMS = [
  { id: 'duel', difficulty: 'DUEL' },
  { id: 'normal', difficulty: 'NORMAL', version: 'act2autochess' },
];
const ONLY = (process.env.SP_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const RUNS = ONLY.length ? ROOMS.filter((r) => ONLY.includes(r.id)) : ROOMS;

/** 阶段 / 屏幕 / 两套底栏——走流程只要这几个判断。 */
const OBSERVE = () => {
  const q = (s) => document.querySelector(s);
  const st = globalThis.__SP__?.store?.get?.() || {};
  return {
    phase: st.match?.public?.phase ?? null,
    screen: q('.screen.draft') ? 'draft' : q('.screen.brief') ? 'brief' : q('.gm__hud') ? 'game' : q('.rs-pill') ? 'room' : 'other',
    roomStart: !!q('.rs-go') && !q('.rs-go')?.disabled,
    briefGo: !!q('.brief-go'),
    draftConfirm: !!q('.draft-confirm') && !q('.draft-confirm')?.disabled,
    bar: !!(q('.duelx-root') || q('.shopbar')),
  };
};

/**
 * 零泄漏探针：DOM 侧的 `[class*="duelx"]` 统计 + `duelx.css` 每条规则的选择器命中数。
 * 只看 duelx.css 这一张表（别的表不在本切片的判据里）；伪元素先剥掉再查询，否则 `::before` 会抛 SyntaxError。
 */
const LEAK_PROBE = () => {
  const stripPseudoEl = (sel) => sel.replace(/::?(before|after|first-line|first-letter|selection|placeholder|marker|backdrop)\b/g, '');
  const sheets = [];
  const ruleHits = [];
  let rules = 0;
  let invalid = 0;
  const walk = (list, cond) => {
    for (const r of list) {
      // 分组规则（@media / @supports / @layer）：没有 selectorText，递归进去（条件文案带出去，报告里能看懂）
      if (!r.selectorText && r.cssRules) { walk(r.cssRules, [...cond, r.conditionText || r.name || `type${r.type}`]); continue; }
      if (!r.selectorText) continue;
      rules++;
      const bare = stripPseudoEl(r.selectorText);
      let count = 0;
      try { count = document.querySelectorAll(bare).length; } catch { invalid++; continue; }
      if (count > 0) {
        const el = document.querySelector(bare);
        ruleHits.push({
          selector: r.selectorText, cond: cond.join(' ') || null, count,
          html: (el?.outerHTML || '').replace(/\s+/g, ' ').slice(0, 140),
        });
      }
    }
  };
  for (const sheet of document.styleSheets) {
    const href = sheet.href || '';
    if (!/screens\/duelx\.css/.test(href)) continue;
    sheets.push(href.replace(location.origin, ''));
    try { walk(sheet.cssRules, []); } catch (err) { sheets.push(`(unreadable: ${err?.message || err})`); }
  }

  // DOM 侧：class 含 duelx 的元素，以及它们是不是都在插件自己的锚点（.duelx-host）里
  const host = document.querySelector('.duelx-host');
  const all = [...document.querySelectorAll('[class*="duelx"]')];
  const insideHost = host ? all.filter((el) => host === el || host.contains(el)) : [];
  const outside = all.filter((el) => !insideHost.includes(el)).map((el) => ({
    tag: el.tagName, cls: el.getAttribute('class') || '',
    path: (() => { const p = []; let n = el; for (let i = 0; n && i < 4; i++, n = n.parentElement) p.unshift(`${n.tagName.toLowerCase()}${n.className && typeof n.className === 'string' ? `.${n.className.trim().split(/\s+/).join('.')}` : ''}`); return p.join(' > '); })(),
  }));

  const priv = globalThis.__SP__?.store?.get?.()?.match?.private ?? null;
  const pub = globalThis.__SP__?.store?.get?.()?.match?.public ?? null;
  return {
    url: location.href.replace(location.origin, ''),
    phase: pub?.phase ?? null, modeId: pub?.modeId ?? null, difficulty: pub?.difficulty ?? null,
    bar: { duelx: !!document.querySelector('.duelx-root'), shopbar: !!document.querySelector('.shopbar') },
    funds: priv?.funds ?? null,
    sheets,
    rules,
    invalidSelectors: invalid,
    ruleHits,
    dom: { total: all.length, host: !!host, insideHost: insideHost.length, outside: outside.length, outsideSample: outside.slice(0, 8) },
  };
};

async function enterLobby(page, tag) {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await wait(1600);
  const inLobby = () => page.evaluate(() => !!document.querySelector('.lobby-screen, .mode-card'));
  for (let i = 0; i < 3; i++) {
    if (await inLobby()) return true;
    await page.evaluate(async (name) => {
      const el = document.querySelector('.title-login input, input[type="text"]');
      if (el && !el.value) {
        const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
        if (desc?.set) desc.set.call(el, name); else el.value = name;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 150));
      const btns = [...document.querySelectorAll('button')];
      const btn = btns.find((b) => /^开始$|^进入$/.test((b.textContent || '').trim())) || btns.find((b) => /开始|进入/.test(b.textContent || ''));
      btn?.click();
    }, tag);
    await wait(2200);
  }
  return inLobby();
}

async function clickOne(page, selectors) {
  return page.evaluate((list) => {
    for (const sel of list) {
      const el = document.querySelector(sel);
      if (el && !el.disabled) { el.click(); return sel; }
    }
    return null;
  }, selectors);
}

/** 走到第一帧带底栏的局内画面（与 render-check-duel-room.mjs 的 driveToBar 同一条流程）。 */
async function driveToBar(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < DRIVE_TIMEOUT) {
    const st = await page.evaluate(OBSERVE);
    if (st.bar) return { ok: true, st, ms: Date.now() - t0 };
    if (!st.phase && st.roomStart) await clickOne(page, ['.rs-go:not([disabled])', '.rs-go']);
    else if (st.phase === 'INFO_CHECK') await clickOne(page, ['.brief-go']);
    else if (st.phase === 'CUSTOM_CHECK') await clickOne(page, ['.brief-go']);
    else if (st.phase === 'BAND_DRAFT') await clickOne(page, st.draftConfirm ? ['.draft-confirm'] : ['.dband:not(.is-taken)']);
    else if (st.phase === 'SP_DRAFT') await clickOne(page, ['.spick:not([disabled])', '.spcard', '.sp-draft__card']);
    await wait(700);
  }
  return { ok: false, st: await page.evaluate(OBSERVE), ms: Date.now() - t0 };
}

const report = {};
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'] });
for (const cfg of RUNS) {
  const tag = `leak-${cfg.id}-${Math.floor(Math.random() * 900 + 100)}`;
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  try {
    await page.setViewport({ width: VW, height: VH, deviceScaleFactor: 1, hasTouch: VW <= 900, isMobile: VW <= 900 });
    console.log(`\n=== ${cfg.id} (${cfg.difficulty}) ${VW}x${VH} ===`);
    const lobby = await enterLobby(page, tag);
    if (!lobby) throw new Error('no lobby');
    const created = await page.evaluate(async ({ difficulty, version }) => {
      try {
        const { net } = await import('/js/net.js');
        const req = { mode: 'solo', difficulty };
        if (version) req.version = version;
        const r = await net.request('room.create', req);
        return { t: r?.t ?? null, code: r?.code ?? null };
      } catch (e) { return { error: String(e?.message || e) }; }
    }, { difficulty: cfg.difficulty, version: cfg.version || null });
    console.log('  room.create:', JSON.stringify(created));
    await page.waitForFunction(() => !!document.querySelector('.rs-pill') || !!document.querySelector('.rs-go') || !!globalThis.__SP__?.store?.get?.()?.room, { timeout: 20000, polling: 250 });
    await wait(800);
    const drove = await driveToBar(page);
    if (!drove.ok) throw new Error(`no bar (phase ${drove.st?.phase}, screen ${drove.st?.screen})`);
    // 底栏入场动画 620ms + 合并池的异步拉取（决斗房）：等页面安静下来再采样
    await wait(1800);
    const probe = await page.evaluate(LEAK_PROBE);
    report[cfg.id] = { cfg, probe, errors: errors.filter((e) => !/fonts\.|favicon|Failed to load resource/i.test(e)) };
    console.log('  probe:', JSON.stringify({
      modeId: probe.modeId, difficulty: probe.difficulty, bar: probe.bar,
      sheets: probe.sheets, rules: probe.rules, invalidSelectors: probe.invalidSelectors,
      dom: probe.dom, ruleHits: probe.ruleHits.length,
    }));
  } catch (e) {
    report[cfg.id] = { cfg, error: String(e?.message || e), errors };
    console.log('  THROW:', String(e?.stack || e));
  }
  await ctx.close();
}
await browser.close();

// ---- 判定 -------------------------------------------------------------------
const duel = report.duel || null;
const normal = report.normal || null;
const checked = (r) => !!r && !!r.probe && !r.error;

// 探针自身是否可信：样式表找到了、规则数不为 0（否则「0 命中」是空转）
const probeSane = (r) => checked(r) && (r.probe.sheets || []).some((s) => /screens\/duelx\.css$/.test(s)) && r.probe.rules >= 20;
// 官方房：一个元素都不许有、一条规则都不许命中
const okNormal = !normal ? null : (probeSane(normal) && normal.probe.dom.total === 0 && normal.probe.ruleHits.length === 0);
// 决斗房：底栏在、规则真的命中（≥1）、而所有 duelx 元素都只在自己锚点里
const okDuel = !duel ? null : (probeSane(duel) && duel.probe.bar.duelx === true && duel.probe.ruleHits.length >= 1
  && duel.probe.dom.total > 0 && duel.probe.dom.outside === 0 && duel.probe.dom.host === true);
const ok = okNormal !== false && okDuel !== false && (okNormal !== null || okDuel !== null);

const facts = (r, label) => (!r ? `${label}: 本轮没跑`
  : r.error ? `${label}: 失败（${r.error}）`
    : `${label}: 样式表 ${JSON.stringify(r.probe.sheets)}、规则 ${r.probe.rules} 条（无效选择器 ${r.probe.invalidSelectors}）、`
      + `命中规则的条数 ${r.probe.ruleHits.length}、DOM [class*=duelx] ${r.probe.dom.total} 个（锚点外 ${r.probe.dom.outside} 个）`);

console.log('\nchecks:', JSON.stringify({
  ok, okDuel, okNormal,
  duel: duel?.probe ? { rules: duel.probe.rules, ruleHits: duel.probe.ruleHits.length, dom: duel.probe.dom } : null,
  normal: normal?.probe ? { rules: normal.probe.rules, ruleHits: normal.probe.ruleHits, dom: normal.probe.dom } : null,
  errors: Object.fromEntries(Object.entries(report).map(([k, v]) => [k, v.errors?.length ?? 0])),
}));

console.log(`LEAK: ${okDuel === null ? 'SKIP' : (okDuel ? 'PASS' : 'FAIL')} 决斗房 —— ${facts(duel, 'duel')}`);
console.log(`LEAK: ${okNormal === null ? 'SKIP' : (okNormal ? 'PASS' : 'FAIL')} 官方房 —— ${facts(normal, 'normal')}`);
if (normal?.probe?.ruleHits?.length) {
  console.log('  官方房命中的规则（都算泄漏）：');
  for (const h of normal.probe.ruleHits.slice(0, 20)) console.log(`    - ${h.selector}${h.cond ? `  @${h.cond}` : ''}  ×${h.count}  ${h.html}`);
}
if (normal?.probe?.dom?.total) {
  console.log('  官方房的 duelx 元素（都算泄漏）：');
  for (const o of normal.probe.dom.outsideSample) console.log(`    - ${o.tag} .${o.cls}  ${o.path}`);
}
if (duel?.probe?.dom?.outside) {
  console.log('  决斗房锚点外的 duelx 元素（泄漏）：');
  for (const o of duel.probe.dom.outsideSample) console.log(`    - ${o.tag} .${o.cls}  ${o.path}`);
}
console.log('RESULT:', ok
  ? `OK — 官方房：${normal?.probe ? `${normal.probe.dom.total} 个 duelx 元素、${normal.probe.rules} 条规则 0 命中` : '跳过'}；决斗房：${duel?.probe ? `${duel.probe.dom.total} 个 duelx 元素全部在 .duelx-host 里（锚点外 0 个）、${duel.probe.ruleHits.length} 条规则命中` : '跳过'}`
  : 'FAILED — 见上面的 LEAK 两行与泄漏清单');
process.exit(ok ? 0 : 1);
