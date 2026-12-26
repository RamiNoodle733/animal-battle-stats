'use strict';

// "Animals I could beat in a fight" on the server. A signed-in player's browser sends the lists somebody finished: each is worth the same,
// whatever is in it (lib/rewards.js), so there is no score to work out or to trust. And every finished list, a guest's too, is counted once
// for "31 of 100 people here say they'd beat a cheetah".

const BeatCount = require('./models/BeatCount');
const { consumeRateLimit } = require('./distributed-rate-limit');
const { LISTS, SIZE, isDone } = require('../astro/src/lib/beat.mjs');

const DAY = 86400000;
// A classroom or a family shares one connection.
const LISTS_A_DAY = 60;
const real = (one) => Number.isSafeInteger(one?.id) && Boolean(LISTS[one.id - 1]) && isDone(one.picks);

// The numbers of the lists that exist and are finished, each one once.
const finished = (sent) => [...new Set(sent.filter(real).map(({ id }) => id))];

// How many finished this list, and how many said they'd beat each of its animals: { id, n, yes: [20 numbers] }.
async function everybody(id) {
    const row = await BeatCount.findById(`list:${id}`).lean();
    return { id, n: row?.n || 0, yes: Array.from({ length: SIZE }, (_, index) => row?.yes?.[index] || 0) };
}

// Counts one finished list and says what everybody said. Null when it isn't one.
async function count({ id, picks, address }, now = Date.now()) {
    if (!real({ id, picks })) return null;
    const budget = await consumeRateLimit({ scope: 'beat-count', identity: `net:${address}`, max: LISTS_A_DAY, windowMs: DAY, now: new Date(now) });
    if (budget.allowed) {
        const said = Object.fromEntries([...picks].flatMap((tier, index) => (tier < 2 ? [[`yes.${index}`, 1]] : [])));
        await BeatCount.updateOne({ _id: `list:${id}` }, { $inc: { n: 1, ...said } }, { upsert: true });
    }
    return everybody(id);
}

module.exports = { LISTS_A_DAY, count, everybody, finished };
