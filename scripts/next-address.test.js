'use strict';

// The hidden opponent on the site itself (edge/worker.mjs): tomorrow's says nothing, today's says it all.
//   node --test scripts/next-address.test.js      SITE=<address> for another one. It only reads, and nothing is counted.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dayNumber } = require('../astro/src/lib/extreme-diff-day.mjs');
const { unhide } = require('../astro/src/lib/again.mjs');
const { LOOK } = require('../astro/src/lib/next-pay.mjs');
const photos = require('../data/zoom.json');

const SITE = (process.env.SITE || 'https://animalbattlestats.com').replace(/\/$/, '');
const ask = (path) => fetch(`${SITE}/api/next/${path}`, { redirect: 'manual' });

test('nobody can read tomorrow’s animal before its day has begun, and everybody can see today’s', async () => {
    const closest = await ask(dayNumber(Date.now()) + 1 + '/1.webp');
    const day = dayNumber(Date.parse(closest.headers.get('date')) || Date.now()); // the server's day counts
    const [next, shown, wide, later, now, ...looks] = await Promise.all([ask(day + 1), ask(`${day + 1}/${LOOK}.webp`), ask(day + 1 + '/2.webp'), ask(day + 2 + '/1.webp'), ask(day), ...[1, 2, 3, 4, 5, 6].map((look) => ask(`${day}/${look}.webp`))]);

    assert.equal(closest.status, 200);
    assert.equal(closest.headers.get('content-type'), 'image/webp');
    assert.ok((await closest.arrayBuffer()).byteLength > 2000);
    assert.deepEqual(await next.json(), { day: day + 1, began: false });
    assert.deepEqual([shown.status, wide.status, later.status], [200, 404, 404]);
    for (const answer of [closest, next, shown, wide, later]) {
        const said = JSON.stringify([...answer.headers]);
        for (const { id } of photos) assert.ok(!said.includes(`/${id}/`) && !said.includes(unhide(id)), 'a header gives the animal away');
    }

    const answer = await now.json();
    assert.equal(answer.began, true);
    assert.ok(photos.some(({ id }) => unhide(id) === answer.animal), answer.animal);
    assert.deepEqual(looks.map(({ status }) => status), [200, 200, 200, 200, 200, 200]);
});

test('the short address leads straight to the photo', async () => {
    const answer = await fetch(`${SITE}/guess`, { redirect: 'manual' });
    assert.equal(answer.status, 307);
    assert.match(answer.headers.get('location'), /\/extreme-diff\?[^#]*utm_campaign=guess#guess$/);
});
