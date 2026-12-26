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
const game = import('../astro/src/lib/rare.mjs');
const books = new Map();
async function bookFor(typed) {
    const { bookOf, filesFor } = await game;
    const files = filesFor(typed);
    if (!books.has(files.join())) books.set(files.join(), bookOf(...files.map(names)));
    return books.get(files.join());
}
const ask = async (id, typed) => (await game).judge(id, typed, await bookFor(typed));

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
    const { ASKS, SETS, SIZE, pointsOf } = await game;
    assert.deepEqual(SETS.map((set) => set.length), SETS.map(() => SIZE));
    let last = 0;
    for (const looks of [900000, 50000, 20000, 9000, 4000, 1500, 1000, 3]) { assert.ok(pointsOf(looks) >= last && pointsOf(looks) >= 10 && pointsOf(looks) <= 100); last = pointsOf(looks); }
    const ladders = read('ladders');
    for (const id of new Set(SETS.flat())) {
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

test('the try-out stays off search engines', () => {
    const page = fs.readFileSync(path.join(root, 'astro', 'src', 'pages', 'try', 'rare-spawn.astro'), 'utf8');
    assert.match(page, /<Base [^>]*\bnoindex\b/);
});
