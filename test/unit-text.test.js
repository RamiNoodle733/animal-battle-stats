'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../astro/src', file), 'utf8');
const { unitPair, unitText, usText } = require('../astro/src/lib/unit-text.mjs');
const { fmtWeight, fmtLength, fmtSpeed, fmtBite, fmtYears } = require('../astro/src/lib/measurements.mjs');
const plain = html => html.replace(/<[^>]+>/g, '');

test('both measurements occur once in metric-first text, even on a long card', () => {
    for (const [pair, text] of [
        [fmtWeight(0.001), '1 g 0.04 oz'], [fmtWeight(550), '550 kg 1,213 lb'], [fmtWeight(6000), '6 t 6.6 US tons'],
        [fmtWeight(6000, true), '6 t 13,228 lb'], [fmtBite(444.822), '445 N 100 lb'],
        [fmtLength(300), '3 m 9.8 ft'], [fmtSpeed(15.56), '56 km/h 35 mph'],
        [fmtYears(20), '20 years']
    ]) assert.equal(plain(unitPair(pair)), text);
    assert.equal(plain(unitPair({ metric: '27 cm', imperial: '10.6 in' }, 'prose', 'tall')), '27 cm tall (10.6 in)');
    assert.equal(plain(unitPair({ metric: '1.75 m', imperial: '5 ft 9 in' }, 'slash')), '1.75 m / 5 ft 9 in');
    assert.equal(unitPair(fmtWeight(0.000002, true)), '2 mg');
});

test('prose keeps authored pairs and converts only measurements, including ranges and quiz answers', () => {
    for (const text of ['550 kg (1,213 lb)', '320 km/h (200 mph)', '3 m (9 ft 10 in)', '6 t (6.6 US tons)', '2\u00a0g (0.1\u00a0oz)']) {
        assert.equal(plain(unitText(text)), text);
        assert.equal(usText(text), text.split('(')[1].slice(0, -1));
    }
    assert.equal(usText('44.7 km/h and 5 km/h'), '27.8 mph and 3.1 mph');
    assert.equal(usText('0.75 to 1.5 kg'), '1.7 to 3.3 lb');
    assert.equal(usText('1,200 kg, 50 kg, 3 m, 10 cm'), '2,646 lb, 110 lb, 9.84 ft, 3.9 in');
    assert.equal(plain(unitText('17 mph (27.5 km/h)')), '27.5 km/h (17 mph)');
    assert.equal(plain(unitText('1,050 N (235 lbf)')), '1,050 N (235 lb)');
    assert.equal(plain(unitText('20 km/h (about 12.5mph)')), '20 km/h (about 12.5mph)');
    assert.equal(usText('Bite: 16,414 N'), 'Bite: 3,690 lb');
    assert.equal(usText('6 cats, 7 km², 5 m³, 3 kg/day'), '6 cats, 7 km², 5 m³, 3 kg/day');
    assert.match(unitText('44.7 km/h'), /units-single.*27\.8 mph/);
    assert.doesNotMatch(unitText('<b>3 kg</b> & 1 g'), /<b>| & /);
    assert.doesNotMatch(unitPair({ metric: '<script>', imperial: '<img>' }), /<script>|<img>/);
});

test('the quiz keeps distinct choices for every scored position', () => {
    const { dials } = require('../astro/src/scripts/clip-quiz/questions.json');
    for (const key of ['camel', 'gators', 'python']) {
        const labels = dials[key].map(value => usText(key === 'camel' ? value / 100 + ' m' : value + ' kg'));
        assert.equal(new Set(labels).size, dials[key].length, key);
    }
});

test('round creation and play use the nickname and empty-score wording', () => {
    for (const file of ['pages/make-a-round.astro', 'pages/round.astro']) {
        assert.match(read(file), /Nickname <input name="name"/);
        assert.doesNotMatch(read(file), /Your name|just a name/);
    }
    assert.match(read('scripts/own-round.js'), /Pick another nickname\./);
    assert.match(read('scripts/own-round.js'), /Somebody here has that nickname\./);
    for (const file of ['scripts/make-a-round.js', 'scripts/play-round.js']) {
        assert.match(read(file), /Nobody has played it yet/);
    }
    assert.match(read('components/RankingAnswer.astro'), /\{pounds\} lb<\/td>/);
    assert.doesNotMatch(read('components/RankingAnswer.astro'), /\blb[fs]\b/);
});
