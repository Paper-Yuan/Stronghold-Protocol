import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const chrome = process.env.CHROME_PATH;
test('DUEL room editor: responsive draft, submission and private echo', {
  skip: process.env.SP_E2E !== '1' || !chrome || !existsSync(chrome), timeout: 120000,
}, async () => {
  const { startServer } = await import('../../server/index.js');
  const puppeteer = (await import('puppeteer-core')).default;
  const srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: chrome, headless: true,
      args: ['--no-proxy-server', '--explicitly-allowed-ports=' + srv.port] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.setViewport({ width: 1440, height: 900 });
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('sp.name', 'DeckTester');
      sessionStorage.setItem('sp.entered', '1');
    });
    await page.goto(srv.url + '/');
    await page.waitForFunction(async () => (await import('/js/net.js')).net.status === 'online');
    const request = (type, args) => page.evaluate(async (t, body) => {
      await (await import('/js/net.js')).net.request(t, body);
    }, type, args);
    await request('room.create', { mode: 'coop', difficulty: 'NORMAL' });
    await page.waitForSelector('.rs-top');
    assert.equal(await page.$('.dx-entry'), null);
    await request('room.leave', {});
    await request('room.create', { mode: 'coop', difficulty: 'DUEL' });
    const click = async (selector) => {
      await page.waitForSelector(selector, { visible: true });
      await page.click(selector);
    };
    // 同盟通讯是房间里的浮层（position: fixed，可拖到任意位置；默认位置会压住房间顶栏）。它与构筑编辑器无关，
    // 但会挡住 `.dx-entry` 的命中区（568×320 实测：入口 119,6,44,44 的中心落在 .spchat__title 上）。测试不依赖
    // 这个浮层，所以每次点入口前先把它折起来；浮层压住顶栏本身就是既有现象，不在本片修。
    const closeChat = () => page.evaluate(() => {
      const fold = document.querySelector('.spchat__panel:not([hidden]) .spchat__fold');
      if (fold && fold.offsetParent) fold.click();
    });
    await closeChat();
    await click('.dx-entry');
    await page.waitForSelector('.dx-field');
    await page.select('.dx-field', 'yanShip');
    const type = '.dx-filters select:nth-of-type(2)';
    const field = '.dx-filters select:first-of-type';
    await page.select(type, 'chess');
    await page.waitForFunction(() => document.querySelectorAll('.dx-card').length === 219);
    await click('.dx-list .dx-card');
    assert.match(await page.$eval('.dx-details', (el) => el.textContent), /特殊召唤/);
    await page.select(type, 'equipSpell');
    await page.select(field, 'yanShip');
    await page.waitForFunction(() => document.querySelectorAll('.dx-card').length === 2);
    await click('.dx-list .dx-card');
    assert.match(await page.$eval('.dx-profile', (el) => el.textContent), /盟约装备魔法/);
    assert.match(await page.$eval('.dx-details', (el) => el.textContent), /炎佑指示物/);
    await page.select(field, 'generic');
    await page.waitForFunction(() => document.querySelectorAll('.dx-card').length === 68);
    await click('.dx-list .dx-card');
    assert.match(await page.$eval('.dx-profile', (el) => el.textContent), /泛用装备魔法/);
    assert.match(await page.$eval('.dx-details', (el) => el.textContent), /法术抗性上升20/);
    await page.select(type, '');
    await page.select(field, '');
    await page.type('.dx-filters input', '岁序旧约');
    await page.hover('.dx-list .dx-card');
    await page.waitForFunction(() => document.querySelector('.dx-profile h2')?.textContent === '岁序旧约');
    assert.match(await page.$eval('.dx-details', (el) => el.textContent), /炎佑指示物/);
    const count = (n) => page.waitForFunction((size) => document.querySelectorAll('.dx-grid button').length === size, {}, n);
    const right = (selector) => page.click(selector, { button: 'right' });
    const drag = async (from, to) => {
      const center = (selector) => page.$eval(selector, (el) => {
        const r = el.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
      await page.mouse.move(...await center(from));
      await page.mouse.down();
      await page.mouse.move(...await center(to), { steps: 12 });
      await page.mouse.up();
    };
    await drag('.dx-list .dx-card', '.dx-grid');
    await count(1);
    await page.$eval('.dx-grid button', (el) => el.dispatchEvent(new PointerEvent('contextmenu', {
      pointerType: 'touch', bubbles: true, cancelable: true,
    })));
    assert.equal(await page.$$eval('.dx-grid button', (nodes) => nodes.length), 1);
    await right('.dx-list .dx-card');
    await count(2);
    await right('.dx-list .dx-card');
    await right('.dx-grid button');
    await count(1);
    await drag('.dx-grid button', '.dx-list');
    await count(0);
    await click('.dx-list .dx-row button:last-child:not(:disabled)');
    await page.waitForSelector('.dx-grid button');
    await page.$eval('.dx-filters input', (input) => input.select());
    await page.keyboard.press('Backspace');
    await page.waitForFunction(() => document.querySelectorAll('.dx-list .dx-card').length === 436);
    await click('.dx-editor .dx-actions button:nth-child(2)');
    await page.waitForFunction(() => document.querySelectorAll('.dx-grid button').length === 40);
    const order = () => page.$$eval('.dx-grid button', (els) => els.map((el) => el.textContent));
    const before = await order();
    const other = before.findIndex((name) => name !== before[0]);
    await drag('.dx-grid button', '.dx-grid button:nth-child(' + (other + 1) + ')');
    assert.equal((await order())[other], before[0]);
    await click('.dx-editor header button');
    assert.deepEqual(await order(), before);
    await click('.dx-actions button:nth-child(3)');
    assert.notDeepEqual(await order(), before);
    await click('.dx-editor header button');
    assert.deepEqual(await order(), before);
    await click('.dx-grid button');
    await click('.dx-editor .dx-profile + div button');
    await page.waitForSelector('.dx-warn');
    await click('.dx-editor header button');
    await page.waitForSelector('.dx-ok');
    for (const [width, height] of [[1440, 900], [1024, 768], [1024, 600], [915, 412], [844, 390], [667, 375], [568, 320]]) {
      await page.setViewport({ width, height });
      for (const pane of width < 980 ? [1, 2, 3] : [0]) {
        if (pane) await click('.dx-editor nav button:nth-child(' + pane + ')');
        const issues = await page.evaluate(() => [...document.querySelectorAll('.dx-editor, .dx-editor section, .dx-editor button, .dx-editor select, .dx-editor input')]
          .filter((el) => el.clientWidth && (el.scrollWidth > el.clientWidth + 1 || el.offsetHeight < 44 || el.offsetWidth < 44))
          .map((el) => [el.className, el.clientWidth, el.scrollWidth, el.offsetHeight]).slice(0, 5));
        assert.deepEqual(issues, [], width + ' / ' + pane + ' ' + JSON.stringify(issues));
        if (pane === 2) {
          const visible = await page.$eval('.dx-grid button', (el) => {
            const rect = el.getBoundingClientRect();
            return rect.bottom <= innerHeight && rect.right < innerWidth * .7;
          });
          assert.ok(visible, 'deck visible beside controls at ' + width);
          assert.ok(await page.$$eval('.dx-grid button', (buttons) =>
            buttons.every((el) => el.scrollHeight <= el.clientHeight + 1)), 'card rows fit at ' + width);
        }
        if (pane) assert.ok(await page.$eval('.dx-grid', (el) => el.clientWidth > 0));
        if (process.env.DUEL_EDITOR_SHOTS) await page.screenshot({ path: process.env.DUEL_EDITOR_SHOTS + width + '-' + pane + '.png' });
      }
    }
    // Swipe across card faces in the narrowest landscape grid. A scroll must
    // neither reorder cards nor activate the desktop context-menu shortcut.
    const touch = await page.createCDPSession();
    const original = await order();
    const swipe = (type, y) => touch.send('Input.dispatchTouchEvent', {
      type, touchPoints: y ? [{ x: 80, y }] : [],
    });
    await swipe('touchStart', 274);
    for (const y of [245, 195, 145, 95]) await swipe('touchMove', y);
    await swipe('touchEnd');
    await page.waitForFunction(() => document.querySelector('.dx-grid').scrollTop > 0);
    assert.deepEqual(await order(), original);
    await touch.detach();
    await page.setViewport({ width: 320, height: 568 });
    await page.waitForSelector('.rotate-hint', { visible: true });
    await page.waitForSelector('.dx-editor', { hidden: true });
    assert.equal(await page.$('.rotate-hint .dx-portrait'), null);
    await page.setViewport({ width: 568, height: 320 });
    await page.waitForSelector('.dx-editor[open] .dx-profile', { visible: true });
    assert.equal(await page.$$eval('.dx-grid button', (nodes) => nodes.length), 40);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.dx-editor', { hidden: true });
    if (process.env.DUEL_EDITOR_SHOTS) await page.screenshot({ path: process.env.DUEL_EDITOR_SHOTS + 'room.png' });
    await closeChat();
    await click('.dx-entry');
    await click('.dx-actions button:first-child');
    await page.waitForSelector('.dx-ok');
    await click('.dx-editor header button');
    await page.waitForFunction(() => document.querySelectorAll('.dx-grid button').length === 40);
    await click('.dx-editor header .dx-primary:not(:disabled)');
    await page.waitForFunction(async () => (await import('/js/store.js')).store.get().room.myDeck?.length === 40);
    await page.waitForSelector('.dx-editor header .dx-primary:disabled');
    await click('.dx-editor header button:last-child');
    await page.setViewport({ width: 1280, height: 720 });
    await closeChat();
    await click('.dx-entry');
    await page.waitForSelector('.dx-grid button:nth-child(40)');
    assert.equal(await page.$eval('.dx-field', (el) => el.value), 'yanShip');
    await page.select('.dx-field + select', 'victoriaShip');
    // 大盟约数量不限：第三个字段能在编辑器里加进来（选择行自动长出一格），清掉后回到两字段三格
    await page.waitForFunction(() => document.querySelectorAll('.dx-field').length === 3);
    await page.select('.dx-field:nth-of-type(3)', 'steadShip');
    await page.waitForFunction(() => document.querySelectorAll('.dx-field').length === 4);
    assert.deepEqual(await page.$$eval('.dx-field', (els) => els.map((el) => el.value)),
      ['yanShip', 'victoriaShip', 'steadShip', '']);
    await page.select('.dx-field:nth-of-type(3)', '');
    await page.waitForFunction(() => document.querySelectorAll('.dx-field').length === 3);
    await click('.dx-actions button:nth-child(2)');
    await click('.dx-editor header .dx-primary:not(:disabled)');
    await page.waitForFunction(async () => (await import('/js/store.js')).store.get().room.myDeckFields?.length === 2);
    const saved = () => page.evaluate(async () => {
      const room = (await import('/js/store.js')).store.get().room;
      return [room.myDeckFields, room.myDeck];
    });
    const submitted = await saved();
    assert.deepEqual(submitted[0], ['yanShip', 'victoriaShip']);
    await page.reload();
    await closeChat();
    await click('.dx-entry');
    await page.waitForSelector('.dx-editor header .dx-primary:disabled');
    assert.deepEqual(await saved(), submitted);
    await page.setViewport({ width: 568, height: 320 });
    for (const code of ['en', 'ja', 'ko', 'zh-TW']) {
      assert.equal(await page.evaluate(async (lang) => (await import('/js/ui/lang.js')).switchLang(lang), code), code);
      for (const i of [1, 2, 3]) {
        await click('.dx-editor nav button:nth-child(' + i + ')');
        if (i === 1) {
          const names = await page.$$eval('.dx-list .dx-card', (rows) => rows.slice(0, 12).map((el) => el.textContent));
          assert.ok(names.some((name) => name.includes('岁序帖')));
        }
        const overflow = await page.$$eval('.dx-editor, .dx-editor section, .dx-editor header, .dx-editor nav, .dx-editor button',
          (nodes) => nodes.filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map((el) => el.className));
        assert.deepEqual(overflow, [], code + ' / ' + i + ' ' + overflow.join(','));
        if (process.env.DUEL_EDITOR_SHOTS) await page.screenshot({ path: process.env.DUEL_EDITOR_SHOTS + code + i + '.png' });
      }
      assert.deepEqual(await saved(), submitted);
    }
    await page.setViewport({ width: 1280, height: 720 });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.dx-editor', { hidden: true });
    await click('.rs-exit');
    await page.waitForFunction(() => !document.querySelector('.dx-entry'));
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.close();
  }
});
