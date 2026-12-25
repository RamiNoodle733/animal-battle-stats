'use strict';

// "Live on YouTube now": the small Worker behind /api/live, the hours in which pages ask it, and what its workflow saves (docs/live-line.md).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const NOW = Date.parse('2026-12-25T20:00Z');
const UNTIL = Date.parse('2026-12-26T00:43Z');
const LINK = 'https://www.youtube.com/watch?v=dQ-4w_9W';

test('only a whole YouTube address with an end later the same day is a stream', async () => {
    const { streamNow } = await import('../edge/live.mjs');
    const is = (link, until = UNTIL) => streamNow(JSON.stringify({ link, until }), NOW);
    for (const link of [LINK, 'https://www.youtube.com/live/dQ-4w_9W', 'https://www.youtube.com/@some.channel/live']) assert.deepEqual(is(link), { link, until: UNTIL });
    for (const link of ['', 'http://www.youtube.com/watch?v=a', 'https://www.youtube.com.example/watch?v=a', 'https://example.com/live/a', 'javascript:alert(1)', `${LINK}"><b>`, `${LINK}&list=x`, 7, null]) assert.equal(is(link), null, String(link));
    assert.equal(is(LINK, NOW), null, 'it is over');
    assert.equal(is(LINK, NOW + 25 * 60 * 60 * 1000), null, 'nobody streams for a day');
    for (const saved of [undefined, '', '{}', 'null', 'half {']) assert.equal(streamNow(saved, NOW), null, String(saved));
});

test('the Worker answers with its build, and with the stream while it is on', async () => {
    const { default: worker } = await import('../edge/live.mjs');
    const until = Date.now() + 60 * 1000;
    const answer = await worker.fetch(new Request('https://animalbattlestats.com/api/live'), { BUILD: 'abc', STREAM: JSON.stringify({ link: LINK, until }) });
    assert.deepEqual(await answer.json(), { build: 'abc', link: LINK, until });
    assert.equal(answer.headers.get('Cache-Control'), 'public, max-age=60');
    assert.deepEqual(await (await worker.fetch(new Request('https://animalbattlestats.com/api/live'), {})).json(), { build: '' });
});

test('pages ask only in the hours of a stream', async () => {
    const { mayBeLive } = await import('../astro/src/lib/live-hours.mjs');
    const at = (text) => mayBeLive(Date.parse(text));
    assert.deepEqual(['2026-12-25T18:59Z', '2026-12-25T19:00Z', '2026-12-26T00:42Z', '2026-12-26T00:43Z', '2026-12-26T21:59Z', '2026-12-26T22:00Z', '2026-12-27T03:45Z'].map(at), [false, true, true, false, false, true, false]);
});

test('what the workflow saves is what the Worker shows, and a wrong address is refused', () => {
    const run = (env, ...said) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'edge', 'live-line.mjs'), ...said], { env: { ...process.env, ...env }, encoding: 'utf8' });
    const ENDS = String(Math.floor(Date.now() / 1000) + 3600);
    assert.deepEqual(JSON.parse(run({ LINK, ENDS }).stdout), { link: LINK, until: Number(ENDS) * 1000 });
    assert.equal(run({ LINK: '', ENDS }).stdout.trim(), '{}');
    for (const [link, ends] of [['https://example.com/', ENDS], [LINK, '100'], [LINK, '']]) assert.equal(run({ LINK: link, ENDS: ends }).status, 2, `${link} ${ends}`);
    // The second question: does the site say it already?
    assert.equal(run({ LINK, ENDS }, JSON.stringify({ build: 'a', link: LINK })).status, 0);
    assert.equal(run({ LINK, ENDS }, '{"build":"a"}').status, 1);
    assert.equal(run({ LINK: '', ENDS }, '{"build":"a"}').status, 0);
    assert.equal(run({ LINK: '', ENDS }, '<html>').status, 1);
});
