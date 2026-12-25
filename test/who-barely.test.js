'use strict';

// "Who barely beats an African Lion?" (astro/src/lib/barely.mjs): one of the three animals wins by a hair, one doesn't come
// close, and the answers to the day's own fights are never among them.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');
const names = require('../data/known-animals.json');

const root = path.join(__dirname, '..');
const lite = path.join(root, 'dist', 'data', 'animals-lite.json');
const built = { skip: !fs.existsSync(lite) && 'dist/ not built' };
const rules = import('../astro/src/lib/barely.mjs');
const daily = import('../astro/src/lib/extreme-diff.mjs');
const known = new Set(names);
const PIGS = /pig|boar|hog|megalodon/;
const FINE = new Set(['guinea-pig', 'groundhog', 'hedgehog']);

async function everybody() {
    const { canFight } = await daily;
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    return { roster, models: Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map(roster.filter((animal) => canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))])) };
}

test('the animals everybody knows are ours, once each, and none of them is a pig or a drawing', built, async () => {
    const { roster } = await everybody();
    const slugs = new Set(roster.map((animal) => animal.s));
    assert.deepEqual(names.filter((slug) => !slugs.has(slug)), []);
    assert.deepEqual(names, [...new Set(names)].sort(), 'in ABC order, which says nothing about the hidden animals of the coming days');
    assert.deepEqual(names.filter((slug) => PIGS.test(slug) && !FINE.has(slug)), []);
});

test('every animal of the daily game has its question, and exactly one of the three barely wins', built, async () => {
    const { arenaOf, three, askAbout } = await rules;
    const { fight } = await daily;
    const { roster, models } = await everybody();
    let asked = 0;
    let unknown = 0;
    const places = [0, 0, 0];
    const odd = [];
    for (const { s: slug } of roster) {
        const arena = arenaOf(engine, models, slug, pools);
        const picks = arena && three(engine, models, slug, arena, known);
        if (!picks) {
            assert.ok(![...pools.land, ...pools.water].includes(slug), `${slug} is in the daily game and has no question`);
            continue;
        }
        asked += 1;
        assert.equal(new Set([slug, ...picks]).size, 4, slug);
        assert.deepEqual(picks.filter((pick) => PIGS.test(pick) && !FINE.has(pick)), [], slug);
        const ends = picks.map((pick) => fight(engine, models[arena].get(pick), models[arena].get(slug), arena));
        const close = ends.map(({ grade }) => grade === 'extreme');
        assert.equal(close.filter(Boolean).length, 1, `${slug}: ${picks}`);
        if (ends.filter(({ end, hp }) => end === 'win' && hp > 35).length !== 1 || ends.filter(({ end }) => end === 'loss').length !== 1) odd.push(slug);
        places[close.indexOf(true)] += 1;
        unknown += picks.filter((pick) => !known.has(pick)).length;
        assert.deepEqual(three(engine, models, slug, arena, known), picks, 'the same three every time');
    }
    assert.ok(asked >= 290, `only ${asked} animals have the question`);
    assert.deepEqual(odd, ['blue-whale'], 'one wins by a hair, one far too easily and one loses. Nobody beats a blue whale easily');
    assert.ok(unknown < asked * 0.15, `${unknown} animals hardly anybody knows`);
    assert.ok(places.every((times) => times > asked / 5), `the answer stands in every place about as often: ${places}`);
    assert.equal(askAbout('African Lion', 'land'), 'Who barely beats an African Lion?');
    assert.equal(askAbout('Eurasian Eagle-Owl', 'land'), 'Who barely beats a Eurasian Eagle-Owl?');
    assert.equal(askAbout('Orca', 'water'), 'Who barely beats an Orca underwater?');
});

test('nobody is asked about one of today’s or tomorrow’s opponents, in either arena', built, async () => {
    const { arenaOf } = await rules;
    const { bothNames, deal, fight, warmUp } = await daily;
    const { models } = await everybody();
    for (let day = 0; day < 120; day += 1) {
        for (const { slug } of [...deal(day, pools), ...deal(day + 1, pools)]) assert.equal(warmUp(slug, day, pools, arenaOf(engine, models, slug, pools)), null, `${slug} on day ${day}`);
    }
    // Two names, one animal: whoever barely beats a python barely beats a reticulated python too, so neither is asked about.
    const fights = (arena, foe) => [...models[arena]].filter(([slug]) => !bothNames(foe).includes(slug)).map(([, model]) => fight(engine, model, models[arena].get(foe), arena).probability).join();
    for (const arena of ['land', 'water']) {
        const seen = new Map();
        for (const slug of models[arena].keys()) {
            const all = fights(arena, slug);
            if (seen.has(all)) assert.ok(bothNames(slug).includes(seen.get(all)), `${slug} and ${seen.get(all)} have the same answers`);
            seen.set(all, slug);
        }
    }
    let shared = 0;
    for (let day = 0; day < 120; day += 1) {
        for (const { slug } of [...deal(day, pools), ...deal(day + 1, pools)]) for (const name of bothNames(slug)) {
            shared += name !== slug;
            assert.equal(warmUp(name, day, pools, arenaOf(engine, models, name, pools)), null, `${name} on day ${day}`);
        }
    }
    assert.ok(shared > 0, 'one of the pairs is up in these days');
    assert.deepEqual(warmUp('orca', 0, pools, arenaOf(engine, models, 'orca', pools)), { slug: 'orca', arena: 'water' });
    for (const nobody of ['african-elephant', 'megalodon', 'warthog', 'nobody']) assert.equal(warmUp(nobody, 0, pools, arenaOf(engine, models, nobody, pools)), null, nobody);
});

test('nobody we name is called the closest when one of the three we never name gets closer', built, async () => {
    const { closest, leftOut, fight, NEVER_OURS } = await daily;
    const { models } = await everybody();
    const found = [];
    for (const arena of ['land', 'water']) for (const slug of models[arena].keys()) {
        const [best] = closest(engine, models[arena], slug, arena, [], 1);
        if (best && leftOut(engine, models[arena], slug, arena, best.hp)) found.push(slug);
        for (const pig of NEVER_OURS) if (slug !== pig && models[arena].has(pig)) {
            const { end, hp } = fight(engine, models[arena].get(pig), models[arena].get(slug), arena);
            if (end === 'win') assert.equal(leftOut(engine, models[arena], slug, arena, hp + 1), true, `${pig} against ${slug}`);
        }
    }
    assert.deepEqual(found.sort(), ['chimpanzee', 'pygmy-hippopotamus']);
});

const matchups = path.join(root, 'dist', 'compare');
test('the card under a sealed matchup is about the first of the two, so it never tells who wins', { skip: !fs.existsSync(matchups) && 'dist/ not built' }, async () => {
    const { arenaOf, three } = await rules;
    const { models } = await everybody();
    const asked = (slug) => { const arena = arenaOf(engine, models, slug, pools); return Boolean(arena && three(engine, models, slug, arena, known)); };
    const files = fs.readdirSync(matchups).filter((file) => /-vs-.*\.html$/.test(file) && !file.startsWith('human-vs-'));
    assert.ok(files.length > 1000);
    for (const file of files) {
        const two = file.replace('.html', '').split('-vs-');
        const about = fs.readFileSync(path.join(matchups, file), 'utf8').match(/class="wb vs-under[^"]*"[^>]*? data-barely="([^"]+)"/)?.[1];
        assert.equal(about, two.find(asked), file);
    }
});
