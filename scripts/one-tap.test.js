'use strict';

// Google's one-tap sign-in: when it is asked for, what a tap in it does, and when it goes away again. Google's script is a small
// stand-in here; what the server does with a tap is in test/google-tap.test.js. After npm run build:
//   CHROME_CHANNEL=chrome node scripts/one-tap.test.js      ORIGIN=<address> asks a server that runs already.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');

const NOW = Date.parse('2026-12-23T18:00:00Z'); // the daily game's day 1
const PICKS = ['guinea-pig', 'pangolin', 'kangaroo', 'beaver', 'german-shepherd', 'narwhal', 'elk'];
const FINISHED = `localStorage.setItem('abs-extreme-diff-1', '${JSON.stringify({ picks: PICKS })}');`;
const TIKTOK = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36 trill_400 BytedanceWebview/d8a21c6';
const GOOGLE = `window.google = { accounts: { id: {
    initialize(options) { window.box = { options, asked: 0, gone: 0 }; }, prompt() { window.box.asked += 1; }, cancel() { window.box.gone += 1; }
} } };`;
const PLAYER = { id: '1', username: 'ana', displayName: 'Ana', publicNameChosen: true, xp: 0, level: 1 };
let server, browser, origin;
before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); });

// A guest's page. `page.loads`: how often Google's script was asked for. `page.taps`: what the site was sent after a tap. `answer`: what it says.
async function open(t, at, { script = '', agent, offered = { google: true, roblox: true, googleId: 'client-123' }, answer = [200, { success: true, data: { to: `${origin}/privacy?auth_event=sign_up&auth_method=google` } }], user = null, slow = 0 } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block', ...(agent && { userAgent: agent }) });
    t.after(() => context.close());
    const page = await context.newPage();
    Object.assign(page, { loads: 0, taps: [], wrong: [] });
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { if (!/ViewTransition|Transition was/.test(error.message)) page.wrong.push(error.message); });
    await context.route('**/*', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.href === 'https://accounts.google.com/gsi/client') { page.loads += 1; return route.fulfill({ contentType: 'text/javascript', body: GOOGLE }); }
        if (url.origin !== origin) return route.abort();
        const action = url.pathname === '/api/auth' ? url.searchParams.get('action') : null;
        if (action === 'providers') return route.fulfill({ json: { success: true, data: offered } });
        if (action === 'me' && slow) await new Promise((done) => { setTimeout(done, slow); });
        if (action === 'me') return route.fulfill(user ? { json: { success: true, data: { user } } } : { status: 401, json: { success: false } });
        if (action === 'google-tap') { page.taps.push(request.postDataJSON()); return route.fulfill({ status: answer[0], json: answer[1] }); }
        if (action === 'google-start') return route.fulfill({ contentType: 'text/html', body: 'On to Google' });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { success: false } });
        return route.continue().catch(() => {});
    });
    await page.clock.setFixedTime(NOW);
    if (script) await page.addInitScript(script);
    await page.goto(origin + at);
    return page;
}
const box = (page) => page.waitForFunction(() => window.box?.asked === 1 && { asked: window.box.asked, ...window.box.options }).then((handle) => handle.evaluate(({ client_id, context }) => ({ client_id, context })));
const tap = (page) => page.evaluate(() => { window.box.options.callback({ credential: 'signed.by.google' }); });

test('it comes once a visit, after what there is to keep, and one tap ends where Google’s way back would have', async (t) => {
    const page = await open(t, '/extreme-diff?lang=de', { script: FINISHED });
    await page.locator('[data-screen="over"] [data-join-with="google"]').waitFor();
    assert.equal(page.loads, 0, 'the first look belongs to the score');
    assert.deepEqual(await box(page), { client_id: 'client-123', context: 'signup' });
    assert.equal(await page.locator('[data-join-with="google"]:visible').count(), 1, 'the buttons stay');
    await tap(page);
    await page.waitForURL('**/privacy?*');
    assert.deepEqual(page.taps, [{ credential: 'signed.by.google', returnTo: '/extreme-diff?lang=de' }]);
    await page.goto(`${origin}/extreme-diff?lang=de`);
    await page.locator('[data-screen="over"] [data-join-with="google"]').waitFor();
    await page.waitForTimeout(2600);
    assert.equal(page.loads, 1, 'not twice in a visit');
    assert.deepEqual(page.wrong, []);
});

test('when the site can’t take the tap, the usual way to Google opens', async (t) => {
    const page = await open(t, '/extreme-diff?lang=en', { script: FINISHED, answer: [401, { success: false, error: 'Google sign-in expired. Please try again.' }] });
    await box(page);
    await tap(page);
    await page.waitForURL('**/api/auth?action=google-start&returnTo=*');
    assert.equal(new URL(page.url()).searchParams.get('returnTo'), '/extreme-diff?lang=en');
});

test('it leaves when somebody plays on, and never comes over a fight', async (t) => {
    const page = await open(t, '/extreme-diff?lang=en', { script: FINISHED });
    await box(page);
    await page.locator('[data-again]').click();
    await page.waitForFunction(() => window.box.gone === 1);
    const quick = await open(t, '/extreme-diff?lang=en', { script: FINISHED });
    await quick.locator('[data-screen="over"] [data-join-with="google"]').waitFor();
    await quick.locator('[data-again]').click();
    await quick.waitForTimeout(2600);
    assert.equal(quick.loads, 0);
});

test('nobody is asked before a game, inside TikTok, with an account, without Google, or in a browser that doesn’t know theirs', async (t) => {
    for (const [why, at, options] of [
        ['before a game', '/extreme-diff?lang=en', {}],
        ['inside TikTok', '/extreme-diff?lang=en', { script: FINISHED, agent: TIKTOK }],
        ['with an account', '/extreme-diff?lang=en', { script: FINISHED, user: PLAYER }],
        ['without Google', '/extreme-diff?lang=en', { script: FINISHED, offered: { google: false, roblox: true } }],
        ['in Safari and Firefox', '/extreme-diff?lang=en', { script: `${FINISHED} delete window.IdentityCredential;` }]
    ]) {
        const page = await open(t, at, options);
        await page.waitForTimeout(3200);
        assert.equal(page.loads, 0, why);
        await page.context().close();
    }
});

test('the sign-in pages ask right away, but no player and nobody who is typing', async (t) => {
    for (const [at, context] of [['/signup?returnTo=%2Fcollection', 'signup'], ['/login?returnTo=%2Fcollection', 'signin']]) {
        const page = await open(t, at);
        assert.deepEqual(await box(page), { client_id: 'client-123', context });
        await tap(page);
        await page.waitForURL('**/privacy?*');
        assert.equal(page.taps[0].returnTo, '/collection');
        assert.deepEqual(page.wrong, []);
    }
    const player = await open(t, '/profile', { user: PLAYER });
    await player.goto(`${origin}/login?returnTo=%2Fprivacy`);
    await player.waitForTimeout(1500);
    assert.equal(player.loads, 0, 'a player');
    // The server is slow to say who is here, and the form is half filled in by then.
    const typing = await open(t, '/privacy', { slow: 2500 });
    await typing.goto(`${origin}/login`, { waitUntil: 'commit' });
    await typing.locator('[data-form] input').first().fill('ana');
    await typing.waitForTimeout(4000);
    assert.equal(typing.loads, 0, 'half filled in');
});

test('the score offer takes only a name and password, keeps mistakes by the field and returns to the same game', async (t) => {
    const at = '/extreme-diff?lang=en';
    const page = await open(t, at, { script: FINISHED });
    const sent = [];
    await page.route('**/api/auth?action=signup', (route) => {
        sent.push(route.request().postDataJSON());
        return route.fulfill(sent.length === 1
            ? { status: 400, json: { success: false, error: 'An account with this username already exists' } }
            : { status: 201, json: { success: true, data: { mailed: false } } });
    });
    await page.locator('button[data-join-email]').click();
    const form = page.locator('.join-form');
    const name = form.locator('[name=username]');
    const password = form.locator('[name=password]');
    const keep = form.getByRole('button', { name: 'Keep it' });
    await name.fill('QuietHeron');
    await password.fill('short');
    await keep.click();
    assert.equal(await password.evaluate((node) => node.previousElementSibling.textContent), 'Passwords need at least 8 characters.');
    assert.equal(sent.length, 0);
    await page.waitForTimeout(2000);
    assert.equal(page.loads, 0, 'one tap stays away from the form');
    await password.fill('herons-fly');
    await keep.click();
    await form.locator('[name=username][aria-invalid=true]').waitFor();
    assert.equal(await name.evaluate((node) => node.previousElementSibling.textContent), 'An account with this username already exists');
    assert.equal(page.url(), origin + at);
    await name.fill('AnotherHeron');
    await Promise.all([page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame()), keep.click()]);
    assert.equal(page.url(), origin + at);
    assert.deepEqual(sent[1], { username: 'AnotherHeron', password: 'herons-fly' });
    assert.equal(await page.evaluate(() => localStorage.getItem('abs:in')), '1');
    assert.deepEqual(page.wrong, []);
});
