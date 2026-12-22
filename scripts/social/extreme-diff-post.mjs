// The daily Extreme Diff post: a picture and a few words about the day that just ended, so it can
// never spoil the fights people are playing now.
//
//   node scripts/social/extreme-diff-post.mjs                       makes both, posts nothing
//   node scripts/social/extreme-diff-post.mjs --day 12              the same for an earlier day
//   node scripts/social/extreme-diff-post.mjs --check discord,x     asks each place whose keys these are
//   node scripts/social/extreme-diff-post.mjs --post discord,x --log posted.json
//                                                                   posts, once per day and place
//
// RamiNoodle733/ABS-PostBot holds the keys and runs the last one every evening.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { answers, canFight, dayNumber, deal } from '../../astro/src/lib/extreme-diff.mjs';
import { toModel } from '../../astro/src/scripts/fighter.js';
import { drawCard } from './extreme-diff-card.mjs';
import { X_ACCOUNT, discordCheck, toDiscord, toX, xCheck } from './send.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const engine = require('../../js/battle-engine.js');
const pools = require('../../data/extreme-diff-fighters.json');

export const LINK = 'https://animalbattlestats.com/extreme-diff';

// The last day that is over. Days are counted from 0 and shown from 1.
export const lastDay = (now) => dayNumber(now) - 1;

// The first line, about the day's biggest fight or the whole picture. Every answer is an extreme
// diff win, so each of these is true on any day.
const OPENERS = [
    ({ winner, loser }) => `${winner} beats ${loser}, extreme diff.`,
    ({ health }) => `Seven winners. ${health} HP between them.`,
    ({ winner, loser }) => `${winner} vs ${loser} goes to ${winner}, extreme diff.`,
    () => 'Everyone in this picture won. None of them are okay.',
    ({ winner, loser }) => `${loser} loses to ${winner}, extreme diff.`,
    ({ winner, loser, hp }) => `${winner} walks away from ${loser} with ${hp} HP.`,
    () => 'A win is a win.'
];

export function makePost(day, animals) {
    const bySlug = new Map(animals.map((animal) => [animal.s, animal]));
    const models = Object.fromEntries(['land', 'water'].map((arena) => [arena,
        new Map(animals.filter((animal) => canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));
    const who = (slug) => ({ slug, name: bySlug.get(slug).n, art: bySlug.get(slug).m });
    // The day's biggest animals go first: that is the fight people have an opinion on.
    const fights = answers(engine, models, deal(day, pools)).reverse()
        .map(({ slug, opponent, arena, hp }) => ({ arena, hp, winner: who(slug), loser: who(opponent) }));
    const [{ winner, loser, hp }] = fights;
    const health = fights.reduce((sum, fight) => sum + fight.hp, 0);
    const opener = OPENERS[day % OPENERS.length]({ winner: winner.name, loser: loser.name, hp, health });
    return {
        day: day + 1,
        link: LINK,
        text: `${opener}\n\nDay ${day + 1}’s closest wins in Extreme Diff. 7 new fights are up.`,
        alt: `Day ${day + 1}’s closest wins in Extreme Diff. ${fights.map((fight) => `${fight.winner.name} beats ${fight.loser.name} with ${fight.hp} HP left.`).join(' ')}`,
        card: { title: `Day ${day + 1}’s closest wins`, line: 'They all win. Barely.', footer: 'Today’s 7 fights are up', address: LINK.replace('https://', ''), fights }
    };
}

const PLACES = {
    discord: { keys: ['DISCORD_WEBHOOK_URL'], check: discordCheck, send: toDiscord },
    x: { keys: ['TWITTER_API_KEY', 'TWITTER_API_SECRET', 'TWITTER_ACCESS_TOKEN', 'TWITTER_ACCESS_SECRET'], check: xCheck, send: toX }
};

// Sends one post to one place, at most once. The record is saved before anything is sent, so a run
// that dies halfway is looked at by a person and never sent again by itself.
export async function postOnce(name, post, { record, save, env, request }) {
    const place = PLACES[name];
    const day = String(post.day);
    if (record.days?.[day]?.[name]) return `day ${day} is already on ${name}`;
    const missing = place.keys.filter((key) => !env[key]);
    if (missing.length) throw new Error(`${name} needs ${missing.join(', ')}`);
    if (name === 'x' && record.x?.account !== X_ACCOUNT) throw new Error(`run --check x first: these keys have not been confirmed as @${X_ACCOUNT}`);
    record.days ??= {};
    record.days[day] ??= {};
    record.days[day][name] = { started: new Date().toISOString() };
    await save(record);
    const sent = await place.send(post, env, request);
    Object.assign(record.days[day][name], sent);
    await save(record);
    return `day ${day} is on ${name}${sent.url ? `: ${sent.url}` : ''}`;
}

async function main() {
    const { values } = parseArgs({ options: {
        day: { type: 'string' }, from: { type: 'string', default: 'https://animalbattlestats.com' },
        out: { type: 'string', default: path.join(root, '.cache', 'extreme-diff-post') },
        log: { type: 'string' }, post: { type: 'string' }, check: { type: 'string' }
    } });
    const list = (names = '') => names.split(',').map((name) => name.trim()).filter(Boolean).map((name) => {
        if (!PLACES[name]) throw new Error(`unknown place: ${name}`);
        return name;
    });
    const [checks, places] = [list(values.check), list(values.post)];
    if (places.length && !values.log) throw new Error('--post needs --log, the file that remembers what went out');
    const record = values.log ? JSON.parse(await readFile(values.log, 'utf8').catch(() => '{}')) : {};
    const save = async (now) => { if (values.log) await writeFile(values.log, `${JSON.stringify(now, null, 2)}\n`); };

    for (const name of checks) {
        const owner = await PLACES[name].check(process.env);
        console.log(`${name}: ${owner}`);
        if (name === 'x') {
            if (owner !== X_ACCOUNT) throw new Error(`these X keys belong to @${owner}, not @${X_ACCOUNT}`);
            record.x = { account: owner, checked: new Date().toISOString().slice(0, 10) };
            await save(record);
        }
    }
    if (checks.length && !places.length) return;

    const last = lastDay(Date.now());
    const day = values.day ? Number(values.day) - 1 : last;
    if (last < 0) { console.log('No day is over yet, so there is nothing to show.'); return; }
    if (!Number.isInteger(day) || day < 0 || day > last) throw new Error(`pick a day from 1 to ${last + 1}: later ones are still being played`);

    // The live site's own numbers and photos, or a local build with --from dist.
    const online = /^https?:/.test(values.from);
    const load = async (file) => {
        if (!online) return readFile(path.join(root, values.from, file));
        const response = await fetch(new URL(file, values.from));
        if (!response.ok) throw new Error(`${file}: ${response.status}`);
        return Buffer.from(await response.arrayBuffer());
    };
    const post = makePost(day, JSON.parse(await load('/data/animals-lite.json')));
    const picture = await drawCard(post.card, load);
    await mkdir(values.out, { recursive: true });
    await Promise.all([
        writeFile(path.join(values.out, `day-${post.day}.jpg`), picture),
        writeFile(path.join(values.out, `day-${post.day}.txt`), `${post.text}\n\n${post.link}\n\nPicture description: ${post.alt}\n`)
    ]);
    console.log(`${post.text}\n\nSaved day-${post.day}.jpg and day-${post.day}.txt in ${values.out}`);

    let failed = false;
    for (const name of places) {
        try {
            console.log(await postOnce(name, { ...post, picture }, { record, save, env: process.env }));
        } catch (error) {
            failed = true;
            console.error(`Not posted on ${name}. ${error.message}`);
        }
    }
    if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
