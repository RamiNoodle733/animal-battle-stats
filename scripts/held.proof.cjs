'use strict';

// The animals that carry a player's name, on a real and empty local database: the first win, a closer one, the bell and a gone account.
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?replicaSet=[\w-]+)?$/.test(uri)) {
    console.error('Give a local database ending in -test.');
    process.exit(1);
}
const { HELD, TAKE } = require('../astro/src/lib/held.mjs');
const { makeRow } = require('../lib/extreme-record.mjs');
const { utcDay } = require('../lib/game-day.mjs');
const held = require('../lib/held');
const Month = require('../lib/models/HeldMonth');
const Notice = require('../lib/models/Notice');
const Round = require('../lib/models/ExtremeRound');
const User = require('../lib/models/User');

async function player(username) {
    const _id = new mongoose.Types.ObjectId();
    await User.collection.insertOne({ _id, username, email: username + '@example.com', createdAt: new Date() });
    return _id;
}

// An extra round in which the ostrich won with `hp` left and every other animal lost, saved the way the site saves it.
async function win(u, round, hp) {
    const at = new Date();
    const picks = ['ostrich', 'leopard', 'orca', 'jaguar', 'black-bear', 'walrus', 'emu'];
    const results = picks.map((_, i) => i ? { grade: 'loss', hp: 3, points: 0 } : { grade: 'extreme', hp, points: 100 - hp });
    const day = utcDay(+at);
    const row = { _id: u + '-' + round, u, at, ...makeRow(day, round, picks, picks.map(() => ({ slug: 'polar-bear' })), results, 0), x: 1, slot: round };
    await Round.create(row);
    await held.afterSave([row]);
    return { extra: String(round), day: String(day) };
}

async function proof() {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    assert.match(mongoose.connection.name, /-test$/);
    await mongoose.connection.dropDatabase();
    const rhino = await player('rhino_szn'), noodle = await player('noodle');

    assert.equal((await held.view(null, {})).count, 0);
    assert.equal((await held.view(null, { animal: 'ostrich' })).holder, null);

    const first = await win(rhino, 5, 6);
    const list = await held.view(null, {});
    assert.deepEqual([list.count, list.taken, list.rows[0].username], [1, ['ostrich'], 'rhino_szn']);
    const plate = (await held.view(rhino, { animal: 'ostrich' })).holder;
    assert.deepEqual([plate.username, plate.hp, plate.you], ['rhino_szn', 6, true]);
    assert.deepEqual((await held.view(null, { targets: 'now' })).targets, { ostrich: 6 });
    assert.deepEqual((await held.view(rhino, first)).taken, [{ slug: 'ostrich', from: null }]);

    const closer = await win(noodle, 7, 3);
    assert.deepEqual((await held.view(noodle, closer)).taken, [{ slug: 'ostrich', from: 'rhino_szn' }]);
    assert.equal((await held.view(null, { animal: 'ostrich' })).holder.username, 'noodle');
    const bells = await Notice.find({}).lean();
    assert.deepEqual(bells.map(bell => [bell.kind, String(bell.to), bell.slug, bell.hp]), [['held', String(rhino), 'ostrich', 3]]);
    if (TAKE) assert.deepEqual((await held.view(rhino, { lost: '1' })).lost, { slug: 'ostrich', from: 'noodle', took: true });
    assert.equal((await held.view(null, { player: 'noodle' })).count, 1);
    assert.equal((await held.heldBy(noodle)).length, 1);

    // The account and its rounds go. The one before it has the animal again.
    await Promise.all([User.deleteOne({ _id: noodle }), Round.deleteMany({ u: noodle })]);
    await held.forget(noodle);
    assert.equal((await held.view(null, { animal: 'ostrich' })).holder.username, 'rhino_szn');
    assert.equal(await Month.countDocuments({}), 1);
}

if (!HELD) process.exit(0);
proof().then(() => console.log('Held animals: proved on a real database.')).catch(error => { console.error(error); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
