'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { postWarning } = require('../astro/src/lib/contact.mjs');

test('a phone number stays in both boxes on a small phone and never leaves', async t => {
    let origin = process.env.ORIGIN;
    if (!origin) {
        const server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => server.close());
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    page.setDefaultTimeout(10000);
    const site = 'https://animalbattlestats.com';
    const typed = '555-0142';
    const sent = [];
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if ((req.postData() || '').includes(typed) || req.url().includes(typed) ||
            (req.method() === 'POST' && /^\/api\/(comments|chat)$/.test(url.pathname))) sent.push(url.pathname);
        if (url.origin !== site) return route.abort();
        if (!url.pathname.startsWith('/api/')) {
            const file = await fetch(origin + url.pathname + url.search);
            return route.fulfill({ status: file.status, contentType: file.headers.get('content-type') || undefined,
                body: Buffer.from(await file.arrayBuffer()) }).catch(() => {});
        }
        const data = url.searchParams.get('action') === 'me'
            ? { user: { id: '1'.repeat(24), username: 'GooseFan', level: 1, economy: {} } } : [];
        return route.fulfill({ json: { success: true, data } });
    });
    for (const [path, selector] of [['/community', '[data-msg]'], ['/community?thread=' + '2'.repeat(24), '[data-cm-text]']]) {
        await page.goto(site + path);
        await page.waitForFunction(() => Boolean(window.ABS_USER));
        const box = page.locator(selector);
        await box.fill(typed);
        await box.locator('xpath=ancestor::form').locator('button[type=submit]').click();
        const note = page.getByText(postWarning, { exact: true });
        await note.waitFor({ state: 'visible' });
        await page.waitForTimeout(250);
        assert.equal(await box.inputValue(), typed);
        const rect = await note.boundingBox();
        assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= 667 && rect.x >= 0 && rect.x + rect.width <= 375);
        assert.deepEqual(sent, []);
        await box.fill('the goose wins');
        await note.waitFor({ state: 'hidden' });
    }
});

test('two quick taps sign up once, also when the check comes late or never', async t => {
    let origin = process.env.ORIGIN;
    if (!origin) {
        const server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => server.close());
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const site = 'https://animalbattlestats.com';
    for (const quick of [false, true]) for (const how of ['late', 'never']) {
        const page = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const waiting = Promise.withResolvers();
        let asked = 0;
        let made = 0;
        await page.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== site) return route.abort();
            if (url.pathname.startsWith('/api/')) {
                const action = url.searchParams.get('action');
                if (action === 'signup') {
                    made++;
                    if (quick) assert.deepEqual(route.request().postDataJSON(), { username: 'GooseFan9', quick: true });
                }
                if (action === 'me') return route.fulfill({ status: 401, json: { success: false } });
                return route.fulfill({ json: { success: true, data: action === 'signup' ? { user: { id: '1'.repeat(24), username: 'GooseFan9' } } : {} } });
            }
            if (/contact-field/.test(url.pathname)) {
                asked++;
                if (how === 'never') return route.abort();
                await waiting.promise;
            }
            const file = await fetch(origin + url.pathname + url.search);
            return route.fulfill({ status: file.status, contentType: file.headers.get('content-type') || undefined,
                body: Buffer.from(await file.arrayBuffer()) }).catch(() => {});
        });
        await page.goto(site + (quick ? '/collection' : '/signup'));
        if (quick) {
            await page.waitForFunction(() => window.ABS_AUTH === 'guest');
            await page.click('[data-first=harpy-eagle]');
        }
        if (!quick) await page.click('[data-password-choice]');
        const form = quick ? '.first-form' : '[data-form]';
        const button = page.locator(form + ' [type=submit]');
        await page.waitForFunction(form => document.querySelector(form + ' [type=submit]')?.disabled === false, form);
        await page.fill(form + ' [name=username]', 'GooseFan9');
        if (!quick) await page.fill('[data-form] [name=password]', require('node:crypto').randomBytes(10).toString('hex'));
        await button.evaluate(node => { node.click(); node.click(); });
        await page.waitForTimeout(250);
        waiting.resolve();
        await page.waitForFunction(() => localStorage.getItem('abs:been') === '1');
        assert.ok(asked, how + ': the check was asked for');
        assert.equal(made, 1, how);
        await page.close();
    }
});
