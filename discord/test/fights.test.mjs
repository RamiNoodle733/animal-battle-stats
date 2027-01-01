import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { LADDER, NEVER_OURS, healthLeft, random } from '../../astro/src/lib/extreme-diff.mjs';
import { longDay } from '../../astro/src/lib/game-codes.mjs';
import { fight, gameRanking, MOST, packFight, packLink, packWords, resultWords } from '../../astro/src/lib/game-fight.mjs';
import { readMatchup } from '../../lib/challenge.mjs';
import { DAY, utcDay } from '../../lib/game-day.mjs';
import numbers from '../../data/game-numbers.json' with { type: 'json' };
import { fightMessage, suggestions } from '../src/fights.mjs';
import { appOf, connect } from '../src/setup.mjs';
import { APP, TOKEN, standIn, startWorker } from './stand-in.mjs';

// Read the page's full catalogue independently of the compact Worker build.
await build({
    stdin: { resolveDir: import.meta.dirname, contents: `
        export { ANIMAL_GAMES } from '../../astro/src/lib/animal-games.js';
        export { animals, guests, guestImage, oddsInWords } from '../../astro/src/lib/catalog.js';
        export { verdict, matchupHref, findPair } from '../../astro/src/lib/matchups.js';
    ` },
    outfile: fileURLToPath(new URL('../.build/test-site.mjs', import.meta.url)),
    bundle: true, format: 'esm', platform: 'node'
});
const site = await import('../.build/test-site.mjs');
const roster = new Map(site.animals.filter(a => !NEVER_OURS.includes(a.slug)).map(a => [a.slug, a]));
const commands = { feral: 'feral', savannah: 'savannahlife', pixel: 'pixelsavannah' };
const SITE = 'https://animalbattlestats.com';
const photo = a => {
    if (!a || a.slug === 'megalodon') return;
    const img = a.img || site.guestImage(a.slug);
    const src = (img?.variants[1] || img?.variants[0])?.src || site.guests[a.slug]?.image;
    return src && SITE + src;
};
const request = (name, args, focus) => ({
    name, options: Object.entries(args).map(([name, value]) => ({ name, value, focused: name === focus }))
});
function readReply(message, campaign, label = 'Watch the fight') {
    assert.deepEqual(message.allowed_mentions, { parse: [] });
    assert.equal(message.embeds.length, 1);
    const [embed] = message.embeds;
    assert.equal(embed.color, 0xf6b400);
    assert.ok(embed.title.length <= 256 && embed.description.length <= 4096 && embed.footer.text.length <= 2048);
    assert.doesNotMatch(JSON.stringify(message), /[\p{Extended_Pictographic}\u2014@]/u);
    const [row] = message.components;
    assert.equal(row.type, 1);
    assert.deepEqual(row.components.map(b => [b.type, b.style, b.label]), [[2, 5, label], [2, 5, 'Add it to your Discord']]);
    assert.equal(row.components[1].url, 'https://play.animalbattlestats.com/add');
    const url = new URL(row.components[0].url);
    assert.equal(url.origin, SITE);
    assert.ok(url.search.endsWith(`utm_source=discord&utm_medium=app&utm_campaign=${campaign}`));
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) url.searchParams.delete(key);
    return { url, embed };
}

// Run the actual, non-exported hash reader from the tier list, with two select boxes and no browser.
const page = readFileSync(new URL('../../astro/src/scripts/game-fight.js', import.meta.url), 'utf8');
const follow = page.match(/^function follow\(\) \{[\s\S]*?^\}/m)[0];
const openPair = new Function('location', 'animals', 'MOST', `
    const picks = [{}, {}], root = { dispatchEvent() {}, scrollIntoView() {} };
    let counts;
    function reset(value) { counts = value; }
    ${follow}
    follow();
    return [picks[0].value, picks[1].value, ...counts];
`);

for (const [code, name] of Object.entries(commands)) {
    test(`/${name} matches the page and reopens every ordered pair, including draws and packs`, t => {
        const game = site.ANIMAL_GAMES.find(g => g.code === code);
        const cards = numbers[code];
        const ranked = gameRanking(game.animals, cards);
        const slugs = new Set(ranked.map(a => a.slug));
        for (const a of ranked) {
            const found = suggestions(request(name, { first: a.name }, 'first'));
            assert.ok(found.some(c => c.name === a.name && c.value === a.slug));
            assert.ok(!NEVER_OURS.includes(a.slug));
            for (const b of ranked) for (const n of [1, 2, 8, MOST]) {
                const result = n === 1 ? fight(a, b) : packFight(b, a, n);
                const words = n === 1 ? resultWords(result, game.short, game.close) : packWords(result, n, game.short);
                const message = fightMessage(request(name, { first: a.slug, second: b.slug, how_many: n }));
                const { url, embed } = readReply(message, code);
                assert.deepEqual([embed.title, embed.description], [words.title, words.detail]);
                assert.equal(embed.thumbnail?.url, photo(result.winner?.animal));
                assert.ok(embed.author.name.startsWith(game.short + ' · '));
                for (const text of [longDay(a.read || cards.read), longDay(b.read || cards.read), 'Abilities not counted', 'Not made by the game’s makers']) {
                    assert.ok(embed.footer.text.includes(text), text);
                }
                const hash = n === 1 ? `#${a.slug}/${b.slug}` : packLink(b, a, n);
                assert.equal(url.href, SITE + '/tier-list/' + game.key + hash);
                assert.deepEqual(openPair(url, slugs, MOST), [a.slug, b.slug, n, 1]);
            }
        }
        t.diagnostic(`${ranked.length ** 2} ordered pairs each at 1, 2, 8 and ${MOST}.`);
    });
}

test('Pixel Savannah has two of eight Wolves standing, but seven lose', () => {
    const wolves = n => fightMessage(request('pixelsavannah', { first: 'Wolf', second: 'Elephant', how_many: n })).embeds[0];
    assert.equal(wolves(8).title, '8 Wolves win');
    assert.match(wolves(8).description, /^2 are still standing\./);
    assert.match(wolves(7).title, /^Elephant wins/);
});

test('/1v1 matches the compare page on 300 reproducible random pairs and published matchups', () => {
    const next = random('discord compare');
    const animals = [...roster.values()];
    const pick = () => animals[Math.floor(next() * animals.length)];
    const cases = new Map();
    while (cases.size < 300) {
        const a = pick(), b = pick();
        if (a !== b) cases.set(a.slug + '/' + b.slug, [a, b]);
    }
    for (const [a, b] of [...cases.values(), [roster.get('siberian-tiger'), roster.get('african-lion')], [roster.get('megalodon'), roster.get('orca')]]) {
        const { url, embed } = readReply(fightMessage(request('1v1', { first: a.slug, second: b.slug })), '1v1', 'See why');
        const result = site.verdict(a, b);
        const { label } = LADDER.find(step => healthLeft(result.odds) <= step.most);
        assert.equal(embed.title, result.draw ? 'It’s a draw' : `${result.winner.name} wins, ${label.toLowerCase()}`);
        assert.ok(embed.description.toLowerCase().startsWith(site.oddsInWords(result.odds) + '%'));
        assert.equal(embed.thumbnail?.url, photo(!result.draw && result.winner));
        assert.equal(url.href, SITE + site.matchupHref(a, b));
        if (url.pathname === '/compare') {
            const round = readMatchup(url.searchParams, roster);
            assert.deepEqual([round.a, round.b, round.arena], [a.slug, b.slug, 'neutral']);
        } else {
            const pair = site.findPair(url.pathname.split('/').at(-1));
            assert.deepEqual(new Set([pair.a, pair.b]), new Set([a, b]));
        }
    }
    for (const a of animals) assert.ok(suggestions(request('1v1', { first: a.name }, 'first')).some(c => c.value === a.slug));
    for (const slug of NEVER_OURS) {
        assert.ok(fightMessage(request('1v1', { first: slug, second: 'orca' })).error);
        assert.deepEqual(suggestions(request('1v1', { first: slug }, 'first')), []);
    }
    const draw = fightMessage(request('1v1', { first: 'orca', second: 'orca' }));
    assert.equal(draw.embeds[0].title, 'It’s a draw');
    assert.equal(draw.embeds[0].thumbnail, undefined);
    assert.equal(new URL(draw.components[0].components[0].url).pathname, '/stats/orca');
});

test('plain words mean the animal people mean, and people get a page of their own', () => {
    const title = (name, first, second) => fightMessage(request(name, { first, second }));
    for (const [first, second, match] of [
        ['tiger', 'lion', 'Siberian Tiger vs African Lion'], ['  LION ', 'sea-lion', 'African Lion vs Sea Lion'], ['shark', 'orca', 'Great White Shark vs Orca'],
        ['elephant', 'bear', 'African Elephant vs Grizzly Bear'], ['wolf', 'komodo', 'Gray Wolf vs Komodo Dragon']
    ]) assert.equal(title('1v1', first, second).embeds[0].author.name, match);
    assert.match(title('1v1', 'snake', 'lion').error, /^Which one\? /);
    assert.match(title('feral', 'bear', 'lion').error, /^Which one\? .*Grizzly Bear.*Polar Bear|Polar Bear.*Grizzly Bear/);
    assert.equal(title('feral', 'elephant', 'lion').embeds[0].author.name, 'FERAL · Asian Elephant vs African Lion');
    for (const word of ['human', 'Man', 'me']) assert.match(title('1v1', word, 'gorilla').error, /\/could-you-beat$/);
    assert.match(title('feral', 'human', 'lion').error, /^No match in FERAL/);
    for (const [typed, top] of [['li', 'African Lion'], ['lion', 'African Lion'], ['bear', 'Grizzly Bear'], ['ele', 'African Elephant'], ['gor', 'Gorilla']]) {
        assert.equal(suggestions(request('1v1', { first: typed }, 'first'))[0].name, top, typed);
    }
});

describe('signed interactions with the local Worker', () => {
    const host = 'http://localhost:8787';
    const duel = { command: 'feral', options: { first: 'tiger', second: 'lion' } };
    const typing = { command: '1v1', options: { first: '' }, focus: 'first' };
    const get = path => fetch(host + path);
    const counts = async () => (await (await get('/health')).json()).counts;
    let discord, worker, who = 1000;
    const player = () => discord.member(String(++who), 'Hidden', '@everyone');
    before(async () => {
        discord = await standIn();
        worker = await startWorker(discord);
    });
    after(async () => { worker?.stop(); await discord?.close(); });

    test('one bulk registration enables both installs, all three chat contexts and the direct install link', async () => {
        const env = { DISCORD_BOT_TOKEN: TOKEN, DISCORD_API: 'http://localhost:3333/api/v10' };
        const invite = await connect(env, await appOf(env), host);
        const redirect = await fetch(host + '/add?client_id=wrong', { redirect: 'manual' });
        assert.equal(redirect.status, 302);
        assert.equal(redirect.headers.get('location'), `https://discord.com/oauth2/authorize?client_id=${APP}`);
        assert.equal(invite, redirect.headers.get('location'));
        assert.deepEqual(discord.app.integration_types_config, {
            0: { oauth2_install_params: { scopes: ['applications.commands', 'bot'], permissions: '3072' } },
            1: { oauth2_install_params: { scopes: ['applications.commands'], permissions: '0' } }
        });
        assert.deepEqual(discord.calls.filter(c => c.route.endsWith('/commands')).map(c => c.method), ['PUT']);
        assert.deepEqual(discord.commands.map(c => c.name).sort(), ['1v1', 'extremediff', 'feral', 'pixelsavannah', 'savannahlife']);
        for (const command of discord.commands.filter(c => c.name !== 'extremediff')) {
            assert.deepEqual(command.integration_types, [0, 1]);
            assert.deepEqual(command.contexts, [0, 1, 2]);
            assert.deepEqual(command.options.slice(0, 2).map(o => [o.name, o.type, o.required, o.autocomplete]),
                [['first', 3, true, true], ['second', 3, true, true]]);
            const count = command.options[2];
            if (command.name === '1v1') assert.equal(count, undefined);
            else assert.deepEqual([count.name, count.type, !!count.required, count.min_value, count.max_value], ['how_many', 4, false, 1, MOST]);
        }
    });

    test('bad signatures fail before fights and autocomplete, and personal installs work without a server bot', async () => {
        const user = player();
        const key = generateKeyPairSync('ed25519').privateKey;
        for (const what of [duel, typing]) {
            const body = discord.interaction(user, what);
            assert.equal((await discord.post(body, discord.signed(body, { key }))).status, 401);
        }
        const before = discord.board().length;
        for (const where of [{}, { server: null }, { server: null, personal: false }, { server: null, context: 2 }, { personal: true }, { personal: true, external: false }]) {
            const answer = await discord.act(user, { ...duel, ...where });
            assert.equal(answer.type, 4);
            assert.equal(answer.data.flags, undefined);
            assert.doesNotMatch(JSON.stringify(answer), /Hidden|@everyone/);
            assert.deepEqual(answer.data, fightMessage(request('feral', duel.options)));
            assert.equal(discord.messages.at(-1).flags, where.external === false ? 64 : undefined);
        }
        assert.equal(discord.board().length, before + 5);
    });

    test('typing suggests prefixes first, excludes the first selection and does not spend a press', async t => {
        const user = player();
        const times = [];
        const timed = async what => {
            const start = performance.now();
            const answer = await discord.act(user, what);
            times.push(performance.now() - start);
            return answer;
        };
        const suggest = async (options, focus = 'first') => {
            const answer = await timed({ ...typing, server: null, focus, options });
            assert.equal(answer.type, 8);
            assert.ok(answer.data.choices.length <= 25);
            return answer.data.choices.map(c => c.name);
        };
        const empty = await suggest({ first: '' });
        assert.equal(empty.length, 25);
        assert.deepEqual(empty.slice(0, 2), ['Siberian Tiger', 'African Lion']);
        const names = await suggest({ first: 'TiGeR' });
        assert.equal(names[0], 'Siberian Tiger');
        assert.ok(names.indexOf('Tiger Shark') < names.indexOf('Goliath Tigerfish'));
        for (const first of ['siberian-tiger', 'Siberian Tiger']) {
            assert.ok(!(await suggest({ first, second: 'tiger' }, 'second')).includes('Siberian Tiger'));
        }
        // Both limits count by the minute, and a minute may end in the middle of this.
        let asked = 4, pressed = 0, limited;
        while ((await suggest({ first: '' })).length) assert.ok(++asked < 250);
        assert.ok(asked >= 120, `${asked} suggestions`);
        while ((limited = await timed({ ...duel, server: null })).data.embeds) assert.ok(++pressed < 50);
        assert.ok(pressed >= 20, `${pressed} presses`);
        times.sort((a, b) => a - b);
        t.diagnostic(`Local signed HTTP requests, including the stand-in: p95 ${times[Math.floor(times.length * .95)].toFixed(1)} ms, max ${times.at(-1).toFixed(1)} ms.`);
        assert.ok(times.at(-1) < 3000);
        assert.equal(limited.data.flags, 64);
        assert.match(limited.data.content, /^That was a lot of presses\.[^\n]+$/);
        assert.ok((await discord.act(player(), duel)).data.embeds);
    });

    test('one private line for ambiguous, missing and out-of-range choices, with no reflected input', async () => {
        const user = player();
        for (const [options, message] of [
            [{ first: 'bear', second: 'lion' }, /^(?=.*Grizzly Bear)(?=.*Polar Bear)/],
            [{ first: '@everyone', second: 'lion' }, /FERAL/], [{ first: 'lion' }, /FERAL/],
            ...[0, -1, 1.5, 51].map(how_many => [{ ...duel.options, how_many }, /1 to 50/])
        ]) {
            const { data } = await discord.act(user, { ...duel, options });
            assert.equal(data.flags, 64);
            assert.deepEqual(data.allowed_mentions, { parse: [] });
            assert.match(data.content, message);
            assert.doesNotMatch(data.content, /@|Hidden|\n/);
        }
        const { data } = await discord.act(user, { command: 'savannahlife', options: { first: 'lion', second: 'Lion' } });
        assert.equal(data.embeds[0].title, 'It’s a draw');
    });

    test('the reply survives a full store and a missing store binding', async () => {
        const user = player();
        for (const mode of ['full', 'down']) {
            await get(`/test/${mode}?${mode}=yes`);
            try {
                const answer = await discord.act(user, { command: 'pixelsavannah', options: { first: 'wolf', second: 'elephant', how_many: 8 } });
                assert.equal(answer.data.embeds[0].title, '8 Wolves win');
                assert.equal((await discord.act(user, typing)).data.choices.length, 25);
                if (mode === 'down') assert.equal(await counts(), null);
            } finally { await get(`/test/${mode}?${mode}=no`); }
        }
    });

    test('only daily command totals are stored, including zero days and rolling off after seven', async () => {
        const user = player();
        const at = (Math.floor(Date.now() / DAY) + 1.5) * DAY;
        const date = n => new Date(at + n * DAY).toISOString().slice(0, 10);
        await worker.travel(at - Date.now());
        await get('/test/empty');
        await discord.act(user, typing);
        for (const what of [duel, { ...duel, server: null }, { ...duel, command: '1v1', options: { first: 'orca', second: 'narwhal' } }]) {
            await discord.act(user, what);
        }
        const first = { extremediff: 0, feral: 2, savannahlife: 0, pixelsavannah: 0, '1v1': 1 };
        const usage = async () => (await get('/test/usage')).json();
        assert.deepEqual((await counts())[date(0)], first);
        assert.deepEqual(await usage(), [{ day: utcDay(at), command: '1v1', total: 1 }, { day: utcDay(at), command: 'feral', total: 2 }]);
        await worker.travel(at + 6 * DAY - Date.now());
        await discord.act(user, { ...duel, command: 'savannahlife', options: { first: 'lion', second: 'cheetah' } });
        const week = await counts();
        assert.deepEqual(Object.keys(week), [6, 5, 4, 3, 2, 1, 0].map(date));
        assert.deepEqual(week[date(0)], first);
        assert.equal(week[date(6)].savannahlife, 1);
        assert.ok(Object.values(week[date(3)]).every(n => n === 0));
        await worker.travel(at + 7 * DAY - Date.now());
        assert.equal((await counts())[date(0)], undefined);
        await get('/test/clean');
        assert.deepEqual(await usage(), [{ day: utcDay(at) + 6, command: 'savannahlife', total: 1 }]);
    });
});
