'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const source = readFileSync(join(__dirname, '../astro/src/scripts/analytics.js'), 'utf8');

function observe({ hostname = 'animalbattlestats.com', webdriver = false } = {}) {
    const calls = [];
    const events = {};
    runInNewContext(source.replace('export function measure', 'function measure'), {
        URL, URLSearchParams,
        location: { hostname, pathname: '/compare', search: '?pick=b&challenge=1' },
        document: { addEventListener: (name, fn) => { events[name] = fn; } },
        window: { gtag: (...args) => calls.push(JSON.parse(JSON.stringify(args))) },
        navigator: { webdriver }
    });
    return (selector, href = 'https://www.roblox.com/games/start?placeId=42&launchData=private') => {
        events.click({ target: { closest: () => ({ href, matches: s => s === selector }) } });
        return calls.splice(0);
    };
}

test('Roblox click sources stay distinct and send no match choices or launch data', () => {
    const click = observe();
    for (const [selector, entry] of [['.result-quiz', 'result_quiz'], ['[data-rbx-play]', 'matchup'], ['other', 'other']]) {
        assert.deepEqual(click(selector), [['event', 'roblox_play_click', { page_path: '/compare', entry_point: entry }]]);
    }
    assert.deepEqual(click('.result-quiz', 'https://example.org/games/start'), []);
});

test('Local previews and automated tests never record Roblox clicks', () => {
    assert.deepEqual(observe({ hostname: 'localhost' })('.result-quiz'), []);
    assert.deepEqual(observe({ webdriver: true })('.result-quiz'), []);
});
