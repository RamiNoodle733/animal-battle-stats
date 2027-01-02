'use strict';

// After npm run build: node --test scripts/account-page.test.js
// The page to make an account and to log in, in a headless phone-size browser against dist/, in English and in the eight
// other languages. The server is played by this file: nobody real signs up.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { chromium } = require('playwright');
const { LEFT } = require('./page-errors');
const { TONGUES } = require('../astro/src/lib/tongue.mjs');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const words = path.join(root, 'data', 'tongues', 'account');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const NEW = { username: 'quiet_heron', password: 'three-long-words' };
const ADDRESS = 'quiet.heron@example.com';
let server;
let browser;
let site;

before(async () => {
    server = http.createServer((request, response) => {
        const name = decodeURIComponent(new URL(request.url, 'http://x').pathname);
        const file = [name, `${name}.html`, `${name}index.html`].map((end) => path.join(dist, end)).find((at) => at.startsWith(dist) && fs.existsSync(at) && fs.statSync(at).isFile());
        response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
        if (file) fs.createReadStream(file).pipe(response); else response.end('{}');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    site = process.env.ORIGIN || `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => {
    await browser?.close();
    server?.close();
});

async function visit(link, { answers = {}, on = { google: true, roblox: true, github: true, email: true }, agent } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US', userAgent: agent });
    const page = await context.newPage();
    page.broken = [];
    page.sent = [];
    page.on('pageerror', (error) => { if (!LEFT.test(String(error))) page.broken.push(String(error)); }); // Chrome's own note about its page switch
    await page.route('**/api/**', (route) => {
        const action = new URL(route.request().url()).searchParams.get('action');
        const reply = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (action === 'providers') return reply(200, { success: true, data: on });
        if (action === 'name') return reply(200, { free: true, ideas: new URL(route.request().url()).searchParams.get('name') ? [] : ['CalmHeron'] });
        if (route.request().method() !== 'POST' || !answers[action]) return reply(401, { success: false, error: 'Not signed in' });
        page.sent.push([action, route.request().postDataJSON()]);
        return reply(...answers[action]);
    });
    await page.goto(site + link);
    await page.waitForSelector('[data-providers-row]:not([hidden])', { state: 'attached', timeout: 15000 }).catch(() => { /* the pages for a lost password have none */ });
    return page;
}
async function fill(page, values) {
    for (const [name, value] of Object.entries(values)) await page.fill(`[name="${name}"]`, value);
}
// After a tap on a link the old page fades out on top of the new one for a moment, and takes the taps.
const faded = (page) => page.waitForFunction(() => !CSS.supports('selector(:active-view-transition)') || !document.documentElement.matches(':active-view-transition'), null, { timeout: 15000 });
// In the middle of the screen first: at the edge the site's bottom bar takes the tap.
async function send(page) {
    const button = page.locator('[data-submit]');
    await button.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await button.click({ force: true });
}
// What the page says, and that somebody on a phone sees it without scrolling: under the site's bar, over the one at the bottom.
async function note(page) {
    await page.waitForSelector('[data-note]:not([hidden])', { timeout: 10000 });
    const { text, top, bottom, over, under } = await page.locator('[data-note]').evaluate((node) => {
        const box = node.getBoundingClientRect();
        const at = (y) => node.contains(document.elementFromPoint(innerWidth / 2, y));
        return { text: node.textContent.trim(), top: box.top, bottom: box.bottom, over: at(box.top + 3), under: at(box.bottom - 3) };
    });
    assert.ok(over && under, `"${text}" is out of sight: ${Math.round(top)} to ${Math.round(bottom)} of 844`);
    return text;
}

test('after the last free round of a day the page repeats the button that led there', { timeout: 60000 }, async () => {
    for (const from of ['/extreme-diff%23continue-12', '/one-ton%23run-abc']) {
        const page = await visit('/signup?returnTo=' + from);
        assert.equal(await page.locator('#auth-title').textContent(), 'Make a free account, keep going');
        assert.equal(await page.locator('.auth-benefits').count(), 0);
        assert.ok(await page.locator('.auth-sub').isVisible());
    }
    const page = await visit('/login?returnTo=/extreme-diff%23continue-12');
    assert.equal(await page.locator('#auth-title').textContent(), 'Welcome back');
    assert.ok(await page.getByText('Tap the one you signed up with, or use your password.').isVisible());
});

for (const lang of ['en', 'de']) test('plain signup explains the account in ' + lang + ' above the dock', async t => {
    const page = await visit('/signup?lang=' + lang);
    t.after(() => page.context().close());
    await page.setViewportSize({ width: 375, height: 740 });
    await page.evaluate(() => document.fonts.ready);
    await faded(page);
    const limited = await page.locator('.auth-benefits [data-days]').count();
    const { ACCOUNT, TRIAL_DAYS } = require('../lib/allowance.mjs');
    const expected = lang === 'en' ? [
        'Make a free account',
        limited ? `No limit for ${TRIAL_DAYS} days, then ${ACCOUNT} extra rounds a day.` : 'Extra rounds without a limit.',
        'Your name in this week’s ranking.', 'A free animal card every day.'
    ] : [
        'Kostenloses Konto erstellen',
        limited ? `${TRIAL_DAYS} Tage unbegrenzt spielen, danach ${ACCOUNT} Extrarunden am Tag.` : 'So viele Extrarunden, wie du willst.',
        'Dein Name in der Rangliste dieser Woche.', 'Jeden Tag eine kostenlose Tierkarte.'
    ];
    assert.deepEqual(await page.locator('#auth-title, .auth-benefits li span').allTextContents(), expected);
    assert.equal(await page.locator('.auth-benefits li img').count(), 3);
    assert.equal(await page.locator('.auth-sub').isVisible(), false);
    assert.equal(await page.getByText('Use one ABS account', { exact: false }).count(), 0);
    const quick = page.locator('[data-quick] [data-join-email]');
    await page.waitForFunction(() => document.querySelector('[data-quick] button').textContent.includes('CalmHeron'));
    assert.ok(await quick.evaluate(aboveDock));
    // Most iPhones while Safari shows its bars.
    await page.setViewportSize({ width: 375, height: 660 });
    await page.waitForFunction(() => innerHeight === 660);
    assert.equal(await page.locator('.auth-benefits li:visible').count(), 3);
    assert.ok(await quick.evaluate(aboveDock));
});

function aboveDock(button) {
    const box = button.getBoundingClientRect();
    return !scrollY && box.bottom <= innerHeight && [box.top + 3, box.bottom - 3]
        .every(y => button.contains(document.elementFromPoint(box.left + box.width / 2, y)));
}

test('a new account: mistakes are said, the server gets what was typed, and the player lands where they came from', { timeout: 90000 }, async () => {
    const page = await visit('/signup?returnTo=/extreme-diff', { answers: { signup: [200, { success: true, data: {} }] } });
    assert.equal(await page.locator('#auth-title').textContent(), 'Make a free account');
    await page.click('[data-password-choice]');
    for (const [wrong, said] of [
        [{ ...NEW, username: 'ab' }, 'Usernames are 3 to 20 letters, numbers or underscores.'],
        [{ ...NEW, password: 'short' }, 'Passwords need at least 8 characters.']
    ]) {
        await fill(page, wrong);
        await send(page);
        assert.equal(await note(page), said);
        assert.equal(await page.locator('[aria-invalid="true"]').count(), 1);
        assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-invalid')), 'true', 'the field to change has the cursor');
    }
    assert.deepEqual(page.sent, []);
    await fill(page, NEW);
    assert.equal(await page.getAttribute('[name="password"]', 'type'), 'password');
    await page.locator('[data-show-password]').click();
    assert.equal(await page.getAttribute('[name="password"]', 'type'), 'text', 'typed once, so it can be looked at');
    assert.equal(await page.getAttribute('[data-show-password]', 'aria-pressed'), 'true');
    await send(page);
    await page.waitForURL((url) => url.pathname === '/extreme-diff', { timeout: 15000 });
    assert.deepEqual(page.sent, [['signup', { username: NEW.username, password: NEW.password }]]);
    assert.match(await page.locator('body').innerHTML(), /data-extreme/);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('before the script is there nothing typed can end up in the address', { timeout: 60000 }, async () => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    for (const link of ['/login', '/signup', '/forgot-password', '/reset-password']) {
        await page.goto(site + link);
        assert.equal(await page.locator('[data-form]').getAttribute('method'), 'post', link);
        assert.equal(await page.locator('[data-submit]').isDisabled(), true, link);
    }
    await page.goto(`${site}/profile`);
    const forms = await page.locator('form').evaluateAll((all) => all.filter((form) => form.querySelector('[type="password"]')).map((form) => form.getAttribute('method')));
    assert.deepEqual(forms, ['post', 'post']);
    assert.equal(await page.locator('[data-password-form] button').isDisabled(), true);
    await context.close();
});

test('inside TikTok there is no Google button that Google refuses: the form first, and how to get to a browser', { timeout: 60000 }, async () => {
    const agent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/19D50 musical_ly_27.0.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US BytedanceWebview/d8a21c6';
    const order = (page) => page.evaluate(() => ['[data-google]', '[data-roblox]', '[data-submit]', '[data-join-email]'].map((one) => [one.slice(6, -1), document.querySelector(one)?.getBoundingClientRect()]).filter(([, box]) => box?.height).sort((a, b) => a[1].top - b[1].top).map(([name]) => name));
    for (const [link, wanted, options] of [['/signup', ['join-email', 'roblox'], { agent }], ['/login', ['submit', 'roblox'], { agent }], ['/signup', ['join-email', 'roblox', 'google'], {}]]) {
        const page = await visit(link, options);
        await page.waitForFunction(() => !document.querySelector('[data-roblox]').hidden);
        if (link === '/signup') await page.waitForSelector('[data-quick]');
        assert.deepEqual((await order(page)).sort(), [...wanted].sort(), link);
        if (options.agent) {
            assert.deepEqual(await order(page), wanted, link);
            assert.equal(await page.locator('[data-provider-status]').innerText(), 'Google sign-in doesn\u2019t work inside other apps. For Google, tap \u22ef or \u22ee and open this page in your browser.');
            assert.equal(await page.locator('.or').isVisible(), link === '/signup');
            if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/inside-an-app${link.replace('/', '-')}.png`, fullPage: true });
        } else assert.equal((await order(page))[0], 'join-email');
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('logging in, and a lost password', { timeout: 90000 }, async () => {
    const wrong = 'That name, email or password is wrong. If you use Google sign-in, Roblox sign-in or GitHub sign-in, continue with that button.';
    const page = await visit('/login', { answers: { login: [401, { success: false, error: wrong }] } });
    await fill(page, { login: 'quiet_heron', password: 'not-it' });
    await send(page);
    assert.equal(await note(page), wrong);
    assert.deepEqual(page.sent, [['login', { login: 'quiet_heron', password: 'not-it' }]]);
    assert.match(await page.locator('[data-google]').getAttribute('href'), /action=google-start/);
    assert.ok(await page.locator('[data-github]').isVisible());
    await page.locator('[data-show-password]').click();
    assert.equal(await page.getAttribute('[name=password]', 'type'), 'text');
    assert.deepEqual(page.broken, []);
    await page.context().close();

    const lost = await visit('/forgot-password', { answers: { 'forgot-password': [200, { success: true, message: 'If an account matches that email, a password reset link has been sent.' }] } });
    await lost.fill('[data-visit] input', '13');
    await lost.click('[data-visit] button');
    await fill(lost, { email: ADDRESS });
    await send(lost);
    assert.equal(await note(lost), 'If an account matches that email, a password reset link has been sent.');
    await lost.context().close();

    const reset = await visit('/reset-password?token=t0ken', { answers: { 'reset-password': [200, { success: true }] } });
    assert.equal(new URL(reset.url()).search, '', 'the token is not left in the address');
    await fill(reset, { password: 'three-long-words', confirm: 'three-long-word' });
    await send(reset);
    assert.equal(await note(reset), 'The two passwords do not match.');
    await reset.locator('[data-show-password]').click();
    assert.equal(await reset.getAttribute('[name=confirm]', 'type'), 'text');
    await fill(reset, { confirm: 'three-long-words' });
    await send(reset);
    await reset.waitForURL((url) => url.pathname === '/login', { timeout: 15000 });
    assert.deepEqual(reset.sent, [['reset-password', { token: 't0ken', password: 'three-long-words' }]]);
    assert.deepEqual([...lost.broken, ...reset.broken], []);
    await reset.context().close();
});

// (A language whose words only the sign-up window of its own game needs, like Arabic, has no page here.)
for (const code of fs.readdirSync(words).map((name) => name.slice(0, 2)).filter((lang) => Object.hasOwn(TONGUES, lang))) {
    test(`the same page in ${code}: no English left on it, the links where they belong, and the server's answer in that language`, { timeout: 90000 }, async () => {
        const { lines } = JSON.parse(fs.readFileSync(path.join(words, `${code}.json`), 'utf8'));
        const taken = 'An account with this username already exists';
        const page = await visit(`/signup?lang=${code}`, { answers: { signup: [400, { success: false, error: taken }] }, on: { google: true, roblox: false, github: true, email: true } });
        await page.waitForFunction((lang) => document.querySelector('[data-auth]').lang === lang, code, { timeout: 15000 });
        assert.equal(await page.locator('#auth-title').textContent(), lines['Make a free account']);
        await page.waitForFunction(() => document.querySelector('[data-quick] button').textContent.includes('CalmHeron'));
        assert.equal(await page.locator('[data-quick] button').first().textContent(), lines['Play as {name}'].replace('{name}', 'CalmHeron'));
        const left = await page.evaluate((translated) => [...document.querySelectorAll('[data-auth] *')]
            .filter((node) => !node.closest('[hidden], svg, .holo') && node.children.length === 0)
            .map((node) => node.textContent.replace(/\s+/g, ' ').trim())
            .filter((text) => translated.includes(text)), Object.keys(lines).filter((line) => lines[line] !== line));
        assert.deepEqual(left, [], 'still English');
        assert.ok(await page.locator('[data-roblox]').isHidden());
        assert.equal(await page.locator('[data-provider-status]').textContent(), '');
        await page.click('[data-password-choice]');
        const links = await page.locator('.legal a').evaluateAll((all) => all.map((link) => [link.getAttribute('href'), link.className.includes('link'), link.textContent]));
        const [, terms, privacy] = lines['By continuing you agree to the <a>terms</a> and to play nice. We never sell your data (<a>privacy</a>).'].match(/<a>(.+?)<\/a>.*<a>(.+?)<\/a>/);
        assert.deepEqual(links, [['/terms', true, terms], ['/privacy', true, privacy]]);
        await fill(page, { ...NEW, username: 'ab' });
        await send(page);
        assert.equal(await note(page), lines['Usernames are 3 to 20 letters, numbers or underscores.']);
        await fill(page, NEW);
        await send(page);
        await page.waitForFunction((said) => document.querySelector('[data-note]').textContent === said, lines[taken], { timeout: 10000 });
        assert.equal(await note(page), lines[taken]);
        assert.equal(await page.evaluate(() => document.activeElement.name), 'username');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out on a phone');
        // Log in keeps the language.
        await page.locator('.auth-seg a').first().click();
        await page.waitForURL((url) => url.pathname === '/login');
        await page.waitForFunction((title) => document.querySelector('#auth-title').textContent === title, lines['Welcome back'], { timeout: 15000 });
        assert.deepEqual(page.broken, []);
        await page.context().close();
    });
}

test('logging in leads back to the very view somebody came from, also past a lost password', async () => {
    const card = encodeURIComponent('/collection?animal=orca');
    const page = await visit(`/login?returnTo=${card}`);
    assert.equal(await page.locator('a[href^="/forgot-password"]').getAttribute('href'), `/forgot-password?returnTo=${card}`);
    await page.goto(`${site}/forgot-password?returnTo=${card}`);
    await page.waitForFunction((want) => document.querySelector('.back a').getAttribute('href') === want, `/login?returnTo=${card}`, { timeout: 15000 });
    // Nobody ever had an account here: the same way leads to making one.
    for (const door of ['/signup', '/login']) {
        if (door === '/login') await page.evaluate(() => localStorage.setItem('abs:been', '1'));
        await page.goto(`${site}/vote`);
        await page.waitForFunction(() => window.ABS_AUTH === 'guest', null, { timeout: 15000 });
        await page.locator('[data-mode-btn="rank"]').click();
        await page.waitForFunction(() => location.hash === '#rank');
        await page.locator('[data-player-chip]').click();
        await page.waitForURL((url) => url.pathname === door);
        assert.equal(new URL(page.url()).searchParams.get('returnTo'), '/vote#rank');
        await page.goto(`${site}/profile?tab=account`, { waitUntil: 'commit' });
        await page.waitForURL((url) => url.pathname === door);
        assert.equal(new URL(page.url()).searchParams.get('returnTo'), '/profile?tab=account');
    }
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

const OTTER = { id: 'p1', username: 'TestOtter', displayName: 'TestOtter', publicNameChosen: true, level: 3, xp: 5, xpToNext: 15, battlePoints: 900, economy: { extreme: { day: 1, streak: 0, saving: false, last: 1, played: 1, top: 400, average: 400, game: null }, ready: 0, next: null } };
const signedIn = (page, late = 0) => page.route(/action=me$/, async (route) => {
    if (late) await new Promise((resolve) => setTimeout(resolve, late));
    await route.fulfill({ json: { success: true, data: { user: OTTER } } });
});

test('what a guest writes is still there after logging in: the words, the reply and the hidden name', async () => {
    const page = await visit('/login');
    const talk = { success: true, data: [{ _id: '665f1f77bcf86cd799439011', content: 'orca clears', authorUsername: 'Heron', createdAt: new Date().toISOString(), replies: [] }] };
    await page.route('**/api/chat**', (route) => route.fulfill({ json: talk }));
    await page.goto(`${site}/community`);
    await page.waitForFunction(() => window.ABS_AUTH === 'guest', null, { timeout: 15000 });
    await page.locator('[data-talk-feed] [data-reply]').first().click();
    await page.fill('[data-msg]', 'not on land it does not');
    await page.locator('[data-talk-anonymous]').check({ force: true });
    await page.locator('[data-composer] [data-post]').click();
    await page.waitForURL((url) => url.pathname === '/signup');
    const now = () => page.evaluate(() => [document.querySelector('[data-msg]').value, document.querySelector('[data-talk-anonymous]').checked, document.querySelector('[data-composer] .cm-to').textContent, document.querySelector('[data-composer] .cm-tools').hidden]);
    const kept = ['not on land it does not', true, '@Heron', false];
    await page.goto(`${site}/community`);
    assert.deepEqual(await now(), kept);
    await signedIn(page);
    await page.goto(`${site}/community`);
    await page.waitForFunction(() => window.ABS_AUTH === 'user', null, { timeout: 15000 });
    assert.deepEqual(await now(), kept);
    let sent = null;
    await page.route('**/api/chat', (route) => { sent = route.request().postDataJSON(); return route.fulfill({ json: { success: true, data: {} } }); });
    await page.locator('[data-composer] [data-post]').click();
    await page.waitForFunction(() => !document.querySelector('[data-msg]').value);
    assert.deepEqual(sent, { content: kept[0], parentId: talk.data[0]._id, isAnonymous: true });
    await page.goto(`${site}/community`);
    assert.equal((await now())[0], '', 'and it does not come back');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a slow session check does not make a guest of a player who votes', async () => {
    const page = await visit('/login');
    const sent = [];
    await signedIn(page, 5200);
    await page.route('**/api/rankings', (route) => route.fulfill({ json: { success: true, data: [] } }));
    await page.route('**/api/battles**', (route) => {
        if (route.request().method() === 'POST') sent.push(route.request().postDataJSON());
        return route.fulfill({ json: { success: true, data: { animal1Votes: 1, animal2Votes: 0 } } });
    });
    await page.goto(`${site}/vote`);
    await page.waitForFunction(() => window.ABS_AUTH === 'user', null, { timeout: 20000 });
    await page.waitForTimeout(700);
    await page.keyboard.press('ArrowLeft');
    for (let tries = 0; !sent.length && tries < 40; tries += 1) await page.waitForTimeout(100);
    assert.equal(sent.length, 1, 'the vote went to the server');
    await page.waitForSelector('[data-state="result"] [data-share]');
    assert.match(await page.textContent('[data-result]'), /first to vote/);
    assert.equal(await page.textContent('[data-row]'), '1 in a row');
    await page.locator('[data-side="b"]').press('Enter');
    assert.equal(await page.getAttribute('[data-vote-page]', 'data-state'), 'pick');
    assert.equal(sent.length, 1, 'advancing does not cast another vote');
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-pending-votes')), null);
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

async function guestCards(t, options = {}) {
    const page = await visit('/login', { answers: { signup: options.signup || [200, { success: true, data: {} }] } });
    t.after(() => page.context().close());
    await page.route(/action=name&name=/, route => route.fulfill({ json: { success: true, free: true, ideas: [NEW.username] } }));
    if (options.been) await page.evaluate(() => localStorage.setItem('abs:been', '1'));
    if (options.block) await page.route(options.block, route => route.abort());
    await page.goto(site + '/collection?animal=orca');
    await page.waitForSelector('[data-col][data-state=ready][data-visitor=guest]');
    await faded(page);
    return page;
}

async function pickCard(page, slug) {
    await page.locator(`[data-first="${slug}"]`).click();
    await page.waitForFunction(name => document.querySelector('.first-form [name=username]')?.value === name, NEW.username);
    await page.locator('.first-options [data-join-with=google]').waitFor();
    await page.locator('.first-photo').evaluate(node => Promise.all(node.getAnimations().map(effect => effect.finished)));
    assert.equal(await page.evaluate(() => document.activeElement.id), 'keep-title');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:asked')), null);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:first-card')), slug);
    assert.equal(page.url(), site + '/collection?animal=orca');
}

test('a guest picks the first card, makes the account, and the card is in the collection', { timeout: 90000 }, async t => {
    const { collectionState } = require('../lib/collection');
    const page = await guestCards(t);
    const look = (selector, what) => page.locator(selector).evaluate((node, name) => getComputedStyle(node)[name], what);
    assert.equal(await look('[data-slug="orca"] .slot-card img', 'filter'), 'none', 'what there is to get is shown in its colours');
    assert.equal(await page.locator('[data-slug="orca"] .slot-lock').isVisible(), false);
    assert.equal(await page.locator('.col-count').innerText(), `${await page.locator('.slot[data-slug]').count()} cards`);
    const first = await page.locator('[data-col-first]').boundingBox();
    assert.ok(first.y < 80 && first.y + first.height < 480, 'the three cards are on the first screen of a phone');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cards-guest.png` });
    await pickCard(page, 'harpy-eagle');
    assert.equal(await page.locator('#keep-title').textContent(), 'Keep the Harpy Eagle');
    assert.equal(await page.locator('.first-intro p').textContent(), 'It goes straight into your collection.');
    const picture = (selector) => page.locator(selector).evaluate((img) => img.src);
    assert.equal(await picture('.first-photo img'), await picture('[data-first=harpy-eagle] img'));
    assert.equal(await page.locator('.first-form button[type=submit]').textContent(), 'Keep it');
    for (const selector of ['[data-join-with=google]', '[data-join-with=roblox]', '[data-join-login]']) {
        const url = new URL(await page.locator('.first-keep ' + selector).evaluate(node => node.href));
        assert.equal(url.searchParams.get('returnTo'), '/collection?animal=orca');
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cards-signup.png` });
    assert.equal(await page.locator('.first-form [name=password]').count(), 0);

    // From here on there is an account.
    const cards = { gorilla: { at: 1, from: 'welcome' } };
    const asked = [];
    const eco = () => ({ cards: { ...cards }, starter: asked.length ? 'harpy-eagle' : null });
    await page.route(/action=me$/, (route) => (page.sent.length ? route.fulfill({ json: { success: true, data: { user: OTTER } } }) : route.fallback()));
    await page.route(/action=collection$/, (route) => route.fulfill({ json: { success: true, data: { ...collectionState(eco()), wallet: 100 } } }));
    await page.route(/action=collect$/, async (route) => {
        asked.push(route.request().postDataJSON());
        cards['harpy-eagle'] = { at: 2, from: 'starter' };
        await route.fulfill({ json: { success: true, data: { collection: collectionState(eco()), wallet: 100, added: true, from: 'starter', card: { slug: 'harpy-eagle', name: 'Harpy Eagle' } } } });
    });
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { window.atFirst = document.querySelector('[data-col]')?.dataset.visitor; }));
    await page.locator('.first-form button[type=submit]').click();
    await page.waitForSelector('[data-slug="harpy-eagle"].owned', { timeout: 15000 });
    assert.equal(await page.evaluate(() => window.atFirst), 'player', 'a new player never sees the guest\u2019s page again');
    assert.equal(page.url(), site + '/collection?animal=orca');
    assert.deepEqual(page.sent, [['signup', { username: NEW.username, quick: true }]]);
    assert.equal(await page.locator('[data-col-count]').textContent(), '2');
    assert.equal(await page.locator('[data-col-first]').isVisible(), false);
    assert.equal(await page.locator('[data-col-starter]').isVisible(), false);
    assert.notEqual(await look('[data-slug="orca"] .slot-card img', 'filter'), 'none', 'a player sees what is still to get');
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-col-count]').textContent === '2', null, { timeout: 15000 });
    await page.waitForFunction(() => window.ABS_AUTH === 'user' && !sessionStorage.getItem('abs:first-card'));
    assert.deepEqual(asked, [{ op: 'starter', slug: 'harpy-eagle' }], 'asked for once');
    assert.deepEqual(page.broken, []);
});

test('pick again restores focus, validates the password and lets a taken name be fixed', async t => {
    const taken = 'An account with this username already exists';
    const page = await guestCards(t, { been: true, signup: [400, { success: false, error: taken }] });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await pickCard(page, 'african-lion');
    assert.equal(await page.locator('#keep-title').textContent(), 'Keep the African Lion');
    assert.equal(await page.locator('.first-photo').evaluate(node => node.getAnimations().length), 0);
    await page.locator('.first-again').click();
    await page.waitForFunction(() => document.activeElement.dataset.first === 'african-lion');
    assert.equal(await page.locator('.first-cards a:visible').count(), 3);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:first-card')), null);
    await pickCard(page, 'komodo-dragon');
    assert.equal(await page.locator('#keep-title').textContent(), 'Keep the Komodo Dragon');
    for (const [password, message, field] of [['short', 'Passwords need at least 8 characters.', 'password'], [NEW.password, taken, 'username']]) {
        await page.fill('.first-form [name=password]', password);
        await page.locator('.first-form button[type=submit]').click();
        await page.waitForFunction(text => document.querySelector('.first-form [role=alert]')?.textContent === text, message);
        assert.equal(await page.evaluate(() => document.activeElement.name), field);
        assert.equal(await page.locator('.first-form button[type=submit]').isEnabled(), true);
    }
    assert.deepEqual(page.sent, [['signup', NEW]]);
});

test('the first card and form fit above the dock on tall and short phones', async t => {
    const page = await guestCards(t);
    await pickCard(page, 'komodo-dragon');
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[375, 740], [390, 844], [320, 568], [375, 553]]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(w => innerWidth === w, width);
        const photo = await page.locator('.first-photo').boundingBox();
        assert.ok(Math.abs(photo.width - (height < 700 ? 84 : 150)) <= 10);
        assert.ok(await page.locator('.first-form button[type=submit]').evaluate(aboveDock), String(height));
        if (height >= 700) assert.ok(await page.locator('.first-again').evaluate(aboveDock), String(height));
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForFunction(() => innerWidth === 1280);
    const form = await page.locator('.first-form').boundingBox();
    const photo = await page.locator('.first-photo').boundingBox();
    assert.ok(form.x + form.width < photo.x && Math.abs(photo.width - 200) <= 10);
});

test('a failed form download opens signup with the picked card and return query', async t => {
    const page = await guestCards(t, { block: /\/join-form\.[^/]+\.js$/ });
    await page.locator('[data-first=harpy-eagle]').click();
    await page.waitForURL(url => url.pathname === '/signup' && url.searchParams.get('returnTo') === '/collection?animal=orca');
    await page.waitForFunction(() => document.querySelector('#auth-title')?.textContent === 'Keep your card');
    assert.equal(await page.locator('.auth-benefits').count(), 0);
    assert.equal(await page.locator('.auth-sub').textContent(), 'Make a free account and it goes straight into your collection.');
    assert.ok(await page.locator('.auth-why [data-first=harpy-eagle]').isVisible());
});

test('with scripts blocked the starter links still open signup', async t => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    t.after(() => context.close());
    const page = await context.newPage();
    await page.goto(site + '/collection');
    assert.equal(await page.locator('.first-cards a[href="/signup?returnTo=%2Fcollection"]').count(), 3);
    await page.locator('[data-first=african-lion]').click();
    await page.waitForURL(url => url.pathname === '/signup' && url.searchParams.get('returnTo') === '/collection');
});

test('whoever was signed in here never sees the guest\u2019s cards page, and a pick never replaces a first card', { timeout: 60000 }, async () => {
    const { collectionState } = require('../lib/collection');
    const page = await visit('/login');
    await page.evaluate(() => { localStorage.setItem('abs:in', '1'); sessionStorage.setItem('abs:first-card', 'african-lion'); });
    await signedIn(page, 1500);
    const asked = [];
    await page.route(/action=collect$/, (route) => { asked.push(1); return route.fulfill({ json: { success: false } }); });
    await page.route(/action=collection$/, (route) => route.fulfill({ json: { success: true, data: { ...collectionState({ cards: { 'komodo-dragon': { at: 1, from: 'starter' } }, starter: 'komodo-dragon' }), wallet: 5 } } }));
    await page.goto(`${site}/collection`, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('[data-col-first]').isVisible(), false, 'nor for a moment');
    await page.waitForFunction(() => document.querySelector('[data-slug="komodo-dragon"]').classList.contains('owned'), null, { timeout: 15000 });
    await page.waitForTimeout(500);
    assert.deepEqual(asked, []);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs:first-card')), null);
    await page.goto(`${site}/collection?u=TestHeron`, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('[data-col-first]').isVisible(), false, 'nor on somebody else\u2019s');
    await page.route(/action=me$/, (route) => route.fulfill({ status: 503, json: { success: false } }));
    await page.goto(`${site}/collection`);
    await page.waitForSelector('[data-col-error]:not([hidden])', { timeout: 20000 });
    assert.equal(await page.locator('[data-col-first]').isVisible(), false, 'nor while the server can\u2019t say who this is');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('two cards bought in a row both stay, even when the first answer is slow', async () => {
    const { collectionState } = require('../lib/collection');
    const page = await visit('/login');
    await signedIn(page);
    page.on('dialog', (dialog) => dialog.accept());
    const cards = {};
    const state = () => ({ ...collectionState({ cards: { ...cards } }), wallet: 90000 - 100 * Object.keys(cards).length });
    await page.route(/action=collection$/, (route) => route.fulfill({ json: { success: true, data: state() } }));
    await page.route(/action=collect$/, async (route) => {
        cards[route.request().postDataJSON().slug] = { at: 1, from: 'shop' };
        const now = state();
        await new Promise((resolve) => setTimeout(resolve, Object.keys(cards).length === 1 ? 1200 : 10));
        await route.fulfill({ json: { success: true, data: { collection: now, wallet: now.wallet, added: false } } });
    });
    await page.goto(`${site}/collection`);
    await page.waitForFunction(() => document.querySelector('[data-slug="orca"] [data-get]')?.hidden === false, null, { timeout: 15000 });
    for (const slug of ['orca', 'wombat']) await page.locator(`[data-slug="${slug}"] [data-get]`).evaluate((button) => button.click());
    await page.waitForTimeout(2200);
    assert.deepEqual(await page.evaluate(() => ['orca', 'wombat'].map((slug) => document.querySelector(`[data-slug="${slug}"]`).classList.contains('owned'))), [true, true]);
    assert.equal(await page.locator('[data-col-bp]').textContent(), '89,800');
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

test('a phone that cannot open the name window still gets its page', async () => {
    for (const old of [false, true]) {
        const page = await visit('/login');
        await page.addInitScript(`document.addEventListener('abs:ready', () => { window.isReady = true; });${old ? ' delete HTMLDialogElement.prototype.showModal;' : ''}`);
        await page.route(/action=me$/, (route) => route.fulfill({ json: { success: true, data: { user: { ...OTTER, publicNameChosen: false, needsPublicName: true } } } }));
        await page.goto(`${site}/community`);
        if (old) await page.waitForFunction(() => window.isReady, null, { timeout: 15000 });
        else await page.waitForSelector('dialog[open]', { timeout: 15000 });
        assert.deepEqual(page.broken, []);
        await page.context().close();
    }
});

test('a page left open shows the right player after another tab logged out, and in as somebody else', async () => {
    const page = await visit('/login');
    const other = await page.context().newPage();
    await other.route('**/api/**', (route) => route.fulfill({ status: 401, json: { success: false } }));
    let who = OTTER;
    for (const tab of [page, other]) await tab.route(/action=me$/, (route) => route.fulfill({ json: { success: true, data: { user: who } } }));
    await page.goto(`${site}/community`);
    await page.waitForFunction(() => window.ABS_USER?.username === 'TestOtter', null, { timeout: 15000 });
    await page.fill('[data-msg]', 'half a thought');
    who = null;
    await other.goto(`${site}/community`);
    await page.waitForFunction(() => window.ABS_AUTH === 'guest', null, { timeout: 15000 });
    who = { ...OTTER, id: 'p2', username: 'TestHeron', displayName: 'TestHeron' };
    await other.goto(`${site}/community`);
    await page.waitForFunction(() => window.ABS_USER?.username === 'TestHeron', null, { timeout: 15000 });
    assert.deepEqual(page.broken, []);
    await page.context().close();
});

for (const [width, height] of [[390, 844], [360, 740]]) {
    test('just a name and password above the phone bar at ' + width, async (t) => {
        const page = await visit('/signup?returnTo=/games', { answers: { signup: [201, { success: true, data: { mailed: false } }] } });
        t.after(() => page.context().close());
        await page.setViewportSize({ width, height });
        await page.evaluate(() => document.fonts.ready);
        await faded(page);
        assert.equal(await page.locator('[data-github]').count(), 0);
        assert.equal(await page.locator('[name=email]').isVisible(), false);
        await page.click('[data-password-choice]');
        await page.waitForSelector('.name-feedback .free');
        assert.equal(await page.locator('[data-form] input:visible').count(), 2);
        const providers = await page.locator('.provider').evaluateAll((all) => all.map((node) => [node.innerText.trim(), node.ariaLabel, node.getBoundingClientRect().top]));
        assert.deepEqual(providers.map(([text, label]) => [text, label]), [['Roblox', 'Continue with Roblox'], ['Google', 'Continue with Google']]);
        assert.equal(providers[0][2], providers[1][2]);
        assert.ok(await page.locator('[data-submit]').evaluate((button) => {
            const box = button.getBoundingClientRect();
            return !scrollY && !button.closest('.auth-body').scrollTop && box.bottom <= innerHeight &&
                [box.top + 3, box.bottom - 3].every((y) => button.contains(document.elementFromPoint(innerWidth / 2, y)));
        }));
        await fill(page, NEW);
        await send(page);
        await page.waitForURL(site + '/games');
        assert.deepEqual(page.sent, [['signup', { username: NEW.username, password: NEW.password }]]);
        assert.deepEqual(page.broken, []);
    });
}

for (const [answer, opens] of [['13', true], ['9', false]]) test('an account with no email ' + (opens ? 'can add one from settings and still connect Google' : 'hears whom to ask'), async (t) => {
    const page = await visit('/login', { answers: { 'allow-email': [200, { success: true }], 'add-email': [200, { success: true, data: { email: ADDRESS, mailed: true } }] } });
    t.after(() => page.context().close());
    const user = { ...OTTER, hasEmail: false, email: null, titles: [], mains: [], collection: { best: [], count: 0 },
        extreme: { ...OTTER.economy.extreme, days: [], played: 0, best: 0 } };
    await page.route(/action=(me|profile)$/, (route) => route.fulfill({ json: { success: true, data: { user } } }));
    await page.goto(site + '/profile?tab=account');
    const add = page.locator('[data-replace-email]');
    await add.waitFor();
    assert.equal(await add.textContent(), 'Add');
    assert.equal(await add.getAttribute('aria-label'), 'Add email');
    assert.ok(!await page.locator('[data-switches]').isVisible());
    assert.equal(await page.locator('[data-visit]').count(), 0, 'nothing is asked before the tap');
    assert.ok(!await page.locator('[data-remove-email]').isVisible());
    await add.click();
    await page.fill('[data-visit] input', answer);
    await page.click('[data-visit] button');
    if (!opens) {
        await page.getByText("You're all set. Ask a parent to help if you forget your password.").waitFor();
        assert.ok(!await page.locator('[data-add-email]').isVisible());
        return assert.deepEqual(page.sent, []);
    }
    await page.locator('[data-add-email]').waitFor();
    assert.equal(await page.locator('[data-p-email]').textContent(), 'Not added');
    assert.ok(await page.locator('[data-account-provider=google]').isVisible());
    await page.locator('[data-add-email] input').fill(ADDRESS);
    await page.locator('[data-add-email] button').click();
    await page.locator('[data-add-email]').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[data-p-email]').textContent(), ADDRESS);
    assert.equal(await page.locator('[data-p-verified]').textContent(), 'Not verified');
    assert.deepEqual(page.sent, [['allow-email', { emailAllowed: true }], ['add-email', { email: ADDRESS }]]);
});
