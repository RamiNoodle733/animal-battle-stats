'use strict';
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { codesBuy, fight, packFight } = require('../astro/src/lib/game-fight.mjs');
const { dayAt, opponent, play, scoreFight } = require('../astro/src/lib/game-day.mjs');
const { buildDays, bestTotal, catalog, freeOn } = require('../scripts/build-game-days.mjs');
const { dayStart, latestDay } = require('../lib/game-day.mjs');
const { replay, checkDays, addDays } = require('../lib/game-day.js');
const { dailyPay, cardGames, history } = require('../lib/daily-run.mjs');
const { economySummary, normalizeEconomy, dayIndex } = require('../lib/economy');
const { importGames, deviceRun } = require('../astro/src/lib/device-run.mjs');
const plans = require('../data/game-days.json');
const codes = require('../data/game-day-codes.json');
const feral = catalog('feral');
const savannah = catalog('savannah');
const pixel = catalog('pixel');
const picks = ['hippopotamus', 'african-lion', 'saltwater-crocodile', 'grizzly-bear', 'komodo-dragon', 'king-cobra', 'asian-elephant'];

test('one member matches the original simulation including every clock and hit', () => {
    for (const { animals } of [feral, savannah, pixel]) for (const a of animals.values()) for (const b of animals.values()) {
        assert.deepEqual(packFight(a, b, 1), fight(a, b));
    }
});

test('a pack bites together, including last bites, with first strikes once per animal', () => {
    const a = { health: 60, damage: 10, first: 1 };
    const b = { health: 20, damage: 10, first: 1 };
    const { winner, time, sides } = packFight(a, b, 2);
    assert.equal(time, 2);
    assert.equal(winner, null);
    assert.deepEqual(sides[0].hits.map(h => h.left), [20, 10, 0]);
    assert.deepEqual(sides[1].hits.map(h => h.at), [0, 0, 1, 2]);
    const foe = { animal: b, count: 2, full: 40 };
    assert.equal(scoreFight(a, foe).grade, 'draw');
    assert.equal(scoreFight({ ...a, armor: .5 }, foe).hp, 33);
    assert.equal(scoreFight({ ...a, health: 60.1 }, foe).points, 100);
    assert.equal(scoreFight({ ...a, health: 1e5 }, foe).hp, 99);
    assert.equal(scoreFight(null, foe).grade, 'none');
});

test('all qualifying packs have their card names in the plural', () => {
    for (const [book, names] of [
        [feral, '2 Bald Eagles, 2 Cougars, 2 Gray Wolves, 2 Harpy Eagles, 2 Giant Salamanders, 2 Honey Badgers, 2 Red Kangaroos, 2 King Cobras, 2 Komodo Dragons, 2 River Otters, 2 Peregrine Falcons, 2 Porcupines, 2 Red Pandas, 2 White-Tailed Deer, 2 Reticulated Pythons, 3 Bald Eagles, 3 Harpy Eagles, 3 Red Foxes, 3 River Otters, 3 Peregrine Falcons, 3 White-Tailed Deer, 3 Griffon Vultures, 4 Peregrine Falcons'],
        [savannah, '2 Chacma Baboons, 2 Cheetahs, 2 Flamingos, 2 Impalas, 2 Lions, 2 Plains Zebras, 2 Spitting Cobras, 2 Spotted Hyenas, 2 Vultures, 2 Yellow Hornbills, 3 African Wild Dogs, 3 Chacma Baboons, 3 Flamingos, 3 Lions, 3 Plains Zebras, 3 Porcupines, 3 Yellow Hornbills, 4 Leopards, 4 Yellow Hornbills'],
        [pixel, '2 Anacondas, 2 Cheetahs, 2 Chimpanzees, 2 Eagles, 2 Kangaroos, 2 Lions, 2 Moose, 2 Pandas, 2 Rams, 2 Red Foxes, 2 Wolves, 3 Capybaras, 3 Cheetahs, 3 Eagles, 3 Hyenas, 3 Kangaroos, 4 Capybaras, 4 Cheetahs, 4 Kangaroos, 4 Rams, 4 Red Foxes']
    ]) {
        const packs = book.pools[1].map(k => opponent(k, book.animals).name), told = names.split(', ');
        if (book !== savannah) assert.deepEqual(packs.sort(), told.sort());
        // A newcomer there brings more: its own packs, and those that only it barely beats. It takes none away.
        else for (const name of new Set([...told, ...packs])) assert.ok(packs.includes(name) && /^[2-4] (.+s|Cape Buffalo)$/.test(name), name);
    }
});

// Independent search with an optimistic bound. At most six other picks can
// take better answers, so an optimum always exists among the top seven.
function exact(row, book) {
    const lists = row.map(key => book.answers.get(key).slice(0, 7));
    const bound = lists.map((_, i) => lists.slice(i).reduce((sum, list) => sum + list[0].points, 0));
    let best = 0;
    const used = new Set();
    function search(i, sum) {
        if (i === row.length) { best = Math.max(sum, best); return; }
        if (sum + bound[i] <= best) return;
        for (const { slug, points } of lists[i]) {
            if (used.has(slug)) continue;
            used.add(slug);
            search(i + 1, sum + points);
            used.delete(slug);
        }
        search(i + 1, sum);
    }
    search(0, 0);
    return best;
}

// `out` is the last day that was open already. Days up to it were dealt from the animals of their time, before a newcomer joined the cycle.
function checkPlan(plan, book, size, out = 0) {
    assert.equal(plan.days.length, size);
    assert.equal(plan.best.length, size);
    const left = [new Set(), new Set()];
    for (const [i, row] of plan.days.entries()) {
        assert.equal(row.length, 7);
        assert.equal(new Set(row.map(key => key.split('*').at(-1))).size, 7);
        row.forEach((key, j) => {
            const kind = book.positions[j];
            const day = plan.first + i; // who a clip has just shown waits for the next cycle
            if (!left[kind].size || day > out && ![...left[kind]].some(key => freeOn(book.shown, key, day))) left[kind] = new Set(book.pools[kind]);
            assert.ok(left[kind].delete(key) || plan.first + i <= out, key);
            if (!kind) assert.ok(book.priority(row[0]) <= book.priority(key));
            const wins = book.answers.get(key);
            assert.ok(wins.length >= 3 && wins[0].hp <= book.limits[kind]);
        });
        assert.equal(plan.best[i], exact(row, book));
        assert.deepEqual(dayAt(plan, plan.first + size + i), { fights: row, best: plan.best[i] });
    }
}

test('the live schedules use current numbers, exact totals, and complete cycles', () => {
    assert.deepEqual(cardGames, require('../data/roblox-animal-games.json').games.filter(g => g.daily).map(g => g.code));
    for (const code of cardGames) {
        const book = code === 'feral' ? feral : catalog(code);
        assert.equal(codes[code], book.fingerprint, 'rebuild game days for ' + code);
        checkPlan(plans[code], book, 60, latestDay(Date.now()));
    }
    assert.deepEqual(feral.pools.map(list => list.length), [29, 23]);
    assert.equal(plans.feral.first, 6);
    assert.equal(plans.feral.days[0][0], 'polar-bear');
    assert.equal(plans.feral.days[0][3], '2*gray-wolf');
    assert.ok(savannah.pools[0].length >= 15 && savannah.pools[1].length >= 19); // and more with every newcomer
    assert.equal(plans.savannah.first, 9);
    assert.equal(plans.savannah.days[1][0], 'african-lion');
    assert.ok(pixel.pools[0].length >= 19 && pixel.pools[1].length >= 18, pixel.pools.map(list => list.length).join(' and ')); // its numbers change with its updates
    assert.equal(plans.pixel.first, 9);
    assert.equal(plans.pixel.days[0][0], 'siberian-tiger');
    // No day asks for the animal that a clip of ours has just answered.
    let looked = 0;
    for (const [code, { shown }] of Object.entries({ feral, savannah, pixel })) for (const [slug, times] of Object.entries(shown)) for (const [from, to] of times) {
        for (let day = Math.max(from, plans[code].first); day <= to; day++, looked++) assert.ok(!dayAt(plans[code], day).fights.includes(slug), `${code}: ${slug} on day ${day}`);
    }
    assert.ok(looked > 90, looked + ' days looked at');
    assert.equal(bestTotal(['x', 'y'], new Map([['x', [{ slug: 'a', points: 100 }, { slug: 'b', points: 98 }]],
        ['y', [{ slug: 'a', points: 99 }]]])), 197);
});

test('keep includes the given date and continues both cycles deterministically', () => {
    const next = buildDays('feral', 60, plans.feral, 9, feral);
    assert.deepEqual(next.days.slice(0, 4), plans.feral.days.slice(0, 4));
    assert.notDeepEqual(next.days.slice(4), plans.feral.days.slice(4));
    assert.deepEqual(next, buildDays('feral', 60, plans.feral, 9, feral));
    checkPlan(next, feral, 60, 9);
    // Nobody is asked about again on the next two days.
    for (let i = 4; i < 60; i++) for (const key of next.days[i]) assert.ok(!next.days.slice(i - 2, i).flat().includes(key), key + ' on day ' + (next.first + i));
});

test('Savannah can deal ten days and finish one with its own cards', () => {
    // Without the first week’s own exceptions: they leave too few animals once another one is in.
    const plan = buildDays('savannah', 10, null, 0, { ...savannah, opens: {}, shown: {} });
    checkPlan(plan, { ...savannah, shown: {} }, 10);
    const sent = [];
    for (const key of plan.days[0]) sent.push(savannah.answers.get(key).find(a => !sent.includes(a.slug))?.slug ?? null);
    const row = play(plan.days[0], sent, savannah.animals);
    assert.equal(row.grades.length, 7);
    assert.ok(row.points > 0 && row.points <= plan.best[0]);
});

// The button under the codes shows who the animal they buy beats. The best answers of a day have 30% of their health left at most.
test('the fight the codes lead to is never a close answer in the daily fights', () => {
    for (const book of [savannah, pixel]) {
        const ranked = [...book.animals.values()];
        let fights = 0;
        for (const { price } of ranked.filter(a => a.price > 0)) {
            const { animal, rival } = codesBuy({ codes: { works: [{ code: 'FIXTURE', gives: price + ' coins' }] } }, ranked, 'coins');
            if (!rival) continue;
            const wins = book.answers.get(rival.slug);
            assert.ok(wins.find(a => a.slug === animal.slug).hp >= 50, `${animal.name}, ${rival.name}`);
            if (book.pools[0].includes(rival.slug)) assert.ok(wins[0].hp <= 30 && wins[0].slug !== animal.slug, rival.name);
            fights++;
        }
        assert.ok(fights > 5);
    }
});

test('Pixel Savannah counts armor, and an animal without a photo is in no daily fight', () => {
    assert.equal(pixel.animals.size, 27);
    assert.ok(!pixel.animals.has('liger'));
    // The Lion’s 62 on the Buffalo behind 35 armor: 27 hits of 46. The Buffalo’s 42 behind the Lion’s 15: 25 hits.
    const row = play(['african-lion'], ['cape-buffalo'], pixel.animals);
    assert.equal(row.results[0].hp, 4);
    const day = plans.pixel.first, picks = [];
    for (const key of dayAt(plans.pixel, day).fights) picks.push(pixel.answers.get(key).find(a => !picks.includes(a.slug)).slug);
    const paid = replay('pixel', { day, picks }, dayStart(day));
    assert.deepEqual(paid && [paid.finished, paid.points], [true, play(dayAt(plans.pixel, day).fights, picks, pixel.animals).points]);
    assert.equal(replay('pixel', { day, picks: ['liger', ...picks.slice(1)] }, dayStart(day)), null);
});

test('the daily fights go one by one, as the page says, also for the four whose bite hits three in the game', () => {
    const source = fs.readFileSync(path.join(__dirname, '../astro/src/scripts/game-day.js'), 'utf8');
    assert.ok(source.includes('Yours fights them one by one.'));
    for (const slug of ['african-elephant', 'rhinoceros', 'hippopotamus', 'nile-crocodile']) {
        const one = pixel.animals.get(slug), foe = opponent('3*gray-wolf', pixel.animals);
        assert.equal(one.reach, 3);
        const { battle } = scoreFight(one, foe);
        assert.deepEqual(battle, packFight(one, foe.animal, 3, 1));
        assert.ok(battle.sides[0].left < packFight(one, foe.animal, 3).sides[0].left, slug);
    }
});

test('server trusts only eligible picks and the original UTC day', () => {
    const day = 6, now = dayStart(day);
    const sent = { day, picks, points: 700, grades: [] };
    const row = replay('feral', sent, now);
    assert.equal(row.points, 602);
    assert.equal(row.finished, true);
    assert.deepEqual(row.grades, [...Array(6).fill('extreme'), 'mid']);
    for (const bad of [picks.slice(1), [...picks, null], Array(7).fill(null), [...picks.slice(0, 3), null, null, null, null],
        ...['polar-bear', 'unknown', 0, {}, undefined, 'african-lion'].map(value => [value, ...picks.slice(1)]),
        picks.with(3, 'gray-wolf')]) assert.equal(replay('feral', { day, picks: bad }, now), null);
    for (const date of [5, 6.1, '6', 7]) assert.equal(replay('feral', { day: date, picks }, now), null);
    assert.equal(replay('feral', sent, dayStart(13)), null);
    assert.equal(replay('savannah', sent, now), null);
    assert.deepEqual(checkDays('feral', [sent, sent], dayStart(7), 60), [row]);
    const eco = normalizeEconomy({}, dayIndex(now));
    const [paid] = addDays(eco, 'feral', [row, row]);
    assert.deepEqual(paid.lines, dailyPay(row.points, 1, 'points').lines);
    assert.deepEqual(history(eco, day), [day]);
    const summary = economySummary(eco, now).feral;
    assert.deepEqual([summary.played, summary.top, summary.average, summary.extremes], [1, 602, 602, 6]);
});

test('a guest sees the pay, sends no totals and cannot upload to a second account', async t => {
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const store = new Map([['abs-feral-6', JSON.stringify({ picks, score: 602, saved: false })]]);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => store.get(key), setItem: (key, value) => store.set(key, value)
    } });
    t.after(() => { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; });
    assert.equal(deviceRun(6).days[0].coins, 702);
    const user = { economy: { feral: { last: null } } };
    await importGames(user, 6, async (action, { body }) => {
        assert.equal(action, 'daily-games');
        assert.deepEqual(body, { feral: [{ day: 6, picks }] });
        return { ok: true, body: { data: { economy: {}, days: [{ name: 'feral', day: 6 }] } } };
    });
    assert.equal(JSON.parse(store.get('abs-feral-6')).saved, true);
    await importGames(user, 6, () => assert.fail('sent twice'));
});
