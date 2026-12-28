'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const units = import('../astro/src/lib/matchup-units.mjs');
const roster = require('../animal_stats.json');

test('saved units take priority, then an explicit region, then the time zone', async () => {
    const { preferredUnits, unitsScript } = await units;
    const inline = new vm.Script(unitsScript());
    const base = fs.readFileSync(path.join(__dirname, '../astro/src/layouts/Base.astro'), 'utf8');
    const mark = base.indexOf('<script is:inline set:html={unitsScript()} />');
    assert.ok(mark > base.indexOf('findLast') && mark < base.indexOf('</head>'), 'in the head, after what older phones lack');
    const check = (saved, lang, zone, result, blocked = false) => {
        const marks = new Set();
        inline.runInNewContext({
            document: { documentElement: { classList: marks } },
            navigator: { language: lang },
            get localStorage() {
                if (blocked) throw Error('blocked');
                return { getItem(key) { assert.equal(key, 'abs.matchup.units'); return saved; } };
            },
            Intl: { Locale: Intl.Locale, DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) }
        });
        assert.equal(preferredUnits(blocked ? undefined : saved, lang, zone), result);
        assert.equal(marks.has('us-units'), result === 'imperial', [saved, lang, zone].join(' '));
    };
    check('metric', 'en-US', 'UTC', 'imperial', true);
    check('imperial', 'de-DE', 'America/Chicago', 'metric', true);
    check('invalid', 'en-GB', 'America/Denver', 'metric');
    check(null, 'en-US', 'Europe/London', 'imperial');
    check(null, 'bad_tag', 'US/Pacific', 'imperial');
    check(null, 'de', 'America/Kentucky/Louisville', 'imperial');
    check(null, 'en', 'Chicago', 'metric');
    check(null, 'en', 'America/Indiana/Knoxville', 'metric');
    check(null, 'en', 'America/North_Dakota/Center', 'imperial');
    check('metric', 'en-US', 'America/Chicago', 'metric');
    check('imperial', 'fr-FR', 'Europe/Paris', 'imperial');
    check(null, 'es-US', 'Europe/Madrid', 'imperial');
    check('other', 'en-Latn-US-u-hc-h12', 'UTC', 'imperial');
    check(null, 'en-CA', 'America/Chicago', 'metric');
    check(null, 'es-419', 'America/Phoenix', 'metric');
    for (const zone of ['America/Indiana/Knox', 'America/Anchorage', 'Pacific/Honolulu', 'America/New_York']) {
        check(null, 'en', zone, 'imperial');
    }
    check(null, 'en', 'America/Toronto', 'metric');
    check(null, 'en', 'America/Mexico_City', 'metric');
    check(null, 'en', 'UTC', 'metric');
});

const compact = a => ({ w: a.weight_kg, v: a.speed_mps, bf: a.bite_force_n, len: a.length_cm, ht: a.height_cm });

test('the server and picker agree for every animal, including tiny animals and missing measurements', async () => {
    const { matchupFacts } = await units;
    const sample = { w: 100, v: 10, bf: 444.822, ht: 152.4 };
    const values = rows => rows.map(row => row.ta);
    assert.deepEqual(values(matchupFacts(sample, {})), ['100 kg', '36 km/h', '445 N', '1.52 m']);
    assert.deepEqual(values(matchupFacts(sample, {}, 'imperial')), ['220 lb', '22 mph', '100 lb', '5 ft']);
    assert.deepEqual(values(matchupFacts({}, sample)), ['—', '—', '—', '—']);
    assert.equal(matchupFacts({ len: 25.4, ht: 120 }, {}, 'imperial')[3].ta, '10 in');
    for (const animal of roster) {
        for (const system of ['metric', 'imperial']) {
            const rows = matchupFacts(animal, compact(animal), system);
            for (const row of rows) assert.equal(row.ta, row.tb, animal.name);
            if (system === 'imperial' && animal.weight_kg) {
                assert.match(rows[0].ta, / (lb|oz|mg)$/);
                assert.doesNotMatch(rows[0].ta, /^0 /);
            }
        }
    }
});

test('a single tap switches both sides, survives a new pick and reload, and works without storage', async () => {
    const { mountUnits, matchupFacts } = await units;
    const rows = matchupFacts({ w: 100, v: 10, bf: 444.822, len: 25.4 }, { w: 200 });
    const elements = {};
    const button = { addEventListener(event, handle) { assert.equal(event, 'click'); this.click = handle; } };
    elements['[data-units]'] = button;
    const cells = rows.map(({ key, na, nb }) => {
        const fields = { '[data-va]': {}, '[data-vb]': {} };
        elements['[data-fact="' + key + '"]'] = { dataset: { a: String(na), b: String(nb) }, querySelector: k => fields[k] };
        return fields;
    });
    const root = { querySelector: k => elements[k] };
    const paint = (row, a, b, left, right) => {
        row.querySelector('[data-va]').textContent = left;
        row.querySelector('[data-vb]').textContent = right;
    };
    let saved;
    let marked;
    const document = { documentElement: { classList: { toggle(name, enabled) {
        assert.equal(name, 'us-units');
        marked = enabled;
    } } } };
    const device = { document, navigator: { language: 'en-US' }, localStorage: {
        getItem: () => saved,
        setItem(key, value) { saved = value; }
    } };
    const read = side => cells.map(fields => fields['[data-v' + side + ']'].textContent);
    const pick = mountUnits(root, paint, device);
    assert.equal(marked, true);
    assert.deepEqual(read('a'), ['220 lb', '22 mph', '100 lb', '10 in']);
    assert.deepEqual(read('b'), ['441 lb', '—', '—', '—']);
    button.click();
    assert.equal(marked, false);
    assert.equal(saved, 'metric');
    assert.deepEqual(read('a'), ['100 kg', '36 km/h', '445 N', '25.4 cm']);
    assert.equal(read('b')[0], '200 kg');
    pick({ w: 10, v: 20 }, { ht: 152.4, bf: 444.822 });
    assert.equal(read('a')[0], '10 kg');
    mountUnits(root, paint, device);
    assert.equal(read('a')[0], '10 kg');
    button.click();
    assert.deepEqual(read('a'), ['22 lb', '45 mph', '—', '—']);
    assert.deepEqual(read('b'), ['—', '—', '100 lb', '5 ft']);
    Object.defineProperty(device, 'localStorage', { get() { throw new Error('blocked'); } });
    mountUnits(root, paint, device);
    button.click();
    assert.equal(read('a')[0], '10 kg');
});

const page = path.join(__dirname, '../dist/compare/polar-bear-vs-grizzly-bear.html');
test('the built matchup keeps metric HTML, a keyboard button and the whole fight description', { skip: !fs.existsSync(page) }, () => {
    const html = fs.readFileSync(page, 'utf8');
    assert.match(html, /<button[^>]*type="button"[^>]*data-units/);
    assert.equal((html.match(/data-fact="/g) || []).length, 4);
    assert.match(html, /data-fact="weight"[^>]*>\s*<b[^>]*>[\d,.]+ kg</);
    assert.ok(html.includes(require('../data/animal-profiles.json').animals['polar-bear'].combat.weapons));
});

test('a weight in a matchup is a number people can read, from an insect to an elephant', async () => {
    const { fmtWeight } = await import('../astro/src/lib/measurements.mjs');
    const shown = (kg) => fmtWeight(kg, true).imperial;
    assert.deepEqual([0.000002, 0.00004, 0.001, 0.02, 0.4, 0.9, 220, 6000].map(shown),
        ['2 mg', '40 mg', '0.04 oz', '0.71 oz', '14.1 oz', '2 lb', '485 lb', '13,228 lb']);
    assert.equal(fmtWeight(6000).imperial, '6.6 US tons');
});
