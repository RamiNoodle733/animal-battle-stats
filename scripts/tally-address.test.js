'use strict';

// /api/tally on the running Workers, in Cloudflare's own engine: what was counted comes back in each of its four readings.
// Against the live site it only reads and leaves nothing behind: SITE=https://animalbattlestats.com node --test scripts/tally-address.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const local = SITE.includes('127.0.0.1');
const get = async (query = '') => {
    const answer = await fetch(SITE + '/api/tally' + query);
    assert.equal(answer.status, 200, query);
    return answer.json();
};
const say = (words) => fetch(SITE + '/api/tally', { method: 'POST', headers: { Origin: SITE }, body: words });
async function look() {
    const all = {};
    for (const counts of Object.values((await get()).days)) for (const [what, n] of Object.entries(counts)) all[what] = (all[what] || 0) + n;
    return { all, beat: (await get('?beat')).days.all, feral: await get('?tiers=feral'), missed: await get('?missed') };
}

test('what was counted comes back in every reading', async () => {
    const before = await look();
    assert.ok(Object.keys(before.beat).every((what) => /^ja_beat_p(?:\d0|0|100)$/.test(what)));
    assert.ok(!Object.keys(before.all).some((what) => /^miss_|^tier_(?!.*_people$)/.test(what)));
    if (!local) return;
    for (const words of ['ja_beat_p40 ja_beat_p40 puzzle_start tier_feral_cheetah_b tier_feral_people', 'miss_duck']) assert.equal((await say(words)).status, 204);
    const after = await look();
    const more = (part, what) => (after[part][what] || 0) - (before[part][what] || 0);
    assert.deepEqual([more('all', 'puzzle_start'), more('all', 'ja_beat_p40'), more('beat', 'ja_beat_p40'), more('missed', 'Duck'), more('feral', 'people')], [1, 2, 2, 1, 1]);
    assert.equal(after.feral.animals.cheetah[2] - (before.feral.animals.cheetah?.[2] || 0), 1);
    assert.ok(!('tier_feral_cheetah_b' in after.all) && !('miss_Duck' in after.all));
});
