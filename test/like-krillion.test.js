'use strict';

// /games-like-krillion: the list of games like it, the free ones without a limit (both lib/krillion-list.mjs), and the page
// about our own game in nine languages: every one says the same things, says whose game it is, and leads to the game in its
// own language (lib/like-krillion.mjs).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const dist = path.join(__dirname, '..', 'dist');
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
const skip = !fs.existsSync(path.join(dist, 'games-like-krillion.html')) && 'dist/ isn’t built';
const words = import('../astro/src/lib/like-krillion.mjs');
const shape = (value) => (typeof value === 'string' ? 'text' : Array.isArray(value) ? value.map(shape) : Object.fromEntries(Object.entries(value).map(([key, inside]) => [key, shape(inside)])));

test('every language says everything, and no more than Google shows', async () => {
    const { LIKE } = await words;
    const { TONGUES } = await import('../astro/src/lib/tongue.mjs');
    assert.deepEqual(Object.keys(LIKE).sort(), [...new Set([...Object.keys(TONGUES), ...(await import('../astro/src/lib/rare-abroad.mjs')).ABROAD.filter(code => code !== 'ar')])].sort());
    for (const [code, said] of Object.entries(LIKE)) {
        assert.deepEqual(shape(said), shape(LIKE.en), code);
        assert.ok(said.title.length <= 65, `${code}: the title has ${said.title.length} letters`);
        assert.ok(said.description.length <= 160, `${code}: the description has ${said.description.length} letters`);
        assert.ok(said.different[1].includes('{animals}'), code);
        assert.ok(said.ours.includes('Krillion') && said.title.includes('Krillion'), code);
        assert.doesNotMatch(JSON.stringify(said), /[—–]/, `${code}: no dashes in anything public`);
    }
});

test('the pages know each other, and their buttons keep the language', { skip }, async () => {
    const { LIKE, pathFor } = await words;
    const at = (code) => `https://animalbattlestats.com${pathFor(code)}`;
    for (const code of Object.keys(LIKE)) {
        const html = read(`${pathFor(code).slice(1)}.html`);
        assert.ok(html.includes(`<html lang="${code}"`), code);
        assert.ok(html.includes(`<link rel="canonical" href="${at(code)}"`), code);
        const others = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, lang, href]) => [lang, href]));
        assert.deepEqual(others, { ...Object.fromEntries(Object.keys(LIKE).map((other) => [other, at(other)])), 'x-default': at('en') }, code);
        const supported = fs.existsSync(path.join(__dirname, '..', 'data', 'tongues', `${code}.json`));
        const lang = code === 'en' || !supported ? '' : `lang=${code}`; // a link never names a language the site doesn't speak
        const links = [...html.matchAll(/href="(\/vs-chat[^"]*)"/g)].map(([, href]) => href.replaceAll('&amp;', '&'));
        assert.deepEqual(links.slice(-2), [`/vs-chat?solo&go${lang && `&${lang}`}`, `/vs-chat${lang && `?${lang}`}`], code);
        assert.doesNotMatch(html, /\{animals\}|\{n\}/, code);
        const speaks = code === 'en' || fs.existsSync(path.join(__dirname, '..', 'data', 'tongues', 'daily', `${code}.json`));
        if (code !== 'en') assert.equal(html.includes(LIKE[code].daily[3]), !speaks, `${code}: it says that the daily game is in English only as long as that’s true`);
        assert.ok(html.includes(`href="/extreme-diff${speaks && lang ? `?${lang}` : ''}" hreflang="${speaks ? code : 'en'}"`), code);
    }
});

test('the two lists: ours first, then other people’s games, each with a photo and its own address', async () => {
    const { OTHERS, ENDLESS, CHECKED } = await import('../astro/src/lib/krillion-list.mjs');
    const lists = { 'games-like-krillion': OTHERS, 'games-like-krillion/unlimited': ENDLESS.flatMap((kind) => kind.games) };
    assert.ok(new Date(CHECKED) <= Date.now());
    for (const games of Object.values(lists)) {
        for (const { name, url, animal, text } of games) {
            assert.match(url, /^https:\/\/[\w.-]+\/[\w/-]*$/, name);
            assert.ok(fs.existsSync(path.join(__dirname, '..', 'images', 'animals', `${animal}.png`)), `${name}: no photo of a ${animal}`);
            assert.ok(text.length <= 170, `${name}: ${text.length} letters`);
            assert.doesNotMatch(text, /[—–]/, name);
            const twin = OTHERS.find((other) => other.name === name);
            assert.equal(twin?.animal, animal, `${name} is on the big list too, with the same photo`);
        }
        for (const key of ['name', 'url', 'animal']) assert.equal(new Set(games.map((game) => game[key])).size, games.length, `the same ${key} twice`);
    }
    if (skip) return;
    const ways = { 'games-like-krillion': ['/games-like-krillion/unlimited', '/games-like-krillion/animals', '/extreme-diff#league', '/mystery-fighter', '/teachers'], 'games-like-krillion/unlimited': ['/games-like-krillion', '/games-like-krillion/animals', '/rare-spawn/unlimited'] };
    const titles = { 'games-like-krillion': (count) => `Games Like Krillion: ${count} Free Ones, Daily or Unlimited`, 'games-like-krillion/unlimited': (count) => `Krillion Unlimited Costs $5: ${count} Free Games With No Daily Limit` };
    for (const [page, games] of Object.entries(lists)) {
        const html = read(`${page}.html`).replaceAll('&#38;', '&amp;');
        assert.ok(html.includes(`<title>${titles[page](games.length + (page.endsWith('/unlimited') ? 1 : 2))}`), `${page}: its title`);
        assert.ok(html.includes(`<link rel="canonical" href="https://animalbattlestats.com/${page}"`), page);
        for (const { name, url } of games) assert.ok(html.includes(`href="${url}" target="_blank" rel="noopener" aria-label="Play ${name}"`), `${page}: ${name}`);
        const own = page.endsWith('/unlimited') ? [] : ['/rare-spawn', '/extreme-diff', '/vs-chat?solo&amp;go'];
        if (!own.length) assert.doesNotMatch(html, /Extreme Diff, where they fight|"name":"Extreme Diff","url":/);
        for (const href of [...own, ...ways[page]]) assert.ok(html.includes(`href="${href}"`), `${page}: ${href}`);
        assert.match(html, /We have nothing to do with them/);
    }
});

test('people can find the pages', { skip }, async () => {
    const { LIKE, LIST, pathFor } = await words;
    const [map, guide] = [read('sitemap.xml'), read('llms.txt')];
    for (const page of [LIST, `${LIST}/unlimited`, ...Object.keys(LIKE).map(pathFor)]) assert.ok(map.includes(`https://animalbattlestats.com${page}<`), page);
    for (const page of [LIST, `${LIST}/unlimited`, pathFor('en')]) assert.ok(guide.includes(page), page);
});
