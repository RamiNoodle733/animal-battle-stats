'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');

for (const width of [375, 320]) test(`${width}px · recycled names, deleted history and joining old events`, async t => {
    let origin = process.env.ORIGIN;
    if (!origin) {
        const server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => server.close());
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 812 }, isMobile: true,
        hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC' });
    page.setDefaultTimeout(12000);
    const live = 'https://animalbattlestats.com';
    const id = '1'.repeat(24), other = '2'.repeat(24);
    const user = { id: '3'.repeat(24), username: 'Viewer', role: 'admin', owner: true, level: 1, economy: {} };
    const at = '2026-12-27T10:00:00Z';
    const old = { id, username: 'River', startedAs: 'Lake', since: at, deletedAt: at, by: 'person' };
    const current = { id: other, username: 'Lake', startedAs: 'Lake', since: at };
    let batches = 0, restored = false;
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== live) return route.abort();
        if (!url.pathname.startsWith('/api/')) {
            const response = await fetch(origin + url.pathname + url.search);
            return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') || undefined,
                body: Buffer.from(await response.arrayBuffer()) }).catch(() => {});
        }
        const params = url.searchParams;
        const ok = data => route.fulfill({ json: { success: true, data } });
        switch (params.get('action')) {
            case 'me': return ok({ user });
            case 'admin-settings': return ok({ excludedAccounts: [] });
            case 'admin-analytics': {
                if (params.has('options')) return ok({ options: {} });
                const first = params.get('accountId') === id;
                const person = first ? old : current;
                const events = (first ? ['Lake', 'River'] : ['Lake']).map((username, i) => ({
                    id: String(i), accountId: person.id, currentName: person.username, username,
                    occurredAt: at, eventType: i ? 'profile_update' : 'signup',
                    details: i ? { oldName: 'Lake', newName: 'River' } : {}
                }));
                return ok({ person: { ...person, others: first ? [] : [old] }, events, total: events.length });
            }
            case 'admin-account-copy': {
                const body = request.postDataJSON();
                restored = body.accountId === id && body.op === 'restore';
                delete old.deletedAt;
                return ok({ message: 'Account restored.', username: 'River' });
            }
            case 'admin-old-events': {
                if (request.method() === 'POST') batches++;
                return ok({ open: 3, joinable: 2001, accounts: 2, unknownNames: 1, unknownEvents: 2,
                    more: batches < 2, joined: batches === 1 ? 2000 : 1 });
            }
            case 'globe': return ok({ points: [], summary: {} });
            case 'stats': return ok({});
            default: return ok([]);
        }
    });
    await page.goto(live + '/community#events/Lake');
    const name = page.locator('[data-ev-visitor-name]');
    await name.getByRole('link', { name: 'River (deleted)' }).click();
    await name.getByText('Deleted on December 27, by the person.').waitFor();
    assert.match(await name.innerText(), /Signed up as Lake\. River since December 27/);
    const list = page.locator('[data-ev-list]');
    await list.getByText('Lake · River', { exact: true }).first().waitFor();
    assert.equal(await list.locator(':scope > li').count(), 2);
    assert.ok(await name.getByRole('button', { name: 'Delete the copy now' }).isVisible());
    const tooWide = () => page.evaluate(() => [document.documentElement, ...document.querySelectorAll('[data-ev-pane]:not([hidden]), [data-ev-visitor], [data-ev-list]')]
        .filter(node => node.scrollWidth > node.clientWidth + 1)
        .map(node => `${node.tagName} ${node.className} ${node.scrollWidth} > ${node.clientWidth}: ` + [...node.querySelectorAll('*')]
            .filter(inner => inner.getBoundingClientRect().right > node.getBoundingClientRect().right + 1)
            .slice(0, 4).map(inner => `${inner.tagName} ${inner.className} "${inner.textContent.trim().slice(0, 40)}"`).join(', ')));
    assert.deepEqual(await tooWide(), []);
    await name.getByRole('button', { name: 'Give it back' }).click();
    await name.locator('strong').waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-copy-op]') && document.querySelector('[data-ev-visitor-name] strong'));
    assert.ok(restored);
    await page.locator('[data-ev-view="settings"]').click();
    await page.getByRole('button', { name: 'Join them' }).click();
    await page.getByText('3 events stay open.', { exact: true }).waitFor();
    assert.equal(batches, 2);
    assert.deepEqual(await tooWide(), []);
    assert.deepEqual(errors, []);
});
