'use strict';

// Extreme Diff (/extreme-diff): every opponent it can deal has a close answer, the health bars and points
// add up, the jokes stay short and clean, and the pages around it say the same thing the game does.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const engine = require('../js/battle-engine.js');
const pools = require('../data/extreme-diff-fighters.json');

const root = path.resolve(__dirname, '..');
const page = (name) => fs.readFileSync(path.join(root, 'dist', name), 'utf8');
const lite = path.join(root, 'dist', 'data', 'animals-lite.json');
const built = fs.existsSync(lite) && { skip: false } || { skip: 'dist/ not built' };
const rules = import('../astro/src/lib/extreme-diff.mjs');
const jokes = import('../astro/src/lib/extreme-diff-comments.mjs');

async function fighters() {
    const { canFight } = await rules;
    const { toModel } = await import('../astro/src/scripts/fighter.js');
    const animals = JSON.parse(fs.readFileSync(lite, 'utf8'));
    const models = Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map(animals.filter((animal) => canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));
    return { animals, bySlug: new Map(animals.map((animal) => [animal.s, animal])), models };
}

test('each day deals seven different opponents, the same for everyone', async () => {
    const { deal, dealExtra, ROUNDS } = await rules;
    const sets = new Set();
    const lastSeen = new Map();
    for (let day = 0; day < 730; day += 1) {
        const rounds = deal(day, pools);
        assert.deepEqual(rounds, deal(day, pools));
        assert.notDeepEqual(rounds, dealExtra(day, pools), 'extra rounds are not the daily fights');
        assert.equal(rounds.length, ROUNDS);
        assert.equal(new Set(rounds.map((round) => round.slug)).size, ROUNDS, `day ${day}`);
        assert.equal(rounds.filter((round) => round.arena === 'water').length, 2);
        for (const [slot, { slug, arena }] of rounds.entries()) {
            assert.ok(pools[arena].includes(slug), `${slug} ${arena}`);
            // The independent first-fight deck has its own 40-day spacing test.
            if (slot === 0 && day >= 16) continue;
            // Usually three weeks or more. Only a stand-in for a double booking comes back sooner.
            const key = `${arena} ${slug}`;
            assert.ok(day - (lastSeen.get(key) ?? -Infinity) >= 10, `${key}: days ${lastSeen.get(key)} and ${day}`);
            lastSeen.set(key, day);
        }
        sets.add(rounds.map((round) => round.slug).join());
    }
    assert.equal(sets.size, 730, 'two years without the same day twice');
    assert.equal(lastSeen.size, 206, 'all 206 opponents from the unchanged slots in the original two years');
});

test('every opponent can be beaten by a hair, by an animal that belongs in that arena', built, async () => {
    const { NEVER_OURS, canFight, closest, fight } = await rules;
    const { models, bySlug } = await fighters();
    for (const arena of ['land', 'water']) {
        assert.equal(new Set(pools[arena]).size, pools[arena].length);
        for (const slug of pools[arena]) {
            assert.ok(!NEVER_OURS.includes(slug), slug);
            assert.ok(models[arena].has(slug), `${slug} fights ${arena}`);
            const wins = closest(engine, models[arena], slug, arena, [], 400);
            assert.ok(wins.length >= 8, `${slug}: only ${wins.length} winners`);
            assert.equal(wins[0].grade, 'extreme', `${slug}: closest is ${wins[0].slug} at ${wins[0].percent}%`);
            assert.ok(wins[0].points >= 90, `${slug}: best score ${wins[0].points}`);
        }
        const foe = pools[arena][0];
        const [first, second] = closest(engine, models[arena], foe, arena);
        assert.equal(closest(engine, models[arena], foe, arena, [first.slug])[0].slug, second.slug, 'an animal already used is skipped');
        const back = fight(engine, models[arena].get(foe), models[arena].get(first.slug), arena);
        assert.equal(back.end, 'loss');
        assert.equal(back.hp, first.hp, 'the winner has the same health left whichever side you are on');
        assert.equal(back.points, 0);
    }
    for (const [slug, land, water] of [['blue-whale', false, true], ['hummingbird', true, false], ['gray-wolf', true, false], ['emperor-penguin', true, true], ['vampire-bat', true, false], ['saltwater-crocodile', true, true]]) {
        assert.equal(canFight(bySlug.get(slug), 'land'), land, `${slug} on land`);
        assert.equal(canFight(bySlug.get(slug), 'water'), water, `${slug} in water`);
    }
});

test('the less health you have left, the more you score', async () => {
    const { healthLeft, pointsFor, gradeFor, LADDER, LABELS, MAX_SCORE, ROUNDS, squares } = await rules;
    assert.equal(healthLeft(51), 1);
    assert.equal(healthLeft(99), 99);
    assert.equal(pointsFor(healthLeft(51)), 100);
    assert.equal(MAX_SCORE, ROUNDS * 100);
    for (let percent = 52; percent <= 99; percent += 1) {
        const [before, now] = [healthLeft(percent - 1), healthLeft(percent)];
        assert.ok(now >= before && now >= 1 && now <= 99, `${percent}%`);
        assert.ok(pointsFor(now) <= pointsFor(before) && pointsFor(now) >= 1, `${percent}%`);
    }
    assert.deepEqual([1, 15, 16, 35, 36, 70, 71, 90, 91, 99].map(gradeFor), ['extreme', 'extreme', 'high', 'high', 'mid', 'mid', 'low', 'low', 'no', 'no']);
    const grades = [...LADDER.map((step) => step.grade), 'draw', 'loss', 'none'];
    for (const grade of grades) assert.ok(LABELS[grade], grade);
    const row = squares(grades.map((grade) => ({ grade })));
    assert.equal([...row].length, grades.length);
    assert.equal(new Set(row).size, grades.length, 'every result has its own square');
});

test('both health bars only go down and finish where the fight does', async () => {
    const { blows, healthLeft } = await rules;
    for (let seed = 0; seed < 40; seed += 1) {
        for (let percent = 51; percent <= 99; percent += 1) {
            const hp = healthLeft(percent);
            for (const end of ['win', 'loss']) {
                const steps = blows({ end, hp }, `${seed}:${percent}`);
                assert.deepEqual(steps.at(-1), end === 'win' ? { you: hp, them: 0 } : { you: 0, them: hp });
                for (const side of ['you', 'them']) {
                    let left = 100;
                    for (const step of steps) { assert.ok(step[side] <= left && step[side] >= 0, `${end} ${percent}% ${side}: ${JSON.stringify(steps)}`); left = step[side]; }
                }
                // Nobody is out before the last hit.
                for (const step of steps.slice(0, -1)) assert.ok(step.you > 0 && step.them > 0, JSON.stringify(steps));
            }
        }
        assert.deepEqual(blows({ end: 'draw', hp: 0 }, `${seed}`).at(-1), { you: 0, them: 0 });
    }
});

test('each day has seven answers, no animal twice, all extreme diff', built, async () => {
    const { answers, deal } = await rules;
    const { models } = await fighters();
    for (let day = 0; day < 730; day += 1) {
        const rounds = deal(day, pools);
        const best = answers(engine, models, rounds);
        assert.deepEqual(best.map(({ opponent, arena }) => ({ slug: opponent, arena })), rounds);
        assert.equal(new Set(best.map((answer) => answer.slug)).size, rounds.length, `day ${day}`);
        for (const answer of best) assert.ok(answer.hp <= 15, `day ${day}: ${answer.slug} beats ${answer.opponent} on ${answer.hp} HP`);
    }
});

test('every way to finish has its own title and comment', async () => {
    const { rankFor } = await rules;
    const { pinned } = await jokes;
    const game = (grade, points, count = 7) => Array.from({ length: count }, () => ({ grade, points, end: grade === 'loss' ? 'loss' : grade === 'none' ? 'none' : 'win' }));
    const games = {
        gone: game('none', 0), cooked: game('loss', 0), bully: game('no', 3), menace: game('extreme', 97),
        scaler: game('extreme', 80), cooking: game('high', 65), mid: game('mid', 50), prep: [...game('extreme', 90, 3), ...game('loss', 0, 3), ...game('mid', 10, 1)]
    };
    const titles = new Set();
    for (const [key, results] of Object.entries(games)) {
        const rank = rankFor(results);
        assert.equal(rank.key, key);
        titles.add(rank.title);
        const { slug, text } = pinned(key, results);
        assert.ok(slug && text && !/[{}]/.test(text), key);
    }
    assert.equal(titles.size, Object.keys(games).length);
});

test('the jokes are short, clean and all said by real animals', built, async () => {
    const { ALL_LINES, REGULARS, pinned, notAnAnimal } = await jokes;
    const { bySlug } = await fighters();
    assert.ok(ALL_LINES.length > 300);
    for (const line of ALL_LINES) {
        assert.ok(line.length <= 62, `too long: ${line}`);
        assert.doesNotMatch(line, /\b(odds|bets?|betting|wagers?|gambl\w*)\b/i, line);
        assert.doesNotMatch(line, /\b(damn|hell|crap|shit\w*|fuck\w*|ass|bitch\w*|wtf|omf?g|oh my god|stfu|kill yourself|kys|sexy?|drunk|beer|dumbass|retard\w*)\b/i, line);
    }
    for (const slug of Object.keys(REGULARS)) assert.ok(bySlug.has(slug), `${slug} comments but isn't on the roster`);
    for (const key of ['menace', 'scaler', 'cooking', 'mid', 'prep', 'bully', 'cooked', 'gone']) assert.ok(bySlug.has(pinned(key, []).slug), key);
    assert.ok(notAnAnimal('Goku') && notAnAnimal('t-rex'));
    for (const animal of bySlug.values()) assert.equal(notAnAnimal(animal.n), null, `${animal.n} is on the roster`);
});

test('every fight gets two comments and a game never repeats one', built, async () => {
    const { comments, REGULARS } = await jokes;
    const { fight, deal, NOBODY } = await rules;
    const { animals, bySlug, models } = await fighters();
    for (let day = 0; day < 60; day += 1) {
        const said = new Set();
        const shown = [];
        deal(day, pools).forEach(({ slug, arena }, at) => {
            const them = bySlug.get(slug);
            const mine = (day + at) % 9 === 0 ? null : animals.filter((animal) => animal.s !== slug && models[arena].has(animal.s))[(day * 31 + at * 57) % 90];
            const result = mine ? fight(engine, models[arena].get(mine.s), models[arena].get(slug), arena) : NOBODY;
            const input = { words: `${day}:${at}`, result, mine, them, wet: arena === 'water' };
            const list = comments({ ...input, said });
            assert.equal(list.length, 2, `day ${day} fight ${at + 1}: ${result.grade}`);
            for (const { slug: speaker, text } of list) {
                assert.ok(bySlug.has(speaker), speaker);
                assert.ok(text && !/[{}]|undefined|NaN/.test(text), text);
            }
            // (a bird that copies people is allowed to say the comment above it again)
            const copied = REGULARS[list[1].slug]?.any?.includes('{echo}') && list[0].text === list[1].text;
            shown.push(...list.slice(0, copied ? 1 : 2).map(({ text }) => text));
        });
        assert.equal(new Set(shown).size, shown.length, `day ${day}: ${shown.join(' | ')}`);
    }
});

test('streaks count finished days and the clock runs to midnight UTC', async () => {
    const { streak, untilNext, dayNumber, dayStart } = await rules;
    assert.equal(streak(10, (day) => day >= 7), 4);
    assert.equal(streak(10, (day) => day >= 7 && day < 10), 3);
    assert.equal(streak(10, () => false), 0);
    assert.equal(untilNext(Date.UTC(2026, 11, 22, 23, 59, 30)), '1m');
    assert.equal(untilNext(Date.UTC(2026, 11, 22, 16, 48)), '7h 12m');
    assert.equal(dayNumber(dayStart(5)), 5);
    assert.equal(dayNumber(dayStart(5) - 1), 4);
});

test('a missing, blocked or broken save counts as not played', async () => {
    const { savedGame, finished } = await import('../astro/src/lib/extreme-diff-day.mjs');
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const store = (getItem) => Object.defineProperty(globalThis, 'localStorage', { value: { getItem }, configurable: true, writable: true });
    try {
        for (const getItem of [() => null, () => '{broken', () => '7', () => { throw new Error('blocked'); }]) {
            store(getItem);
            assert.equal(finished(savedGame(3)), false);
        }
        store(() => JSON.stringify({ picks: [1, 2, 3, 4, 5, 6, 7], score: 500 }));
        assert.equal(finished(savedGame(3)), true);
    } finally {
        if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage;
    }
});

test('the home page opens on the right animal, west of UTC on build day and weeks later', built, async () => {
    const { deal } = await rules;
    for (const file of ['index.html', 'powerscaling.html']) {
        const html = page(file);
        const day = Number(html.match(/data-daily-game data-day="(-?\d+)"/)[1]);
        const later = JSON.parse(html.match(/const later = ("(?:[^"\\]|\\.)+");/)[1]);
        const openers = JSON.parse([...later].reverse().join(''));
        assert.equal(openers.length, 43, file);
        assert.ok(!html.includes(`"${openers[2][1]}"`), `${file} names tomorrow’s first opponent`);
        openers.forEach(([slug, name, picture], index) => {
            const ahead = index - 1;
            assert.equal(slug, deal(day + ahead, pools)[0].slug, `${file}, ${ahead} days on`);
            assert.match(name, /^an? [A-Z]/);
            assert.ok(fs.existsSync(path.join(root, 'dist', picture)), picture);
        });
    }
});

test('Safari opens the game without the fade that crashed it, and other pages keep theirs', built, () => {
    // The last rule a page loads is the one that counts.
    const last = (name) => [...page(name).matchAll(/<link rel="stylesheet" href="\/(_astro\/[^"]+)">/g)]
        .flatMap(([, file]) => page(file).match(/(?:@supports ?\(hanging-punctuation: ?first\) ?\{)?@view-transition ?\{[^}]*\}/g) || []).at(-1);
    assert.match(last('extreme-diff.html'), /^@supports.*navigation: ?none/);
    assert.match(last('index.html'), /^@view-transition.*navigation: ?auto/);
});

test('the site leads to the game, and the guide shows the same health the game does', built, async () => {
    const { fight, LABELS } = await rules;
    const { models } = await fighters();
    for (const file of ['index.html', 'games.html', 'compare.html', 'powerscaling.html', 'extreme-diff-meaning.html', 'stats/gray-wolf.html']) {
        assert.match(page(file), /href="\/extreme-diff"/, `${file} links to the game`);
    }
    assert.match(page('extreme-diff.html'), /href="\/extreme-diff-meaning"/);
    const guide = page('extreme-diff-meaning.html');
    const steps = [...guide.matchAll(/<h3[^>]*>([^<]+)<\/h3>[\s\S]*?href="\/stats\/([a-z-]+)"[\s\S]*?>(\d+) HP left</g)].slice(0, 5);
    assert.deepEqual(steps.map(([, name]) => name), ['No diff', 'Low diff', 'Mid diff', 'High diff', 'Extreme diff']);
    for (const [, name, slug, hp] of steps) {
        const result = fight(engine, models.land.get(slug), models.land.get('gray-wolf'), 'land');
        assert.equal(LABELS[result.grade], name, slug);
        assert.equal(result.hp, Number(hp), slug);
    }
});
