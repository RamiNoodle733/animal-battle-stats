// Rare Spawn: a right answer is taken, a real animal never becomes another one, and the points are fair.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.resolve(__dirname, '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, 'data', 'rare', `${file}.json`), 'utf8'));
const starts = fs.readdirSync(path.join(root, 'data', 'rare', 'names')).map((file) => file.replace('.json', ''));
const names = (start) => (starts.includes(start) ? read(`names/${start}`) : { animals: [], names: [] });
const answers = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rare-answers.json'), 'utf8'));
const game = import('../astro/src/lib/rare-daily.mjs');
const days = import('../astro/src/lib/rare-day.mjs');
const plan = require('../data/rare-days.json');
const books = new Map();
async function bookFor(typed, id) {
    const { bookOf, filesFor } = await game;
    const files = filesFor(typed, id);
    if (!books.has(files.join())) books.set(files.join(), bookOf(...files.map(start => start.startsWith('@') ? read('traits/' + start.slice(1)) : names(start))));
    return books.get(files.join());
}
const ask = async (id, typed) => (await game).judge(id, typed, await bookFor(typed, id));

test('it takes the right answers people type', async () => {
    const refused = [];
    for (const [id, list] of Object.entries(answers.right)) for (const typed of list) {
        const { is } = await ask(id, typed);
        if (is !== 'yes') refused.push(`${id}: ${typed} (${is})`);
    }
    assert.deepEqual(refused, []);
});

test('it refuses what is no answer', async () => {
    const taken = [];
    for (const [id, list] of Object.entries(answers.wrong)) for (const typed of list) {
        const { is, name } = await ask(id, typed);
        if (is === 'yes') taken.push(`${id}: ${typed} (${name})`);
    }
    assert.deepEqual(taken, []);
});

test('a word that is nothing stays nothing', async () => {
    const { ASKS } = await game;
    const taken = [];
    for (const typed of ['blorptonk', 'asdfghjkl', 'qwerty', 'zzzzzz', 'lkjhgf', 'skibidi', 'computer', 'homework', 'idk man', 'no clue', 'whatever', 'grimblewhomp', 'my teacher', 'spaghetti']) for (const id of Object.keys(ASKS)) {
        const { is, name } = await ask(id, typed);
        if (is === 'yes') taken.push(`${id}: ${typed} became ${name}`);
    }
    assert.deepEqual(taken, []);
});

test('a real animal never turns into another one', async () => {
    const { bookOf, keyOf } = await game;
    const turned = [];
    for (const start of starts.filter((name) => name.length === 1)) {
        const known = [...bookOf(names(start))].filter(([, found]) => found.some(({ animal }) => animal[1] > 8000));
        for (const [key, found] of known.filter(([, [{ text }]], index) => index % 4 === 0 && !/ fish$/.test(text))) for (const id of ['cat', 'shark', 'fish', 'colour', 'food']) {
            const { is, name, looks } = await ask(id, found[0].text);
            // the animal it is, or a longer name that starts like it: "tiger" for a shark is the tiger shark
            const own = [...found, ...((await bookFor(found[0].text)).get(key) || [])].some(({ animal }) => animal[1] === looks);
            if (is === 'yes' && !own && !keyOf(name).startsWith(key)) turned.push(`${id}: ${found[0].text} became ${name}`);
        }
    }
    assert.deepEqual(turned, []);
});

test('fewer look-ups are never fewer points, and every question has easy and rare examples', async () => {
    const { ASKS, pointsOf } = await game;
    let last = 0;
    for (const looks of [900000, 50000, 20000, 9000, 4000, 1500, 1000, 3]) { assert.ok(pointsOf(looks) >= last && pointsOf(looks) >= 10 && pointsOf(looks) <= 100); last = pointsOf(looks); }
    const ladders = read('ladders');
    for (const id of new Set(plan.days.flatMap((line) => line.split(' ')))) {
        assert.ok(ASKS[id], id);
        assert.ok(ladders[id].length >= 3, `${id} has only ${ladders[id].length} examples`);
        for (const [name, looks] of ladders[id]) {
            const got = await ask(id, name);
            assert.equal(got.is, 'yes', `${id}: its own example ${name}`);
            assert.ok(looks > 0, `${id}: ${name}`);
            assert.doesNotMatch(name, /\b(pigs?|boars?|hogs?|warthogs?|swine|gods?|christ|human)\b/i);
        }
    }
});

test('a plain word never gets more than the best-known animal it stands for: "robin" counts like the European robin', async () => {
    const { keyOf } = await game;
    const known = new Map(); // the best-known animal under each name
    for (const start of starts) for (const [name, looks, , groups, latin] of names(start).animals) if (!latin && looks > (known.get(keyOf(name))?.looks || 0)) known.set(keyOf(name), { name, looks, groups });
    // They only sound like it: a horseshoe crab is no crab.
    const others = /^(horseshoe crab|mantis shrimp|steller's sea cow|pit bull|electric eel|sea cow)$/i;
    // A whole breed name can also end a different breed's name. Neither is a
    // generic animal like "cow". Keep both measured pages and the two older
    // duck records at their own counts, even when the longer name is better known.
    const { breeds } = await import('../scripts/rare-names/breeds.mjs');
    const measured = new Map(breeds.map(({ name, views }) => [name, views]));
    const publishedDucks = new Map([['Pekin duck', 199], ['Crested duck', 618]]);
    const more = [];
    for (const { name, looks, groups } of known.values()) {
        const words = name.split(' ');
        if (words.length < 2 || others.test(name)) continue;
        for (let from = 1; from < words.length; from += 1) {
            const plain = known.get(keyOf(words.slice(from).join(' ')));
            if (!plain || plain.groups !== groups || !groups || plain.looks >= looks) continue;
            if (measured.has(name) && (measured.has(plain.name) || publishedDucks.has(plain.name))) {
                assert.equal(looks, measured.get(name), name);
                assert.equal(plain.looks, publishedDucks.get(plain.name) ?? measured.get(plain.name), plain.name);
            } else more.push(`${plain.name} ${plain.looks}, but ${name} ${looks}`);
        }
    }
    assert.deepEqual(more, []);
    // What everybody types first
    for (const word of 'cow bull calf puppy kitten foal gosling robin boa bass pike toad possum cobra python viper hawk crane stork crab octopus squid eagle falcon badger bison lizard mouse hen'.split(' ')) {
        const got = await ask(word[0], word);
        assert.ok(got.is === 'yes' && got.points < 50, `${word}: ${got.points}`);
    }
});

test('every photo is there in both sizes and names who took it', () => {
    const credits = read('credits');
    const used = new Set(starts.flatMap((start) => read(`names/${start}`).animals.map((animal) => animal[2]).filter(Boolean)));
    for (const photo of used) assert.ok(credits[photo]?.[0] && /^(CC0|CC BY|Public domain|No restrictions|Attribution|PDM)/i.test(credits[photo][1]), `${photo}: ${credits[photo]}`);
    for (const folder of ['images/rare', 'images/rare/s']) {
        const files = fs.readdirSync(path.join(root, folder)).filter((file) => file.endsWith('.webp')).map((file) => file.replace('.webp', ''));
        assert.deepEqual([...used].filter((photo) => !files.includes(photo)), []);
        assert.deepEqual(files.filter((photo) => !used.has(photo)), [], 'photos nobody uses');
    }
});

test('each file with names stays small enough for a phone', () => {
    for (const start of starts) {
        const size = zlib.gzipSync(fs.readFileSync(path.join(root, 'data', 'rare', 'names', `${start}.json`))).length;
        assert.ok(size < 80 * 1024, `${start}: ${Math.round(size / 1024)} KB`);
    }
});

test('every day has seven different questions, and none comes back within three days', async () => {
    const { ASKS, SIZE } = await game;
    const { numberOf, questionsOn } = await days;
    assert.equal(plan.first, 4, 'a day that has been out never moves');
    assert.ok(plan.days.length >= 400);
    for (let day = plan.first; day < plan.first + plan.days.length; day += 1) {
        const today = questionsOn(day, plan);
        assert.equal(new Set(today).size, SIZE, `day ${day}`);
        for (const id of today) {
            assert.ok(ASKS[id], `day ${day}: ${id}`);
            for (const back of [1, 2, 3]) assert.ok(!(questionsOn(day - back, plan) || []).includes(id), `day ${day}: ${id} again after ${back}`);
        }
    }
    assert.equal(questionsOn(plan.first - 1, plan), null);
    assert.equal(numberOf(plan.first, plan), 1);
    // The first two days are out: what friends compare never changes.
    assert.deepEqual(plan.days.slice(0, 2), ['cat job shark k food dog five', 'snake beast whale fish colour bear m']);
});

test('a round without a limit is the same for everybody who has its code, and never gives today away', async () => {
    const { newRound, questionsOn, roundOf } = await days;
    const { SIZE } = await game;
    const { CODE, newCode } = await import('../astro/src/lib/again.mjs');
    const rounds = new Set();
    for (let turn = 0; turn < 200; turn += 1) {
        const code = newCode();
        assert.match(code, new RegExp(`^${CODE}$`));
        const round = roundOf(code, plan);
        assert.equal(new Set(round).size, SIZE);
        assert.deepEqual(roundOf(code, plan), round);
        rounds.add(round.join());
        const own = questionsOn(plan.first + turn, plan);
        assert.ok(!roundOf(newRound(plan.first + turn, plan), plan).some((id) => own.includes(id)));
    }
    assert.ok(rounds.size > 150, `${rounds.size} of 200 differ`);
    // A link somebody sent stays the round it was, also when the plan gets longer.
    const longer = { ...plan, days: [...plan.days, ...plan.days.slice(0, 50)] };
    for (const each of [plan, longer]) assert.deepEqual(roundOf('k7m2x', each), ['bear', 'place', 'turtle', 'fish', 'body', 'reptile', 'r']);
});

test('a finished day pays once, more for a good score and for days in a row', async () => {
    const { FINISH, addDays, newSave, payFor } = await days;
    assert.deepEqual(payFor(0, 1), { coins: FINISH.coins, xp: FINISH.xp, lines: [{ key: 'finish', ...FINISH }] });
    assert.equal(payFor(431, 1).coins, FINISH.coins + 431);
    assert.equal(payFor(431, 1).xp, FINISH.xp + 43);
    assert.ok(payFor(431, 5).coins > payFor(431, 1).coins);
    assert.equal(payFor(431, 500).coins, payFor(431, 11).coins, 'the extra for days in a row stops growing');
    const save = newSave();
    const first = addDays(save, [{ day: 5, points: 200, kinds: 'cuurrel', best: ['Okapi', 60] }, { day: 4, points: 300, kinds: 'cuurrel', best: ['Aye-aye', 80] }]);
    assert.deepEqual(first.map(({ day, streak }) => [day, streak]), [[4, 1], [5, 2]]);
    assert.deepEqual(addDays(save, [{ day: 5, points: 700, kinds: 'lllllll', best: ['Olm', 100] }]), [], 'the same day never pays twice');
    assert.deepEqual([save.played, save.total, save.top, save.rarest], [2, 500, 300, ['Aye-aye', 80]]);
});

test('the server judges every answer again and never reads the points', () => {
    const { checkRares, replay } = require('../lib/rare');
    const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
    const typed = ['tabby', 'kingfisher', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'];
    const mine = replay({ day: plan.first, typed, points: 700 });
    assert.deepEqual(mine.picks.map((pick) => pick[0]), ['Tabby cat', 'Kingfisher', 'Goblin shark', 'Kookaburra', 'Honey badger', 'West Highland White Terrier', 'Tiger']);
    assert.equal(mine.points, mine.picks.reduce((sum, [, points]) => sum + points, 0));
    assert.equal(mine.kinds.length, 7);
    // Three that ran out of time or aren't one, and an animal said twice: nothing for those, the rest counts.
    const less = replay({ day: plan.first, typed: [null, 'salmon', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'] });
    assert.deepEqual(less.typed, [null, null, 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger']);
    assert.equal(less.kinds.slice(0, 2), '--');
    for (const wrong of [{}, { day: plan.first }, { day: plan.first - 1, typed }, { day: 4.5, typed }, { day: plan.first, typed: typed.slice(1) }, { day: plan.first, typed: Array(7).fill('tiger') }, { day: plan.first, typed: [...typed.slice(0, 6), 'x'.repeat(49)] }, { day: plan.first, typed: [...typed.slice(0, 6), 7] }]) assert.equal(replay(wrong), null, JSON.stringify(wrong));
    const now = dayStart(plan.first) + 3600000;
    assert.deepEqual(checkRares([null, { day: plan.first, typed }, { day: plan.first, typed: less.typed }, { day: plan.first + 1, typed }], now).map(({ day, points }) => [day, points]), [[plan.first, mine.points]], 'one a day, and nothing from tomorrow');
    assert.deepEqual(checkRares([{ day: plan.first, typed }], now + 7 * 86400000), [], 'a week old: too late');
});

test('a game that has only some animals still knows a real one', async () => {
    const { realName } = await game;
    const say = async (typed) => realName(typed, await bookFor(typed));
    assert.deepEqual([await say('toad'), await say('Cane Toad'), await say('axolotl')], ['Toad', 'Cane toad', 'Axolotl']);
    assert.equal(await say('toaster'), '');
});

test('the old address of the try-out leads to the game', () => {
    const { redirects } = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
    assert.equal(redirects.find(({ source }) => source === '/try/rare-spawn')?.destination, '/rare-spawn');
});
