'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../astro/src', file), 'utf8');
const { unitPair, weightPair } = require('../astro/src/lib/unit-text.mjs');
const { fmtWeight, fmtLength, fmtSpeed, fmtBite, fmtYears } = require('../astro/src/lib/measurements.mjs');
const plain = html => html.replace(/<[^>]+>/g, '');

test('both measurements occur once in metric-first text, even for long values', () => {
    for (const [pair, text] of [
        [fmtWeight(550), '550 kg 1,213 lb'], [fmtWeight(6000), '6 t 6.6 US tons'],
        [fmtWeight(6000, true), '6 t 13,228 lb'], [fmtBite(444.822), '445 N 100 lb'],
        [fmtLength(300), '3 m 9.8 ft'], [fmtSpeed(15.56), '56 km/h 35 mph'],
        [fmtYears(20), '20 years']
    ]) assert.equal(plain(unitPair(pair)), text);
    assert.equal(plain(unitPair({ metric: '27 cm', imperial: '10.6 in' }, 'paren', 'tall')), '27 cm tall (10.6 in)');
    assert.equal(plain(unitPair({ metric: '1.75 m', imperial: '5 ft 9 in' }, 'slash')), '1.75 m / 5 ft 9 in');
    assert.equal(unitPair(fmtWeight(0.000002, true)), '2 mg');
});

test('single-value cells can show tiny weights and slow speeds without changing page descriptions', () => {
    assert.equal(fmtWeight(0.001, false, true).imperial, '0.04 oz');
    assert.deepEqual(fmtSpeed(0.1), { metric: '0.4 km/h', imperial: '0.2 mph' });
    assert.deepEqual(fmtSpeed(0.072), { metric: '0.3 km/h', imperial: '0.2 mph' });
    assert.deepEqual(fmtSpeed(2), { metric: '7.2 km/h', imperial: '4.5 mph' });
    assert.equal(fmtWeight(0.001, false, true).metric, fmtWeight(0.001).metric);
    assert.equal(fmtSpeed(0), null);
});

test('paired values preserve their original text order and leave descriptions out', () => {
    const metric = '550 kg', imperial = '1,213 lb';
    assert.equal(plain(weightPair([metric, imperial, 'the 100 m record'])), '550 kg (1,213 lb)');
    assert.equal(plain(unitPair({ metric, imperial }, 'us-first')), '1,213 lb (550 kg)');
    assert.equal(weightPair([]), '');
    assert.doesNotMatch(unitPair({ metric: '<script>', imperial: '<img>' }), /<script>|<img>/);
});

test('only speed comparisons with an explicit reference speed get a US line', async () => {
    const hooks = require('node:module').registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        const { vitals } = await import('../astro/src/lib/body.js');
        const speed = speed_mps => vitals({ speed_mps })[0];
        assert.equal(speed(14).line, 'Faster than Usain Bolt (44.7 km/h)');
        assert.equal(speed(14).lineUS, 'Faster than Usain Bolt (27.8 mph)');
        assert.equal(speed(1).line, 'Slower than a walk (5 km/h)');
        assert.equal(speed(1).lineUS, 'Slower than a walk (3.1 mph)');
        assert.equal(speed(8).lineUS, undefined);
    } finally {
        hooks.deregister();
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
