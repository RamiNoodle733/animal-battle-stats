'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { LEFT } = require('./page-errors');

const id = '1'.repeat(24), other = '2'.repeat(24);
const at = '2026-12-27T10:00:00Z';
// What lib/admin.js ownerView answers beside the name.
const details = {
    level: 4, role: 'user', createdAt: at, animal: 'Gray Wolf', vip: true, vipNumber: 17,
    private: {
        email: 'a.rather.long.address@example.test', emailConfigured: true, verified: true, status: 'Email off', topics: [], linked: ['google'], method: 'google',
        first: { at, from: 'google.com', page: 'Cassowary' }, seen: at, daysHere: 3, located: { at, place: 'Austin, TX, US', device: 'Mobile Chrome' },
        xp: 1240, lifetimeXp: 1240, bp: 860, prestige: 0, bestCalls: 6, days: 3, bestDays: 5,
        extreme: { rounds: 12, days: 4, average: 214, best: 402 }, recent: [{ at, type: 'site_visit', page: 'Home', place: 'Austin, TX, US', device: 'Mobile Chrome' }]
    }
};
const tooWide = page => page.evaluate(() => [document.documentElement, ...document.querySelectorAll('[data-ev-pane]:not([hidden]), [data-ev-visitor], [data-ev-list]')]
    .filter(node => node.scrollWidth > node.clientWidth + 1)
    .map(node => `${node.tagName} ${node.className} ${node.scrollWidth} > ${node.clientWidth}: ` + [...node.querySelectorAll('*')]
        .filter(inner => inner.getBoundingClientRect().right > node.getBoundingClientRect().right + 1)
        .slice(0, 4).map(inner => `${inner.tagName} ${inner.className} "${inner.textContent.trim().slice(0, 40)}"`).join(', ')));

async function openAsOwner(t, { width, height = 812, hash, answers }) {
    let origin = process.env.ORIGIN;
    if (!origin) {
        const server = http.createServer(require('./pages-only'));
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => server.close());
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    t.after(() => browser.close());
    const phone = width < 1000;
    const page = await browser.newPage({ viewport: { width, height }, isMobile: phone,
        hasTouch: phone, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'UTC' });
    page.setDefaultTimeout(12000);
    const live = 'https://animalbattlestats.com';
    const user = { id: '3'.repeat(24), username: 'Viewer', role: 'admin', owner: true, level: 1, economy: {} };
    const errors = [], asked = [];
    page.on('pageerror', err => { if (!LEFT.test(err.message)) errors.push(err.message); });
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
        const answer = answers[params.get('action')];
        if (answer && !params.has('options')) { asked.push(params); return ok(answer(params, request)); }
        switch (params.get('action')) {
            case 'me': return ok({ user });
            case 'admin-settings': return ok({ excludedAccounts: [] });
            case 'admin-analytics': return ok({ options: {} });
            case 'globe': return ok({ points: [], summary: {} });
            case 'stats': return ok({});
            default: return ok([]);
        }
    });
    await page.goto(live + '/community' + hash);
    return { page, errors, asked };
}

test('Events · signup method, current email and stacked location shortcuts on a phone', async t => {
    const item = { id: '1', username: 'River', accountId: id, eventType: 'signup', occurredAt: at,
        ownerAccount: { oneTap: true, email: 'river@example.test' }, location: { city: 'Katy', region: 'TX', country: 'US' },
        device: 'Mobile', os: 'iOS', page: '/extreme-diff', pageLabel: 'Extreme Diff' };
    const regular = { ...item, id: '2', accountId: other, username: 'Lake', ownerAccount: { oneTap: false, email: null } };
    const unknown = { ...item, id: '3', accountId: null, username: 'OldName', ownerAccount: undefined };
    const long = { ...item, id: '4', accountId: '4'.repeat(24), username: 'Maple',
        ownerAccount: { oneTap: true, email: 'one.really.long.email.address.that.wraps+<b>@example.test' } };
    const { page, errors, asked } = await openAsOwner(t, { width: 390, height: 844, hash: '#events', answers: {
        'admin-analytics': p => p.get('account') === long.username ? {
            person: { ...details, id: long.accountId, username: long.username, others: [] }, events: [long], total: 1
        } : ({
            events: p.get('cursor') ? [long] : [item, regular, unknown],
            nextCursor: p.get('cursor') ? null : 'more', total: 4, filters: { area: p.get('area') }
        })
    } });
    const list = page.locator('[data-ev-list]');
    const tap = list.locator('summary.ev-tap').first();
    await tap.getByText('One Tap sign-up', { exact: true }).waitFor();
    assert.equal(await tap.locator('.ev-address').innerText(), item.ownerAccount.email);
    assert.equal(await list.locator('summary.ev-signup:not(.ev-tap)').first().locator('.ev-no-address').innerText(), 'No email');
    assert.equal(await list.locator('.ev-no-address').last().innerText(), 'Email unavailable');
    assert.ok((await tap.boundingBox()).y < 720);
    await tap.locator('.ev-badge').tap();
    assert.match(await list.locator('details[open] .ev-more').innerText(), /iOS/);
    const press = async selector => {
        const previous = asked.length;
        await page.locator(selector).tap();
        await page.locator('[data-ev-refresh]:enabled').waitFor();
        assert.ok(asked.length > previous, selector);
        return asked.at(-1);
    };
    await press('[data-ev-preset="signup"]');
    const today = await press('[data-ev-preset="today"]');
    assert.match(today.get('from'), /T00:00:00\.000Z$/);
    for (const area of ['us', 'texas', 'houston']) {
        const p = await press('[data-ev-place="' + area + '"]');
        assert.equal(p.get('country'), 'US');
        assert.equal(p.get('area'), area === 'us' ? null : area);
        assert.equal(p.get('eventType'), 'signup');
        assert.equal(p.get('from'), today.get('from'));
        assert.equal(p.get('audience'), 'accounts');
    }
    const timeline = page.locator('[data-ev-mode="time"]');
    const people = page.locator('[data-ev-mode="people"]');
    const beforeMode = asked.length;
    await tap.locator('.ev-badge').tap();
    await timeline.tap();
    const expanded = list.locator('details[open] > .ev-more');
    assert.equal(await expanded.count(), 1);
    await people.tap();
    await list.locator('.ev-group summary.ev-tap').first().waitFor();
    await people.tap();
    assert.equal(asked.length, beforeMode);
    assert.equal(await expanded.count(), 1);
    await press('[data-ev-more]');
    assert.equal(await list.locator('.ev-group > details[open]').count(), 1);
    assert.equal(await expanded.count(), 1);
    assert.match(await expanded.innerText(), /iOS/);
    assert.equal(await list.locator('.ev-group .ev-address').first().innerText(), item.ownerAccount.email);
    await timeline.tap();
    assert.equal(await expanded.count(), 1);
    const week = await press('[data-ev-preset="week"]');
    const next = await press('[data-ev-more]');
    assert.equal(next.get('cursor'), 'more');
    assert.equal(next.get('area'), 'houston');
    assert.equal(next.get('from'), week.get('from'));
    assert.equal(await list.locator('.ev-address').last().innerText(), long.ownerAccount.email);
    assert.equal(await list.locator('.ev-address b').count(), 0);
    assert.deepEqual(await tooWide(page), []);
    const anywhere = await press('[data-ev-place="all"]');
    assert.equal(anywhere.has('country') || anywhere.has('area'), false);
    assert.equal(anywhere.get('eventType'), 'signup');
    const off = await press('[data-ev-preset="week"]');
    assert.equal(off.has('from'), false);

    await press('[data-ev-place="houston"]');
    const cutoff = await press('[data-ev-preset="week"]');
    await press('[data-ev-more]');
    const secondPage = list.locator('details').filter({ hasText: long.username });
    await secondPage.locator('.ev-badge').tap();
    await secondPage.locator('.ev-more').waitFor();
    // The options request can race the feed. Interrupt just the feed.
    const busy = route => {
        const p = new URL(route.request().url()).searchParams;
        if (p.get('action') !== 'admin-analytics' || p.has('options')) return route.fallback();
        return route.fulfill({ status: 429, contentType: 'text/html', body: '<h1>Busy</h1>' });
    };
    await page.route('**/api/community?*', busy);
    await page.locator('[data-ev-refresh]').tap();
    await page.locator('[data-ev-summary]').filter({ hasText: /retry/i }).waitFor();
    await page.unroute('**/api/community?*', busy);
    assert.ok(await secondPage.locator('.ev-more').isVisible());
    assert.equal(await list.locator(':scope > li').count(), 4);
    assert.equal(await page.locator('[data-ev-filters]').getAttribute('data-since'), cutoff.get('from'));
    for (const via of ['Back', 'Everybody']) {
        const before = asked.length;
        await secondPage.locator('summary').getByRole('link', { name: long.username, exact: true }).tap();
        const everybody = page.locator('[data-everybody]');
        await everybody.waitFor();
        assert.equal(asked.at(-1).get('accountId'), long.accountId);
        if (via === 'Back') await page.goBack();
        else await everybody.tap();
        await page.locator('[data-ev-visitor]').waitFor({ state: 'hidden' });
        await page.locator('[data-ev-refresh]:enabled').waitFor();
        assert.equal(asked.length, before + 1, via + ' must not refetch the feed');
        assert.equal(await list.locator(':scope > li').count(), 4);
        assert.ok(await secondPage.locator('.ev-more').isVisible());
        assert.equal(await list.locator('.ev-address').count(), 2);
        assert.equal(await page.locator('[data-ev-filters]').getAttribute('data-since'), cutoff.get('from'));
        for (const control of ['[data-ev-place="houston"]', '[data-ev-preset="week"]', '[data-ev-preset="signup"]'])
            assert.equal(await page.locator(control).getAttribute('aria-pressed'), 'true', control);
    }
    await page.evaluate(() => { window.ABS_USER = null; document.dispatchEvent(new CustomEvent('abs:user')); });
    assert.equal(await list.locator('.ev-address').count(), 0);
    assert.deepEqual(errors, []);
});

for (const denied of [401, 403]) test(`Events · Live outages and access loss (${denied})`, async t => {
    const signup = { id: '1', eventType: 'signup', accountId: id, username: 'Brook', occurredAt: at,
        ownerAccount: { oneTap: true, email: 'brook@example.test' } };
    let sources = [];
    const { page, errors } = await openAsOwner(t, { width: 350, hash: '#events', answers: {
        globe: () => ({ points: [{ key: 'sample', label: 'Sample', lat: 1, lng: 1, totalEvents: 1 }], summary: {} }),
        'globe-point': () => ({ summary: { label: 'Sample', totalEvents: 1 } }),
        'admin-analytics': () => ({ events: [signup], total: 1 }),
        'admin-overview': () => ({
            online: [{ who: 'Brook', lastSeen: at }], today: { visits: 831 }, referrers: sources,
            players: [{ ...signup, events: 3, last: at }], topPages: [{ url: '/games', label: 'Games', views: 5, visitors: 2 }]
        })
    } });
    const live = page.locator('[data-ev-view="live"]');
    const address = page.locator('[data-ev-list] .ev-address');
    const summary = page.locator('[data-ev-today], [data-ev-pages], [data-ev-refs], [data-ev-players]');
    const route = '**/api/community?action=admin-overview*';
    await address.waitFor();
    if (denied === 403) {
        await page.locator('[data-ip-tab="places"]').tap();
        await page.locator('[data-places] [data-key="sample"]').tap();
        await page.waitForFunction(() => document.querySelector('[data-place-events]')?.textContent.includes('Loading') === false);
        assert.equal(await page.locator('[data-place-events] .ev-address').count(), 1);
        await page.locator('[data-ip-tab="events"]').tap();
        await address.waitFor();
    }
    await live.tap();
    await page.locator('[data-ev-today]').getByText('831', { exact: true }).waitFor();
    assert.match(await page.locator('[data-ev-refs]').innerText(), /no referring sites recorded/i);
    await page.route(route, r => denied === 401 ? r.abort('failed') : r.fulfill({ status: 429, contentType: 'text/html', body: 'Busy' }), { times: 1 });
    await live.tap();
    await page.locator('[data-ev-online]').getByText(/unavailable/i).waitFor();
    assert.ok((await summary.allTextContents()).every(text => !text.trim()));
    assert.equal(await address.count(), 1);
    sources = [{ host: 'source.test', count: 1 }];
    await live.tap();
    await page.locator('[data-ev-refs]').getByText('source.test', { exact: true }).waitFor();
    await page.route(route, r => r.fulfill({ status: denied, contentType: 'text/html', body: 'Denied' }));
    await live.tap();
    await page.locator('[data-owner-only]').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.ev-address, [data-place-events]').count(), 0);
    assert.ok((await summary.allTextContents()).every(text => !text.trim()));
    assert.equal(await page.locator('[data-ev-online]').textContent(), '');
    assert.deepEqual(errors, []);
});

for (const width of [375, 320]) test(`${width}px · recycled names, deleted history and joining old events`, async t => {
    const old = { ...details, id, username: 'River', startedAs: 'Lake', since: at, deletedAt: at, by: 'person' };
    const current = { ...details, id: other, username: 'Lake', startedAs: 'Lake', since: at };
    let batches = 0, restored = false;
    const { page, errors } = await openAsOwner(t, { width, hash: '#events/Lake', answers: {
            'admin-analytics': params => {
                const first = params.get('accountId') === id;
                const person = first ? old : current;
                const events = (first ? ['Lake', 'River'] : ['Lake']).map((username, i) => ({
                    id: String(i), accountId: person.id, currentName: person.username, username,
                    occurredAt: at, eventType: i ? 'profile_update' : 'signup',
                    details: i ? { oldName: 'Lake', newName: 'River' } : {}
                }));
                return { person: { ...person, others: first ? [] : [old] }, events, total: events.length };
            },
            'admin-account-copy': (params, request) => {
                const body = request.postDataJSON();
                restored = body.accountId === id && body.op === 'restore';
                delete old.deletedAt;
                return { message: 'Account restored.', username: 'River' };
            },
            'admin-old-events': (params, request) => {
                if (request.method() === 'POST') batches++;
                return { open: 3, joinable: 2001, accounts: 2, unknownNames: 1, unknownEvents: 2,
                    more: batches < 2, joined: batches === 1 ? 2000 : 1 };
            }
    } });
    const name = page.locator('[data-ev-visitor-name]');
    await name.getByRole('link', { name: 'River (deleted)' }).click();
    await name.getByText('Deleted on December 27, by the person.').waitFor();
    assert.match(await name.innerText(), /Signed up as Lake\. River since December 27/);
    const list = page.locator('[data-ev-list]');
    await list.getByText('Lake · River', { exact: true }).first().waitFor();
    assert.equal(await name.getByRole('link', { name: 'Open profile' }).count(), 0, 'a deleted account has no profile');
    assert.equal(await list.locator(':scope > li').count(), 2);
    assert.ok(await name.getByRole('button', { name: 'Delete the copy now' }).isVisible());
    assert.deepEqual(await tooWide(page), []);
    await name.getByRole('button', { name: 'Give it back' }).click();
    await page.waitForFunction(() => !document.querySelector('[data-copy-op]') && document.querySelector('[data-ev-visitor-name] h3'));
    assert.ok(restored);
    await page.locator('[data-ev-view="settings"]').click();
    await page.getByRole('button', { name: 'Join them' }).click();
    await page.getByText('3 events stay open.', { exact: true }).waitFor();
    assert.equal(batches, 2);
    assert.deepEqual(await tooWide(page), []);
    assert.deepEqual(errors, []);
});

test('320x568 · the owner gives VIP from the card, sees the number and can take it back', async t => {
    const plain = { ...details, vip: undefined, vipNumber: undefined, id, username: 'Ciao', startedAs: 'Ciao', since: at, others: [], private: { ...details.private, gift: 'give' } };
    const sent = [];
    const { page, errors } = await openAsOwner(t, { width: 320, height: 568, hash: '#events/Ciao', answers: {
        'admin-analytics': () => ({ person: plain, events: [], total: 0 }),
        admin: (params, request) => {
            sent.push(request.postDataJSON());
            return { user: sent.at(-1).on ? { vip: true, vipNumber: 1, gift: 'back' } : { gift: 'give' } };
        }
    } });
    const card = page.locator('[data-ev-visitor-name].owner-card');
    await card.getByText('More about the account').tap();
    await card.getByText('Free, and not a sale.').waitFor();
    assert.equal(await card.locator('.oc-vip').count(), 0);
    await card.getByRole('button', { name: 'Give VIP forever' }).tap();
    await card.getByText('VIP #1, a gift from you.').waitFor();
    assert.equal(await card.locator('.oc-vip').innerText(), 'VIP #1');
    assert.deepEqual(await tooWide(page), []);
    await card.getByRole('button', { name: 'Take the VIP back' }).tap();
    await card.getByText('Free, and not a sale.').waitFor();
    assert.equal(await card.locator('.oc-vip').count(), 0);
    assert.deepEqual(sent, [true, false].map(on => ({ op: 'vip', userId: id, on })));
    assert.deepEqual(errors, []);
});

for (const [width, height] of [[375, 667], [320, 568], [1366, 768]]) test(`${width}x${height} · one tap on a name shows who it is, from every list`, async t => {
    const ciao = { ...details, id, username: 'Ciao', startedAs: 'Ciao', since: at, others: [] };
    const event = (n, extra = {}) => ({ id: String(n).padStart(24, '0'), accountId: id, currentName: 'Ciao', username: 'Ciao', visitor: 'ab12cd', occurredAt: at,
        eventType: 'site_visit', pageLabel: 'Cassowary', pageUrl: '/stats/cassowary', page: '/stats/cassowary', location: { city: 'Austin', country: 'US' }, device: 'Mobile', browser: 'Chrome', details: {}, ...extra });
    const { page, errors, asked } = await openAsOwner(t, { width, height, hash: '#events', answers: {
        'admin-analytics': params => {
            const events = Array.from({ length: 40 }, (_, n) => event(n));
            return params.get('account') ? { person: ciao, events, total: 57, nextCursor: 'x' } : { events, total: 400, nextCursor: 'x' };
        },
        'admin-overview': () => ({ online: [{ who: 'Ciao', player: true, accountId: id, pageLabel: 'Home', pageUrl: '/', lastSeen: at }], today: {}, topPages: [], referrers: [],
            players: [{ username: 'Ciao', accountId: id, currentName: 'Ciao', events: 9, last: at }] })
    } });
    const card = page.locator('[data-ev-visitor-name].owner-card');
    const press = async (target) => { await target.waitFor(); await (width < 1000 ? target.tap() : target.click()); };
    const inSight = async (from) => {
        await card.locator('.oc-face img').waitFor();
        // Level, address, VIP and the way to the profile: on the screen, uncovered, nothing scrolled.
        const hidden = await page.evaluate(() => ['.oc-marks b', '.oc-vip', '.oc-mail b', '[data-copy]', '.oc-go .btn-gold', '[data-everybody]'].filter(part => {
            const node = document.querySelector('[data-ev-visitor-name].owner-card ' + part);
            const box = node?.getBoundingClientRect();
            const top = box && document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return !top || !(node.contains(top) || top.contains(node));
        }));
        assert.deepEqual(hidden.filter(part => height > 600 || !/oc-go|everybody/.test(part)), [], from);
        assert.match(await card.innerText(), /Ciao\s+Level 4\s+VIP #17[^]*a\.rather\.long\.address@example\.test[^]*December 27 with Google\s+From google\.com to Cassowary[^]*ame on 3 days[^]*Austin, TX, US\s+Mobile Chrome[^]*1,240 XP · 860 BP\s+3 days in a row, best 5[^]*12 rounds\s+Average 214, best 402/);
        assert.equal(await card.getByRole('link', { name: 'Open profile' }).getAttribute('href'), '/profile/Ciao');
        assert.deepEqual(await tooWide(page), []);
    };
    const back = async (rows = 40) => {
        // Where it stands is checked above. A tap aimed at a card that's still moving missed it once on a slow machine.
        await card.getByRole('button', { name: 'Everybody' }).evaluate((button) => button.click());
        await page.locator('[data-ev-pane="stream"]:not([data-person])').waitFor();
        await page.waitForFunction(rows => location.hash === '#events' && document.querySelectorAll('[data-ev-list] > li').length === rows, rows);
    };
    const names = page.locator('[data-ev-list] summary').getByRole('link', { name: 'Ciao' });
    await names.nth(7).scrollIntoViewIfNeeded();
    await press(names.nth(7));
    await inSight('timeline');
    const line = page.locator('[data-ev-summary]');
    await page.waitForFunction(() => document.querySelector('[data-ev-summary]').textContent === '40 of 57 events, newest first');
    assert.equal(asked.at(-1).get('order'), null);
    assert.equal(await names.count(), 0, 'the rows leave out the name that stands on top');
    await page.evaluate(() => addEventListener('pointerdown', () => { window.pressedAt = scrollY; }, { capture: true }));
    await press(page.getByRole('button', { name: 'Oldest first' }));
    await page.waitForFunction(() => document.querySelector('[data-ev-summary]').textContent.endsWith('oldest first'));
    assert.equal(await page.evaluate(() => scrollY - window.pressedAt), 0, 'turning it round keeps the place on the page');
    assert.equal(asked.at(-1).get('order'), 'oldest');
    await press(page.getByRole('button', { name: 'Newest first' }));
    await page.waitForFunction(() => document.querySelector('[data-ev-summary]').textContent.endsWith('newest first'));
    await back();
    assert.match(await line.innerText(), /1 accounts or guests/);
    await press(page.locator('[data-ev-mode="people"]'));
    await press(page.locator('.ev-group summary').getByRole('link', { name: 'Ciao' }));
    await inSight('by player');
    await back(1); // the list comes back the way it was left, by player
    for (const list of ['[data-ev-online]', '[data-ev-players]']) {
        await press(page.locator('[data-ev-view="live"]'));
        await press(page.locator(list).getByRole('link', { name: 'Ciao' }));
        await inSight(list);
        await back();
    }
    assert.deepEqual(errors, []);
});
