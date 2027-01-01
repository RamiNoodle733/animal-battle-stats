'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { gzipSync } = require('node:zlib');
const { games } = require('../data/roblox-animal-games.json');
const numbers = require('../data/game-numbers.json');
const { rankAnimals } = require('../lib/animal-metrics');
const { gameRanking, firstPair, fight, packFight, resultWords, packWords, packName, packNeeded, shown } = require('../astro/src/lib/game-fight.mjs');

const publicSite = 'https://animalbattlestats.com';
const routes = { feral: 'feral', savannah: 'savannah-life', pixel: 'pixel-savannah' };
const real = rankAnimals(require('../animal_stats.json'));
const servers = [];
let browser, site, host;

async function serve(handler) {
    const server = http.createServer(handler);
    servers.push(server);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return 'http://127.0.0.1:' + server.address().port;
}

before(async () => {
    site = await serve(require('./pages-only'));
    host = await serve((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html', 'Referrer-Policy': req.url === '/' ? 'no-referrer' : 'unsafe-url' });
        res.end('<!doctype html><body style="margin:0"></body>');
    });
    const playwright = require('playwright');
    browser = process.env.BROWSER === 'webkit' ? await playwright.webkit.launch() :
        await playwright.chromium.launch({ channel: process.env.CHROME_CHANNEL });
});
after(async () => {
    await browser?.close();
    for (const server of servers) server.close();
});

async function fresh(t, reducedMotion = 'reduce') {
    const context = await browser.newContext({ viewport: { width: 800, height: 760 }, reducedMotion });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
    return page;
}

async function fits(frame, width) {
    const dimensions = await frame.locator('main').evaluate(async main => {
        if (document.readyState !== 'complete') await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
        // ready alone answers at once while nothing has asked for a font yet.
        await Promise.all([...document.fonts].map(face => face.load().catch(() => {})));
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const doc = document.documentElement;
        // The steel frame of a health bar lies around it on purpose, so there the words decide.
        const words = bar => { const [out, within] = [bar.firstElementChild.nextElementSibling.getBoundingClientRect(), bar.getBoundingClientRect()]; return out.left < within.left || out.right > within.right || out.height > within.height + 1; };
        const overflow = [...main.querySelectorAll('h1, b, .health, [role=status], button, a, footer')]
            .filter(el => el.matches('.health') ? words(el) : el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
            .map(el => el.textContent.trim());
        return [innerWidth, doc.scrollWidth, innerHeight, doc.scrollHeight, main.offsetHeight, overflow,
            main.querySelector('.daily').getBoundingClientRect().top];
    });
    assert.deepEqual(dimensions.slice(0, 6), [width, width, 450, 450, 450, []]);
    return dimensions[6];
}

for (const [code, slug] of Object.entries(routes)) {
    const game = games.find(g => g.code === code);
    const ranked = gameRanking(real.filter(a => game.animals.includes(a.slug)), numbers[code]);
    const first = firstPair(ranked, game.added, game.first);
    const longest = [...ranked].sort((a, b) => b.name.length - a.name.length)[0];
    const stronger = ranked.find(a => packNeeded(a, longest) > 1);
    for (const width of [300, 360, 390, 580, 720]) test(`${slug} on another site at ${width}px`, async t => {
        const animate = width === 300 || width === 720;
        const page = await fresh(t, animate ? 'no-preference' : 'reduce');
        const counts = [], bad = [], pictures = new Set(), assets = new Set();
        await page.context().route('**/*', route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin === host && request.isNavigationRequest()) return route.continue();
            if (url.origin !== site || (url.pathname.startsWith('/api/') && url.pathname !== '/api/tally')) {
                bad.push(url.pathname);
                return route.abort();
            }
            if (url.pathname === '/api/tally') {
                const origin = request.headers().origin;
                if (origin && origin !== site) bad.push('wrong tally origin');
                counts.push(request.postData());
                return route.fulfill({ status: 204 });
            }
            if (url.pathname.startsWith('/tier-list/')) return route.fulfill({ contentType: 'text/html', body: 'game' });
            if (url.pathname.startsWith('/images/animals/')) pictures.add(url.pathname);
            if (['document', 'stylesheet', 'script'].includes(request.resourceType())) assets.add(url.href);
            return route.continue();
        });
        await page.addInitScript(() => {
            if (window === window.top) return;
            const denied = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
            for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) Object.defineProperty(window, key, { get: denied });
            Object.defineProperty(document, 'cookie', { get: denied, set: denied });
        });
        await page.goto(host + '/guide?section=animals');
        await page.evaluate(({ src, width }) => {
            document.body.style.paddingTop = '620px';
            const iframe = document.createElement('iframe');
            iframe.width = width;
            iframe.height = 450;
            iframe.src = src;
            document.body.append(iframe);
        }, { width, src: site + '/embed/' + slug });
        const frame = page.frameLocator('iframe');
        const play = frame.locator('[data-fight]'), next = frame.locator('[data-next]'), pack = frame.locator('[data-pack]');
        const picks = frame.locator('select');
        const status = frame.getByRole('status');
        await play.waitFor();
        const top = await fits(frame, width);
        assert.deepEqual(counts, []);
        const seen = page.waitForRequest(r => r.postData() === 'embed_seen_' + code);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await seen;
        assert.equal(pictures.size, 2);
        assert.equal(await picks.first().locator('option').count(), ranked.length);
        assert.deepEqual(await picks.evaluateAll(nodes => nodes.map(n => n.value)), first.map(a => a.slug));
        assert.equal(await frame.locator('meta[name=robots]').getAttribute('content'), 'noindex, nofollow');
        let bytes = 0;
        for (const url of assets) bytes += gzipSync(await (await page.request.get(url)).body()).length;
        assert.ok(bytes < 45000, `${bytes} compressed bytes`);
        assert.equal(await frame.locator('.art img').evaluateAll(images => images.every(img => img.naturalWidth > 0)), true);
        for (const [a, b] of [first, [longest, stronger]]) {
            if (a === longest) {
                await picks.first().selectOption(a.slug);
                await picks.last().selectOption(b.slug);
                assert.equal(await frame.locator('.card b span').first().textContent(), a.name);
                assert.equal(await fits(frame, width), top);
            }
            const result = fight(a, b);
            const loser = result.winner.animal === a ? 1 : 0;
            const one = result.winner.animal, other = [a, b][loser];
            const n = packNeeded(one, other);
            await play.press('Enter');
            if (animate) {
                await frame.locator('[data-fight]:disabled').waitFor();
                assert.equal(await fits(frame, width), top);
            } else {
                assert.equal(await next.isVisible(), true);
                assert.equal(await frame.locator('main').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
            }
            await next.waitFor();
            assert.equal(await status.textContent(), resultWords(result, game.short, game.close).title);
            assert.deepEqual(await frame.locator('.health span').allTextContents(), result.sides.map(s => String(shown(s.left))));
            assert.equal(await fits(frame, width), top);
            assert.equal(await pack.textContent(), 'Send ' + packName(other, n));
            await pack.click();
            if (animate) assert.equal(await fits(frame, width), top);
            await next.waitFor();
            const group = packFight(one, other, n);
            assert.equal(await status.textContent(), packWords(group, n, game.short).title);
            if (!loser) group.sides.reverse();
            assert.deepEqual(await frame.locator('.health span').allTextContents(), group.sides.map(s => String(shown(s.left))));
            assert.equal(await pack.isVisible(), false);
            assert.equal(await fits(frame, width), top);
            await next.press('Enter');
            assert.equal(await play.isVisible(), true);
            assert.notDeepEqual(await picks.evaluateAll(nodes => nodes.map(n => n.value)), [a.slug, b.slug]);
        }
        const links = frame.locator('a');
        assert.equal(await links.count(), 2);
        for (const link of await links.all()) {
            assert.equal(await link.getAttribute('target'), '_blank');
            assert.equal(await link.getAttribute('rel'), 'noopener');
            const opened = page.context().waitForEvent('page');
            await link.click();
            const tab = await opened;
            await tab.waitForLoadState();
            const url = new URL(tab.url());
            assert.equal(url.origin + url.pathname, site + '/tier-list/' + game.key);
            assert.deepEqual(Object.fromEntries(url.searchParams), {
                utm_source: 'embed', utm_medium: 'widget', utm_campaign: code, utm_content: new URL(host).host
            });
            await tab.close();
        }
        assert.deepEqual(counts, ['seen', 'fight', 'out', 'out'].map(step => `embed_${step}_${code}`));
        assert.deepEqual(bad, []);
    });
}

test('the three copied lines work unchanged on a blank page and clipboard denial selects the line', async t => {
    const page = await fresh(t);
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => {
            if (window.deny) throw new Error('blocked');
            window.copied = text;
        } } });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== site) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, data: { user: null } } });
        return route.continue();
    });
    await page.goto(site + '/embed');
    const lines = page.locator('input[readonly][aria-label$="embed code"]');
    assert.equal(await lines.count(), 3);
    assert.equal(await page.locator('article.embeds iframe').count(), 3);
    const blank = await page.context().newPage();
    // Keep the pasted HTTPS address intact, but serve the candidate build locally.
    await blank.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === host) return route.continue();
        if (url.origin !== publicSite) return route.abort();
        if (url.pathname === '/api/tally') return route.fulfill({ status: 204 });
        return route.fulfill({ response: await blank.request.get(site + url.pathname) });
    });
    for (const [i, [code, slug]] of Object.entries(routes).entries()) {
        const game = games.find(g => g.code === code);
        const line = await lines.nth(i).inputValue();
        assert.equal(line, `<iframe src="${publicSite}/embed/${slug}" title="${game.short}: who wins a 1v1?" width="100%" height="450" style="border:0;max-width:640px;color-scheme:light" loading="lazy"></iframe>`);
        const button = page.locator('[data-copy-line]').nth(i);
        await button.click();
        assert.equal(await button.textContent(), 'Copied');
        assert.equal(await page.evaluate(() => window.copied), line);
        await blank.goto(host);
        await blank.evaluate(html => { document.body.innerHTML = html; }, line);
        const widget = blank.frameLocator('iframe');
        await fits(widget, 640);
        assert.equal(await widget.locator('.daily').evaluate(link => new URL(link.href).searchParams.get('utm_content')), 'unknown');
        await widget.locator('[data-fight]').click();
        await widget.locator('[data-next]').waitFor();
    }
    await blank.close();
    await page.evaluate(() => { window.deny = true; });
    await page.locator('[data-copy-line]').first().click();
    assert.ok(await lines.first().evaluate(el => el === document.activeElement && !el.selectionStart && el.selectionEnd === el.value.length));
});
