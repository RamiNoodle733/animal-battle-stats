// The whole Worker over HTTP, against a stand-in for Discord: two players through a full day, and
// everything that can go wrong on the way.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createRequire } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';
import { dayNumber, dayStart } from '../../astro/src/lib/extreme-diff-day.mjs';
import { canFight, closest, deal } from '../../astro/src/lib/extreme-diff.mjs';
import { appOf, connect } from '../src/setup.mjs';
import { APP, CHANNEL, SERVER, TOKEN, standIn, startWorker } from './stand-in.mjs';

const require = createRequire(import.meta.url);
const extreme = require('../../lib/extreme.js');
const engine = require('../../js/battle-engine.js');
const pools = require('../../data/extreme-diff-fighters.json');
const animals = require('../.build/fighters.json');
const fighters = extreme.fightersOf(animals);

const HOST = 'http://localhost:8787';
const MINUTE = 60000, DAY = 24 * 60 * MINUTE;
let discord, worker, alex, sam;

before(async () => { discord = await standIn(); worker = await startWorker(discord); });
after(async () => { worker?.stop(); await discord?.close(); });

// Each test gets a day of its own, noon UTC, and two new players.
let days = 0;
const today = () => dayNumber(discord.now());
beforeEach(async () => {
    days += 1;
    await worker.travel(dayStart(dayNumber(Date.now()) + days) + DAY / 2 - Date.now());
    alex = discord.member(`4000000000000001${days}`, 'Alex');
    sam = discord.member(`4000000000000002${days}`, 'Sam');
    await fetch(`${HOST}/test/full?full=no`);
    Object.assign(discord, { messages: [], calls: [], rules: [] });
});

const command = (user) => discord.act(user, { command: 'extremediff' });
const press = (user, button, message = discord.board().at(-1)) => discord.act(user, { button: `${button}:${today()}`, message: message.id });
const linkIn = (answer) => new URLSearchParams(new URL(answer.data.components[0].components[0].url).hash.slice(1)).get('t');
const playLink = async (user) => linkIn(await press(user, 'play'));
const api = async (path, body) => {
    const response = await fetch(HOST + path, { method: 'POST', body: JSON.stringify(body) });
    return { status: response.status, ...(await response.json()) };
};
const step = (link, name, more) => api(`/api/play/${name}`, { link, ...more });

// Seven animals that may enter today, `skip` places down the list of close wins so players differ.
function picksFor(day, skip = 0) {
    const used = [];
    for (const { slug, arena } of deal(day, pools)) used.push(closest(engine, fighters[arena], slug, arena, used, skip + 1).at(-1).slug);
    return used;
}
async function finish(link, picks) {
    let last;
    for (const [round, pick] of picks.entries()) {
        await step(link, 'open', { round });
        last = await step(link, 'pick', { round, pick });
        assert.equal(last.status, 200, last.error);
    }
    return last;
}

test('only requests signed by Discord get in', async () => {
    const ping = JSON.stringify({ type: 1 });
    const other = generateKeyPairSync('ed25519').privateKey;
    const stamp = (ms) => String(Math.floor((discord.now() + ms) / 1000));
    const refused = {
        'no signature': {}, 'someone else’s key': discord.signed(ping, { key: other }), 'another body': discord.signed('{"type":2}'),
        'ten minutes old': discord.signed(ping, { stamp: stamp(-10 * MINUTE) }), 'not hex': { ...discord.signed(ping), 'X-Signature-Ed25519': 'zz' }
    };
    for (const [why, headers] of Object.entries(refused)) assert.equal((await discord.post(ping, headers)).status, 401, why);
    assert.equal(discord.calls.length, 0);
});

test('the bot’s token sets everything up: the command, the address, the words and the picture', async () => {
    const env = { DISCORD_BOT_TOKEN: TOKEN, DISCORD_API: 'http://localhost:3333/api/v10' };
    await assert.rejects(appOf({ ...env, DISCORD_BOT_TOKEN: 'an old one' }), /Reset Token/);
    const app = structuredClone(await appOf(env));
    assert.deepEqual([app.id, app.verify_key], [APP, discord.publicKey]);
    // Discord won't take an address that doesn't answer it, and says so.
    await assert.rejects(connect(env, app, 'http://localhost:3999'), /400 .*could not be verified/);
    const invite = new URL(await connect(env, app, HOST, 'data:image/png;base64,AAAA'));
    assert.equal(invite.href, `https://discord.com/oauth2/authorize?client_id=${APP}`);
    const daily = discord.commands.find(({ name }) => name === 'extremediff');
    assert.deepEqual([daily.contexts, daily.integration_types], [[0], [0]]);
    assert.equal(discord.app.interactions_endpoint_url, `${HOST}/interactions`);
    assert.equal(discord.app.integration_types_config[0].oauth2_install_params.permissions, '3072');
    assert.match(discord.app.description, /animalbattlestats\.com/);
    assert.deepEqual([discord.app.icon, discord.app.bot.avatar], ['data:image/png;base64,AAAA', 'data:image/png;base64,AAAA']);
    // The next release does it all again, and leaves a picture or words the owner picked alone.
    Object.assign(discord.app, { description: 'My words', icon: 'mine' });
    discord.app.bot.avatar = 'mine too';
    await connect(env, structuredClone(await appOf(env)), HOST, 'data:image/png;base64,BBBB');
    assert.deepEqual([discord.app.description, discord.app.icon, discord.app.bot.avatar, discord.commands.length], ['My words', 'mine', 'mine too', 5]);
    // The page that says whether it is up names its settings and never shows them.
    const health = await (await fetch(`${HOST}/health`)).text();
    assert.ok(health.includes('DISCORD_BOT_TOKEN') && !health.includes(TOKEN) && !health.includes(discord.publicKey));
});

test('health shares a ten-minute cache, even on failure, and returns only install counts', async () => {
    const health = async () => (await (await fetch(HOST + '/health')).json()).installs;
    const calls = () => discord.calls.filter(c => c.method === 'GET' && c.route === '/applications/@me').length;
    const start = discord.shift;
    discord.rules.push(
        { method: 'GET', match: /^\/applications\/@me$/, times: 1, delay: 50, status: 200,
            body: { approximate_user_install_count: 0, approximate_guild_count: 4, approximate_user_authorization_count: 9, extra: 'private' } },
        { method: 'GET', match: /^\/applications\/@me$/, times: 1, status: 429, body: { retry_after: 0 } },
        { method: 'GET', match: /^\/applications\/@me$/, times: 1, status: 200,
            body: { approximate_user_install_count: 7, approximate_guild_count: 'unknown' } }
    );
    const expected = { people: 0, servers: 4 };
    assert.deepEqual(await Promise.all([health(), health()]), [expected, expected]);
    await worker.travel(start + 9 * MINUTE);
    assert.deepEqual(await health(), expected);
    assert.equal(calls(), 1);
    await worker.travel(start + 10 * MINUTE);
    assert.equal(await health(), null);
    await worker.travel(start + 19 * MINUTE);
    assert.equal(await health(), null);
    assert.equal(calls(), 2);
    await worker.travel(start + 20 * MINUTE);
    assert.deepEqual(await health(), { people: 7, servers: null });
    assert.equal(calls(), 3);
});

test('pressing or sending without end is cut off, for that player only', async () => {
    await command(alex);
    const answers = [];
    for (let index = 0; index < 24; index += 1) answers.push(await press(alex, 'board'));
    assert.equal(answers[0].type, 7);
    assert.match(answers.at(-1).data.content, /lot of presses/);
    assert.equal(answers.at(-1).data.flags, 64, 'only the player sees it');
    assert.equal((await press(sam, 'board')).type, 7);
    const link = await playLink(sam);
    const statuses = await Promise.all(Array.from({ length: 70 }, () => step(link, 'state').then(({ status }) => status)));
    assert.equal(statuses[0], 200);
    assert.ok(statuses.includes(429));
    const kim = discord.member(`4500000000000000${days}`, 'Kim');
    assert.equal((await step(await playLink(kim), 'state')).status, 200);
    // Something huge is turned away before it is read.
    assert.equal((await fetch(`${HOST}/api/play/state`, { method: 'POST', body: 'x'.repeat(200000) })).status, 413);
});

test('a full store: everyone is told, nothing saved is lost, and the game goes on afterwards', async () => {
    await command(alex);
    const link = await playLink(alex);
    const picks = picksFor(today());
    await step(link, 'open', { round: 0 });
    await step(link, 'pick', { round: 0, pick: picks[0] });
    await step(link, 'open', { round: 1 });
    await fetch(`${HOST}/test/full?full=yes`);
    const lost = await step(link, 'pick', { round: 1, pick: picks[1] });
    assert.deepEqual([lost.status, /can’t save/.test(lost.error)], [503, true]);
    assert.equal((await step(link, 'state')).results.length, 1, 'what was saved can still be read');
    const elsewhere = await discord.act(sam, { command: 'extremediff', server: '200000000000000003', channel: '300000000000000003' });
    assert.deepEqual([elsewhere.data.flags, /can’t save/.test(elsewhere.data.content)], [64, true]);
    assert.equal(discord.board().length, 1);
    await fetch(`${HOST}/test/full?full=no`);
    assert.deepEqual((await step(link, 'pick', { round: 1, pick: picks[1] })).results.map(({ slug }) => slug), picks.slice(0, 2));
});

test('an emptied store: the message in the channel stays the board, and old links start over', async () => {
    await command(alex);
    const link = await playLink(alex);
    await finish(link, picksFor(today()));
    await fetch(`${HOST}/test/empty`);
    assert.equal((await step(link, 'state')).results.length, 0);
    const s = await playLink(sam);
    await finish(s, picksFor(today(), 2));
    assert.equal((await step(s, 'send')).message, 'updated');
    assert.equal(discord.board().length, 1);
    assert.ok(discord.board()[0].content.includes('**Sam**'));
});

test('a board can move, then stays where it is for ten minutes', async () => {
    await command(alex);
    const start = discord.shift;
    const move = async (user, channel) => {
        const asked = await discord.act(user, { command: 'extremediff', channel });
        return discord.act(user, { button: asked.data.components[0].components[1].custom_id, message: 'x', channel });
    };
    assert.ok(!(await move(alex, '300000000000000011')).data.flags);
    for (let tries = 0; discord.board().length > 1 && tries < 20; tries += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    const again = await move(sam, '300000000000000012');
    assert.deepEqual([again.data.flags, /just moved/.test(again.data.content)], [64, true]);
    assert.deepEqual(discord.board().map(({ channel }) => channel), ['300000000000000011']);
    await worker.travel(start + 11 * MINUTE);
    assert.ok(!(await move(sam, '300000000000000012')).data.flags);
});

test('one message a day in each server, however often it is asked for', async () => {
    const body = discord.interaction(alex, { command: 'extremediff' });
    await discord.act(alex, null, body);
    await discord.act(alex, null, body); // Discord sending the very same request again
    await Promise.all([command(sam), command(alex)]);
    assert.equal(discord.board().length, 1);
    const words = discord.board()[0].content;
    for (const { slug } of deal(today(), pools)) assert.ok(words.includes(animals.find((animal) => animal.s === slug).n), slug);
    assert.deepEqual(discord.board()[0].allowed_mentions, { parse: [] });
    const direct = await discord.act(alex, { command: 'extremediff', server: null });
    assert.equal(direct.data.flags, 64);
    assert.equal(discord.board().length, 1);
});

test('two players through a full day: private links, no spoilers, scores by the site’s own replay', async () => {
    await command(alex);
    const [a, s] = [await playLink(alex), await playLink(sam)];
    const before = await step(a, 'state');
    assert.deepEqual(before.rounds, deal(today(), pools));
    const [good, fair] = [picksFor(today()), picksFor(today(), 3)];

    const alexDone = await finish(a, good);
    assert.equal(alexDone.score, extreme.replay({ day: today(), picks: good }, fighters).score);
    assert.equal(alexDone.answers.length, 7);
    assert.deepEqual(alexDone.board, []); // nobody has sent a result yet
    assert.equal((await step(a, 'send')).message, 'updated');

    // Sam is halfway. Nothing tells him what Alex picked or what the best answers were.
    for (const round of [0, 1, 2]) {
        await step(s, 'open', { round });
        const seen = await step(s, 'pick', { round, pick: fair[round] });
        assert.deepEqual([seen.answers, seen.board, seen.score], [undefined, undefined, undefined]);
        assert.deepEqual(seen.results.map(({ slug }) => slug), fair.slice(0, round + 1));
    }
    assert.equal((await step(s, 'send')).status, 409);
    const nameOf = (slug) => animals.find((animal) => animal.s === slug).n;
    for (const slug of good.filter((one) => !before.rounds.some((round) => round.slug === one))) assert.ok(!discord.board()[0].content.includes(nameOf(slug)), slug);

    await finish(s, fair);
    const done = await step(s, 'send');
    assert.deepEqual(done.board.map(({ name, you, score }) => [name, you, score]), [['Alex', false, alexDone.score], ['Sam', true, extreme.replay({ day: today(), picks: fair }, fighters).score]]);
    assert.equal(JSON.stringify(done).includes(alex), false); // no Discord ids go to a browser
    assert.equal(discord.board().length, 1);
    const words = discord.board()[0].content;
    assert.match(words, new RegExp(`🥇 \\*\\*Alex\\*\\* ${alexDone.score}`));
    assert.match(words, new RegExp(`🥈 \\*\\*Sam\\*\\* ${done.score}`));
});

test('a made-up score, player or server is ignored, and a link can’t be edited', async () => {
    await command(alex);
    const link = await playLink(alex);
    const lie = { score: 700, user: sam, server: '999', name: 'Sam', day: 0 };
    for (const [round, pick] of picksFor(today(), 5).entries()) {
        await step(link, 'open', { round, ...lie });
        await step(link, 'pick', { round, pick, ...lie });
    }
    const { score, board } = await step(link, 'send', lie);
    assert.equal(score, extreme.replay({ day: today(), picks: picksFor(today(), 5) }, fighters).score);
    assert.ok(score < 700);
    assert.deepEqual(board.map(({ name, score: shown }) => [name, shown]), [['Alex', score]]);

    const [body, signature] = link.split('.');
    const forged = Buffer.from(Buffer.from(body, 'base64url').toString().replace(alex, sam)).toString('base64url');
    for (const bad of [`${forged}.${signature}`, body, '', 'a.b', null]) assert.equal((await step(bad, 'state')).status, 401);
});

test('a pick is final, even when it is sent twice', async () => {
    await command(alex);
    const link = await playLink(alex);
    const picks = picksFor(today());
    assert.equal((await step(link, 'pick', { round: 0, pick: picks[0] })).status, 409, 'the clock must be running');
    await step(link, 'open', { round: 0 });
    // The same request twice at once, then a change of mind.
    await Promise.all([1, 2].map(() => step(link, 'pick', { round: 0, pick: picks[0] })));
    const { results } = await step(link, 'pick', { round: 0, pick: picks[1] });
    assert.deepEqual(results.map(({ slug }) => slug), [picks[0]]);

    await step(link, 'open', { round: 1 });
    const { slug, arena } = deal(today(), pools)[1];
    const misfit = animals.find((animal) => !canFight(animal, arena)).s;
    for (const pick of [picks[0], slug, misfit, 'unicorn', 42, undefined]) assert.equal((await step(link, 'pick', { round: 1, pick })).status, 400, String(pick));
    assert.equal((await step(link, 'open', { round: 3 })).status, 409);
    for (const round of [-1, 7, 1.5, 'x']) assert.equal((await step(link, 'open', { round })).status, 400);
    assert.equal((await step(link, 'state')).results.length, 1);
});

test('one result a day for each player, in every server they play in', async () => {
    await command(alex);
    await finish(await playLink(alex), picksFor(today()));
    const elsewhere = { server: '200000000000000002', channel: '300000000000000002' };
    await discord.act(alex, { command: 'extremediff', ...elsewhere });
    const there = await discord.act(alex, { button: `play:${today()}`, message: discord.board().at(-1).id, ...elsewhere });
    assert.match(there.data.content, /You scored/);
    const sent = await step(linkIn(there), 'send');
    assert.equal(sent.board.length, 1);
    assert.ok(!discord.board()[0].content.includes('**Alex**'), 'the first server’s board is its own');
    assert.ok(discord.board()[1].content.includes('**Alex**'));
    // Sending it again and again costs nothing: Cloudflare's free plan counts every write.
    const written = async () => (await fetch(`${HOST}/test/written`)).text();
    const before = await written();
    for (let times = 0; times < 3; times += 1) assert.equal((await step(linkIn(there), 'send')).message, 'updated');
    assert.equal(await written(), before);
});

test('two players finishing at the same moment both end up on the board', async () => {
    await command(alex);
    const crowd = [alex, sam, ...['Kim', 'Lee', 'Mia', 'Noa'].map((name, index) => discord.member(`4100000000000000${days}${index}`, name))];
    const links = [];
    for (const [index, user] of crowd.entries()) {
        links.push(await playLink(user));
        await finish(links.at(-1), picksFor(today(), index));
    }
    // Discord is slow with the first edit and quick after that: without a queue the oldest one would land last.
    discord.rules = [{ method: 'PATCH', match: /messages/, delay: 700, times: 1 }];
    const answers = await Promise.all(links.map((link) => step(link, 'send')));
    assert.deepEqual(answers.map(({ message }) => message), crowd.map(() => 'updated'));
    for (const name of ['Alex', 'Sam', 'Kim', 'Lee', 'Mia', 'Noa']) assert.ok(discord.board()[0].content.includes(`**${name}**`), name);
    assert.equal(discord.board().length, 1);
    assert.ok(discord.calls.filter(({ method }) => method === 'PATCH').length <= 3, 'waiting edits are shared');
});

test('leaving halfway: finished fights are kept, and the clock keeps running', async () => {
    await command(alex);
    const link = await playLink(alex);
    const picks = picksFor(today());
    await step(link, 'open', { round: 0 });
    await step(link, 'pick', { round: 0, pick: picks[0] });
    const { clock } = await step(link, 'open', { round: 1 });
    assert.ok(clock > 28000 && clock <= 30000);
    const start = discord.shift;
    await worker.travel(start + 12000);
    const back = await step(link, 'open', { round: 1 });
    assert.ok(back.clock > 16000 && back.clock <= 18100, 'opening it again doesn’t restart the clock');
    // A pick that spent 15 seconds on a bad connection still counts. A minute late, the fight is lost.
    await worker.travel(start + 45000);
    assert.equal((await step(link, 'pick', { round: 1, pick: picks[1] })).results[1].slug, picks[1]);
    await step(link, 'open', { round: 2 });
    await worker.travel(start + 45000 + 2 * MINUTE);
    const late = await step(link, 'pick', { round: 2, pick: picks[2] });
    assert.deepEqual([late.results.length, late.results[2].slug, late.results[2].grade], [3, null, 'none']);
    assert.match((await press(alex, 'play')).data.content, /waiting where you left it/);
    await worker.travel(start + 3 * 60 * MINUTE);
    assert.equal((await step(link, 'open', { round: 3 })).results.length, 3);
});

test('the same Discord invite opens the device date on either side of midnight', async () => {
    const day = today();
    await command(alex);
    const link = await playLink(alex);
    for (const [offset, expected] of [[360, day], [-780, day + 1]]) {
        const response = await fetch(HOST + '/api/play/state', {
            method: 'POST', headers: { 'X-Clock': String(offset) }, body: JSON.stringify({ link })
        });
        const state = await response.json();
        assert.equal(state.day, expected);
        assert.equal(state.open, true);
    }
});

test('without a device clock the day changes at midnight UTC', async () => {
    const day = today();
    await command(alex);
    const [a, s] = [await playLink(alex), await playLink(sam)];
    const midnight = dayStart(day + 1) - Date.now();
    await worker.travel(midnight - 20000);
    await step(a, 'open', { round: 0 });
    await worker.travel(midnight + 5000);
    // Alex had started and may finish. Sam hadn't, and yesterday is closed to him.
    const picks = picksFor(day);
    assert.equal((await step(a, 'pick', { round: 0, pick: picks[0] })).results[0].slug, picks[0]);
    assert.equal((await step(s, 'state')).open, false);
    assert.equal((await step(s, 'open', { round: 0 })).status, 409);
    for (const round of [1, 2, 3, 4, 5, 6]) {
        await step(a, 'open', { round });
        await step(a, 'pick', { round, pick: picks[round] });
    }
    assert.equal((await step(a, 'send')).message, 'updated');
    assert.match(discord.board()[0].content, /\*\*Alex\*\*/);
    // Pressing Play on yesterday's message posts the new day, with new fights and an empty board.
    await discord.act(sam, { button: `play:${day}`, message: discord.board()[0].id });
    assert.equal(discord.board().length, 2);
    assert.ok(discord.board()[1].content.includes(`day ${day + 2}`) && !discord.board()[1].content.includes('**Alex**'));
    const fresh = await step(await playLink(alex), 'state');
    assert.deepEqual([fresh.day, fresh.results.length, fresh.open], [day + 1, 0, true]);
    assert.notDeepEqual(fresh.rounds, deal(day, pools));
    // Eleven minutes later even a started game is over.
    const late = discord.member(`4200000000000000${days}`, 'Late');
    await worker.travel(midnight + DAY - 20000);
    const link = await playLink(late);
    await step(link, 'open', { round: 0 });
    await worker.travel(midnight + DAY + 11 * MINUTE);
    assert.equal((await step(link, 'open', { round: 1 })).status, 409);
    days += 2;
});

test('when Discord won’t edit, is busy, or the message is gone', async () => {
    await command(alex);
    const link = await playLink(alex);
    await finish(link, picksFor(today()));
    discord.rules = [{ method: 'PATCH', match: /messages/, status: 403 }];
    assert.equal((await step(link, 'send')).message, 'blocked');
    assert.ok(!discord.board()[0].content.includes('**Alex**'));
    assert.equal((await press(sam, 'board')).type, 7); // the button needs no permission
    assert.ok(discord.board()[0].content.includes('**Alex**'));
    discord.rules = [{ method: 'PATCH', match: /messages/, status: 429, body: { retry_after: 0.3 }, times: 1 }];
    assert.equal((await step(link, 'send')).message, 'updated');
    discord.rules = [];
    discord.messages = [];
    assert.equal((await step(link, 'send')).message, 'posted');
    assert.equal(discord.board()[0].channel, CHANNEL);
    // Moving the board leaves one message, in the new place.
    const moved = await discord.act(sam, { command: 'extremediff', channel: '300000000000000009' });
    await discord.act(sam, { button: moved.data.components[0].components[1].custom_id, message: 'x', channel: '300000000000000009' });
    for (let tries = 0; discord.board().length > 1 && tries < 20; tries += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepEqual(discord.board().map(({ channel }) => channel), ['300000000000000009']);
});

test('names can’t ping, format or break the board', async () => {
    const rude = discord.member(`4300000000000000${days}`, 'x', '@everyone **[a](http://b)**');
    await command(rude);
    const link = await playLink(rude);
    await finish(link, picksFor(today()));
    await step(link, 'send');
    assert.ok(discord.board()[0].content.includes('**\\@everyone \\*\\*\\[a\\]\\(http\\://b\\)\\*\\***'));
    // A server where everybody plays still fits in one message, and on one page.
    for (let index = 0; index < 45; index += 1) {
        const user = discord.member(`44${days}000000000000${100 + index}`, 'x', `${'_'.repeat(29)}${index}`);
        const theirs = await playLink(user);
        for (let round = 0; round < 7; round += 1) { await step(theirs, 'open', { round }); await step(theirs, 'pick', { round, pick: null }); }
        await step(theirs, 'send');
    }
    assert.ok(discord.board()[0].content.length <= 2000, String(discord.board()[0].content.length));
    assert.match(discord.board()[0].content, /and \d+ more/);
    const { board, more } = await step(link, 'state');
    assert.deepEqual([board.length, more, board[0].you, board[0].place, board[1].place, board.at(-1).place], [40, 6, true, 1, 2, 2]);
});

test('an Activity player is whoever Discord says, in the server Discord says', async () => {
    await command(alex);
    const instance = `i-${days}-gc-${SERVER}-${CHANNEL}`;
    const enter = (user, more = {}) => {
        discord.codes.set(`code-${user}`, user);
        return api('/api/activity', { code: `code-${user}`, instance, ...more });
    };
    assert.equal((await enter(alex)).status, 401, 'no such Activity is running');
    discord.instances.set(instance, { application_id: APP, instance_id: instance, location: { kind: 'gc', guild_id: SERVER, channel_id: CHANNEL }, users: [alex] });
    assert.equal((await enter(sam)).status, 401, 'Sam isn’t in it');
    assert.equal((await api('/api/activity', { code: 'invented', instance })).status, 401);
    assert.equal((await enter(alex, { instance: '../../users/@me' })).status, 400);
    const { link } = await enter(alex, { user: sam, server: '999' });
    await finish(link, picksFor(today()));
    assert.deepEqual((await step(link, 'send')).board.map(({ name }) => name), ['Alex']);
    assert.match((await press(alex, 'play')).data.content, /You scored/, 'the same game as in the browser');
    discord.instances.set(instance, { location: { kind: 'pc', channel_id: CHANNEL }, users: [alex] });
    assert.equal((await enter(alex)).status, 400, 'a private call has no server board');
});

test('with ACTIVITY on, Play opens the Activity and a browser stays possible', async () => {
    const approved = await startWorker(discord, { port: 8788, vars: { ACTIVITY: 'on', DISCORD_CLIENT_SECRET: '' } });
    try {
        await approved.travel(discord.shift);
        discord.worker = 'http://localhost:8788';
        await command(alex);
        const buttons = discord.board()[0].components[0].components.map(({ label, custom_id: id }) => [label, id.split(':')[0]]);
        assert.deepEqual(buttons, [['Play', 'launch'], ['Play in a browser', 'play'], ['Refresh board', 'board']]);
        assert.deepEqual(await press(alex, 'launch'), { type: 12 });
        assert.match((await press(alex, 'play')).data.components[0].components[0].url, /^http:\/\/localhost:8788\/#t=/);
        // Without the app's client secret nobody can be signed in there, so Discord isn't even asked.
        const asked = discord.calls.length;
        assert.equal((await fetch('http://localhost:8788/api/activity', { method: 'POST', body: '{"code":"a","instance":"b"}' })).status, 404);
        assert.equal(discord.calls.length, asked);
    } finally {
        discord.worker = HOST;
        approved.stop();
    }
});

test('everything is deleted after 30 days', async () => {
    const start = discord.shift;
    await command(alex);
    const link = await playLink(alex);
    await finish(link, picksFor(today()));
    await step(link, 'send');
    const clean = async () => (await (await fetch(`${HOST}/test/clean`)).json()).due;
    await worker.travel(start + 30 * DAY);
    assert.ok(await clean() > Date.now(), 'the cleaning is planned without anyone playing');
    assert.equal((await step(link, 'state')).results.length, 7);
    await worker.travel(start + 31 * DAY);
    await clean();
    assert.equal((await step(link, 'state')).results.length, 0);
    days += 31;
});
