'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { edition } = require('../scripts/rare-calendar.mjs');
const { questionsOn, roundOf } = require('../astro/src/lib/rare-day.mjs');
const { stepOf } = require('../astro/src/lib/rare-scale.mjs');
const { dayStart } = require('../lib/game-day.mjs');
const { replay } = require('../lib/rare');
const { plan, words, quiet, count, verdicts } = require('../data/rare/abroad/ar/game.json');
const { everyday } = require('./fixtures/rare-answers-ar.json');
const ladders = require('../data/rare/abroad/ar/ladders.json');
const lines = require('../data/rare/abroad/road/ar.json');
const { FILMS } = require('../data/films-on-x.mjs');
const { ask, rules } = edition('ar');
const path = '/ar/rare-spawn';
const read = file => fs.readFileSync(file, 'utf8');
const first = word => ask(rules.clean(word)[0], word);

test('everyday names pay their November distances, including their regional names', () => {
    assert.deepEqual([count.top, count.low], [5000, 40]);
    assert.ok(everyday.length >= 370);
    let high = 0;
    for (const [km, ...names] of everyday) {
        for (const name of names) assert.equal(first(name).points, km, name);
        if (first(names[0]).points > 80) high++;
    }
    assert.ok(high <= 12, high + ' everyday animals over 80 km');
    for (const [name, km] of Object.entries({ 'أسد': 10, 'ذئب': 13, 'قط': 14, 'فهد': 23, 'هدهد': 34, 'جربوع': 37, 'مها عربي': 38 })) {
        assert.equal(first(name).points, km, name);
    }
});

test('the first noun gives the kind, and articles, spaces and marks are not letters', () => {
    assert.equal(ask('shark', 'قرش النمر').is, 'yes');
    assert.equal(ask('cat', 'قرش النمر').is, 'no');
    assert.ok(rules.fits('four', 'الهدهد'));
    assert.ok(rules.fits('six', 'قرش النمر'));
    assert.ok(!rules.fits('long', 'قرش النمر'));
    assert.ok(rules.fits('long', ladders.long[0][0]));
    for (const day of plan.days) for (const id of day.split(' ')) {
        assert.equal(rules.askOf(id).length, 3);
        assert.ok(ladders[id]?.length >= 3, id);
    }
});

test('the whole excluded family is refused, unrelated animals count, sensitive names stay off cards and signs', () => {
    for (const word of words.pig) assert.equal(ask('mammal', word).is, 'pig', word);
    assert.equal(ask('mammal', words.pig[0] + ' ' + words.pig[1]).is, 'pig');
    for (const word of ['خنزير البحر', 'خنزير الأرض', ...words.no_pig]) {
        const answer = first(word);
        assert.equal(answer.is, 'yes', word);
        assert.ok(!words.pig.some(p => answer.name.includes(p)));
    }
    const correct = first('فرس النبي');
    assert.equal(correct.name, 'سرعوف');
    assert.equal(correct.line, quiet.line);
    const restricted = new Set(quiet.words.map(rules.clean));
    const folder = 'data/rare/abroad/ar/names/';
    let hidden = 0;
    for (const file of fs.readdirSync(folder)) for (const [name, , photo, , id] of JSON.parse(read(folder + file)).animals) {
        if (!name) { assert.ok(id && !photo); hidden++; continue; }
        assert.ok(!rules.clean(name).split(' ').some(word => restricted.has(word)), name);
        assert.ok(!words.pig.some(word => name.includes(word)), name);
    }
    assert.ok(hidden > 0);
    for (const [id, rows] of Object.entries(ladders)) for (const [name, looks] of rows) {
        const got = ask(id, name);
        assert.ok(name && got.name === name && got.looks === looks, id + ' ' + name);
    }
});

test('the server replays the day and a friend’s extra round from the typed words alone', async () => {
    const day = plan.first;
    assert.equal(day, 11);
    assert.equal(questionsOn(day - 1, plan), null);
    for (const code of [null, 'mk7m2x']) {
        const ids = code ? roundOf(code, plan) : questionsOn(day, plan);
        assert.equal(ids.length, 7);
        const used = new Set();
        const picks = ids.map(id => {
            const [name, looks, photo] = ladders[id].find(([word]) => !used.has(word));
            used.add(name);
            return [name, rules.pointsOf(looks), photo];
        });
        const typed = picks.map(pick => pick[0]);
        const result = replay({ day, tongue: 'ar', typed }, code, true);
        assert.deepEqual(result.picks, picks);
        assert.equal(result.kinds, picks.map(([, km]) => stepOf(km).id[0]).join(''));
        const [saved] = await require('../lib/game-rounds').verify([{ game: 'rare', d: day, tongue: 'ar', typed, points: 700, ...(code && { code }) }], day);
        assert.deepEqual(saved.v.picks, picks);
    }
    const { eligible, ahead } = require('../lib/rare-board');
    assert.ok(eligible(day, 'ar', dayStart(day)));
    assert.equal(ahead({ day, tongue: 'ar', points: 487, at: 1 }).tongue, 'ar');
});

test('X quotes the Arabic film or links to the same deal, without giving away the names', async t => {
    global.document = { addEventListener() {} };
    global.location = { hostname: 'localhost', pathname: path };
    const { speak } = require('../astro/src/lib/tongue.mjs');
    t.after(() => { delete global.document; delete global.location; speak(); });
    const { rarePostFor, intentFor } = await import('../astro/src/scripts/post-on-x.js');
    speak('ar', { lines });
    const signs = '🟩🟩🟨⬛🟦🟪🟩';
    const rarest = { name: 'قرش النمر', points: 96 };
    for (const no of [null, 1234]) for (const film of ['', 'https://x.com/AnimalBattStats/status/123']) for (const verdict of verdicts) {
        const challenge = no ? '#beat-487-11' : '/unlimited#beat-487-mk7m2x';
        const text = rarePostFor({ no, sum: 487, max: 700, rarest, challenge, signs, verdict, untimed: true }, 'ar');
        const url = new URL(intentFor('rare', text, film, challenge, 'ar')).searchParams;
        const game = 'https://animalbattlestats.com' + path + challenge;
        assert.equal(url.get('url'), film || game);
        if (film) assert.ok(url.get('text').includes(game));
        assert.ok(text.includes(signs) && text.includes('487') && text.includes('96') && text.includes(lines.Legendary));
        if (no) assert.ok(text.includes(String(no)));
        assert.ok(!text.includes(rarest.name));
        assert.doesNotMatch(text, /[٠-٩۰-۹a-z{}]/i);
        const weight = [...text].reduce((n, c) => n + (c.codePointAt(0) > 0x10ff ? 2 : 1), 0);
        assert.ok(weight + 48 < 280); // conservatively allow two t.co URLs and line breaks
    }
});

test('one in twenty for play, real missing counts, private gaps only', async t => {
    const { countedAs } = require('../astro/src/lib/counted.mjs');
    const { spoken, saidWord } = require('../astro/src/lib/quiet-guest.mjs');
    const { keepGap } = require('../astro/src/lib/ja-gaps.mjs');
    const { SPEAKS_FOR } = require('../data/quiet-guests.mjs');
    const { tally } = await import('../edge/tally.mjs');
    const sent = [];
    const env = { TALLY: { idFromName: s => s, get: () => ({ fetch: (_, { body }) => { sent.push(...JSON.parse(body)); return new Response(null, { status: 204 }); } }) } };
    const send = body => tally(new Request('https://game.test/api/tally', { method: 'POST', body }), env);
    assert.equal(SPEAKS_FOR[path], 20);
    assert.equal(SPEAKS_FOR[path + '/unlimited'], 20);
    for (const action of ['rare_start', 'rare_finish']) assert.equal(countedAs(action, { tongue: 'ar' }), action + '_ar');
    const names = ['came_ar_rare', 'rare_start_ar', 'rare_finish_ar', ...Array.from({ length: 14 }, (_, i) => 'ar_km' + i)];
    for (const name of names) {
        assert.deepEqual(spoken(name + '*20'), [name, 20]);
        assert.equal((await send(name + '*20')).status, 204);
    }
    assert.deepEqual(sent, names.map(name => [name, 20, true]));
    assert.equal((await send('ar_missing')).status, 204);
    assert.equal((await send('ar_km14')).status, 400);
    assert.equal((await send('ar_missing*20')).status, 400);
    const game = { kind: 'day', day: 11, picks: [{ name: 'أسد' }] };
    keepGap(game, '123', 'ar');
    keepGap(game, 'قرش', 'ar');
    assert.equal(game.gaps, undefined);
    const phrase = rules.clean('قرش النمر');
    keepGap(game, phrase, 'ar');
    global.localStorage = { getItem: () => '0.01' };
    t.after(() => { delete global.localStorage; });
    const gap = saidWord(game, path);
    global.localStorage.getItem = () => '0.05';
    assert.equal(saidWord(game, path), '');
    assert.equal(gap, 'gap_ar_' + phrase.replace(/ /g, '~'));
    assert.equal((await send('rare_finish_ar*20 ' + gap)).status, 204);
    assert.deepEqual(sent.at(-1), ['gaps', [phrase]]);
    assert.equal((await send('gap_ar_123')).status, 400);
    assert.equal((await tally(new Request('https://game.test/api/tally?gaps=11&lang=ar'), env)).status, 404);
});

test('link preview, Arabic font files and exclusion from index lists', async () => {
    const { width, height } = await require('sharp')('images/ar-rare/preview-ar.jpg').metadata();
    assert.deepEqual([width, height], [1200, 630]);
    for (const weight of [600, 800]) assert.ok(fs.existsSync('astro/public/changa/changa-' + weight + '.woff2'));
    for (const file of ['dist/sitemap.xml', 'dist/sitemap-lists.xml', 'dist/llms.txt', 'data/page-updates.json']) {
        if (fs.existsSync(file)) assert.ok(!read(file).includes(path));
    }
    assert.ok(!fs.existsSync('data/rare/abroad/ar/letters.json'));
});

test('built daily and endless Arabic pages have their own header, input direction and sharing', { skip: !fs.existsSync('dist' + path + '.html') }, () => {
    for (const more of ['', '/unlimited']) {
        const html = read('dist' + path + more + '.html');
        assert.match(html, /<html lang="ar" dir="rtl"/);
        assert.match(html, /<input [^>]*data-text lang="ar" enterkeyhint="send" dir="auto"/);
        assert.match(html, /data-arrival="ar_rare"/);
        assert.match(html, /images\/ar-rare\/preview-ar\.jpg/);
        assert.match(html, /data-join-here/);
        assert.match(html, /screen_name=AnimalBattStats/);
        assert.equal(html.includes('data-missing='), Boolean(FILMS.ar.rare));
        assert.equal(html.includes('data-rank '), !more);
        assert.doesNotMatch(html, /hreflang="ar"|<link[^>]+hreflang=|screen_name=A2_OZOLL/);
        for (const line of ['Never Heard Of It', 'Keep my score', 'My records', 'Drive']) assert.ok(html.includes(lines[line]), line);
    }
});
