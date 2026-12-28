'use strict';
// Run after building the site, against a local replica set. Never use an account from outside this test.
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { letters } = require('./made-up-names.cjs');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/[\w-]+-test(?:\?[^#]*)?$/.test(uri)) {
    console.error('Give a local replica set with a database name ending in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
const { handle } = require('../server/standalone');
const User = require('../lib/models/User');
const RewardClaim = require('../lib/models/RewardClaim');
const SaveBackup = require('../lib/models/SaveBackup');
const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { hiddenOn } = require('../astro/src/lib/mystery.mjs');
const { deal } = require('../astro/src/lib/extreme-diff.mjs');
const { fightersOf, replay } = require('../lib/extreme');
const { addGames, newSave } = require('../lib/extreme-pay.mjs');
const { deviceRun } = require('../astro/src/lib/device-run.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const plan = require('../data/mystery-fighters.json');
const day = require('../data/rare-days.json').first;
const server = http.createServer(handle);
const real = Date.now;
let origin, fighters, step = 'setup';
let now = dayStart(day) + 43200000;
const mystery = d => ({ day: d, tries: [hiddenOn(d, plan)] });
const rare = { day, typed: ['tabby', 'kingfisher', 'goblin', 'kookaburra', 'honey badger', 'westie', 'tiger'] };
function extreme(d) {
    const used = new Set();
    const picks = deal(d, pools).map(({ slug, arena }) => {
        const pick = [...fighters[arena].keys()].find(one => one !== slug && !used.has(one));
        used.add(pick);
        return pick;
    });
    return { day: d, picks };
}
async function ask(action, player, body) {
    const response = await fetch(origin + '/api/auth?action=' + action, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: origin, 'Content-Type': 'application/json', ...(player && { Authorization: 'Bearer ' + player.token }) },
        body: JSON.stringify(body)
    });
    assert.ok([200, 201].includes(response.status), action);
    const result = await response.json();
    assert.ok(result.success);
    return result.data;
}
const signup = () => ask('signup', null, { username: 'Run' + letters(5), password: randomBytes(16).toString('hex') });
const read = player => User.findById(player.user.id).select('economy level xp lifetimeXp battlePoints').lean();
async function run() {
    fighters = fightersOf(require('../dist/data/animals-lite.json'));
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    for (const model of [User, RewardClaim, SaveBackup]) await model.init();
    Date.now = () => now;
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    process.env.SITE_ORIGIN = origin;
    step = 'old save';
    const player = await signup();
    const old = newSave();
    addGames(old, [replay(extreme(day - 2), fighters)], day);
    const previous = { last: day - 1, played: 1, found: 1, days: [[day - 1, 1]], streak: 1, best: 1 };
    await User.updateOne({ _id: player.user.id }, { $set: { economy: { extreme: old, mystery: previous, owned: ['frame_gold'] } } });
    const before = await read(player);
    assert.equal(before.economy.run, undefined);
    assert.equal((await ask('hub', player)).extreme.streak, 2);
    step = 'simultaneous finishes';
    const results = await Promise.all([['extreme', extreme(day)], ['mystery', mystery(day)], ['rare', rare]]
        .map(([name, game]) => ask(name, player, { games: [game] })));
    for (const result of results) {
        assert.equal(result.days[0].streak, 3);
        assert.deepEqual(result.days[0].lines.at(-1), { key: 'streak', coins: 40, xp: 10 });
    }
    const after = await read(player);
    assert.deepEqual(after.economy.run, { last: day, days: 3, best: 3, shield: null });
    assert.ok(after.economy.owned.includes('frame_gold') && after.economy.owned.includes('title_locked_in'));
    assert.deepEqual(after.economy.extreme.days[0], old.days[0]);
    assert.equal(after.lifetimeXp, before.lifetimeXp + results.reduce((n, row) => n + row.xp, 0));
    assert.equal(after.battlePoints, before.battlePoints + results.reduce((n, row) => n + row.coins, 0));
    assert.equal((await ask('rare', player, { games: [rare] })).coins, 0);
    assert.deepEqual(await read(player), after);
    step = 'guest replay';
    const guest = await signup();
    const batch = { extreme: [extreme(day - 2)], mystery: [mystery(day - 1)], rare: [rare] };
    const shown = deviceRun(day, Object.entries(batch).map(([name, [game]]) => ({ name, day: game.day, game: { ...game, picks: [] } })));
    batch.extreme.push({ day, picks: ['invalid'], score: 700 });
    const joined = await ask('daily-games', guest, { ...batch, run: { days: 9999 } });
    assert.equal(joined.days.length, 3);
    assert.equal(shown.streak, 3);
    assert.equal((await read(guest)).economy.run.days, shown.streak);
    assert.equal((await ask('daily-games', guest, batch)).xp, 0);
    step = 'two gaps';
    for (const [gap, expected] of [[2, 4], [4, 1]]) {
        now = dayStart(day + gap) + 43200000;
        await ask('mystery', player, { games: [mystery(day + gap)] });
        const saved = await read(player);
        assert.deepEqual(saved.economy.run, { last: day + gap, days: expected, best: 4, shield: day + 2 });
    }
    console.log('Passed legacy migration, three concurrent games, guest replay and both gaps.');
}
run().catch(error => {
    console.error('Proof failed at', step, error.name, error.stack?.match(/streak\.proof\.cjs:\d+:\d+/)?.[0]);
    process.exitCode = 1;
}).finally(async () => {
    Date.now = real;
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    process.exit(); // something the server does on the side may still hold the process open
});
