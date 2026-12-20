import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const chrome = process.env.CHROME_PATH;
test('DUEL deck library: save an edited example, create a room and switch decks', {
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
    const click = async (selector) => {
      await page.waitForSelector(selector, { visible: true });
      await page.click(selector);
    };
    const library = '.dx-library-open';
    const examples = '.dx-shelves > div:last-child';
    const local = '.dx-shelves > div:first-of-type .dx-slot';
    await click('.oh-extra__btn');
    await click('[data-ext="duel"]');
    await click(library);
    await click(examples + ' .dx-slot footer button:nth-child(2)');
    await click('.dx-actions button:nth-child(3)');
    await page.type('.dx-save input', 'Library E2E');
    await click('.dx-save button:not(:disabled)');
    await page.waitForSelector(local + ' strong');
    assert.equal(await page.$eval(local + ' strong', (el) => el.textContent), 'Library E2E');
    const [saved] = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('sp.pref.duel.decks.'));
      return JSON.parse(localStorage.getItem(key));
    });
    assert.equal(saved.deck.length, 40);
    await click(local + ' .dx-primary:not(:disabled)');
    await page.waitForSelector('.dx-editor', { hidden: true });
    await click('.ext-foot__start:not(:disabled)');
    const echo = async (fields, deck) => {
      await page.waitForFunction(async (expected) => {
        const room = (await import('/js/store.js')).store.get().room;
        return JSON.stringify(room?.myDeckFields) === JSON.stringify(expected) && room.myDeck?.length === 40;
      }, {}, fields);
      const room = await page.evaluate(async () => (await import('/js/store.js')).store.get().room);
      assert.equal(room.difficulty, 'DUEL');
      if (deck) assert.deepEqual(room.myDeck, deck);
      assert.ok(room.seats.every((s) => !s || (!('deck' in s) && !('deckFields' in s))));
    };
    await echo(saved.fields, saved.deck);
    await click(library);
    await page.waitForSelector(local + '[data-current="true"]');
    await click(examples + ' .dx-slot:nth-child(2) .dx-primary:not(:disabled)');
    await echo(['swiftShip']);
    await click(library);
    await click(local + ' .dx-primary:not(:disabled)');
    await echo(saved.fields, saved.deck);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.close();
  }
});
