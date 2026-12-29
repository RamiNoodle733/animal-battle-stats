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
    assert.match(says('2 african elephants vs fancy rat'), /100 times out of 100/);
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
    assert.equal(await get('?q=gorilla%20vs%20lion', fossabot), fight);
    assert.equal(await get('?c=BigStreamer&u=Kestrel_9&q=gorilla%20vs%20lion'), fight);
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

// The other languages: data/tongues and lib/tongue-fight.mjs.
const CODES = fs.readdirSync(path.join(root, 'data', 'tongues')).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, 2));
const file = (code) => JSON.parse(fs.readFileSync(path.join(root, 'data', 'tongues', `${code}.json`), 'utf8'));
let there;
const loadAll = () => (there ??= (async () => {
    const [{ makeChatFight }, { fightDataIn }, { roster }] = await Promise.all([import('../astro/src/lib/chat-fight.mjs'), import('../astro/src/lib/chat-fight-data.mjs'), load()]);
    return Object.fromEntries(CODES.map((code) => {
        const data = fightDataIn(roster, file(code), code);
        const answer = makeChatFight(data, engine);
        return [code, { data, answer, lines: file(code).lines, names: file(code).names, says: (text, more = {}) => answer({ text, user: 'Kestrel_9', channel: 'BigStreamer', day, ...more }) }];
    }));
})());
const ASKED = {
    de: ['100 Männer gegen 1 Gorilla', 'gorilla gegen den löwen', '50 Wölfe vs Elefant', 'eisbär nilpferd', 'der Weiße Hai vs Orka'],
    es: ['100 hombres contra un gorila', 'el gorila vs leon', '50 lobos vs un elefante', 'oso polar hipopotamo', 'tiburón blanco contra orca'],
    fr: ['100 hommes contre un gorille', "l'ours polaire vs l'hippopotame", '50 loups contre un éléphant', 'gorille lion', 'requin vs orque'],
    it: ['100 uomini contro un gorilla', 'il leone contro la tigre', '50 lupi vs elefante', "l'orso polare vs l'ippopotamo", 'squalo vs orca'],
    ja: ['100人対ゴリラ', 'ゴリラ対ライオン', 'オオカミ50匹 vs ゾウ', '50匹のオオカミ vs トラ', 'シロクマ カバ'],
    pl: ['100 ludzi kontra goryl', 'goryl przeciwko lwu', '50 wilków vs słoń', '50 lwów przeciwko słoniowi', 'niedźwiedź polarny hipopotam'],
    pt: ['100 homens x 1 gorila', 'gorila x leão', '50 lobos contra um elefante', 'urso polar hipopótamo', 'tubarão vs orca'],
    ru: ['100 мужиков против 1 гориллы', 'горилла против льва', '50 волков vs слон', '22 волка против тигра', 'белый медведь бегемот']
};

test('every language: every animal by its name there and in English, and the fights people type', { skip }, async () => {
    const [all, { roster }] = await Promise.all([loadAll(), load()]);
    for (const [code, { says, names, lines }] of Object.entries(all)) {
        for (const { s, n } of roster) {
            for (const name of [names[s].name, n]) assert.deepEqual(says(`${name} vs ${name}`).animals, [s, s], `${code}: ${name}`);
        }
        const unknown = lines['I don’t know one of those animals.'];
        const typed = ['!fight 50 wolves vs elephant', '!fight polar bear vs hippo', '<b>you</b>!fight 100 men vs 1 gorilla', '<b>you</b>!fight gorilla vs lion'].map((line) => lines[line].split('!fight ')[1]);
        const help = lines['Try: gorilla vs lion, 100 men vs 1 gorilla, or @someone.'].replace(/^[^:：]+[:：]\s*/, '').split(/[,、]| (?:oder|o|ou|albo|или) @/).filter((part) => part.includes(' vs '));
        assert.equal(help.length, 2, `${code}: ${help}`);
        for (const text of [...typed, ...help, ...ASKED[code]]) {
            const said = says(text);
            assert.equal(said.animals.length, 2, `${code}: ${text} -> ${said.line}`);
            assert.ok(!said.line.includes(unknown) && said.won !== null, `${code}: ${text} -> ${said.line}`);
        }
        assert.deepEqual(says(ASKED[code][0]).animals, ['human', 'gorilla'], code);
        assert.match(says(ASKED[code][0]).line, /100/, code);
        assert.equal(says('gorilla vs lion').line, says(typed[3]).line, `${code}: the same in English`);
    }
});

test('every language: the bot says nothing in English, repeats nothing and fits in a message', { skip }, async () => {
    const [all, { DEALT, PAGE }, { FIGHT }] = await Promise.all([loadAll(), load(), import('../astro/src/lib/tongue-fight.mjs')]);
    for (const [code, { says, answer }] of Object.entries(all)) {
        const not = FIGHT[code].not.split(' ');
        assert.deepEqual(not.filter((slug) => !DEALT.includes(slug)), [], `${code}: nobody gets these anyway`);
        const crowd = new Set(Array.from({ length: 3000 }, (_, at) => answer({ user: `viewer${at}`, day }).animals[0]));
        assert.equal(crowd.size, DEALT.length - not.length, code);
        assert.deepEqual(not.filter((slug) => crowd.has(slug)), [], code);
        for (const [text, more] of [[''], ['', { user: 'bigstreamer' }], ['', { channel: '' }], ['', { user: '' }], ['@someone'], ['gorilla vs lion'], ['lion vs lion'], ['100 men vs gorilla'], ['gorilla'], ['20 lions'], ['zzbadword vs lion'], ['zz zz zz zzbadword'], ['@zzbadword'], ['$(queryescape )']]) {
            const { line } = says(text, more);
            const own = line.replace(/@?(?:Kestrel_9|big_?streamer)/gi, '').replace(/(?:No|Low|Mid|High|Extreme) diff|Double KO/g, '');
            assert.doesNotMatch(own, /\b(?:the|wins|has|have|today|against|try|out|left|you|who)\b|zzbad|[{}]|undefined|—/i, `${code}: ${text} -> ${line}`);
            assert.ok(line.endsWith(` ${PAGE}`) && line.length < 200, `${code}: ${line.length} letters: ${line}`);
        }
    }
});

test('?lang= picks the bot’s language, and anything else is English', { skip }, async () => {
    const [all, { data, says }, { handle }] = await Promise.all([loadAll(), load(), import('../edge/worker.mjs')]);
    const asked = [];
    const env = { ASSETS: { fetch: async ({ url }) => {
        const { pathname } = new URL(url);
        asked.push(pathname);
        return new Response(JSON.stringify(pathname === '/data/chat-fight.json' ? data : all[pathname.slice(-7, -5)].data));
    } } };
    const get = async (query) => (await handle(new Request(`https://animalbattlestats.com/api/fight${query}`), env)).text();
    for (const code of CODES) for (const lang of [code, code.toUpperCase(), `${code}-XX`]) assert.equal(await get(`?lang=${lang}&q=gorilla+vs+lion`), all[code].says('gorilla vs lion').line);
    for (const query of ['?', '?lang=en&', '?lang=xx&', '?lang=__proto__&', '?lang=../../secret&']) assert.equal(await get(`${query}q=gorilla+vs+lion`), says('gorilla vs lion'));
    assert.equal(asked.length, CODES.length + 1, 'each language is read once');
    // Nothing to read: the bot says so in the chat's language, too.
    const { FIGHT } = await import('../astro/src/lib/tongue-fight.mjs');
    const closed = { ASSETS: { fetch: async () => new Response('no') } };
    for (const code of CODES) assert.equal(await (await handle(new Request(`https://animalbattlestats.com/api/fight?lang=${code}`), closed)).text(), FIGHT[code].busy);
});
