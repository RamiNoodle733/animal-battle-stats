'use strict';

// Research dates (lib/research-dates.js): the "Researched" day on an animal page and
// its sitemap date come from git history, and a clone without history must not
// stamp every animal with the day of the build.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { parseCommitDates, researchCommitDates } = require('../lib/research-dates');
const profiles = require('../data/animal-profiles.json').animals;

const LOG = [
    '@@2026-11-23T10:15:00-06:00',
    '',
    'animal-research-for-update/animals/orca.md',
    'animal-research-for-update/animals/gray-whale.md',
    '@@2026-09-27T21:40:11-05:00',
    '',
    'animal-research-for-update/animals/orca.md',
    'animal-research-for-update/animals/hippopotamus.md',
    ''
].join('\n');

// A stand-in for git: answers the two calls the reader makes and records them.
function fakeGit(shallow, log = LOG) {
    const calls = [];
    const run = (args) => {
        calls.push(args[0]);
        if (args[0] === 'rev-parse') return `${shallow}\n`;
        if (args[0] === 'log') return log;
        throw new Error(`unexpected git ${args[0]}`);
    };
    return { run, calls };
}

test('the newest commit that names a report gives its date', () => {
    const dates = parseCommitDates(LOG);
    assert.deepEqual([...dates], [['orca', '2026-11-23'], ['gray-whale', '2026-11-23'], ['hippopotamus', '2026-09-27']]);
    assert.equal(parseCommitDates('').size, 0);
});

test('a full clone reads the dates from history', () => {
    const { run, calls } = fakeGit('false');
    const dates = researchCommitDates('.', run);
    assert.equal(dates.get('hippopotamus'), '2026-09-27');
    assert.equal(dates.get('orca'), '2026-11-23');
    assert.deepEqual(calls, ['rev-parse', 'log']);
});

test('a shallow clone gives no dates, so a deploy cannot stamp every animal with its own day', () => {
    // In a one-commit clone git lists every report under that commit.
    const everything = ['@@2026-12-10T06:47:00+00:00', '', ...['orca', 'hippopotamus', 'gray-whale'].map((slug) => `animal-research-for-update/animals/${slug}.md`)].join('\n');
    const { run, calls } = fakeGit('true', everything);
    assert.equal(researchCommitDates('.', run).size, 0);
    assert.deepEqual(calls, ['rev-parse'], 'the history is not even read');
});

test('no git, or an answer that is not a plain "false", gives no dates', () => {
    assert.equal(researchCommitDates('.', () => { throw new Error('git: command not found'); }).size, 0);
    assert.equal(researchCommitDates('.', fakeGit('').run).size, 0);
});

test('the stored research dates are real days, not one build day', () => {
    const today = new Date().toISOString().slice(0, 10);
    const dates = Object.values(profiles).map((profile) => profile.researchedAt).filter(Boolean);
    assert.ok(dates.length >= 300, `${dates.length} animals have a research date`);
    for (const date of dates) {
        assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(date <= today, `${date} is not in the future`);
    }
    // The catalogue was researched over many days. One shared day means a build stamped it.
    const days = new Set(dates);
    assert.ok(days.size >= 4, `research dates fall on ${days.size} different days`);
    const busiest = Math.max(...[...days].map((day) => dates.filter((date) => date === day).length));
    assert.ok(busiest < dates.length * 0.9, 'no single day holds nearly every animal');
});

test('the deploy job clones the full history and the import uses the guarded reader', () => {
    const root = path.join(__dirname, '..');
    const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'abs-render-deploy.yml'), 'utf8');
    assert.match(workflow, /uses: actions\/checkout@v\d+\s+with:[^]*?fetch-depth: 0/);
    const importer = fs.readFileSync(path.join(root, 'scripts', 'research', 'import-research.js'), 'utf8');
    assert.match(importer, /require\('\.\.\/\.\.\/lib\/research-dates'\)/);
    assert.doesNotMatch(importer, /'--name-only'/, 'the import does not read git history on its own');
});
