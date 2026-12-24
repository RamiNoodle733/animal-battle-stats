'use strict';

// /api/fight on a running site, asked the way each chat bot asks: SITE=https://animalbattlestats.com for the live one.
// The bots ask from data centres, so this has to work from one of GitHub's machines too. What it says: test/chat-fight.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const BOTS = {
    Nightbot: ['?q=', { 'User-Agent': 'Nightbot-URL-Fetcher/0.0.3', 'Nightbot-User': 'name=kestrel_9&displayName=Kestrel_9&provider=twitch&providerId=1&userLevel=everyone', 'Nightbot-Channel': 'name=bigstreamer&displayName=BigStreamer&provider=twitch&providerId=2' }],
    StreamElements: ['?c=BigStreamer&u=Kestrel_9&q=', { 'User-Agent': 'StreamElements Bot' }],
    Fossabot: ['?q=', { 'User-Agent': 'Fossabot Web Proxy', 'x-fossabot-message-userdisplayname': 'Kestrel_9', 'x-fossabot-channeldisplayname': 'BigStreamer' }]
};
const ask = async (query, headers) => {
    const began = performance.now();
    const answer = await fetch(`${SITE}/api/fight${query}`, { headers });
    const said = await answer.text();
    assert.equal(answer.status, 200, `${answer.status}: ${said.slice(0, 200)}`);
    assert.match(answer.headers.get('content-type'), /^text\/plain/, said.slice(0, 200));
    return { said, ms: Math.round(performance.now() - began) };
};

test('every bot gets one line, for the chatter and for a fight', async () => {
    for (const [bot, [query, headers]] of Object.entries(BOTS)) {
        assert.match((await ask(query, headers)).said, /^@Kestrel_9 has the .+ today, BigStreamer has the .+ animalbattlestats\.com\/fight$/, bot);
        assert.match((await ask(`${query}gorilla+vs+lion`, headers)).said, /^Gorilla vs African Lion: The African Lion wins with \d+ HP left\. .+ animalbattlestats\.com\/fight$/, bot);
    }
});

test('the bot speaks the chat’s language', async () => {
    const lions = { de: ['Löwe', 'Löwe gewinnt'], es: ['león', 'Gana León'], fr: ['lion', 'Vainqueur'], it: ['leone', 'Vince Leone'], ja: ['ライオン', 'ライオンの勝ち'], pl: ['lew', 'Wygrywa Lew'], pt: ['leão', 'Venceu Leão'], ru: ['лев', 'Побеждает'] };
    for (const [code, [lion, wins]] of Object.entries(lions)) {
        const { said } = await ask(`?lang=${code}&q=${encodeURIComponent(`gorilla vs ${lion}`)}`, BOTS.Nightbot[1]);
        assert.ok(said.includes(wins) && said.endsWith(' animalbattlestats.com/fight'), `${code}: ${said}`);
    }
});

test('a hundred in a row, and not one of them is an error', async () => {
    const took = [];
    for (let left = 100; left > 0; left -= 5) took.push(...(await Promise.all(Array.from({ length: 5 }, (_, at) => ask(`?q=${left + at}+wolves+vs+polar+baer`, BOTS.Nightbot[1])))).map(({ ms }) => ms));
    took.sort((a, b) => a - b);
    console.log(`half of them within ${took[50]} ms, the slowest ${took.at(-1)} ms`);
    assert.ok(took.at(-1) < 4000, 'a bot waits a few seconds at most');
});
