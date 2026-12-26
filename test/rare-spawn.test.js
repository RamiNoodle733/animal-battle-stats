// The try-out /try/rare-spawn: its answers, points and photos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (id) => JSON.parse(fs.readFileSync(path.join(root, 'data', 'rare', `${id}.json`), 'utf8'));
const game = import('../astro/src/lib/rare.mjs');

test('every question has answers from easy to rare, each with fair points', async () => {
    const { ASKS, SETS, SIZE } = await game;
    assert.deepEqual(SETS.map((set) => set.length), SETS.map(() => SIZE));
    for (const id of [...new Set(SETS.flat())]) {
        assert.ok(ASKS[id], id);
        const { rows, ladder } = read(id);
        assert.ok(rows.length >= 30, `${id} knows only ${rows.length} animals`);
        assert.ok(ladder.every((index) => rows[index][3] && rows[index][5]), `${id} shows an example without a photo`);
        rows.forEach(([name, looks, points], index) => {
            assert.ok(points >= 10 && points <= 100 && looks > 0, `${id}: ${name}`);
            // more look-ups never bring more points
            if (index) assert.ok(looks <= rows[index - 1][1] && points >= rows[index - 1][2], `${id}: ${name}`);
            assert.doesNotMatch(name, /\b(pigs?|boars?|hogs?|warthogs?|swine|gods?|christ|human)\b/i);
        });
    }
});

test('every photo is there and names who took it', async () => {
    const { ASKS } = await game;
    const used = new Set();
    for (const id of Object.keys(ASKS).filter((id) => fs.existsSync(path.join(root, 'data', 'rare', `${id}.json`)))) {
        const { rows, credits } = read(id);
        for (const [name, , , photo] of rows) if (photo) {
            used.add(photo);
            assert.ok(credits[photo]?.[0] && /^(CC0|CC BY|Public domain|No restrictions|Attribution|PDM)/i.test(credits[photo][1]), `${name}: ${credits[photo]}`);
        }
    }
    const files = new Set(fs.readdirSync(path.join(root, 'images', 'rare')).map((file) => file.replace('.avif', '')));
    assert.deepEqual([...used].filter((photo) => !files.has(photo)), []);
});

test('it understands how people really type', async () => {
    const { bookOf, findIn } = await game;
    const found = (id, text) => { const book = bookOf(read(id)); return book.rows[findIn(book, text)]?.[0]; };
    for (const [id, text, name] of [['cat', 'manul', 'Pallas\'s cat'], ['cat', 'Palas cat', 'Pallas\'s cat'], ['cat', 'puma', 'Cougar'], ['shark', 'great white', 'Great white shark'], ['shark', 'hammer head', 'Hammerhead shark'], ['dog', 'husky', 'Siberian Husky'], ['job', 'hermit crabs', 'Hermit crab'], ['bear', 'grizzly', 'Grizzly bear']]) assert.equal(found(id, text), name, text);
    assert.equal(found('cat', 'dog'), undefined);
    assert.equal(found('shark', 'whale'), undefined);
});

test('the try-out stays off search engines', () => {
    const page = fs.readFileSync(path.join(root, 'astro', 'src', 'pages', 'try', 'rare-spawn.astro'), 'utf8');
    assert.match(page, /<Base [^>]*\bnoindex\b/);
});
