import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';

const chrome = process.env.CHROME_PATH;
test('DUEL defense trap pool and battle HUD across landscape viewports', {
  skip: process.env.SP_E2E !== '1' || !chrome || !existsSync(chrome), timeout: 120000,
}, async () => {
  const { startServer } = await import('../../server/index.js');
  const puppeteer = (await import('puppeteer-core')).default;
  const srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: chrome, headless: true, pipe: true,
      args: ['--enable-gpu', '--no-proxy-server', '--explicitly-allowed-ports=' + srv.port] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.setViewport({ width: 1440, height: 900 });
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('sp.name', '决斗者');
      sessionStorage.setItem('sp.entered', '1');
    });
    const style = process.env.DUEL_STYLE || 'fusion';
    await page.goto(srv.url + (style === 'fusion' ? '/' : '/?duelStyle=' + style));
    await page.waitForFunction(async () => (await import('/js/net.js')).net.status === 'online');
    const request = (type, args) => page.evaluate(async (t, body) => {
      await (await import('/js/net.js')).net.request(t, body);
    }, type, args);
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    await request('room.create', { mode: 'solo', difficulty: 'DUEL' });
    await page.waitForSelector('.rs-go:not(:disabled)');
    await page.click('.rs-go');
    await page.waitForSelector('.brief-go');
    assert.equal(await page.$('.brief-sec--core, .brief-sec--addon'), null);
    await page.click('.brief-go');
    await page.waitForFunction(() => {
      const q = (s) => document.querySelector(s);
      const phase = globalThis.__SP__?.store.get().match?.public?.phase;
      if (phase === 'BAND_DRAFT') (q('.draft-confirm:not(:disabled)') || q('.dband:not(.is-taken)'))?.click();
      if (phase === 'SP_DRAFT') q('.spick:not(:disabled)')?.click();
      return phase === 'PREP' && !!q('.duelx-root');
    }, { polling: 500, timeout: 45000 });
    await page.waitForSelector('.duelx-card');
    assert.equal(await page.$eval('.gm', (el) => el.dataset.duelStyle), style);
    await page.waitForFunction(() => globalThis.__SP_VIEW__?.kind === 'engine' && !document.querySelector('.gm__loading'), { timeout: 45000 });
    const status = await page.evaluate(() => {
      const p = globalThis.__SP__.store.get().match.private;
      return { bonds: p.bonds, effects: p.duel.effects, hand: p.hand.filter(Boolean).map((c) => c.kind) };
    });
    assert.equal(await page.$('.team__build-bonds'), null);
    assert.equal(status.bonds.length, 0);
    assert.ok(status.effects.every((ef) => ['operatorCard', 'normalSpell', 'setTrap', 'placeSpell', 'yanReplace'].includes(ef.op.kind)));
    const shots = process.env.DUEL_MATCH_SHOTS;
    if (shots) mkdirSync(shots, { recursive: true });
    assert.equal(await page.$('.duelx-wave'), null);
    await page.click('[data-testid="check-player"]');
    await page.waitForSelector('.edrawer', { visible: true });
    await page.click('.edrawer .tabs button:nth-child(2)');
    await page.waitForSelector('.edrawer .erow', { visible: true });
    await page.click('.edrawer .erow');
    await page.waitForSelector('.dpanel', { visible: true });
    if (shots) {
      await wait(550);
      await page.screenshot({ path: shots + 'enemy.png' });
    }
    await page.click('.dpanel__close');
    await page.waitForSelector('.dpanel', { hidden: true });
    await page.click('.edrawer__close');
    await page.waitForSelector('.edrawer', { hidden: true });
    if (status.hand.includes('chess')) {
      const move = await page.evaluate(() => {
        const { store, data } = globalThis.__SP__;
        const match = store.get().match;
        const p = match.private;
        const piece = p.hand.find((c) => c?.kind === 'chess');
        const tiles = data.lookup('stages', match.public.stageId)?.deployTiles?.normal?.melee;
        if (!piece || !tiles) return null;
        const free = tiles.filter(([r, c]) => !p.board.some((u) => u.row === r && u.col === c));
        const best = free.sort(([r, c], [y, x]) => Math.abs(r - 3) + Math.abs(c - 5) - Math.abs(y - 3) - Math.abs(x - 5))[0];
        return best && { uid: piece.uid, to: { area: 'board', row: best[0], col: best[1] } };
      });
      assert.ok(move);
      await request('g.move', move);
      await page.waitForFunction((uid) => globalThis.__SP__.store.get().match.private.board.some((p) => p.uid === uid), {}, move.uid);
    }
    await wait(1800);
    for (const [width, height] of [[1440, 900], [1024, 768], [844, 390], [667, 375]]) {
      await page.setViewport({ width, height });
      await wait(950);
      assert.equal(await page.$('.gm__bonds, .bonds-toggle, .bslot, .dbond, .shopbar, .team__build-bonds'), null);
      assert.ok(await page.$('.duelx-root'));
      const visible = await page.evaluate(() => [...document.querySelectorAll('.duelx-card')].filter((card) => {
        const frame = card.parentElement.getBoundingClientRect();
        const r = card.getBoundingClientRect();
        return r.width > 0 && r.left >= frame.left - 1 && r.right <= frame.right + 1 && r.bottom <= innerHeight;
      }).length);
      assert.equal(visible, await page.evaluate(() => globalThis.__SP__.store.get().match.private.hand.filter(Boolean).length), 'hand cards at ' + width);
      if (shots) await page.screenshot({ path: shots + width + 'x' + height + '.png' });
    }
    await page.setViewport({ width: 1440, height: 900 });
    if (style === 'fusion' || status.hand.includes('chess')) {
      await wait(650);
      await page.evaluate(() => {
        const { store } = globalThis.__SP__;
        const { match } = store.get();
        const pieces = match.private.hand.filter(Boolean);
        const hand = Array.from({ length: 9 }, (_, i) => ({ ...pieces[i % pieces.length], uid: 5000 + i }));
        store.set({ match: { ...match, private: { ...match.private, hand } } });
      });
      await page.waitForSelector('.duelx-inhand[data-uid="5008"]');
      assert.ok(await page.$$eval('.duelx-inhand', (buttons) => {
        const rects = buttons.map((b) => b.getBoundingClientRect());
        return buttons.length === 9 && buttons.every((b, i) => getComputedStyle(b).transform === 'none'
          && rects[i].top === rects[0].top && (!i || rects[i].left >= rects[i - 1].right - 1));
      }));
      if (shots) await page.screenshot({ path: shots + 'nine.png' });
      await page.evaluate(async () => {
        const { store } = globalThis.__SP__;
        const { match } = store.get();
        const p = match.private;
        const { duelPool, cardOf } = await import('/js/ui/duelx/deckCards.js');
        const hand = Object.keys(duelPool().chess).map((id, i) => ({ uid: 3000 + i, id, kind: 'chess', items: [] }))
          .filter((c) => cardOf(c).art && cardOf(c).name.length < 5).slice(0, 5);
        const authored = hand.findIndex((x) => duelPool().chess[x.id].duelText);
        if (authored >= 0) [hand[2], hand[authored]] = [hand[authored], hand[2]];
        const uid = hand[2].uid;
        // A synthetic printed face with corner marks catches clipping before real card art arrives.
        const assets = globalThis.__SP__.data.get('assets');
        const print = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="430"><rect width="300" height="430" fill="#d9a56f"/><path fill="#203945" d="M12 12h276v40H12zM12 65h276v255H12z"/><path fill="#79c9b7" d="M150 90l102 103-102 103L48 193z"/><path fill="#0f2835" d="M150 113l78 80-78 80-78-80z"/><path fill="#fff2cf" d="M12 332h276v86H12z"/><path stroke="#3a5258" stroke-width="6" d="M20 351h245M20 370h245M20 389h168"/><text x="22" y="43" fill="white" font-size="26">DUEL  /  TEST</text></svg>';
        assets.duelCards = { ...assets.duelCards, [hand[2].id]: 'data:image/svg+xml,' + encodeURIComponent(print) };
        const branches = [{ op: { kind: 'bounceHand' } }, { op: { kind: 'draw', n: 1 } }];
        const ef = { uid, id: 'duelx.branch', usable: true, phase: 'prep', trigger: 'onActivate', regions: ['hand'], op: { kind: 'choose', branches } };
        store.set({ match: { ...match, private: { ...p, hand, duel: { ...p.duel, summon: { used: 0, limit: 1 }, effects: [ef] } } } });
      });
      await page.waitForSelector('.duelx-inhand[data-ready] [data-full-card]');
      await page.click('.duelx-inhand:first-child');
      await page.waitForSelector('.duelx-act[data-act="deploy"]', { visible: true });
      assert.equal(await page.$('.duelx-act[data-act="effect"], .duelx-act[data-act="sell"]'), null);
      await page.keyboard.press('x');
      assert.equal(await page.evaluate(() => globalThis.__SP__.store.get().match.private.hand.filter(Boolean).length), 5);
      if (shots) await page.screenshot({ path: shots + '1440-normal.png' });
      await page.click('.duelx-inhand[data-ready]');
      await page.waitForSelector('.duelx-act[data-act="effect"]', { visible: true });
      await page.waitForSelector('.duelx-inhand [data-full-card] img');
      if (style === 'fusion') {
        await page.waitForFunction(() => {
          const img = document.querySelector('.duelx-reader__art img');
          return img?.naturalHeight === 430 && getComputedStyle(img).objectFit === 'contain';
        });
      }
      await page.waitForFunction(async () => {
        const { duelPool } = await import('/js/ui/duelx/deckCards.js');
        const { hand } = globalThis.__SP__.store.get().match.private;
        const panel = document.querySelector('.dpanel:not(.dpanel--right) .duelx-reader__rules');
        const text = duelPool().chess[hand[2].id].duelText;
        return panel?.getBoundingClientRect().height > 0 && (text ? panel.textContent.includes(text) : !!panel.querySelector('.duelx-fxrow'));
      });
      assert.equal(await page.$('.dpanel .dtrait, .dpanel .dstats, .dpanel .drange, .dpanel .dskill, .dpanel .dtalent, .dpanel .dmodule'), null);
      assert.equal(await page.$('.duelx-act[data-act="sell"], .uframe__btn--destroy, .uframe__btn--sell'), null);
      // MDPro3 式指令菜单：主命令（打出）在前，效果在后
      assert.deepEqual(await page.$$eval('.duelx-act', (buttons) => buttons.map((b) => b.dataset.act)), ['deploy', 'effect']);
      for (const width of [1440, 844, 667]) {
        await page.setViewport({ width, height: width === 1440 ? 900 : width === 844 ? 390 : 375 });
        await wait(600);
        assert.equal(await page.evaluate(() => [...document.querySelectorAll('.duelx-inhand')].every((b) => {
          const r = b.getBoundingClientRect();
          return r.width >= 44 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
        })), true);
        assert.equal(await page.evaluate(() => {
          if (document.querySelector('.duelx-reader__rules button')) return false;
          return [...document.querySelectorAll('.duelx-act')].every((button) => {
            const r = button.getBoundingClientRect();
            return r.width >= 44 && r.height >= 44 && button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          });
        }), true, 'activation visible at ' + width);
        if (shots) await page.screenshot({ path: shots + width + '-detail.png' });
      }
      await page.setViewport({ width: 1440, height: 900 });
      const effect = '.duelx-act[data-act="effect"]';
      const confirm = '.duelx-effects__actions button:last-child';
      for (const [selector, name] of [[effect, 'activate'], ['.duelx-effects__options button', 'choose'], [confirm, 'target']]) {
        await page.waitForSelector(selector, { visible: true });
        await page.click(selector);
        if (name !== 'target') {
          await page.waitForSelector(confirm);
          assert.equal(await page.$eval(confirm, (b) => b.disabled), name === 'activate');
          assert.equal(await page.$('[data-testid="duel-aim"]'), null);
        }
        if (name === 'target') await page.waitForSelector('[data-testid="duel-aim"]', { visible: true });
        await wait(400);
        for (const [width, height] of [[1440, 900], [844, 390], [667, 375]]) {
          await page.setViewport({ width, height });
          await wait(450);
          if (shots) await page.screenshot({ path: shots + width + '-' + name + '.png' });
        }
        await page.setViewport({ width: 1440, height: 900 });
        await wait(300);
      }
      assert.equal(await page.evaluate(() => {
        const prompt = document.querySelector('.duelx-aim').getBoundingClientRect();
        return prompt.top >= document.querySelector('.duelx-root').getBoundingClientRect().top;
      }), true, 'board targets are clear of the prompt');
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-testid="duel-aim"]', { hidden: true });
      await page.click('[data-duelx-act="fx"]');
      await page.waitForSelector('.duelx-fxpop__go', { visible: true });
      await page.click('.duelx-fxpop__go');
      await page.waitForSelector(effect, { visible: true });
      assert.equal(await page.$(confirm), null, 'the list selects a card only');
      await page.click(effect);
      await page.waitForSelector(confirm);
      await page.keyboard.press('Escape');
      await page.waitForSelector(confirm, { hidden: true });
      for (const zone of ['grave', 'exile']) {
        await page.evaluate((zone) => {
          const { store } = globalThis.__SP__;
          const { match } = store.get();
          const p = match.private;
          const entry = { id: p.hand[2].id, kind: 'chess', reason: 'effect', round: 1 };
          const ef = { zone, zoneIdx: 0, id: 'zone.draw', usable: true, phase: 'prep', trigger: 'onActivate', op: { kind: 'draw', n: 1 } };
          const duel = { ...p.duel, [zone]: { entries: [entry], count: 1 }, effects: [ef] };
          store.set({ match: { ...match, private: { ...p, duel } } });
        }, zone);
        await page.click('[data-duelx-act="' + zone + '"]');
        await page.waitForSelector('.duelx-zonepop__ready', { visible: true });
        await page.locator('.duelx-zonepop__item').click();
        await page.waitForSelector(effect, { visible: true });
        assert.equal(await page.$('.duelx-reader__rules button'), null);
        await page.click(effect);
        await page.waitForSelector(confirm);
        assert.equal(await page.$eval(confirm, (b) => b.disabled), true);
        await page.click('.duelx-effects__options button');
        assert.equal(await page.$eval(confirm, (b) => b.disabled), false);
        await page.click('.duelx-effects__actions button:first-child');
        await page.waitForSelector(confirm, { hidden: true });
      }
      await page.evaluate(async () => {
        const { store } = globalThis.__SP__;
        const { match } = store.get();
        const { duelPool } = await import('/js/ui/duelx/deckCards.js');
        const banner = { uid: 4210, id: 'p3:char_4224_turdus', kind: 'chess', banner: true };
        const ef = { ...duelPool().chess[banner.id].effects[0], uid: banner.uid, usable: true,
          normalChoices: [{ choiceId: 'banner', targets: [match.private.hand[0]] }] };
        const duel = { ...match.private.duel, supports: [banner], supportActions: [], effects: [ef] };
        store.set({ match: { ...match, private: { ...match.private, duel } } });
      });
      await page.click('[data-duelx-act="fx"]');
      await page.waitForSelector('.duelx-fxpop__go', { visible: true });
      await page.click('.duelx-fxpop__go');
      await page.waitForSelector('.duelx-effects__options button', { visible: true });
      await page.click('.duelx-effects__options button');
      await page.click(confirm);
      await page.waitForSelector('.duelx-normal .duelx-effects__options button', { visible: true });
      await page.click('.duelx-normal .duelx-effects__options button');
      assert.equal(await page.$eval(confirm, (b) => b.disabled), false);
      await page.evaluate(() => {
        const { net } = globalThis.__SP__;
        const request = net.request;
        net.request = function (type, body) {
          if (type !== 'g.activate') return request.call(this, type, body);
          globalThis.bannerMessage = body;
          net.request = request;
          return Promise.resolve({ ok: true });
        };
      });
      await page.click(confirm);
      await page.waitForSelector(confirm, { hidden: true });
      await page.evaluate(async () => {
        const { store } = globalThis.__SP__;
        const { match } = store.get();
        const { duelPool } = await import('/js/ui/duelx/deckCards.js');
        const { uid, effectId, choiceId } = globalThis.bannerMessage;
        if (uid !== 4210 || choiceId !== 'banner' || effectId !== match.private.duel.effects[0].id) throw new Error('banner activation');
        const id = 'duelx:staple_7';
        const trap = { uid: 4177, kind: 'item', id };
        const ef = { ...duelPool().items[id].effect, usable: true, uid: trap.uid };
        const supportActions = [{ cardId: 'duelx:spell_kazimierzShip_4', uid: 4180, n: 1, text: '堆墓', targets: [], effectId: 'duelx.fx_test' }];
        const duel = { ...match.private.duel, effects: [ef], supportActions, traps: [{ ...trap, uid: 4178, revealed: false }] };
        store.set({ match: { ...match, private: { ...match.private, hand: [trap], duel } } });
      });
      await page.waitForFunction(() => document.querySelectorAll('.duelx-inhand').length === 1);
      await page.click('.duelx-inhand');
      await page.waitForSelector(effect, { visible: true });
      await page.click(effect);
      await page.waitForSelector(confirm);
      await page.click('.duelx-effects__options button');
      assert.equal(await page.$eval(confirm, (b) => b.textContent), '盖放');
      await page.keyboard.press('Escape');
      await page.waitForSelector(confirm, { hidden: true });
      await page.click('[data-duelx-act="fx"]');
      await page.waitForFunction(() => document.querySelector('.duelx-fxpop')?.textContent.includes('盖放 · 迟滞防线'));
      await page.click('.duelx-fxpop__go');
      await page.waitForFunction(() => document.querySelector('.duelx-fxpop')?.textContent.includes('确认发动'));
      await page.keyboard.press('Escape');
      await page.waitForSelector('.duelx-fxpop[data-open]', { hidden: true });
      await page.evaluate(() => {
        const { net } = globalThis.__SP__;
        const request = net.request;
        net.request = function (type, body) {
          if (type !== 'g.activate') return request.call(this, type, body);
          globalThis.supportMessage = body;
          net.request = request;
          return Promise.resolve({ ok: true });
        };
      });
      await page.click('[data-duelx-act="fx"]');
      await page.click('.duelx-fxpop__go');
      await page.click('.duelx-fxpop__row:last-child .duelx-fxpop__go');
      assert.deepEqual(await page.evaluate(() => globalThis.supportMessage), { uid: 4180, effectId: 'duelx.fx_test' });
    }
    await page.evaluate(() => {
      const { net } = globalThis.__SP__;
      globalThis.duelFrames = { ids: [], frames: 0 };
      net.on('m.field', (m) => { globalThis.duelFrames.ids = m.units.map((u) => u.defId); });
      net.on('b.ev', (m) => {
        for (const [kind, info] of m.ev) if (kind === 'spawn') globalThis.duelFrames.ids.push(info.defId);
      });
      net.on('b.snap', (m) => { if (m.units?.length) globalThis.duelFrames.frames++; });
    });
    await request('g.ready', { ready: true });
    await page.waitForFunction(() => globalThis.__SP__.store.get().match.public.phase === 'COMBAT', { timeout: 25000 });
    await wait(4600);
    const combat = await page.evaluate(async () => {
      const { battleRunner } = await import('/js/battle/runner.js');
      const sim = await battleRunner.ensureSim();
      return {
        size: Object.keys(sim.raw.chess).length,
        units: globalThis.duelFrames.ids, frames: globalThis.duelFrames.frames,
        errors: battleRunner.stats().errors,
      };
    });
    console.log(combat);
    assert.equal(combat.size, 219);
    assert.equal(combat.errors, 0);
    assert.ok(combat.frames > 0);
    if (status.hand.includes('chess')) assert.ok(combat.units.some((id) => /^p[123]:/.test(id)));
    for (const [width, height] of [[1440, 900], [1024, 768], [844, 390]]) {
      await page.setViewport({ width, height });
      await wait(850);
      assert.equal(await page.$('.gm__bonds, .team__build-bonds, .bonds-toggle, .bslot, .duelx-wave, .duelx-root, .shopbar'), null);
      assert.equal(await page.evaluate(() => globalThis.__SP__.store.get().match.public.phase), 'COMBAT');
      if (shots) await page.screenshot({ path: shots + 'combat-' + width + 'x' + height + '.png' });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.close();
  }
});
