'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const { createHash } = require('node:crypto');
const { gzipSync, brotliCompressSync } = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sharp = require('sharp');
const engine = require('../js/battle-engine');
const profiles = require('../scripts/more-animals/animals.json');
const { slug } = require('../scripts/more-animals/source.mjs');
const { MORE_SINCE, fightersOf, forDay, mirrorPhoto } = require('../lib/extreme-roster.mjs');
const { replay, replayRow, fightAll, checkRounds } = require('../lib/extreme');
const { addUp } = require('../lib/extreme-record.mjs');
const { createReview } = require('../astro/src/lib/fight-review.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const { answers, canFight, closest, deal, dealExtra, fight, NEVER_OURS } = require('../astro/src/lib/extreme-diff.mjs');
const { makeTongue } = require('../astro/src/lib/tongue-finder.mjs');
const { translated, getStaticPaths } = require('../astro/src/pages/data/animals-more-[code].json.js');
const { remember } = require('../astro/src/scripts/round-store.js');
const sha = data => createHash('sha256').update(data).digest('hex');
const root = path.resolve(__dirname, '..');
let old, build, directory, rows, combined;
const onDisk = file => path.join(directory, 'out', file);
const json = file => JSON.parse(fs.readFileSync(onDisk(file), 'utf8'));
const paths = file => fs.readdirSync(file, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
    .map(f => path.join(f.parentPath, f.name)).sort();
const snapshot = () => paths(onDisk('')).map(file => [file, sha(fs.readFileSync(file))]);

test.before(async () => {
    build = await import('../scripts/more-animals/build-site.mjs');
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try { old = await require('../astro/src/pages/data/animals-lite.json.js').GET().json(); }
    finally { hooks.deregister(); }
    assert.equal(old.length, 347);
    fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
    directory = fs.mkdtempSync(path.join(root, '.cache', 'more-site-'));
    for (const name of ['full', 'cutouts']) fs.mkdirSync(path.join(directory, name));
    const credits = [];
    const add = async profile => {
        const s = slug(profile.name);
        const picture = sharp({ create: { width: 140 + credits.length, height: 128, channels: 4,
            background: { r: 110, g: 70 + credits.length, b: 33, alpha: 0.8 } } });
        await picture.clone().webp().toFile(path.join(directory, 'cutouts', s + '.webp'));
        await picture.jpeg().toFile(path.join(directory, 'full', s + '.jpg'));
        credits.push({ slug: s, title: profile.name, author: 'Fixture', license: 'CC BY-SA 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', pageUrl: 'https://example.org/' + s });
    };
    const run = async () => {
        fs.writeFileSync(path.join(directory, 'credits.json'), JSON.stringify({ credits, errors: [] }));
        await build.buildSite(directory, onDisk(''));
        return json('data/more-animals.json');
    };
    const first = profiles.slice(0, 40);
    for (const profile of first.slice(0, 3)) await add(profile);
    assert.deepEqual((await run()).map(row => row.s), ['dobermann', 'duck', 'copperhead']);
    const before = snapshot();
    await run();
    assert.deepEqual(snapshot(), before);
    for (const profile of first.slice(3)) await add(profile);
    rows = await run();
    await add(profiles.find(a => a.name === 'Rat'));
    combined = old.concat((await run()).map(a => ({ ...a, r: 1000 })));
});

test.after(() => {
    if (directory && path.dirname(directory) === path.join(root, '.cache') && path.basename(directory).startsWith('more-site-'))
        fs.rmSync(directory, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
});

test('three photos give repeatable bytes, then the first 40 and Rat have both cutouts and credits', async t => {
    assert.deepEqual(rows.map(a => a.n), require('../scripts/more-animals/first-40.json').map(a => a.name));
    const credits = json('data/more-credits.json');
    const list = json('data/more-animals.json');
    assert.equal(list.length, 41);
    assert.equal(paths(onDisk('images')).length, list.length * 2);
    assert.deepEqual(Object.keys(credits), list.map(a => a.s));
    for (const a of list) {
        assert.deepEqual(Object.keys(credits[a.s]), ['title', 'author', 'license', 'licenseUrl', 'pageUrl']);
        for (const [url, width] of [[a.i, 128], [a.m, 512]]) {
            assert.match(url, /^\/images\/animals\/more\/[a-z0-9-]+-[a-f0-9]{10}-(128|512)\.webp$/);
            const meta = await sharp(fs.readFileSync(onDisk(url))).metadata();
            assert.deepEqual([meta.format, meta.width], ['webp', width]);
        }
    }
    assert.equal(json('data/more-holdable.json').duck, 'Duck');
    const bytes = JSON.stringify(rows);
    t.diagnostic('40 rows: ' + gzipSync(bytes).length + ' gzip, ' + brotliCompressSync(bytes).length + ' Brotli');
});

test('missing photos and incomplete credits never qualify, and facing is read from the manifest', async () => {
    const file = path.join(directory, 'credits.json');
    const manifest = JSON.parse(fs.readFileSync(file));
    delete manifest.credits[0].author;
    fs.writeFileSync(file, JSON.stringify(manifest));
    const sample = await build.buildSite(directory, path.join(directory, 'subset'), profiles.slice(0, 40).concat(profiles[49]), { duck: 'left' });
    assert.equal(sample.length, 39);
    assert.equal(sample[0].s, 'duck');
    assert.equal(sample[0].f, 'left');
    assert.equal(mirrorPhoto(sample[0], true, []), true);
    assert.equal(mirrorPhoto(sample[0], false, []), false);
    assert.equal(mirrorPhoto({ f: 'top' }, false, []), false);
});

test('reserved names, excluded species, related words and aliases stay out', () => {
    const errors = [];
    const check = (name, other_names = [], scientific_name = '') => build.allowedNames({ name, other_names, scientific_name }, msg => errors.push(msg));
    const other = Object.values(require('../data/animal-other-names.json')).flat()[0];
    for (const name of ['African Elephant', other, 'Pig', 'Wild Boar', 'Warthog', 'Collared peccary', 'Peccaries', 'Bushpig', 'Giant forest hog']) {
        assert.equal(check(name), null, name);
    }
    assert.equal(check('Animal', [], 'Sus scrofa'), null);
    assert.ok(errors.some(line => line.includes('already belongs')));
    assert.deepEqual(check('Example', ['Wild boar', other, 'Examples']).o, ['Examples']);
    for (const profile of profiles) {
        const choice = build.allowedNames(profile, () => {});
        assert.ok(choice, profile.name);
        assert.doesNotMatch([choice.n, choice.s, ...choice.o].join(' '), /\b(?:pigs?|piglets?|boars?|warthogs?|peccar(?:y|ies))\b/i);
    }
});

test('60 published and planned days have the same seven opponents with either answer list', () => {
    const before = Array.from({ length: 60 }, (_, day) => deal(day, pools));
    assert.equal(sha(JSON.stringify(before)), 'ed83a4c905522f4809c29a17d9de27b71646e0ead2a1fa0950439eae5b79bc52');
    const fighters = fightersOf(combined);
    const after = before.map((rounds, d) => {
        for (const { arena, slug } of rounds) assert.deepEqual(fighters[arena].get(slug), forDay(fighters, MORE_SINCE)[arena].get(slug));
        return deal(d, pools);
    });
    assert.deepEqual(after, before);
    assert.deepEqual([...fighters.land], [...fightersOf(old).land]);
    assert.deepEqual([...fighters.water], [...fightersOf(old).water]);
});

test('a slow list retries once, shares one request and sends only the current answer', async () => {
    // Exercise the actual handlers without opening a browser or making a request.
    const section = (file, start, end) => {
        const source = fs.readFileSync(path.join(root, 'astro/src/scripts', file + '.js'), 'utf8');
        const from = source.indexOf(start), to = source.indexOf(end, from);
        assert.ok(from >= 0 && to > from);
        return source.slice(from, to).replaceAll('export function ', 'function ').replaceAll('export async function ', 'async function ');
    };
    let release, calls = 0;
    const waiting = new Promise(resolve => { release = resolve; });
    const sent = [], seen = [];
    const input = { value: 'du' };
    const context = vm.createContext({
        input, root: { dataset: { phase: 'pick' } }, game: { d: MORE_SINCE, picks: [], startedAt: 1 },
        original: { roster: old, models: fightersOf(old) }, animals: new Map(), tongue: () => 'en',

        later: async () => ({ expand: context.expand, newcomers: () => '' }),
        say: line => line, weighed: false, talk: null, AbortController, ...require('../lib/extreme-roster.mjs'), today: 11, clearTimeout,
        setTimeout: (resolve, delay) => delay === 1000 ? resolve() : setTimeout(resolve, delay),
        fetch: async url => {
            assert.equal(url, '/data/animals-more.json');
            if (++calls === 1) throw new Error('offline');
            await waiting;
            return Response.json(rows);
        },
        picker: {
            suggest: roster => seen.push(roster.find(row => row.s === input.value)?.s),
            submit: () => sent.push(seen.at(-1))
        }
    });
    vm.runInContext('let models, expanded, newcomers, readNames, loadingMore, pending, roster, search, reviews;\n' +
        section('site', 'const indexes =', '// Equal-area') +
        section('extreme-more', 'export async function expand(', '// For a week') +
        section('extreme-diff', 'function selectAnswers(', 'let game =').replace("import('./extreme-more.js')", 'later()') +
        section('extreme-diff', 'function suggest()', 'function preview('), context);
    assert.equal(context.moreAnswers(MORE_SINCE - 1), undefined);
    assert.equal(calls, 0);
    const loading = context.moreAnswers(MORE_SINCE);
    context.suggest();
    context.submitPick();
    input.value = 'duck';
    context.suggest();
    context.submitPick();
    assert.deepEqual(seen, []);
    assert.deepEqual(sent, []);
    release();
    await loading;
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(seen, ['duck']);
    assert.deepEqual(sent, ['duck']);
    assert.equal(calls, 2);
});

test('the second fight names three new animals that fit the arena, for a week', async () => {
    const source = fs.readFileSync(path.join(root, 'astro/src/scripts/extreme-more.js'), 'utf8');
    const code = source.slice(source.indexOf('export function newcomers('));
    const line = '{a} is in. So are {b}, {c} and {n} more animals.';
    const animals = new Map(['Salmon', 'Clownfish', 'Seahorse', 'Duck', 'Cow', 'Chicken'].map(n => [n.toLowerCase(), { n }]));
    const say = (said, values) => { assert.equal(said, line); return said.replace(/\{(\w+)\}/g, (_, key) => values[key]); };
    const newcomers = vm.runInNewContext('(' + code.replace('export ', '').trim() + ')', { MORE_SINCE, say, tongue: () => 'en' });
    assert.equal(newcomers(MORE_SINCE, false, animals, 500), 'Duck is in. So are cow, chicken and 497 more animals.');
    assert.equal(newcomers(MORE_SINCE + 6, true, animals, 500), 'Salmon is in. So are clownfish, seahorse and 497 more animals.');
    assert.equal(newcomers(MORE_SINCE + 7, false, animals, 500), '');
    animals.delete('cow');
    assert.equal(newcomers(MORE_SINCE, false, animals, 500), '');
    for (const code of ['de', 'es', 'fr', 'it', 'ja', 'pl', 'pt', 'ru']) {
        const said = require('../data/tongues/daily/' + code + '.json').lines?.[line] ?? require('../data/tongues/daily/' + code + '.json')[line];
        for (const gap of ['{a}', '{b}', '{c}', '{n}']) assert.ok(said?.includes(gap), code + ' ' + gap);
    }
});

function choices(rounds, first = 'duck') {
    const picks = [first];
    for (const { slug, arena } of rounds.slice(1)) {
        picks.push(old.find(a => a.s !== slug && !NEVER_OURS.includes(a.s) && !picks.includes(a.s) && canFight(a, arena)).s);
    }
    return picks;
}

test('daily, extra and friend games use the round day, including in saved reviews and server replay', () => {
    const fighters = fightersOf(combined);
    const review = createReview(engine, fighters);
    for (const d of [MORE_SINCE - 1, MORE_SINCE]) {
        const after = d === MORE_SINCE;
        const available = forDay(fighters, d);
        assert.equal(available.land.has('duck'), after);
        assert.equal(available.water.has('kingfisher'), false);
        const daily = deal(d, pools);
        const picks = choices(daily);
        assert.equal(Boolean(replay({ day: d, picks }, fighters)), after);
        assert.equal(Boolean(replayRow({ d, r: null, p: picks }, fighters)), after);
        for (const r of [3, 80243]) {
            const rounds = dealExtra(r, pools);
            const p = choices(rounds);
            const row = replayRow({ d, r, p }, fighters);
            assert.equal(Boolean(fightAll(rounds, p, fighters, d)), after);
            assert.equal(Boolean(row), after);
            if (!after) continue;
            const results = rounds.map(({ slug, arena }, i) => fight(engine, available[arena].get(p[i]), available[arena].get(slug), arena));
            const saved = new Map();
            const previous = globalThis.localStorage;
            globalThis.localStorage = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) };
            try { remember({ day: r, practice: true, picks: p, rounds, results }, d); }
            finally { if (previous) globalThis.localStorage = previous; else delete globalThis.localStorage; }
            const [device] = JSON.parse(saved.get('abs-rounds'));
            assert.deepEqual(device, row);
            assert.deepEqual(review.inspect(device).map(f => f.hp), row.h);
            assert.equal(review.inspect({ ...device, d: d - 1 }), null);
            assert.ok(addUp([row]).animals.some(([s]) => s === 'duck'));
            assert.equal(replayRow({ d, r, p: ['duck', 'duck', ...p.slice(2)] }, fighters), null);
        }
    }
    const models = forDay(fighters, MORE_SINCE);
    const who = pools.land.find(foe => closest(engine, models.land, foe, 'land').some(a => a.slug === 'duck'));
    assert.ok(who);
    assert.ok(!closest(engine, fighters.land, who, 'land').some(a => a.slug === 'duck'));
    const first = answers(engine, models, [{ slug: who, arena: 'land' }])[0];
    assert.equal(first.slug, closest(engine, models.land, who, 'land')[0].slug);
    const choicesBefore = review.inspectFight(null, who, 'land', [], MORE_SINCE - 1);
    const choicesAfter = review.inspectFight(null, who, 'land', [], MORE_SINCE);
    assert.ok(choicesAfter.choices > choicesBefore.choices);
    assert.ok(choicesAfter.options.some(a => a.slug === 'duck'));
});

test('the server checks an extra on the day of its start, even when its seed is larger', async () => {
    const saved = process.env.ABS_STATIC_DIR;
    const more = require('../data/more-animals.json');
    const previous = more.slice();
    fs.writeFileSync(onDisk('data/animals-lite.json'), JSON.stringify(old));
    try {
        process.env.ABS_STATIC_DIR = onDisk('');
        more.splice(0, more.length, ...json('data/more-animals.json'));
        const round = 80243, start = 'extra-' + round + '-' + 'a'.repeat(24);
        const sent = [{ round, start, picks: choices(dealExtra(round, pools)) }];
        assert.equal((await checkRounds(sent, { day: MORE_SINCE - 1, starts: [start] })).length, 0);
        const [checked] = await checkRounds(sent, { day: MORE_SINCE, starts: [start] });
        assert.equal(checked.startedDay, MORE_SINCE);
    } finally {
        more.splice(0, more.length, ...previous);
        if (saved === undefined) delete process.env.ABS_STATIC_DIR;
        else process.env.ABS_STATIC_DIR = saved;
    }
});

test('twelve common animals, plurals and typos are playable picks with decoded photos', async t => {
    const previous = { window: globalThis.window, matchMedia: globalThis.matchMedia };
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
        }
    });
    globalThis.window = { addEventListener() {} };
    globalThis.matchMedia = () => ({ matches: true });
    const { fightPicker, blockedBy } = require('../astro/src/scripts/fight-picker.js');
    const typed = [
        ['duck', 'ducks', 'dukc'], ['chicken', 'chickens', 'chiken'], ['cow', 'cows', 'cwo'],
        ['horse', 'horses', 'hourse'], ['sheep', 'sheeps', 'shep'], ['goat', 'goats', 'gaot'],
        ['rat', 'rats', 'ratt'], ['salmon', 'salmons', 'samon'], ['Golden Retriever', 'Golden Retrievers', 'golden retriver'],
        ['toad', 'toads', 'taod'], ['dove', 'doves', 'dov'], ['kingfisher', 'kingfishers', 'kingfiser']
    ];
    const fights = dealExtra(321, pools);
    const fighters = fightersOf(combined);
    const all = old.concat(profiles.map(a => combined.find(row => row.s === slug(a.name)) ||
        build.compact(a, build.allowedNames(a, () => {}), { f: 'front', r: 1000 })));
    assert.equal(all.length, 1080);
    const input = { addEventListener() {}, setAttribute() {}, removeAttribute() {} };
    const list = { addEventListener() {}, set innerHTML(html) {
        this.children = [...html.matchAll(/id="(xd-option-\d+)"/g)].map(([, id]) => ({ id, setAttribute() {} }));
    } };
    let index, sent;
    const picker = fightPicker({ input, list, hint: {}, picking: () => true,
        blocked: a => blockedBy(a, fights[index]), choose: s => { sent = s; } });
    for (const forms of typed) for (const query of forms) {
        const wanted = all.find(a => a.s === slug(forms[0]));
        index = fights.findIndex(round => canFight(wanted, round.arena));
        assert.ok(index >= 0, query);
        input.value = query;
        sent = null;
        picker.suggest(all);
        const selected = picker.selected;
        assert.equal(selected?.s, wanted.s, query);
        picker.submit();
        assert.equal(sent, wanted.s, query);
        const picks = choices(fights, index ? 'duck' : selected.s);
        picks[index] = selected.s;
        const row = replayRow({ d: MORE_SINCE, r: 321, p: picks }, fighters);
        assert.ok(row?.h[index] > 0 && row.h[index] < 100, query);
        assert.ok((await sharp(fs.readFileSync(onDisk(selected.m))).raw().toBuffer()).length > 0);
    }
});

test('a close Duck win really puts a name on Duck without giving out a card', async t => {
    const { fold } = require('../lib/held');
    const { normalizeCollection } = require('../lib/collection');
    const User = require('../lib/models/User');
    const u = '000000000000000000000001';
    t.mock.method(User, 'find', () => ({ select: () => ({ lean: () => [{ _id: u, username: 'player' }] }) }));
    const now = require('../lib/game-day.mjs').startAt(MORE_SINCE, 0) + 43200000;
    const fighters = fightersOf(combined);
    const models = forDay(fighters, MORE_SINCE);
    for (let r = 0; r < 1000; r++) {
        const rounds = dealExtra(r, pools);
        const index = rounds.findIndex(({ arena, slug }) => models[arena].has('duck') &&
            fight(engine, models[arena].get('duck'), models[arena].get(slug), arena).grade === 'extreme');
        if (index < 0) continue;
        const picks = choices(rounds, index ? 'horse' : 'duck');
        picks[index] = 'duck';
        const row = replayRow({ d: MORE_SINCE, r, p: picks }, fighters);
        assert.ok(row);
        const { kept } = addUp([row]);
        assert.ok(kept.duck[0] <= 15);
        const board = await fold([{ ...row, at: new Date(now), u }], now);
        assert.equal(board.holders.duck[0], u);
        assert.ok(!normalizeCollection({}, kept).cards.duck);
        return;
    }
    assert.fail('No close win found for Duck');
});

test('each language has its own names, missing names disappear from search and winning options', () => {
    for (const { params: { code } } of getStaticPaths()) {
        const names = require('../data/tongues/more/' + code + '.json');
        const local = translated(rows, names, code);
        const finder = makeTongue(local, require('../data/tongues/' + code + '.json'), code);
        for (const word of [names.duck.name, ...names.duck.others]) assert.equal(finder.lookUp(word).found[0]?.s, 'duck', code + ' ' + word);
        const without = translated(rows, { ...names, duck: { others: ['duck'] } }, code);
        assert.equal(without.length, rows.length - 1);
        assert.ok(!makeTongue(without, require('../data/tongues/' + code + '.json'), code).lookUp(names.duck.name).found.some(a => a.s === 'duck'));
        assert.ok(!forDay(fightersOf(old, without), MORE_SINCE).land.has('duck'));
    }
});

test('all 667 answers including pending photos fit the wire budget in every language', t => {
    const live = require('../data/more-animals.json');
    const prior = live.filter(a => !a.since);
    assert.equal(prior.length, 584);
    assert.equal(sha(JSON.stringify(prior)), 'd39860f8d37fb8c0669c0de277a218c98da6e352d47b2d874d1bb24a3bc5d552');
    const supplied = live.filter(a => a.since);
    const credits = require('../data/more-credits.json');
    assert.deepEqual(Object.keys(credits), live.map(a => a.s));
    for (const row of supplied) {
        assert.equal(row.since, 12);
        const profile = profiles.find(a => a.name === row.n);
        assert.deepEqual(row, JSON.parse(JSON.stringify(build.compact(profile, build.allowedNames(profile),
            { i: row.i, m: row.m, ar: row.ar, k: row.k, f: row.f }))));
        if (fs.existsSync(path.join(root, '.cache/japan-pack/faces.json'))) {
            assert.equal(row.f, require('../.cache/japan-pack/faces.json')[row.s], row.s);
        }
        for (const url of [row.i, row.m]) assert.ok(fs.existsSync(path.join(root, url)), row.s);
    }
    const list = prior.concat(profiles.filter(a => a.since).map((a, index) => {
        const present = supplied.find(row => row.s === slug(a.name));
        if (present) return present;
        const { i, m } = rows[index % rows.length];
        const file = url => url.replace(/\/[^/]+-(\d+).webp$/, '/' + slug(a.name) + '-' + sha(a.name).slice(0, 10) + '-$1.webp');
        const ar = (1000 + (index * 137) % 2341) / 1000;
        return build.compact(a, build.allowedNames(a, () => {}), { i: file(i), m: file(m), ar, k: +Math.sqrt(ar).toFixed(3), f: ['front', 'top', 'right', 'left'][index % 4] });
    }));
    assert.equal(list.length, 667);
    const bytes = data => gzipSync(JSON.stringify(data)).length;
    const sizes = { en: bytes(list) };
    const growth = { en: sizes.en - bytes(prior) };
    for (const { params: { code } } of getStaticPaths()) {
        const names = require('../data/tongues/more/' + code + '.json');
        const local = translated(list, names, code);
        assert.equal(local.length, list.length);
        sizes[code] = bytes(local);
        growth[code] = sizes[code] - bytes(translated(prior, names, code));
    }
    t.diagnostic(JSON.stringify({ sizes, growth }));
    assert.ok(Math.max(...Object.values(growth)) <= 12000);
    assert.ok(Math.max(...Object.values(sizes)) <= 60000);
});

test('the rules under the game say how many animals can be sent, in every language', () => {
    const more = require('../data/more-animals.json'), all = require('../animal_stats.json').length + more.length;
    const hook = registerHooks({
        resolve(name, context, next) {
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    let rule;
    try { rule = require('../astro/src/lib/extreme-questions.js').questions.find(q => q.counts); }
    finally { hook.deregister(); }
    assert.equal(rule.counts.split(' ')[10], '347');
    assert.equal(rule.counts.split(' ')[11], '931');
    const answer = `Any of ${all}, from the ant to the blue whale. Each one once a day, and it has to suit the arena: a whale can’t fight on land.`;
    assert.equal(rule.a, answer);
    for (const { params: { code } } of getStaticPaths()) {
        const names = require('../data/tongues/more/' + code + '.json'), { lines } = require('../data/tongues/daily/' + code + '.json');
        assert.equal(more.filter(({ s }) => names[s]?.name).length, more.length, code);
        const { inTongue } = require('../astro/src/lib/in-tongue.mjs');
        const html = inTongue('<span>' + answer + '</span>', lines);
        assert.ok(lines['Which animals can I send?'] && html.includes(String(all)) && !html.includes('Any of'), code);
        assert.ok(lines[answer.replace(String(all), '{n}')]?.includes('{n}'), code);
    }
});

test('the Japan batch opens on day twelve in search, replay and saved reviews, independent of the extra seed', async () => {
    const extras = require('../data/more-animals.json');
    const full = fightersOf(old, extras);
    const early = forDay(full, 11), late = forDay(full, 12);
    const review = createReview(engine, full);
    const fresh = new Set(require('../scripts/more-animals/profiles/J/list.json').map(a => a.slug));
    for (const row of extras) {
        assert.equal(row.since ?? 11, fresh.has(row.s) ? 12 : 11);
        for (const arena of ['land', 'water']) {
            assert.equal(early[arena].has(row.s), !fresh.has(row.s) && canFight(row, arena), row.s);
            assert.equal(late[arena].has(row.s), canFight(row, arena), row.s);
        }
    }
    const picks = choices(dealExtra(80243, pools), 'fish-owl');
    const round = { r: 80243, p: picks };
    assert.equal(replayRow({ ...round, d: 11 }, full), null);
    const valid = replayRow({ ...round, d: 12 }, full);
    assert.ok(valid && review.inspect(valid));
    assert.equal(review.inspect({ ...valid, d: 11 }), null);
    assert.ok(replayRow({ ...round, d: 11, p: choices(dealExtra(80243, pools)) }, full));
    const source = fs.readFileSync(path.join(root, 'astro/src/scripts/extreme-more.js'), 'utf8');
    const expand = vm.runInNewContext('(' + source.slice(source.indexOf('async function expand'), source.indexOf('// For a week')) + ')', {
        ...require('../lib/extreme-roster.mjs'), tongue: () => 'en', loadMoreAnimals: async () => extras
    });
    const choose = await expand({ roster: old }, new Map(), undefined, undefined, 12);
    assert.equal(choose(10), undefined);
    for (const d of [12, 11, 13]) {
        const selected = choose(d);
        assert.equal(selected.roster.some(a => a.s === 'fish-owl'), d >= 12);
        assert.equal(selected.models.land.has('fish-owl'), d >= 12);
        assert.equal(selected.roster.length - old.length, d === 11 ? 584 : extras.length);
    }
});
