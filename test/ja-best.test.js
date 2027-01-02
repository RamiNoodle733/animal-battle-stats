'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { LATIN, makeTongue } = require('../astro/src/lib/rare-abroad.mjs');
const { answerRows } = require('../astro/src/lib/ja-answers.mjs');
const { milesOf, stepOf } = require('../astro/src/lib/rare-scale.mjs');
const game = require('../data/rare/abroad/ja/game.json');
const best = require('../data/rare/abroad/ja/best.json');
const credits = require('../data/rare/credits.json');

test('every planned question has three different credited, playable answers paying the displayed distance', () => {
    const rules = makeTongue('ja', game, game.count);
    const ids = [...new Set(game.plan.days.join(' ').split(' '))];
    assert.deepEqual(new Set(Object.keys(best)), new Set(ids));
    const denied = new Set(['pig', 'human', 'nothing'].flatMap(key => game.words[key]).map(rules.clean));
    const files = new Map();
    function load(key) {
        const path = 'data/rare/abroad/ja/names/' + key + '.json';
        if (!files.has(key)) files.set(key, fs.existsSync(path) ? JSON.parse(fs.readFileSync(path, 'utf8')) : { animals: [], names: [] });
        return files.get(key);
    }
    const rows = answerRows(ids, { typed: [], picks: [] }, rules, best);
    for (const [i, id] of ids.entries()) {
        const { question, animals } = rows[i];
        assert.equal(question, rules.askOf(id)[0]);
        assert.equal(animals.length, 3, id);
        assert.equal(new Set(animals.map(a => rules.keyOf(a.name))).size, 3, id);
        assert.equal(new Set(animals.map(a => a.photo)).size, 3, id);
        assert.equal(new Set(animals.map(a => credits[a.photo][2])).size, 3, id);
        for (const [j, { name, photo, km, kind }] of animals.entries()) {
            assert.match(name, /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー・]{1,12}$/u);
            assert.doesNotMatch(name, /[科属目類]$/);
            assert.doesNotMatch(name.split('・').slice(1).join(''), LATIN);
            assert.ok(!denied.has(rules.clean(name)) && !rules.isPig(name) && !rules.isQuiet(name), name);
            assert.ok(fs.statSync('images/rare/s/' + photo + '.webp').size && credits[photo], name);
            const got = rules.judge(id, name, rules.bookOf(...rules.filesFor(name, id).map(load)), true);
            assert.equal(got.is, 'yes', id + ' ' + name);
            assert.deepEqual([got.name, got.looks, got.photo], best[id][j]);
            assert.equal(km, milesOf(got.looks));
            assert.equal(kind, stepOf(km).id);
            assert.equal(km, 100, id);
            if (j) assert.ok(best[id][j - 1][1] >= got.looks, id);
        }
    }
});
