'use strict';

// !fight in a stream's chat: what the bot says (astro/src/lib/chat-fight.mjs) and how the bots ask (edge/chat-fight.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../js/battle-engine.js');

const root = path.join(__dirname, '..');
const built = path.join(root, 'dist', 'data', 'animals-lite.json');
const skip = !fs.existsSync(built) && 'dist/ isn’t built';
const day = '2026-12-24';
let ready;
const load = () => (ready ??= (async () => {
    const [{ makeChatFight, DEALT, PAGE }, { fightData }] = await Promise.all([import('../astro/src/lib/chat-fight.mjs'), import('../astro/src/lib/chat-fight-data.mjs')]);
    const roster = JSON.parse(fs.readFileSync(built, 'utf8'));
    const data = fightData(roster);
    const answer = makeChatFight(data, engine);
    return { roster, data, DEALT, PAGE, answer, says: (text, more = {}) => answer({ text, user: 'Kestrel_9', channel: 'BigStreamer', day, ...more }).line };
})());

test('two animals: the names, the winner, the health it has left and our address', { skip }, async () => {
    const { says, PAGE } = await load();
    assert.match(says('gorilla vs lion'), /^Gorilla vs African Lion: The African Lion wins with \d{1,2} HP left\. \w+ diff\. /);
    for (const same of ['gorilla v lion', 'GORILLA VS. LION?', 'silverback versus lions', 'gorilla, lion', 'gorilla x lion', 'gorilla lion', 'gorila vs lion', 'a gorilla vs the lion', '  gorilla   vs   lion ']) assert.equal(says(same), says('gorilla vs lion'), same);
    assert.match(says('great white shark orca'), /^Great White Shark vs Orca: /);
    assert.match(says('lion vs lion'), /It’s a tie/);
    assert.ok(says('gorilla vs lion').endsWith(` ${PAGE}`));
});

test('a crowd: 100 men and a gorilla', { skip }, async () => {
    const { says } = await load();
    assert.match(says('100 men vs 1 gorilla'), /^100 Humans vs Gorilla: The (100 Humans win|Gorilla wins) \d{1,2} times out of 100\. /);
    assert.match(says('5x wolves vs tiger'), /^5 Gray Wolves vs Siberian Tiger: /);
    assert.match(says('9999999 army ants vs elephant'), /^1,000,000 Army Ants vs African Elephant: /, 'as many as the Versus page takes');
    assert.match(says('10 lions'), /Against 10 African Lions: /);
});

test('everybody has one animal a day, the same in every chat', { skip }, async () => {
    const { answer, says, DEALT } = await load();
    const [mine] = answer({ text: '', user: 'Kestrel_9', channel: 'BigStreamer', day }).animals;
    assert.deepEqual(answer({ text: '@someone', user: 'kestrel_9', channel: 'another', day }).animals[0], mine);
    assert.deepEqual(answer({ text: '@KESTREL_9', user: 'someone', channel: 'another', day }).animals[1], mine);
    const days = new Set(Array.from({ length: 20 }, (_, at) => answer({ user: 'Kestrel_9', day: `2027-01-${String(at + 1).padStart(2, '0')}` }).animals[0]));
    assert.ok(days.size > 14, `${days.size} different animals in 20 days`);
    const crowd = new Set(Array.from({ length: 3000 }, (_, at) => answer({ user: `viewer${at}`, day }).animals[0]));
    assert.equal(crowd.size, DEALT.length, 'every one of them is dealt to somebody');
    assert.match(says(''), /^@Kestrel_9 has the .+ today, BigStreamer has the /);
    assert.match(says('', { user: 'bigstreamer' }), /Who in chat can beat an? /);
    assert.equal(says('@BigStreamer'), says(''));
});

test('the bot never repeats what somebody typed', { skip }, async () => {
    const { says, PAGE } = await load();
    for (const typed of ['@zzbadword', 'zzbadword', 'zzbadword vs lion', 'lion vs zzbadword', 'you are a zzbadword', '@zzbadword is a zzbadword', '/ban zzbadword', 'https://zzbadword.example', '100 zzbadword', '<b>zzbadword</b>', 'zzbadword '.repeat(80)]) {
        const said = says(typed);
        assert.ok(!/zzbad/i.test(said), `${typed} -> ${said}`);
        assert.ok(said.endsWith(PAGE));
    }
    // The chatter's own name is a real account's, and still only its letters get through.
    assert.match(says('', { user: '/timeout me <b>' }), /^@timeoutmeb has the /);
});

test('nobody is called something that is also an insult, and every animal exists', { skip }, async () => {
    const { roster, DEALT } = await load();
    const known = new Map(roster.map((animal) => [animal.s, animal]));
    for (const slug of DEALT) {
        assert.ok(known.has(slug), slug);
        assert.doesNotMatch(slug, /gorilla|orangutan|chimp|bonobo|baboon|monkey|macaque|gibbon|mandrill|lemur|pig|\bhog|-hog|boar|rat\b|dog|cow|bull\b|donkey|snake|viper|cobra|whale|hippo|elephant|walrus|sloth|vulture|hyena|jackal|skunk|raccoon|black|turkey|cougar|beaver|camel|buffalo/, slug);
    }
    assert.equal(new Set(DEALT).size, DEALT.length);
});

test('it always fits in a chat message', { skip }, async () => {
    const { says, roster } = await load();
    const longest = [...roster].sort((a, b) => b.n.length - a.n.length).slice(0, 12).map(({ n }) => n);
    const user = 'W'.repeat(25);
    for (const typed of ['', '@someone', 'what', ...longest, ...longest.map((name) => `1000000 ${name} vs 999999 ${longest[0]}`)]) {
        const said = says(typed, { user, channel: user });
        assert.ok(Buffer.byteLength(said) < 300, `${Buffer.byteLength(said)} bytes: ${said}`);
    }
});

test('the address, asked the way each bot asks', { skip }, async () => {
    const { data, says } = await load();
    const [{ handle }, { chatFight }] = await Promise.all([import('../edge/worker.mjs'), import('../edge/chat-fight.mjs')]);
    let asked = 0;
    const env = { ASSETS: { fetch: async () => { asked += 1; return new Response(JSON.stringify(data)); } } };
    const get = async (query, headers = {}) => {
        const answer = await handle(new Request(`https://animalbattlestats.com/api/fight${query}`, { headers }), env);
        assert.equal(answer.status, 200);
        assert.match(answer.headers.get('content-type'), /^text\/plain/);
        assert.equal(answer.headers.get('cache-control'), 'no-store');
        return answer.text();
    };
    const fight = says('gorilla vs lion');
    const nightbot = { 'Nightbot-User': 'name=kestrel_9&displayName=Kestrel_9&provider=twitch&providerId=1&userLevel=everyone', 'Nightbot-Channel': 'name=bigstreamer&displayName=BigStreamer&provider=twitch&providerId=2' };
    const fossabot = { 'x-fossabot-message-userdisplayname': 'Kestrel_9', 'x-fossabot-channeldisplayname': 'BigStreamer' };
    assert.equal(await get('?q=gorilla+vs+lion'), fight);
    assert.equal(await get('?q=gorilla%20vs%20lion', nightbot), fight);
    const today = /^@Kestrel_9 has the .+ today, BigStreamer has the /;
    assert.match(await get('?q=', nightbot), today);
    assert.match(await get('?q=', fossabot), today);
    assert.match(await get('?c=BigStreamer&q=%24%28queryescape%20%29&u=Kestrel_9'), today, 'StreamElements with nothing after !fight');
    assert.match(await get(''), /^You have the /);
    assert.equal(asked, 1, 'the animals are read once');
    const broken = await chatFight(new Request('https://animalbattlestats.com/api/fight'), { ASSETS: { fetch: async () => new Response('no', { status: 500 }) } }, new URL('https://animalbattlestats.com/api/fight'));
    assert.equal(broken.status, 200);
    assert.match(await broken.text(), /Try again soon/);
});

test('in seven other languages: its animals, its words, nobody insulted', { skip }, async () => {
    const [{ roster, DEALT, answer, PAGE }, { makeChatFight }, { fightData }, { FIGHT_TONGUES, fightTongue }] = [await load(), ...(await Promise.all(['chat-fight', 'chat-fight-data', 'chat-fight-tongues'].map((name) => import(`../astro/src/lib/${name}.mjs`))))];
    const typed = {
        de: ['löwe gegen eisbär', 'Löwe vs Eisbär. Sieger: Eisbär, ', '100 männer vs ein gorilla', '100 Menschen vs Gorilla. Sieger: '], es: ['león contra oso polar', 'León africano vs Oso polar. Gana: ', '100 hombres vs un gorila', '100 humanos vs Gorila. Gana: '],
        fr: ['le lion contre l’ours polaire', 'Lion d\'Afrique vs Ours polaire. Vainqueur : ', '100 hommes vs 1 gorille', '100 humains vs Gorille. Vainqueur : '], it: ['leone contro orso polare', 'Leone vs Orso polare. Vince: ', '100 uomini vs gorilla', '100 umani vs Gorilla. Vince: '],
        pl: ['lew kontra niedźwiedź polarny', 'Lew afrykański vs Niedźwiedź polarny. Wygrywa: ', '100 ludzi vs goryl', '100 ludzi vs Goryl. Wygrywa: '], pt: ['leão contra urso polar', 'Leão vs Urso-polar. Vence: ', '100 homens vs 1 gorila', '100 humanos vs Gorila. Vence: '],
        ru: ['лев против белый медведь', 'Африканский лев vs Белый медведь. Побеждает: ', '3 мужика vs горилла', '3 человека vs Горилла. Побеждает: ']
    };
    const people = Array.from({ length: 400 }, (_, index) => `viewer_${index}`);
    const files = {};
    for (const code of Object.keys(FIGHT_TONGUES)) {
        const file = JSON.parse(fs.readFileSync(path.join(root, 'data', 'tongues', `${code}.json`), 'utf8'));
        const data = files[code] = fightData(roster, code, file);
        const local = makeChatFight(data, engine, code);
        const says = (text, more = {}) => local({ text, user: 'Kestrel_9', channel: 'BigStreamer', day, ...more }).line;
        const [two, twoSaid, crowd, crowdSaid] = typed[code];
        assert.ok(says(two).startsWith(twoSaid), `${code}: ${says(two)}`);
        assert.ok(says(crowd).startsWith(crowdSaid), `${code}: ${says(crowd)}`);
        assert.equal(says('lion vs polar bear'), says(two), `${code}: English names work too`);
        assert.equal(local({ text: 'lion vs polar bear' }).won, answer({ text: 'lion vs polar bear' }).won);
        for (const text of ['', '@someone', 'gorilla', 'what is this', 'xyzzyx vs lion', 'lion vs lion', '9999999 army ants vs elephant', '$(queryescape )']) {
            const said = says(text, { user: 'W'.repeat(25), channel: 'M'.repeat(25) });
            assert.ok(said.endsWith(` ${PAGE}`) && !/[{}]|undefined|xyzzyx|someone/.test(said) && Buffer.byteLength(said) < 400, `${code}, ${text}: ${said}`);
        }
        assert.doesNotMatch(says(''), / (?:has|the|today|wins) /);
        // Whoever has an animal in an English chat has the same one here, unless its name is an insult here.
        const dealt = people.map((user) => [answer({ user, day }).animals[0], local({ user, day }).animals[0]]);
        assert.ok(dealt.filter(([there, here]) => there === here).length > 330, code);
        for (const [, here] of dealt) assert.ok(DEALT.includes(here));
        for (const word of file.never) assert.ok(!Object.hasOwn(data.names, word.replaceAll(' ', '')), `${code}: ${word}`);
    }
    const dealtIn = (code) => new Set(people.flatMap((user) => ['24', '25', '26'].map((date) => makeChatFight(files[code], engine, code)({ user, day: `2026-12-${date}` }).animals[0])));
    assert.ok(!dealtIn('fr').has('badger') && !dealtIn('de').has('goose') && !dealtIn('it').has('rabbit') && dealtIn('de').has('badger'));

    // The bot's line names the language, and what no language has is English.
    const { handle } = await import('../edge/worker.mjs');
    const { data: english } = await load();
    const asked = [];
    const env = { ASSETS: { fetch: async ({ url }) => { const { pathname } = new URL(url); asked.push(pathname); return new Response(JSON.stringify(files[/-(\w\w)\.json$/.exec(pathname)?.[1]] || english)); } } };
    const get = async (query) => (await handle(new Request(`https://animalbattlestats.com/api/fight${query}`), env)).text();
    assert.match(await get('?lang=de&q=gorilla+vs+l%C3%B6we'), /^Gorilla vs Löwe\. Sieger: Löwe, noch \d+ HP\. /);
    assert.match(await get('?lang=pt-BR&q=gorila+vs+le%C3%A3o'), /^Gorila vs Leão\. Vence: Leão, /);
    assert.match(await get('?lang=xx&q=gorilla+vs+lion'), /^Gorilla vs African Lion: The /);
    assert.match(await get('?q=gorilla+vs+lion'), /^Gorilla vs African Lion: The /);
    assert.deepEqual(asked, ['/data/chat-fight-de.json', '/data/chat-fight-pt.json', '/data/chat-fight.json'], 'each file is read once');
    assert.deepEqual(['de', 'DE-at', 'pt-br', 'en', 'ja', '', null, 'constructor'].map(fightTongue), ['de', 'de', 'pt', 'en', 'en', 'en', 'en', 'en']);
});
