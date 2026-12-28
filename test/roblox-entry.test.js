'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const source = readFileSync(join(__dirname, '../astro/src/scripts/analytics.js'), 'utf8');

async function observe({ hostname = 'animalbattlestats.com', webdriver = false } = {}) {
    const { countedAs, ONCE } = await import('../astro/src/lib/counted.mjs');
    const calls = [];
    const counted = [];
    const events = {};
    const page = {
        URL, URLSearchParams, countedAs, ONCE,
        location: { hostname, origin: `https://${hostname}`, pathname: '/compare', search: '?pick=b&challenge=1' },
        document: { addEventListener: (name, fn) => { events[name] = fn; } },
        window: { gtag: (...args) => calls.push(JSON.parse(JSON.stringify(args))) },
        navigator: { webdriver, sendBeacon: (...args) => counted.push(args) }
    };
    runInNewContext(source.replace(/^import .*\r?\n/m, '').replace('export function measure', 'function measure'), page);
    const click = (selector, href = 'https://www.roblox.com/games/start?placeId=42&launchData=private', dataset = {}) => {
        events.click({ target: { closest: () => ({ href, dataset, matches: s => s === selector }) } });
        return calls.splice(0);
    };
    return { click, counted, measure: page.measure };
}

test('a band tap counts once per page, separately from the Extreme Diff round', async () => {
    const href = 'https://animalbattlestats.com/extreme-diff';
    for (let view = 0; view < 2; view++) {
        const { click, counted, measure } = await observe();
        assert.deepEqual(click('other', href), []);
        assert.deepEqual(click('[data-vs-band]', href + '#siberian-tiger'), [['event', 'vs_band', {}]]);
        assert.deepEqual(click('[data-vs-band]', href), []);
        measure('puzzle_start', { mode: 'daily' });
        assert.deepEqual(counted, [['/api/tally', 'vs_band'], ['/api/tally', 'puzzle_start']]);
    }
});

test('older Roblox links send no match choices or launch data', async () => {
    const { click } = await observe();
    assert.deepEqual(click('other'), [['event', 'roblox_play_click', { page_path: '/compare', entry_point: 'other' }]]);
    assert.deepEqual(click('other', 'https://example.org/games/start'), []);
});

test('a tap on one of the five says which game and where it stood, and our own counter hears both', async () => {
    const { click, counted } = await observe();
    const place = (robloxPlace, robloxGame) => ({ robloxPlace, robloxGame });
    assert.deepEqual(click('', 'https://www.roblox.com/games/133772144387693', place('round', 'filthy')), [['event', 'roblox_play_click', { page_path: '/compare', entry_point: 'round', game: 'filthy' }]]);
    assert.deepEqual(click('', 'https://animalbattlestats.com/roblox-games', place('top')), [['event', 'roblox_interest', { page_path: '/compare', entry_point: 'top' }]]);
    click('other');
    assert.deepEqual(counted, [['/api/tally', 'roblox_round_filthy'], ['/api/tally', 'roblox_top'], ['/api/tally', 'roblox_animals']]);
});

test('Local previews and automated tests never record Roblox clicks, and are never counted', async () => {
    for (const where of [{ hostname: 'localhost' }, { webdriver: true }]) {
        const page = await observe(where);
        page.measure('rare_start', { game: 'day' });
        assert.deepEqual(page.click('[data-vs-band]', 'https://animalbattlestats.com/extreme-diff'), []);
        assert.deepEqual([page.click('other'), page.counted], [[], []]);
    }
});

test('our own counter hears that a game started, and nothing else about it', async () => {
    const { measure, counted } = await observe();
    measure('rare_finish', { game: 'day', points: 412 });
    measure('puzzle_start', { mode: 'team' });
    measure('slow_tap', { page_kind: '/' });
    assert.deepEqual(counted, [['/api/tally', 'rare_finish']]);
});
