'use strict';

// /pt/tier-list, /es/tier-list and so on: every language says everything, long names break where they may, the order is the
// English list's, and the pages know each other (lib/tiers-abroad.mjs, pages/[tongue]/tier-list.astro).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
const skip = !fs.existsSync(path.join(dist, 'pt', 'tier-list.html')) && 'dist/ isn’t built';
const words = import('../astro/src/lib/tiers-abroad.mjs');
const tongues = (code) => require(`../data/tongues/${code}.json`);
const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/&#39;|&#x27;/g, "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&').trim();
const slugs = (html) => [...html.matchAll(/<a class="tchip[^"]*" href="([^"]+)"/g)].map(([, href]) => href.replaceAll('&amp;', '&'));
const slugOf = (href) => href.match(/[/#]([a-z0-9-]+)$/)[1];
const alternates = (html) => Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, lang, href]) => [lang, href]));

test('every language says everything', async () => {
    const { TIER_WORDS } = await words;
    const { ABROAD } = await import('../astro/src/lib/fights-abroad.mjs');
    const { TONGUES } = await import('../astro/src/lib/tongue.mjs');
    assert.deepEqual(Object.keys(TIER_WORDS).sort(), Object.keys(ABROAD).sort());
    assert.deepEqual(['en', ...Object.keys(TIER_WORDS)].sort(), Object.keys(TONGUES).sort());
    const gaps = (value) => [...new Set(JSON.stringify(value).match(/\{\w+\}/g))].sort();
    for (const [code, said] of Object.entries(TIER_WORDS)) {
        assert.deepEqual(Object.keys(said), Object.keys(TIER_WORDS.es), code);
        assert.equal(new Set(said.tiers).size, 6, code);
        assert.equal(said.how.length, 3, code);
        assert.deepEqual(Object.entries(said).map(([key, value]) => [key, gaps(value)]), Object.entries(TIER_WORDS.es).map(([key, value]) => [key, gaps(value)]), code);
        assert.doesNotMatch(JSON.stringify(said), /[—–]|undefined/, code);
    }
});

test('a long name breaks where it may, and never leaves one letter behind', async () => {
    const { TIER_WORDS, onTile } = await words;
    for (const code of Object.keys(TIER_WORDS)) {
        for (const { name } of Object.values(tongues(code).names)) {
            const tile = onTile(code, name);
            assert.equal(tile.name.replace(/[\u00AD\u200B]/g, ''), name, code);
            const pieces = tile.name.split(/[\s\u00AD\u200B・-]+/).filter(Boolean);
            const most = { ja: 7, ru: 8 }[code] || 13;
            assert.ok(pieces.every((piece) => piece.length <= most), `${code}: ${name} is too long for a tile, add a part to PARTS`);
            assert.ok(tile.letters > 0 && tile.letters < 15, `${code}: ${name} counts ${tile.letters}`);
            if (code !== 'ja') assert.doesNotMatch(tile.name, /(^|[\s-])[^\s-]\u00AD|\u00AD[^\s-](?=[\s\u00AD-]|$)/, code);
        }
    }
});

test('the lists have the English order, a tap stays in the language, and the pages know each other', { skip }, async () => {
    const { TIER_WORDS, tierPath, versions } = await words;
    const url = (at) => `https://animalbattlestats.com${at}`;
    const all = Object.fromEntries(versions.map(([lang, at]) => [lang, url(at)]));
    const english = read('tier-list.html');
    const order = slugs(english).map(slugOf);
    assert.ok(order.length > 300);
    assert.deepEqual(alternates(english), all);
    assert.deepEqual(alternates(read('tier-list/mammals.html')), {}, 'only the list of all animals is translated');
    for (const [code, said] of Object.entries(TIER_WORDS)) {
        const html = read(`${code}/tier-list.html`);
        assert.ok(html.includes(`<html lang="${code}"`) && html.includes(`<link rel="canonical" href="${url(tierPath(code))}"`), code);
        assert.deepEqual(alternates(html), all, code);
        const [title, description] = [/<title>([^<]*)<\/title>/, /<meta name="description" content="([^"]*)"/].map((pattern) => plain(html.match(pattern)[1]));
        assert.ok(title.length <= 60 && title.includes(String(order.length)), `${code}: ${title}`);
        assert.ok(description.length > 50 && description.length <= 160, `${code}: the description has ${description.length} letters`);
        const links = slugs(html);
        assert.deepEqual(links.map(slugOf), order, code);
        const game = links.filter((href) => href.startsWith(`/extreme-diff?lang=${code}#`));
        assert.ok(game.length > 250, `${code}: ${game.length} lead into the game`);
        assert.ok(links.every((href) => game.includes(href) || href.startsWith('/stats/')), code);
        const page = plain(html.match(/<article class="ta".*?<\/article>/s)[0]);
        assert.doesNotMatch(page, /[—–]|\{\w+\}|undefined|NaN/, code);
        assert.doesNotMatch(page, /barely|type any other|every day|Apex|Underdog/, `${code}: something is still English`);
        assert.ok(read('sitemap.xml').includes(`${url(tierPath(code))}<`) && read('llms.txt').includes(`[${said.heading}](${url(tierPath(code))})`), code);
        assert.ok(read(`${code}.html`).includes(`href="${tierPath(code)}"`), `${code}: the way from its front page`);
    }
});
