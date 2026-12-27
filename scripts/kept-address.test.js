'use strict';

// Every extra round a signed-in player was paid for has to be on their stats page (docs/extreme-record.md). The site counts both.
//   node --test scripts/kept-address.test.js      SITE=<address> for another one. It only reads two numbers.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const SITE = (process.env.SITE || 'https://animalbattlestats.com').replace(/\/$/, '');

test('every extra round paid in the last two days is on its player’s stats page', async (t) => {
    const answer = await fetch(`${SITE}/api/auth?action=record-check`);
    assert.equal(answer.status, 200);
    const { paid, kept } = (await answer.json()).data;
    t.diagnostic(`${kept} of ${paid} kept`);
    assert.ok(Number.isSafeInteger(paid) && Number.isSafeInteger(kept));
    assert.equal(kept, paid, `${paid - kept} paid extra rounds are missing on the stats page`);
});
