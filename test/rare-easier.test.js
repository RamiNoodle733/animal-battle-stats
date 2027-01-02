'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { ABROAD } = require('../astro/src/lib/rare-abroad.mjs');
const { smallRoad } = require('../astro/src/lib/rare-editions.mjs');
const daily = require('../astro/src/lib/rare-daily.mjs');
const { questionsOn } = require('../astro/src/lib/rare-day.mjs');
const { dateKey } = require('../lib/game-day.mjs');
const { replay, bookFor } = require('../lib/rare');
const { FROM } = require('../astro/src/lib/heard.mjs');
const { CHANGE, edition, banks, playful, taken } = require('../scripts/rare-calendar.mjs');
const samples = require('./fixtures/rare-traits.json');
const plans = { en: require('../data/rare-days.json') };
for (const code of ABROAD) plans[code] = require('../data/rare/abroad/' + code + '/game.json').plan;
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

test('published dates before each change and all original challenge deals stay fixed', () => {
    assert.equal(dateKey(CHANGE), '2027-01-06');
    assert.equal(plans.en.repeatFrom, FROM);
    // The original deals and dates predate the Japanese road. Its calendar begins with the new rules.
    const original = Object.entries(plans).filter(([code]) => !smallRoad(code));
    const rows = original.map(([code, p]) => [code, p.first,
        p.days.slice(0, (code === 'en' ? FROM : CHANGE) - p.first).map((_, i) => questionsOn(i + p.first, p).join(' '))]);
    assert.equal(hash(rows), '26171290a8b4054237a9fb5b047add43daead1e3ff65c8aacc6283b091767df5');
    assert.equal(hash(original.map(([, p]) => p.dealt)), 'b71dd7bf17f3ce0a28298e487ed9c3efdc838e22dac7cea3353952884a3ec64e');
});

const retired = new Set('direction tool clothes sky water double same long number size plant place hasq hasx marsupial rodent raptor amphibian named job body'.split(' '));
const finalWords = new Set(['food', 'colour', 'beast']);
for (const [code, plan] of Object.entries(plans)) test(code + ' daily questions, typed answers, wrap and server replay', () => {
    const start = code === 'en' ? FROM : smallRoad(code) ? plan.first : CHANGE;
    const e = edition(code);
    const { easy, simple, fun, animals, spelling, available } = banks(e);
    // Every new name can lift a letter in or out of the best known ones by a hair (ラ 289, ア 288). The days that are dealt stay, so a letter
    // that's nearly as common counts too.
    const letter = id => simple.includes(id) || (/^(?:has)?\p{L}$/u.test(id) && available.get(id) * 1.1 >= Math.min(...simple.filter(one => one.length === id.length).map(one => available.get(one))));
    const size = plan.days.length + plan.first - start;
    assert.ok(size >= 90);
    const used = new Set();
    for (let day = start; day < start + size + 10; day++) {
        const row = questionsOn(day, plan);
        const label = code + ' ' + dateKey(day) + ' ' + row.join(' ');
        assert.equal(new Set(row).size, 7, label);
        assert.equal(row.length, 7, label);
        assert.ok(row.slice(0, 2).some(id => easy.includes(id)) && row.slice(0, 2).some(letter), label);
        assert.ok(row.slice(2, 6).every(id => animals.includes(id) || spelling.includes(id) || letter(id)), label);
        // (a longer word list can push one of the playful questions out of the thirteen best, and the days that are dealt stay)
        assert.ok(fun.includes(row[6]) || (available.has(row[6]) && playful.includes(row[6])), label);
        assert.ok(!row.slice(0, 6).some(id => finalWords.has(id)), label);
        // Ten written kana, including small kana and ー, are a regular Japanese spelling question.
        assert.ok(!row.flatMap(id => id.split('+')).some(id => retired.has(id) && !(smallRoad(code) && id === 'long')), label);
        for (let back = 1; back <= 10; back++) {
            const older = questionsOn(day - back, plan) || [];
            assert.ok(!row.some(id => older.includes(id)), label + ' repeats after ' + back);
        }
        for (const id of row) used.add(id);
    }
    assert.deepEqual(questionsOn(start + size, plan), questionsOn(start, plan));
    if (code === 'en') for (const id of Object.keys(daily.TRAITS)) assert.ok(used.has(id), id);
    // Count only names the live judge accepts, never synonyms or an "also"
    // from a list. Type at least 60 real inputs per question, including misses.
    for (const id of used) {
        const yes = new Set();
        let tried = 0;
        for (const row of e.known) {
            const fits = e.fits(id, row);
            if (tried >= 60 && !fits) continue;
            const got = e.ask(id, row[0]);
            tried++;
            if (fits && taken(code, got, row[1])) yes.add(got.as || got.name);
            if (tried >= 60 && yes.size >= 15) break;
        }
        assert.ok(tried >= 60 && yes.size >= 15, code + ' ' + id + ' only ' + yes.size + ' familiar names');
    }
    const typed = [], shown = new Set();
    for (const id of questionsOn(start, plan)) {
        const [name] = e.ladders[id].find(([name]) => !shown.has(name));
        typed.push(name);
        shown.add(name);
    }
    const game = replay({ day: start, tongue: code, typed });
    assert.deepEqual(game?.picks.map(p => p?.[0]), typed);
});

// Hand-labelled positives and negatives, independent of the trait files.
const land = 'lion tiger zebra panda giraffe cheetah fox cat goat sheep horse donkey deer wolf ant bee butterfly moth snail slug rabbit squirrel chipmunk kangaroo koala sloth monkey gorilla camel elephant rhino cow elk bison llama';
const tropical = 'zebra giraffe cheetah hippo kangaroo koala chimpanzee gorilla orangutan lemur macaw parrot sloth jaguar toucan capybara anaconda piranha caiman tapir dingo platypus wombat emu meerkat rhino lion elephant leopard impala okapi gibbon';
const no = {
    stripes: 'elephant rhino gorilla', spots: 'zebra gorilla', horns: 'dolphin zebra tiger', shell: 'dog giraffe horse',
    flippers: land, webbed: 'eagle cow zebra giraffe goat sheep horse donkey ant bee butterfly moth snail slug rabbit kangaroo koala monkey gorilla camel elephant rhino elk bison llama',
    nolegs: 'giraffe lion frog', legs8: land + ' chicken owl dog hawk duck dolphin',
    hooves: 'lion bear wolf cat eagle penguin shark dolphin ant dog snake frog', farm: 'orca whale narwhal',
    ocean: 'lion giraffe camel', desert: 'whale octopus penguin', africa: 'kangaroo koala dog',
    australia: 'giraffe zebra camel rabbit fox horse donkey cat dog',
    asia: 'gorilla kangaroo koala dingo wombat platypus emu llama alpaca sloth jaguar toucan capybara piranha armadillo okapi meerkat zebra giraffe',
    europe: 'zebra giraffe cheetah kangaroo koala gorilla orangutan sloth jaguar toucan capybara dingo platypus wombat emu',
    northamerica: 'kangaroo koala cat goat', southamerica: 'cat dog wolf alligator crow crane giraffe koala kangaroo dingo zebra wombat platypus gorilla elephant okapi meerkat',
    arctic: 'penguin ' + tropical, nocturnal: 'meerkat', noflight: land + ' eagle sparrow hawk',
    hibernate: 'whale dolphin orca shark tuna cod giraffe elephant zebra hippo gorilla orangutan kangaroo koala penguin ostrich cheetah rhino lion'
};
test('each new list takes familiar words and aliases, and refuses clear misses', () => {
    const refused = [], taken = [];
    assert.deepEqual(Object.keys(samples).sort(), [...Object.keys(daily.TRAITS), 'hibernate'].sort());
    // Also audit the rejected winter list, without making it playable.
    const winter = require('../data/rare/traits/hibernate.json');
    const winterRule = { only: new Set([...winter.names, ...winter.also]) };
    for (const id of Object.keys(samples)) {
        const yes = new Set(samples[id].split(', '));
        const wrong = new Set(no[id].split(' '));
        const tried = new Set([...yes, ...wrong]);
        assert.ok(tried.size >= 60, id);
        for (const typed of tried) {
            const book = bookFor(typed, id, 'en');
            const got = id === 'hibernate' ? daily.judgeBy(winterRule, typed, book) : daily.judge(id, typed, book);
            if (yes.has(typed) && (got.is !== 'yes' || got.slip)) refused.push(id + ' ' + typed);
            if (wrong.has(typed) && got.is === 'yes') taken.push(id + ' ' + typed + ' = ' + got.name);
        }
    }
    assert.deepEqual(refused, []);
    assert.deepEqual(taken, []);
    for (const typed of ['Zebra', 'zebras', 'the zebra']) {
        const got = daily.judge('stripes', typed, bookFor(typed, 'stripes', 'en'));
        assert.equal(got.name, 'Zebra');
    }
});

test('a word out of the question is no animal in the new days, and older rounds keep their rules', () => {
    const judge = (id, typed, ...more) => daily.judge(id, typed, bookFor(typed, id, 'en'), ...more);
    for (const typed of ['letter', 'Letters', 'a letter', 'wild', 'shell', 'an']) assert.equal(judge('hasa', typed, true).is, 'clue', typed);
    assert.equal(judge('hasa', 'letter').is, 'yes');
    assert.equal(judge('hasa', 'giraffe', true).name, 'Giraffe');
    // the animal itself comes before a longer name that begins with it
    assert.equal(judge('insect+spider', 'spider', true).name, 'Spider');
    assert.equal(judge('insect+spider', 'spider beetle', true).name, 'Spider beetle');
    // a dog at home is no wild dog
    for (const id of ['wolf', 'bear+wolf']) {
        for (const typed of ['dog', 'doggo']) assert.equal(judge(id, typed, true).is, 'no', `${id} ${typed}`);
        assert.equal(judge(id, 'african wild dog', true).name, 'African wild dog');
        assert.equal(judge(id, 'dog').is, 'yes');
    }
    // one animal typed, another one counted: only where people really say it like that
    for (const [id, typed] of [['crab', 'horse'], ['crab', 'tiger'], ['shark', 'frog'], ['bear', 'dog'], ['spider', 'leopard'], ['insect', 'sheep']]) {
        assert.equal(judge(id, typed, true).is, 'no', `${id} ${typed}`);
        assert.equal(judge(id, typed).is, 'yes', `${id} ${typed} in an older round`);
    }
    for (const [id, typed, name] of [['shark', 'tiger', 'Tiger shark'], ['shark', 'bull', 'Bull shark'], ['bear', 'sloth', 'Sloth bear'], ['spider', 'wolf', 'Wolf spider'],
        ['anyfish', 'cat', 'Catfish'], ['crab', 'horse crab', 'Horse crab'], ['shark', 'frog shark', 'Frog shark'], ['shark', 'goblin', 'Goblin shark'], ['owl', 'barn', 'Barn owl']]) {
        assert.equal(judge(id, typed, true).name, name, `${id} ${typed}`);
    }
    assert.equal(judge('northamerica', 'mountain goat', true).name, 'Mountain goat');
    assert.equal(judge('southamerica', 'maned wolf', true).name, 'Maned wolf');
    const day = questionsOn(FROM, plans.en), at = day.findIndex((id) => id.startsWith('has'));
    const ladders = require('../data/rare/ladders.json');
    const taken = new Set();
    const typed = day.map(id => {
        const [name] = ladders[id].find(([name]) => !taken.has(name));
        taken.add(name);
        return name;
    });
    assert.ok(!replay({ day: FROM, typed }).kinds.includes('-'));
    typed[at] = 'letter';
    assert.equal(replay({ day: FROM, typed }).kinds.indexOf('-'), at);
});
