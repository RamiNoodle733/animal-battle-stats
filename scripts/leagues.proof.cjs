'use strict';

// Friends' leagues in Extreme Diff (lib/leagues.js) with guests and accounts in a real MongoDB on this computer, asked through the site's
// own server. It empties the database it is given, so it only takes one here whose name ends in -test:
//   node scripts/leagues.proof.cjs "mongodb://127.0.0.1:27017/abs-league-test?replicaSet=rs"
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const path = require('node:path');

const uri = process.argv[2] || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]+-test(\?|$)/.test(uri)) {
    console.error('Give a MongoDB on this computer with a database name that ends in -test.');
    process.exit(1);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET ||= 'local-test-only-secret-long-enough-for-the-check';
process.chdir(path.join(__dirname, '..'));

const { dayNumber, dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
const { CODE, FACES, MINE, MOST, ROWS, weekOf } = require('../astro/src/lib/league.mjs');
// Noon of a Tuesday from now on, so that the next day is in the same week. `ahead` moves on later.
const real = Date.now;
let today = dayNumber(real());
while ((today + 1) % 7 !== 1) today += 1;
let ahead = dayStart(today) + 12 * 3600000 - real();
Date.now = () => real() + ahead;

const mongoose = require('mongoose');
const Bucket = require('../lib/models/RateLimitBucket');
const League = require('../lib/models/League');
const LeagueMember = require('../lib/models/LeagueMember');
const User = require('../lib/models/User');
const { signToken } = require('../lib/auth');
const { deleteAccount } = require('../lib/account-deletion');
const { checkGames, loadFighters } = require('../lib/extreme');
const { checkRares, replay } = require('../lib/rare');
const { claimExtreme, claimRare } = require('../lib/rewards');
const { STARTS_A_DAY, table } = require('../lib/leagues');
const rules = require('../astro/src/lib/extreme-diff.mjs');
const pools = require('../data/extreme-diff-fighters.json');
const rare = require('../astro/src/lib/rare-day.mjs');
const rarePlan = require('../data/rare-days.json');
const ladders = require('../data/rare/ladders.json');
const { handle } = require('../server/standalone');

let done = 0;
const ok = (what) => { done += 1; console.log('ok  ', what); };
(async () => {
    await mongoose.connect(uri);
    assert.match(mongoose.connection.name, /-test$/);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), LeagueMember.init(), Bucket.init()]);
    const server = http.createServer(handle);
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const ask = async (who, body = {}, { method = 'POST', from = 'https://animalbattlestats.com' } = {}) => {
        const user = who?.user;
        const response = await fetch(`${origin}/api/auth?action=league`, {
            method, headers: { 'Content-Type': 'application/json', ...(from && { Origin: from }), ...(user && { Cookie: `abs_auth_token=${signToken({ userId: String(user._id), username: user.username })}` }) },
            ...(method === 'POST' && { body: JSON.stringify({ key: who?.key, codes: who?.codes, ...body }) })
        });
        const answer = await response.json().catch(() => ({}));
        if (who && answer.data) who.codes = answer.data.leagues.map(({ code }) => code);
        return { status: response.status, why: answer.why, ...answer.data };
    };
    const guest = () => ({ key: crypto.randomBytes(16).toString('hex'), codes: [] });
    const player = async (username, more = {}) => ({ ...guest(), user: await User.create({ username, displayName: username, email: `${username}@example.test`, password: 'x'.repeat(60), ...more }) });
    const fighters = await loadFighters();
    // Different games that could really have been played that day
    const game = (seed, day = today) => {
        const used = new Set();
        return { day, picks: rules.deal(day, pools).map(({ slug, arena }, at) => {
            const can = [...fighters[arena].keys()].filter((each) => each !== slug && !used.has(each));
            const pick = can[(seed * 7919 + at * 104729) % can.length];
            used.add(pick);
            return pick;
        }) };
    };
    const scoreOf = async ({ day, picks }) => (await checkGames([{ day, picks }], Date.now()))[0].score;
    const row = (league, name) => league.rows.find((each) => each.name === name);
    const rowsOf = (code) => LeagueMember.find({ league: code }).sort({ at: 1 }).lean();

    /* ---------------- one starts it, a friend comes by the link */
    const anna = guest();
    const nothing = await ask(anna);
    assert.deepEqual([nothing.status, nothing.leagues, nothing.look], [200, [], null]);
    let answer = await ask(anna, { do: 'start', title: ' Lunch   table ', name: 'Anna', animal: 'orca', game: game(1) });
    const { code } = answer;
    assert.match(code, CODE);
    let [league] = answer.leagues;
    assert.deepEqual([answer.status, league.code, league.name, league.count, league.yours, league.day, league.last], [200, code, 'Lunch table', 1, true, today, null]);
    assert.deepEqual([row(league, 'Anna').today.score, row(league, 'Anna').animal, league.you], [await scoreOf(game(1)), 'orca', row(league, 'Anna').id]);
    ok('a guest starts a league with today’s game in it');

    const ben = guest();
    answer = await ask(ben, { look: code });
    assert.deepEqual([answer.leagues, answer.look.name, answer.look.you, answer.look.yours, answer.look.rows.length], [[], 'Lunch table', null, false, 1]);
    assert.equal((await ask(guest(), { look: 'aaaaaaa' })).look, null);
    assert.equal((await ask(guest(), { look: { $gt: '' } })).look, null);
    answer = await ask(ben, { do: 'join', code, name: 'Ben', animal: 'goose', game: game(2) });
    [league] = answer.leagues;
    assert.deepEqual([answer.status, league.count, league.yours, row(league, 'Ben').id === league.you], [200, 2, false, true]);
    assert.equal(row(league, 'Ben').today.score, await scoreOf(game(2)));
    assert.equal((await ask(anna)).leagues[0].count, 2);
    ok('the friend behind the link sees the table, joins, and both see each other');

    for (const [what, body, why, status] of [
        ['the same name', { name: 'anna' }, 'taken', 409], ['the same name with a gap', { name: 'An na' }, 'taken', 409], ['no name', { name: ' ' }, 'name', 400], ['a link', { name: 'free.com' }, 'name', 400],
        ['no such league', { name: 'Cleo', code: 'bbbbbbb' }, 'gone', 404], ['no code', { name: 'Cleo', code: null }, 'gone', 404]
    ]) assert.deepEqual([what, ...Object.values((({ status: got, why: reason }) => ({ got, reason }))(await ask(guest(), { do: 'join', code, ...body })))], [what, status, why]);
    assert.equal((await ask({ key: 'short' }, { do: 'join', code, name: 'Cleo' })).why, 'key');
    assert.equal((await ask(guest(), { do: 'start', title: 'www.x.com', name: 'Cleo' })).why, 'name');
    assert.equal(await League.countDocuments(), 1);
    assert.deepEqual([(await ask(anna, {}, { method: 'GET' })).status, (await ask(anna, {}, { from: 'https://elsewhere.example' })).status, (await ask(anna, { do: 'constructor' })).status], [405, 403, 400]);
    ok('wrong names, codes, keys, places and questions change nothing');

    /* ---------------- scores */
    await ask(ben, { game: game(3) });
    assert.equal(row((await ask(ben)).leagues[0], 'Ben').today.score, await scoreOf(game(2)));
    const cleo = guest();
    const made = game(4);
    for (const picks of [['dragon', ...made.picks.slice(1)], [made.picks[1], ...made.picks.slice(1)], made.picks.slice(1), Array(7).fill(null), 'all']) {
        answer = await ask(cleo, cleo.codes.length ? { game: { day: today, picks, score: 700 } } : { do: 'join', code, name: 'Cleo', game: { day: today, picks, score: 700 } });
        assert.deepEqual([row(answer.leagues[0], 'Cleo').today, FACES.includes(row(answer.leagues[0], 'Cleo').animal)], [null, true]);
    }
    for (const day of [today + 1, today - 1, -1, 1.5, '1', null]) assert.equal(row((await ask(cleo, { game: { ...game(4), day } })).leagues[0], 'Cleo').today, null);
    ok('the first game of a day stays, and made-up picks, scores and days count for nothing');

    /* ---------------- days and weeks */
    const first = { anna: await scoreOf(game(1)), ben: await scoreOf(game(2)) };
    ahead += 86400000;
    const wednesday = { anna: await scoreOf(game(5, today + 1)), cleo: await scoreOf(game(6, today + 1)) };
    await ask(cleo, { game: game(6, today + 1) });
    [league] = (await ask(anna, { game: game(5, today + 1) })).leagues;
    assert.deepEqual([row(league, 'Anna').week, row(league, 'Anna').all, row(league, 'Anna').played, row(league, 'Anna').on], [first.anna + wednesday.anna, first.anna + wednesday.anna, 2, 0b110]);
    assert.deepEqual([row(league, 'Ben').today, row(league, 'Ben').week], [null, first.ben]);
    ahead += 6 * 86400000; // Tuesday of the next week
    assert.equal(weekOf(today + 7), weekOf(today) + 1);
    [league] = (await ask(anna)).leagues;
    const sums = { Anna: first.anna + wednesday.anna, Ben: first.ben, Cleo: wednesday.cleo };
    const most = Math.max(...Object.values(sums));
    assert.deepEqual(league.last, { names: Object.keys(sums).filter((name) => sums[name] === most), points: most });
    assert.deepEqual(league.rows.map(({ week, on }) => [week, on]), [[0, 0], [0, 0], [0, 0]]);
    assert.equal(row(league, 'Anna').all, sums.Anna);
    ok('days add up to a week, a new week starts at nothing, and last week’s best is named');
    ahead -= 7 * 86400000;

    /* ---------------- accounts */
    const dora = await player('dora_test');
    const phone = { key: dora.key, codes: [] };
    await ask(phone, { do: 'join', code, name: 'Dora', animal: 'koala', game: game(7) });
    assert.equal((await rowsOf(code)).at(-1).user, null);
    dora.codes = phone.codes;
    await claimExtreme(dora.user._id, await checkGames([game(8)], Date.now()), Date.now());
    answer = await ask(dora);
    assert.equal(answer.leagues[0].you, row(answer.leagues[0], 'Dora').id);
    assert.equal(String((await rowsOf(code)).at(-1).user), String(dora.user._id));
    const laptop = { ...guest(), user: dora.user };
    assert.equal((await ask(laptop)).leagues[0].you, answer.leagues[0].you);
    ok('what a guest joined goes over to their account, and is there on every device');

    // As a guest on the tablet they were in it a second time, and had played a day the other row hasn't.
    const tablet = guest();
    await ask(tablet, { do: 'join', code, name: 'Dora 2', game: game(9) });
    ahead += 86400000;
    await ask(tablet, { game: game(10, today + 1) });
    const count = (await rowsOf(code)).length;
    answer = await ask({ ...tablet, user: dora.user });
    const all = await rowsOf(code);
    const [her] = all.filter(({ user }) => user);
    assert.equal(all.length, count - 1);
    assert.deepEqual([her.name, her.days.map(([day]) => day), her.played, her.last, her.sum], ['Dora', [today, today + 1], 2, today + 1, her.days[0][1] + her.days[1][1]]);
    assert.equal(her.days[1][1], await scoreOf(game(10, today + 1)));
    ok('the same person twice in a league becomes one, and no day is lost');
    ahead -= 86400000;

    const eli = await player('eli_test');
    await claimExtreme(eli.user._id, await checkGames([game(11)], Date.now()), Date.now());
    answer = await ask(eli, { do: 'join', code, name: 'Eli', game: game(12), id: `${code}:${row(league, 'Anna').id}ffff` });
    assert.equal(row(answer.leagues[0], 'Eli').today.score, await scoreOf(game(11)));
    assert.notEqual(answer.leagues[0].you, row(league, 'Anna').id);
    assert.equal(answer.leagues[0].yours, false);
    ok('the game on the account decides, and nobody picks the id of whoever started it');

    /* ---------------- leaving */
    const annas = row(league, 'Anna').id;
    assert.equal((await ask(ben, { do: 'out', code, id: row(league, 'Cleo').id })).why, 'yours');
    assert.equal((await ask(anna, { do: 'out', code, id: annas })).why, 'yours');
    [league] = (await ask(anna, { do: 'out', code, id: row(league, 'Cleo').id })).leagues;
    assert.equal(row(league, 'Cleo'), undefined);
    assert.deepEqual((await ask(cleo)).leagues, []);
    answer = await ask(ben, { do: 'leave', code });
    assert.deepEqual([answer.status, answer.leagues], [200, []]);
    assert.equal(row((await ask(anna)).leagues[0], 'Ben'), undefined);
    const raw = JSON.stringify(await ask(anna));
    assert.ok(!raw.includes(String(dora.user._id)) && !raw.includes(anna.key) && !/example\.test|dora_test|"user"/.test(raw));
    ok('people leave, only whoever started it takes somebody out, and no account or key goes out');

    /* ---------------- the second table, for Rare Spawn */
    const answers = (day, at, missing = 0) => {
        const typed = [];
        for (const id of rare.questionsOn(day, rarePlan)) typed.push([...ladders[id].slice(at), ...ladders[id]].map(([name]) => name.toLowerCase()).find((name) => !typed.includes(name)));
        return { day, typed: typed.map((words, index) => (index < missing ? null : words)) };
    };
    const kind = 'rare';
    const before = JSON.stringify((await ask(anna)).leagues[0].rows);
    const frida = guest();
    answer = await ask(frida, { do: 'join', code, name: 'Frida', animal: 'moose', game: answers(today, 1), kind });
    [league] = answer.leagues;
    assert.equal(answer.status, 200);
    assert.deepEqual([row(league, 'Frida').today.score, row(league, 'Frida').today.grades.length, row(league, 'Frida').played], [replay(answers(today, 1)).points, 7, 1]);
    assert.deepEqual([row(league, 'Anna').today, row(league, 'Anna').all, row(league, 'Anna').played], [null, 0, 0]);
    assert.deepEqual(JSON.stringify((await ask(anna)).leagues[0].rows.filter(({ name }) => name !== 'Frida').map(({ place, ...rest }) => rest)), JSON.stringify(JSON.parse(before).map(({ place, ...rest }) => rest)));
    assert.equal(row((await ask(anna)).leagues[0], 'Frida').today, null);
    [league] = (await ask(anna, { game: answers(today, 0), kind })).leagues;
    assert.equal(row(league, 'Anna').today.score, replay(answers(today, 0)).points);
    [league] = (await ask(anna, { game: answers(today, 3), kind })).leagues;
    assert.equal(row(league, 'Anna').today.score, replay(answers(today, 0)).points);
    for (const wrong of [{ ...answers(today + 1, 0) }, answers(today, 0, 4), { day: today, typed: Array(7).fill('dragon') }, { day: today, typed: 'all' }, { day: today, picks: game(1).picks }]) {
        const gus = guest();
        [league] = (await ask(gus, { do: 'join', code, name: 'Gus', game: wrong, kind })).leagues;
        assert.equal(row(league, 'Gus').today, null, JSON.stringify(wrong));
        await ask(gus, { do: 'leave', code, kind });
    }
    ahead += 86400000;
    [league] = (await ask(frida, { game: answers(today + 1, 2), kind })).leagues;
    assert.deepEqual([row(league, 'Frida').played, row(league, 'Frida').week], [2, replay(answers(today, 1)).points + replay(answers(today + 1, 2)).points]);
    ahead -= 86400000;
    ok('Rare Spawn has a table of its own in the same league, and Extreme Diff’s stays as it was');

    // Frida's account has played both days, too, and more than the row knows. Then a second device joins them up.
    const fridas = await player('frida_test');
    await claimRare(fridas.user._id, checkRares([answers(today, 4)], Date.now()), Date.now());
    [league] = (await ask({ ...frida, user: fridas.user }, { kind })).leagues;
    assert.deepEqual([league.you, row(league, 'Frida').played], [row(league, 'Frida').id, 2]);
    const other = guest();
    await ask(other, { do: 'join', code, name: 'Frida 2', game: game(13) });
    [league] = (await ask({ ...other, user: fridas.user }, { kind })).leagues;
    assert.deepEqual([league.rows.filter(({ name }) => name.startsWith('Frida')).length, row(league, 'Frida').played], [1, 2]);
    assert.equal(row((await ask({ ...other, user: fridas.user })).leagues[0], 'Frida').today.score, await scoreOf(game(13)));
    ok('two rows of one person become one, with the days of both games');
    await ask({ ...other, user: fridas.user }, { do: 'leave', code });

    await deleteAccount(eli.user._id);
    assert.equal(await LeagueMember.countDocuments({ user: eli.user._id }), 0);
    ok('deleting an account takes its places away');

    /* ---------------- everybody at once, and many */
    const twice = guest();
    const taps = await Promise.all(Array.from({ length: 12 }, () => ask({ ...twice }, { do: 'join', code, name: 'Twice', game: game(13) })));
    assert.ok(taps.every(({ status }) => status === 200));
    const both = await player('both_test');
    assert.ok((await Promise.all(Array.from({ length: 8 }, () => ask({ ...both }, { do: 'join', code, name: 'Both' })))).every(({ status }) => status === 200));
    const same = await Promise.all(Array.from({ length: 10 }, () => ask(guest(), { do: 'join', code, name: 'Sam' })));
    assert.deepEqual([same.filter(({ status }) => status === 200).length, same.filter(({ why }) => why === 'taken').length], [1, 9]);
    assert.deepEqual((await rowsOf(code)).filter(({ name }) => ['Twice', 'Both', 'Sam'].includes(name)).length, 3);
    const twiceRow = (await rowsOf(code)).find(({ name }) => name === 'Twice');
    assert.deepEqual([twiceRow.played, twiceRow.days.length, twiceRow.sum], [1, 1, await scoreOf(game(13))]);
    ok('a dozen taps are one person and one game, and ten people with one name are one Sam');

    const there = await LeagueMember.countDocuments({ league: code });
    await LeagueMember.insertMany(Array.from({ length: MOST - there }, (_, i) => ({ _id: `${code}:many${String(i).padStart(10, '0')}`, league: code, name: `P${i}`, same: `p${i}`, animal: 'goose', at: new Date(), days: [[today, (i * 37) % 701, 'xxxxxxx']], sum: (i * 53) % 9000, played: 3, last: today })));
    assert.equal((await ask(guest(), { do: 'join', code, name: 'Late' })).why, 'full');
    const began = real();
    answer = await ask(anna);
    const took = real() - began;
    [league] = answer.leagues;
    assert.equal(league.count, MOST);
    assert.ok(league.rows.length >= ROWS && league.rows.length <= 3 * ROWS + 1 && league.rows.some(({ id }) => id === league.you));
    const bytes = JSON.stringify(answer).length;
    assert.ok(bytes < 40000, `${bytes} letters`);
    ok(`${MOST} people is the most, and their table is ${Math.round(bytes / 1000)} KB in ${took} ms`);

    const busy = await player('busy_test');
    await Bucket.deleteMany({});
    for (let i = 0; i < MINE; i += 1) assert.equal((await ask(busy, { do: 'start', title: `League ${i}`, name: 'Busy' })).status, 200);
    await Bucket.deleteMany({});
    assert.equal((await ask(busy, { do: 'start', title: 'One more', name: 'Busy' })).why, 'many');
    assert.equal((await ask(busy)).leagues.length, MINE);
    await Bucket.deleteMany({});
    const from = [];
    for (let i = 0; i < STARTS_A_DAY + 1; i += 1) from.push((await ask(guest(), { do: 'start', title: 'Many', name: 'Someone' })).status);
    assert.deepEqual([from.filter((status) => status === 200).length, from.at(-1)], [STARTS_A_DAY, 429]);
    ok(`${MINE} leagues a person, ${STARTS_A_DAY} new ones a day from one address`);

    /* ---------------- a name that isn't allowed any more, and the picture */
    await LeagueMember.updateOne({ league: code, name: 'Sam' }, { $set: { name: 'fuck', days: [[today, 700, 'xxxxxxx']], last: today } });
    await League.updateOne({ _id: code }, { $set: { name: 'fuck' } });
    [league] = (await ask(anna)).leagues;
    assert.deepEqual([league.name, league.rows.some(({ name }) => name === 'fuck'), Boolean(row(league, 'Player'))], ['Player', false, true]);
    const card = await table(code);
    assert.deepEqual([card.code, card.you, card.count], [code, null, MOST]);
    assert.equal(await table('nothing'), null);
    ok('a name that breaks the rules later isn’t shown');

    server.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    console.log(`\n${done} proofs hold`);
    process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
