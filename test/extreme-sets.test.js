'use strict';

// The themes a streamer's link can ask for (lib/extreme-sets.mjs): every opponent is one of ours, can lose by a little,
// and is named right, and a match never starts with an answer to the day's own fights.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');

const lite = path.join(__dirname, '..', 'dist', 'data', 'animals-lite.json');
const built = { skip: !fs.existsSync(lite) && 'dist/ not built' };
const sets = import('../astro/src/lib/extreme-sets.mjs');
const daily = import('../astro/src/lib/extreme-diff.mjs');
const chat = import('../astro/src/lib/extreme-chat.mjs');

test('every opponent of every theme can be beaten, and closely', built, async () => {
    const { THEMES, setFrom, whom } = await sets;
    const { canFight, closest } = await daily;
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    const bySlug = new Map(roster.map((animal) => [animal.s, animal]));
    const models = { land: new Map(), water: new Map() };
    for (const animal of roster) for (const arena of ['land', 'water']) if (canFight(animal, arena)) models[arena].set(animal.s, toModel(animal));
    for (const theme of THEMES) {
        const { foes, line } = setFrom(`#${theme}`);
        assert.equal(new Set(foes.map(({ slug }) => slug)).size, foes.length, `${theme} names nobody twice`);
        assert.doesNotMatch(line, /[.—]/, 'the page ends the sentence itself');
        for (const foe of foes) {
            const { slug, arena, say } = foe;
            assert.ok(models[arena].has(slug), `${theme}: ${slug} fights ${arena}`);
            const wins = closest(engine, models[arena], slug, arena, [], 400);
            assert.ok(wins.length >= 8, `${theme}: only ${wins.length} beat ${slug}`);
            assert.ok(wins[0].hp <= 18, `${theme}: the closest to ${slug} is ${wins[0].slug} with ${wins[0].hp} HP left`);
            const name = bySlug.get(slug).n;
            const words = whom(foe, bySlug.get(slug));
            if (!say) assert.match(words, new RegExp(`^an? ${name}$`));
            // "Jabra, a Wolf" is a gray wolf: the last word of what it's called is always in there.
            else assert.ok(words.toLowerCase().includes(name.toLowerCase().split(' ').at(-1)), `${theme}: "${words}" is ${name}`);
            assert.doesNotMatch(words, /—/);
        }
    }
});

test('a theme in another language says so in that language, and its animals never go by an English name there', async () => {
    const { THEMES, setFrom } = await sets;
    const { TONGUES } = await import('../astro/src/lib/tongue.mjs');
    const said = new Set();
    for (const theme of THEMES) {
        const english = setFrom(theme);
        for (const code of Object.keys(TONGUES).filter((name) => name !== 'en')) {
            const made = setFrom(theme, code);
            assert.deepEqual(made.foes.map(({ slug }) => slug), english.foes.map(({ slug }) => slug));
            assert.doesNotMatch(made.line, /[.—]/, `${theme} in ${code}`);
            if (made.line !== english.line) said.add(code);
            for (const [index, { slug, say }] of made.foes.entries()) assert.ok(!say || say !== english.foes[index].say, `${theme}: ${slug} is "${say}" in ${code}`);
        }
    }
    assert.deepEqual([...said].sort(), ['de', 'es', 'fr', 'pt']);
});

test('a link is a theme or somebody’s name, and anything else is an ordinary visit', async () => {
    const { NAMES, THEMES, setFrom } = await sets;
    for (const key of [...THEMES, ...NAMES]) assert.ok(setFrom(`#${key.toUpperCase()}`).foes.length >= 6, key);
    assert.equal(setFrom('#siege').name, '');
    assert.equal(setFrom('#thaqil').theme, 'siege');
    for (const nothing of ['', '#', '#nobody', '#constructor', '#__proto__', null, undefined]) assert.equal(setFrom(nothing), null, String(nothing));
});

test('seven different fights, the theme first and the day’s own opponents last', async () => {
    const { THEMES, setFrom, dealSet, secretOn } = await sets;
    const { dealForChat, ROUNDS } = await chat;
    for (const theme of THEMES) {
        const made = setFrom(theme);
        const theirs = new Set(made.foes.map(({ slug }) => slug));
        for (let day = 0; day < 120; day += 1) {
            const secret = secretOn(day, pools);
            const ordinary = dealForChat(day * 31, pools, day);
            const rounds = dealSet(made, day, { secret, ordinary });
            assert.equal(rounds.length, ROUNDS);
            assert.equal(new Set(rounds.map(({ slug }) => slug)).size, ROUNDS, `${theme} on day ${day}`);
            const kinds = rounds.map(({ slug }) => (!theirs.has(slug) ? 2 : secret.has(slug) ? 1 : 0));
            assert.deepEqual(kinds, [...kinds].sort(), `${theme} on day ${day}`);
            assert.equal(kinds.filter((kind) => kind < 2).length, Math.min(ROUNDS, theirs.size));
            // The next match goes on with whoever hasn't been on yet.
            const met = new Set(rounds.slice(0, 5).map(({ slug }) => slug));
            const next = dealSet(made, day + 1, { secret, ordinary, met });
            assert.equal(next.length, ROUNDS);
            for (const { slug } of next) assert.ok(!met.has(slug), `${theme}: ${slug} again`);
        }
    }
});

test('a warm-up: any animal that can lose by a little, but never one of today’s or tomorrow’s opponents', async () => {
    const { warmUp, deal } = await daily;
    for (let day = 0; day < 400; day += 1) for (const { slug } of [...deal(day, pools), ...deal(day + 1, pools)]) assert.equal(warmUp(slug, day, pools), null, `${slug} on day ${day}`);
    for (const slug of new Set([...pools.land, ...pools.water])) {
        const foe = [0, 2, 4, 6].map((day) => warmUp(slug, day, pools)).find(Boolean);
        assert.equal(foe.slug, slug);
        assert.ok(pools[foe.arena].includes(slug), `${slug} fights where it can`);
    }
    for (const nothing of ['orca', 'nobody', '__proto__', '', undefined]) assert.equal(warmUp(nothing, 0, pools), null, String(nothing));
});

test('the famous animals last a whole evening: nobody else turns up, everybody does, and never the day’s own', async () => {
    const { setFrom, dealSet, secretOn } = await sets;
    const { dealForChat } = await chat;
    const made = setFrom('#famous');
    const theirs = new Set(made.foes.map(({ slug }) => slug));
    for (const day of [0, 45, 300]) {
        const secret = secretOn(day, pools);
        const met = new Set();
        const seen = new Set();
        for (let match = 0; match < 120; match += 1) {
            const rounds = dealSet(made, match * 977, { secret, ordinary: dealForChat(match, pools, day), met });
            assert.equal(new Set(rounds.map(({ slug }) => slug)).size, 7);
            for (const { slug } of rounds) { assert.ok(theirs.has(slug), `match ${match}: ${slug}`); assert.ok(!secret.has(slug), `${slug} is one of the day's`); met.add(slug); seen.add(slug); }
        }
        assert.equal(seen.size, [...theirs].filter((slug) => !secret.has(slug)).length);
    }
    assert.equal(setFrom('#siege').always, false);
});
