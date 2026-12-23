'use strict';

// The class kit teachers print (/teachers). It must never say something the battle
// engine does not, and its PDFs must be the ones drawn from the current results.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { kit, fights, problems, fingerprint } = require('../lib/class-kit');
const drawn = require('../data/class-kit-files.json');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'teachers.html'));
const REDRAW = 'run: node scripts/teachers/build-class-kit.mjs';

test('every winner and win chance the kit prints is the battle engine\'s', () => {
    assert.deepEqual(problems(), [], `fix data/class-kit.json, then ${REDRAW}`);
});

test('the check above catches a wrong winner, a wrong chance and a wrong weight claim', () => {
    const change = (index, edit) => fights().map((fight, at) => (at === index ? { ...fight, printed: { ...fight.printed, ...edit } } : fight));
    assert.match(problems(change(0, { winner: 'cheetah' })).join(), /fight 1: the kit prints cheetah, the engine says leopard/);
    assert.match(problems(change(6, { chance: 69 })).join(), /fight 7: the kit prints 69%/);
    assert.match(problems(change(1, { smallerWins: false })).join(), /fight 2: smallerWins/);
    assert.match(problems(change(3, { timesHeavier: 6 })).join(), /fight 4: the winner is not 6 times/);
});

test('the PDFs, the zip and the pictures were drawn from these results', () => {
    assert.equal(drawn.drawnFrom, fingerprint(), `the results or the words changed since the PDFs were drawn; ${REDRAW}`);
    for (const [file, hash] of Object.entries(drawn.files)) {
        assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex'), hash, `${file}: ${REDRAW}`);
    }
});

test('nothing a teacher prints has a picture of an animal on it; the photos are on the slides', () => {
    // Chromium writes every picture in a PDF as an image object with a readable header.
    const pictures = (file) => (fs.readFileSync(path.join(root, 'astro', 'public', 'teachers', file), 'latin1').match(/\/Subtype\s*\/Image/g) || []).length;
    assert.equal(pictures('class-kit.pdf'), 0, 'class-kit.pdf is words only');
    assert.ok(pictures('slides.pdf') >= 14, 'slides.pdf shows every animal, so the check above can see pictures');
});

test('the kit is seven fights, two won by the smaller animal and one with a group', () => {
    const list = fights();
    assert.equal(list.length, 7);
    assert.equal(list.filter((fight) => fight.printed.smallerWins).length, 2);
    assert.equal(list.filter((fight) => fight.group).length, 1);
    assert.equal(new Set(list.flatMap((fight) => [fight.left.slug, fight.right.slug])).size, 14, 'no animal twice');
    assert.doesNotMatch(JSON.stringify(kit.fights) + JSON.stringify(kit.animals), /\b(human|man|men|people|blood\w*|kill\w*|dead|death|die[sd]?)\b/i);
});

test('/teachers has one download, no way into comments or chat, and leaves the search experiment alone', { skip: !built && 'dist/ not built' }, () => {
    const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');
    const page = read('teachers.html');
    const main = page.slice(page.indexOf('<main'), page.indexOf('</main>'));
    assert.equal([...main.matchAll(/class="btn/g)].length, 1, 'one button');
    assert.doesNotMatch(main, /<form|<input/);
    for (const [, href] of main.matchAll(/href="(\/[^"#?]*)/g)) {
        assert.doesNotMatch(href, /^\/(stats|compare|community|vote|login|signup|profile|extreme-diff)(\/|$)/);
        assert.ok(fs.existsSync(path.join(dist, href)) || fs.existsSync(path.join(dist, `${href}.html`)), href);
    }
    for (const fight of fights()) assert.ok(main.includes(`${fight.chance}% win chance`), `fight ${fight.number}`);
    // The link is in the menu's footer, except on the pages the search experiment compares (see Base.astro).
    for (const file of ['index.html', 'about.html', 'teachers.html']) assert.match(read(file), /href="\/teachers"/, file);
    for (const file of ['stats/african-lion.html', 'compare/siberian-tiger-vs-african-lion.html', 'tier-list.html', 'rankings/strongest.html']) assert.doesNotMatch(read(file), /href="\/teachers"/, file);
});
