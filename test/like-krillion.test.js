'use strict';

// /games-like-krillion in nine languages: every page says the same things, says whose game it is, and leads to the
// game in its own language (lib/like-krillion.mjs).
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
    assert.deepEqual(Object.keys(LIKE).sort(), Object.keys(TONGUES).sort());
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
        const lang = code === 'en' ? '' : `lang=${code}`;
        const links = [...html.matchAll(/href="(\/vs-chat[^"]*)"/g)].map(([, href]) => href.replaceAll('&amp;', '&'));
        assert.deepEqual(links.slice(-2), [`/vs-chat?solo&go${lang && `&${lang}`}`, `/vs-chat${lang && `?${lang}`}`], code);
        assert.doesNotMatch(html, /\{animals\}|\{n\}/, code);
        const speaks = code === 'en' || fs.existsSync(path.join(__dirname, '..', 'data', 'tongues', 'daily', `${code}.json`));
        if (code !== 'en') assert.equal(html.includes(LIKE[code].daily[3]), !speaks, `${code}: it says that the daily game is in English only as long as that’s true`);
        assert.ok(html.includes(`href="/extreme-diff${speaks && code !== 'en' ? `?lang=${code}` : ''}" hreflang="${speaks ? code : 'en'}"`), code);
    }
});

test('people can find the pages', { skip }, async () => {
    const { LIKE, pathFor } = await words;
    for (const code of Object.keys(LIKE)) assert.ok(read('sitemap.xml').includes(`https://animalbattlestats.com${pathFor(code)}<`), code);
    assert.ok(read('llms.txt').includes('/games-like-krillion'));
});
