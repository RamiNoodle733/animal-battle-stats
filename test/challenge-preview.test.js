'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { challengePreview, compareRequest, previewRoster } = require('../server/challenge-preview');
const { toModel } = require('../astro/src/scripts/fighter.js');
const { HUMAN } = require('../astro/src/scripts/human.js');
const model = require('../js/battle-engine');

let animals, roster, pairs;
test.before(async () => {
    // Use the actual browser roster and page list, even before a build.
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        animals = await require('../astro/src/pages/data/animals-lite.json.js').GET().json();
        roster = previewRoster(animals);
        pairs = require('../astro/src/lib/matchups.js').PAIRS;
    } finally {
        hooks.deregister();
    }
});

// Keep the marks tied to the component, including Astro's extra style attributes.
const screen = fs.readFileSync(path.join(__dirname, '../astro/src/components/VsScreen.astro'), 'utf8');
function mark(key) {
    const match = screen.match(new RegExp('<[^<]*? (data-' + key + ')(?=[ =>])'));
    assert.ok(match, key + ' is a VsScreen slot');
    return match[1];
}
const slot = (key, text) => `<span ${mark(key)} data-astro-cid-test>${text}</span>`;
const fighter = (side, slug, name) => `<section ${mark('side')}="${side}">${slot('f-tier', 'A')}
    <a href="/stats/${slug}" ${mark('f-link')}>${slot('f-name', name)}</a>
    ${slot('f-meta', 'Mammal')}${slot('f-rank', '#3')}
    <div ${mark('f-art')} data-astro-cid-test><img src="/images/${slug}.webp" alt="${name}"></div></section>`;
const picker = `<dialog class="picker" ${mark('picker')}><a href="/compare/siberian-tiger-vs-african-lion">Siberian Tiger vs African Lion</a></dialog>`;
const index = '<nav class="debates panel">Lion vs tiger</nav><section data-matchup-index>African Lion</section>';
const original = `<div ${mark('vs')} data-a="african-lion" data-b="siberian-tiger">
    ${fighter('a', 'african-lion', 'African Lion')}${fighter('b', 'siberian-tiger', 'Siberian Tiger')}
    ${slot('t-a', 'African Lion')} vs ${slot('t-b', 'Siberian Tiger')}
    ${slot('in-short', 'They weigh about the same, but the Siberian Tiger is 1.1 times as fast.')}
    <div data-fact="weight" data-a="190" data-b="200">${slot('va', '190 kg')}${slot('vb', '200 kg')}</div>
    <div data-cpane="verdict" hidden><div ${mark('verdict-text')} data-astro-cid-test></div></div>
    <p>The fight is on neutral ground, with both sides at full ability.</p>
    <span style="--p:41%" ${mark('chance-a')}>41%</span>${slot('chance-b', '59%')}
    ${slot('winner', 'Siberian Tiger')} ${slot('strength', 'slight edge')}
    ${slot('fan-a', 'African Lion')} or ${slot('fan-b', 'Siberian Tiger')}
    <a href="/extreme-diff#african-lion" ${mark('vs-band')}><span><b>Who barely beats an African Lion?</b></span></a>
    ${picker}</div><div class="wb vs-under" data-barely="african-lion">Who barely beats an African Lion?</div>`;
const html = `<head><title>Compare</title><meta name="description" content="Compare"><meta property="og:image" content="default"></head>
    <main><div id="matchup-start" hidden></div>${original}${index}</main>`;
const preview = (query, list = roster) => challengePreview(html, new URLSearchParams(query), list);
// The picker lists other fights, like the index. Neither is about this one.
const fight = page => page.split('<main>')[1].split(index)[0].replace(picker, '');
const text = (page, key) => page.match(new RegExp('data-' + key + '[^>]*>([^<]*)'))[1];

test('the linked fight owns every label before the index', () => {
    const page = preview('a=hyena&b=kangal');
    const body = fight(page);
    assert.doesNotMatch(body, /African[ -]Lion|Siberian[ -]Tiger|weigh about|slight edge|barely beats|data-barely|190 kg|41%/i);
    assert.match(body, /data-vs data-a="" data-b=""/);
    assert.match(body, /data-cpane="verdict" hidden><div data-verdict-text[^>]*>The Hyena wins 81 of 100 fights against the Kangal on neutral ground\.<\/div>/);
    for (const side of ['a', 'b']) {
        const name = side === 'a' ? 'Hyena' : 'Kangal';
        assert.equal(text(body, 't-' + side), name);
        assert.equal(text(body, 'fan-' + side), name);
        assert.ok(body.includes(slot('f-name', name)));
        assert.ok(body.includes(`alt="${name}"`));
    }
    assert.ok(page.includes(picker), 'the picker stays in its place');
    assert.ok(page.endsWith(index + '</main>'));
    const lion = fight(preview('animal=hyena&b=african-lion'));
    assert.equal(text(lion, 't-b'), 'African Lion');
    assert.doesNotMatch(lion, /Siberian[ -]Tiger/i);
});

test('teams, arenas, a draw and both extremes use the sealed result', () => {
    const wolves = preview('a=gray-wolf&na=20&b=kangal&arena=land');
    assert.equal(text(wolves, 'verdict-text'), '20 Gray Wolves win 100 of 100 fights against the Kangal on land.');
    for (const [a, b, chance] of [['gray-wolf', 'orca', 0], ['orca', 'gray-wolf', 100]]) {
        const sea = preview({ a, b, arena: 'water' });
        assert.doesNotMatch(sea, /on neutral ground/);
        assert.equal(text(sea, 'chance-a'), chance + '%');
        assert.equal(text(sea, 'chance-b'), (100 - chance) + '%');
        assert.equal(text(sea, 'verdict-text'), 'The Orca wins 100 of 100 fights against the Gray Wolf in deep water.');
    }
    const tie = preview('a=black-rhinoceros&b=whale-shark');
    assert.equal(text(tie, 'winner'), 'Draw');
    assert.match(text(tie, 'verdict-text'), /dead even on neutral ground, each winning 50 of 100 fights/);
});

test('the challenge, its picture and the startup screen disclose no answer', () => {
    const page = preview('a=hyena&b=kangal&challenge=1&pick=b&extra=untrusted');
    const before = page.split('<div data-vs ')[0];
    assert.match(before, /<title>Hyena vs Kangal \| Animal Battle Stats<\/title>/);
    assert.match(before, /name="description" content="On neutral ground\. Pick the winner/);
    assert.match(before, /\/matchup-card\/v5\/hyena\/1\/kangal\/1\/neutral.jpg"/);
    assert.match(before, /id="matchup-start">.*<strong>Hyena vs Kangal<\/strong>/);
    assert.doesNotMatch(before, /wins|won|81|of 100|picked|untrusted/);
    assert.match(text(page, 'verdict-text'), /Hyena wins 81 of 100/);
});

test('the default pair in either order and invalid links keep the original screen', () => {
    assert.equal(compareRequest(''), null);
    const standard = 'a=african-lion&b=siberian-tiger';
    for (const query of [standard, 'a=siberian-tiger&b=african-lion', 'a=hyena&b=missing', 'a=hyena&b=kangal&nb=0']) {
        assert.ok(preview(query).endsWith(original + index + '</main>'));
    }
    for (const suffix of ['&na=2', '&arena=water']) assert.match(text(preview(standard + suffix), 'verdict-text'), /of 100/);
});

test('the roster supplies escaped names and invalid input cannot supply markup', () => {
    const list = previewRoster(animals.map(animal => animal.s === 'hyena' ? { ...animal, n: 'A "<img>&' } : animal));
    const page = preview('a=hyena&b=kangal', list);
    for (const key of ['f-name', 't-a', 'fan-a', 'verdict-text']) assert.match(text(page, key), /A &quot;&lt;img&gt;&amp;/);
    assert.match(page, /alt="A &quot;&lt;img&gt;&amp;"/);
    assert.doesNotMatch(preview('a=hyena&b=%3Cbad%3E'), /bad/);
});

test('240 mixed links agree with the simulator on the winner and both percentages', () => {
    const list = [HUMAN, ...animals];
    for (let i = 0; i < 240; i++) {
        const first = i % 17 === 0 ? 0 : i;
        const a = list[first];
        const b = list[(first + 1 + (i * 31) % (list.length - 1)) % list.length];
        const na = [1, 2, 1, 7, 1000000][i % 5], nb = [1, 1, 3, 20][i % 4];
        const arena = ['neutral', 'water', 'land'][i % 3];
        const page = preview({ a: a.s, b: b.s, na, nb, arena });
        const result = model.compareGroups(toModel(a), toModel(b), na, nb, { arena });
        const chance = model.percent(result.margin);
        assert.equal(text(page, 'chance-a'), chance + '%');
        assert.equal(text(page, 'chance-b'), (100 - chance) + '%');
        assert.equal(text(page, 'winner'), model.outcome(result.probability) === 'draw' ? 'Draw' : text(page, chance >= 50 ? 't-a' : 't-b'));
        assert.ok(text(page, 'verdict-text').includes(Math.max(chance, 100 - chance) + ' of 100 fights'));
    }
});

test('the 19 new classics have distinct canonical pages and their own sitemap dates', () => {
    const dates = require('../data/page-updates.json');
    const first = pairs.findIndex(pair => pair.slug === 'gray-wolf-vs-kangal');
    const added = pairs.slice(first, first + 19);
    assert.ok(pairs.length >= 1647);
    assert.equal(new Set(added.map(pair => pair.slug)).size, 19);
    assert.ok(added.every(pair => pair.classic));
    for (const pair of added) assert.ok(dates['/compare/' + pair.slug] >= '2026-12-29', pair.slug);
});
