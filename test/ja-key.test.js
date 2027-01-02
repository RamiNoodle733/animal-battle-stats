'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { previousDrive, countOnce } = require('../astro/src/lib/ja-key.mjs');
const { answerRows } = require('../astro/src/lib/ja-answers.mjs');
const { makeTongue } = require('../astro/src/lib/rare-abroad.mjs');
const game = require('../data/rare/abroad/ja/game.json');
const best = require('../data/rare/abroad/ja/best.json');
const today = game.plan.first + 10;
const full = { typed: Array(7).fill(null), picks: Array(7).fill(null) };
const prior = days => previousDrive(today, game.plan.first, day => days[day]);

test('first visit, today, future, unfinished, malformed, pre-launch and too old give no link', () => {
    assert.equal(prior({}), undefined);
    assert.equal(prior({ [today]: full, [today + 1]: full, [today - 8]: full }), undefined);
    assert.equal(prior({ [today - 1]: { typed: '1234567', picks: full.picks }, [today - 2]: { typed: full.typed, picks: [] } }), undefined);
    assert.equal(previousDrive(game.plan.first, game.plan.first, () => full), undefined);
});

test('the latest finished day wins, including day seven, regardless of a forged day inside the save', () => {
    const days = { [today - 7]: { ...full, day: today }, [today - 1]: { typed: [null], picks: [null] } };
    assert.equal(prior(days).day, today - 7);
    assert.equal(prior(days).title, 'Last time’s answers');
    days[today - 1] = full;
    assert.equal(prior(days).day, today - 1);
    assert.equal(prior(days).title, 'Yesterday’s answers');
});

test('the inline link matches the seven-day cutoff before the game loads', () => {
    const { FIRST_DAY, dayStart } = require('../lib/game-day.mjs');
    const source = require('node:fs').readFileSync('astro/src/components/RareSpawn.astro', 'utf8');
    const inline = source.slice(source.indexOf('if (key) {'), source.indexOf("body.setProperty('--road-height'"));
    const lines = require('../data/rare/abroad/road/ja.json');
    const now = dayStart(today) + 12 * 3600000;
    const dates = { 'abs:day': String(today), ['abs-rare-ja-' + today]: JSON.stringify(full) };
    const draw = () => {
        const link = { hidden: true, dataset: { yesterday: lines['Yesterday’s answers'], older: lines['Last time’s answers'] } };
        require('node:vm').runInNewContext(inline, {
            Date: class extends Date { static now() { return now; } getTimezoneOffset() { return 0; } },
            box: { querySelector: () => link }, key: { first: game.plan.first, epoch: FIRST_DAY },
            localStorage: { getItem: key => dates[key] ?? null }
        });
        return link.hidden ? null : link.textContent;
    };
    dates['abs-rare-ja-' + (today - 8)] = JSON.stringify(full);
    assert.equal(draw(), null);
    dates['abs-rare-ja-' + (today - 1)] = '{';
    dates['abs-rare-ja-' + (today - 7)] = JSON.stringify(full);
    assert.equal(draw(), lines['Last time’s answers']);
    dates['abs-rare-ja-' + (today - 1)] = JSON.stringify(full);
    assert.equal(draw(), lines['Yesterday’s answers']);
});

test('rows keep the typed spelling and the awarded distance, or zero for no answer', () => {
    const rules = makeTongue('ja', game, game.count);
    const ids = game.plan.days[0].split(' ');
    const typed = best[ids[0]][0][0];
    const rows = answerRows(ids, { typed: [typed, null], picks: [{ name: 'other', points: 79 }, null] }, rules, best);
    assert.deepEqual(rows.map(r => r.question), ids.map(id => rules.askOf(id)[0]));
    assert.deepEqual([rows[0].name, rows[0].points, rows[0].kind], [typed, 79, 'epic']);
    assert.deepEqual([rows[1].name, rows[1].points], ['', 0]);
});

test('opening and starting count independently once per device per game day', t => {
    const saved = new Map(), sent = [];
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, String(value))
    } });
    t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
    for (const day of [today, today, today + 1]) for (const word of ['ja_key', 'ja_back']) countOnce(word, day, name => sent.push(name));
    assert.deepEqual(sent, ['ja_key', 'ja_back', 'ja_key', 'ja_back']);
});
