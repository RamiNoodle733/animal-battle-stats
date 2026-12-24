'use strict';

// You vs. your chat (/vs-chat): a chat message becomes the animal the viewer meant, ordinary talk never votes,
// the votes and the match add up, and no stream ever shows an answer to the day's own fights.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const pools = require('../data/extreme-diff-fighters.json');

const root = path.resolve(__dirname, '..');
const lite = path.join(root, 'dist', 'data', 'animals-lite.json');
const page = path.join(root, 'dist', 'vs-chat.html');
const built = { skip: !fs.existsSync(lite) && 'dist/ not built' };
const rules = import('../astro/src/lib/extreme-chat.mjs');
const daily = import('../astro/src/lib/extreme-diff.mjs');
const finder = async () => (await rules).makeFinder(JSON.parse(fs.readFileSync(lite, 'utf8')));

test('the computer picks a close win, and a worse one the further ahead it is', async () => {
    const { computerPicks } = await rules;
    const nearest = Array.from({ length: 40 }, (_, place) => ({ slug: `animal-${place}` }));
    const places = (ahead) => Array.from({ length: 200 }, (_, roll) => Number(computerPicks(nearest, ahead, () => roll / 200).slice(7)));
    const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
    const [behind, level, leading] = [-2, 0, 2].map((ahead) => middle(places(ahead)));
    assert.ok(behind < level && level < leading, `${behind} ${level} ${leading}`);
    assert.equal(computerPicks([]), null);
    for (const ahead of [-3, 0, 3]) assert.equal(computerPicks(nearest.slice(0, 1), ahead), 'animal-0', 'only one animal can win');
});

test('alone, the computer is easy to beat most of the time, and never when it’s far behind', async () => {
    const { computerAlone, NEVER_OURS } = await rules;
    const wins = Array.from({ length: 300 }, (_, place) => ({ slug: place % 7 ? `animal-${place}` : NEVER_OURS[0] }));
    const close = (ahead) => {
        let sharp = 0;
        for (let first = 0; first < 20; first += 1) for (let second = 0; second < 20; second += 1) {
            const rolls = [first / 20, second / 20];
            const slug = computerAlone(wins, ahead, () => rolls.shift());
            assert.ok(slug && !NEVER_OURS.includes(slug));
            if (Number(slug.slice(7)) < 20) sharp += 1;
        }
        return sharp / 400;
    };
    assert.deepEqual([close(1), close(0), close(-2)], [0, .15, .45]);
    for (const few of [1, 3, 20]) assert.ok(computerAlone(wins.slice(1, 1 + few), 0, () => .9), `${few} animals can win`);
    assert.equal(computerAlone([]), null);
});

test('today’s and tomorrow’s opponents never show up on a stream', async () => {
    const { dealForChat, ROUNDS } = await rules;
    const { deal, canFight } = await daily;
    assert.equal(typeof canFight, 'function');
    for (let day = 0; day < 400; day += 1) {
        const secret = new Set([day, day + 1].flatMap((date) => deal(date, pools)).map(({ slug }) => slug));
        const rounds = dealForChat(day * 7919, pools, day);
        assert.equal(rounds.length, ROUNDS);
        assert.equal(new Set(rounds.map(({ slug }) => slug)).size, ROUNDS, `day ${day}`);
        for (const { slug, arena } of rounds) {
            assert.ok(!secret.has(slug), `day ${day}: ${slug}`);
            assert.ok(pools[arena].includes(slug), `${slug} ${arena}`);
        }
    }
});

test('two matches in a row are different', async () => {
    const { dealForChat } = await rules;
    const seen = new Set(Array.from({ length: 200 }, (_, seed) => dealForChat(seed, pools, 5).map(({ slug }) => slug).join()));
    assert.ok(seen.size > 150, `${seen.size} different matches`);
});

test('what people type is the animal they mean', built, async () => {
    const find = await finder();
    const meant = {
        'hippo': 'hippopotamus', 'HIPPOOOOOO': 'hippopotamus', 'hippo hippo hippo': 'hippopotamus', 'Hippo!!!': 'hippopotamus', '!hippo': 'hippopotamus', '!vote polar bear': 'polar-bear',
        'bear': 'polar-bear', 'wolf': 'gray-wolf', 'wolves': 'gray-wolf', 'croc': 'saltwater-crocodile', 'gator': 'alligator', 'killer whale': 'orca', 'mountain lion': 'cougar',
        'pitbull': 'american-pit-bull-terrier', 'german shepard': 'german-shepherd', 'girrafe': 'giraffe', 'elefant': 'african-elephant', 'gorila': 'gorilla', 'honeybadger': 'honey-badger',
        'i say moose': 'moose', 'definitely a moose lol': 'moose', 'an emu': 'emu', 'komodo': 'komodo-dragon', 'great white': 'great-white-shark', 'octopus': 'octopus', 'geese': 'goose', 'black mamba': 'black-mamba',
        'hippos': 'hippopotamus', 'rhinos': 'rhinoceros', 'crocs': 'saltwater-crocodile', 'chimps': 'chimpanzee', 'grizzlies': 'grizzly-bear', 'great whites': 'great-white-shark', 'boa': 'boa-constrictor', 'ox': 'musk-ox',
        'brown bear': 'grizzly-bear', 'panda bear': 'giant-panda', 'saltwater croc': 'saltwater-crocodile', 'orangatang': 'orangutan', 'elephents': 'african-elephant', 'snow leopord': 'snow-leopard',
        // A word in front is not a part of the name, and a typo stays in its own word.
        'send lion': 'african-lion', 'use lion': 'african-lion', 'hey lion': 'african-lion', 'send in the bear': 'polar-bear', 'lets go with hippo': 'hippopotamus', 'tigr shark': 'tiger-shark', 'great wite shark': 'great-white-shark'
    };
    for (const [said, slug] of Object.entries(meant)) assert.deepEqual([find(said)?.slug, find(said)?.sure], [slug, true], said);
    // The last one named is the one they settled on.
    assert.deepEqual(find('lion no wait hippo'), { slug: 'hippopotamus', sure: false, before: [{ slug: 'african-lion', also: [] }] });
    assert.ok(find('bear').also.includes('grizzly-bear'));
    assert.deepEqual(find('lion').also, [], 'nobody who types “lion” means the sea lion');
});

test('ordinary chat never votes', built, async () => {
    const find = await finder();
    const talk = ['lol', 'gg', 'W', 'L', 'no way', 'KEKW', 'chat is this real', 'how is that 1 hp', 'what is this game called', 'LETS GOOO', 'read chat', 'you are so washed', 'https://x.com/lion', '@streamer hi', '🦛', '', '???', '1',
        'mouse', 'great', 'wild', 'king', 'money', 'house', 'ocean', 'storm', 'other', 'while', 'sharp', 'sleep', 'love', 'amazing', 'window', 'horn', 'group', 'north', 'butter', 'jack', 'sword', 'monster',
        'what the hell', 'godzilla', 'banger', 'what a banger', 'timer', 'the timer is so short', 'salam', 'bald', 'youre the goat', 'hes the goat fr', 'slots', 'squad', 'badges', 'orange', 'whole', 'hotter', 'loose', 'coon', 'fish', 'bird', 'king kong', 'spiderman', 'monkaS', 'PogChamp', 'OMEGALUL'];
    for (const said of talk) assert.equal(find(said), null, said);
});

test('every animal can be named in full, with or without its spaces', built, async () => {
    const find = await finder();
    for (const animal of JSON.parse(fs.readFileSync(lite, 'utf8'))) {
        for (const said of [animal.n, animal.n.toUpperCase(), animal.n.replace(/[\s-]+/g, '')]) assert.equal(find(said)?.slug, animal.s, said);
    }
});

test('one vote a person, the newest one, and never one that can’t fight', async () => {
    const { makeTally } = await rules;
    const tally = makeTally((slug) => (slug === 'orca' ? 'Can’t fight on land' : ''));
    const say = (person, slug, sure = true) => tally.say(person, person.toUpperCase(), { slug, sure });
    assert.ok(say('ann', 'moose') && say('bob', 'elk') && say('cat', 'elk') && say('dan', 'moose'));
    assert.equal(tally.people, 4);
    // Level on votes: the one that reached the number first.
    assert.deepEqual(tally.ranking().map(({ slug, count }) => [slug, count]), [['elk', 2], ['moose', 2]]);
    assert.ok(say('bob', 'moose'));
    assert.deepEqual(tally.ranking().map(({ slug, count }) => [slug, count]), [['moose', 3], ['elk', 1]]);
    assert.ok(!say('bob', 'elk', false), 'an animal in passing doesn’t replace a real vote');
    assert.ok(!say('eve', 'orca') && !say('eve', 'orca') && !say('fay', 'orca'));
    assert.ok(!say('gus', 'orca', false), 'nor is it turned away out loud');
    assert.deepEqual(tally.turnedAway(), [{ slug: 'orca', why: 'Can’t fight on land', count: 2 }]);
    assert.equal(tally.people, 4);
    assert.equal(tally.ranking()[0].name, 'ANN', 'credited to whoever said it first');
});

test('a vote goes to the animal that can fight, not to the one it has to beat', built, async () => {
    const { makeTally } = await rules;
    const find = await finder();
    const used = new Set(['polar-bear', 'moose']);
    const tally = makeTally((slug) => (slug === 'raven' ? 'That’s who it has to beat' : used.has(slug) ? 'Chat already used it' : ''), 'raven');
    assert.equal(tally.say('a', 'A', find('emu barely beats the raven')), 'emu');
    assert.equal(tally.say('b', 'B', find('bear')), 'kodiak-bear', 'the next bear, when the first one already fought');
    assert.equal(tally.say('c', 'C', find('moose')), '');
    assert.equal(tally.say('d', 'D', find('raven')), '');
    assert.deepEqual(tally.turnedAway().map(({ slug, why }) => [slug, why]), [['moose', 'Chat already used it'], ['raven', 'That’s who it has to beat']]);
    // In a sentence about the opponent, "bear" is the opponent.
    const kodiak = makeTally((slug) => (slug === 'kodiak-bear' ? 'That’s who it has to beat' : ''), 'kodiak-bear');
    assert.equal(kodiak.say('a', 'A', find('can a lion beat a bear')), 'african-lion');
});

test('the best answer in chat is found even when nobody else voted for it', async () => {
    const { bestVoter, makeBoard } = await rules;
    const points = { moose: 1, elk: 97, orca: 0 };
    const voters = [{ person: 'a', name: 'A', slug: 'moose', at: 1 }, { person: 'b', name: 'B', slug: 'elk', at: 3 }, { person: 'c', name: 'C', slug: 'elk', at: 2 }, { person: 'd', name: 'D', slug: 'orca', at: 4 }];
    assert.equal(bestVoter(voters, (slug) => points[slug]).name, 'C');
    assert.equal(bestVoter(voters.slice(3), (slug) => points[slug]), null);
    const board = makeBoard();
    board.add(voters, (slug) => points[slug]);
    board.add([{ person: 'a', name: 'A2', slug: 'elk' }], (slug) => points[slug]);
    assert.deepEqual(board.top(2).map(({ name, points: total }) => [name, total]), [['A2', 98], ['B', 97]]);
    assert.equal(board.size, 4);
    // Everybody on a phone is told how they did: A has 98, B and C share second, D's orca lost.
    assert.deepEqual(board.all().map(({ person, points: total, place }) => [person, total, place]), [['a', 98, 1], ['b', 97, 2], ['c', 97, 2], ['d', 0, 4]]);
    // Through the browser's storage and back, when the streamer reloads the page.
    assert.deepEqual(makeBoard(JSON.parse(JSON.stringify(board.entries()))).all(), board.all());
});

test('first to four, and seven rounds always end it', async () => {
    const { roundWinner, score, WINS } = await rules;
    assert.equal(roundWinner({ points: 80 }, { points: 20 }), 'you');
    assert.equal(roundWinner({ points: 0 }, { points: 1 }), 'chat');
    assert.equal(roundWinner({ points: 0 }, { points: 0 }), 'tie');
    const round = (you, chat) => ({ you: { points: you }, chat: { points: chat }, winner: roundWinner({ points: you }, { points: chat }) });
    const sweep = Array.from({ length: WINS }, () => round(90, 10));
    assert.equal(score(sweep.slice(1)).over, false);
    assert.deepEqual(score(sweep), { you: 4, chat: 0, points: { you: 360, chat: 40 }, over: true, winner: 'you' });
    // Three rounds each and a tie: the points decide.
    const close = [round(90, 10), round(10, 90), round(90, 10), round(10, 95), round(90, 10), round(10, 90), round(50, 50)];
    assert.equal(score(close.slice(0, 6)).winner, null);
    assert.equal(score(close).winner, 'chat');
    assert.equal(score(Array.from({ length: 7 }, () => round(0, 0))).winner, 'tie');
});

test('the jokes are short, lowercase and clean', async () => {
    const { ALL_LINES, shareText, whyText } = await rules;
    for (const line of ALL_LINES) {
        assert.ok(line.length <= 60, line);
        assert.equal(line, line.toLowerCase());
        assert.doesNotMatch(line, /\b(damn|hell|crap|god|bet|gambl|kill|dead|die|date|sexy|drunk|beer)\b/);
    }
    assert.equal(shareText({ you: 2, chat: 4, winner: 'chat' }, 'Moss', { name: 'kevin', points: 312 }), 'EXTREME DIFF: Moss 2 - 4 chat\nchat won\nbest in chat: kevin, 312 points');
    // Level on rounds: the screen and the copied score both say that points decided it.
    const level = { you: 2, chat: 2, points: { you: 163, chat: 104 }, winner: 'you' };
    assert.equal(whyText(level, 'You'), 'Tied on rounds, so points decide it: You 163, chat 104');
    assert.equal(shareText(level, 'me'), 'EXTREME DIFF: me 2 - 2 chat\ni won on points');
    assert.equal(shareText({ ...level, winner: 'chat' }, 'Moss'), 'EXTREME DIFF: Moss 2 - 2 chat\nchat won on points');
    assert.equal(whyText({ ...level, winner: 'tie' }, 'You'), 'Same rounds, same points.');
    assert.equal(shareText({ ...level, winner: 'tie' }, 'me'), 'EXTREME DIFF: me 2 - 2 chat\nnobody won');
    assert.equal(whyText({ ...level, you: 4 }, 'You'), '');
});

test('Twitch can only be asked to read chat, and its key never reaches our servers', async () => {
    const { TWITCH_CLIENT_ID } = await rules;
    assert.match(TWITCH_CLIENT_ID, /^([a-z0-9]{30})?$/, 'the public client id, or nothing');
    const source = fs.readFileSync(path.join(root, 'astro', 'src', 'scripts', 'twitch-chat.js'), 'utf8');
    assert.deepEqual([...source.matchAll(/scope: '([^']+)'/g)].map(([, scope]) => scope), ['user:read:chat']);
    assert.deepEqual([...new Set([...source.matchAll(/(?:https|wss):\/\/([^/'`]+)/g)].map(([, host]) => host))].sort(), ['api.twitch.tv', 'eventsub.wss.twitch.tv', 'id.twitch.tv']);
    assert.doesNotMatch(source, /localStorage|client_secret|\/api\//);
    // The key that renews it goes to Twitch's sign-in and nowhere else, and it's gone with the tab.
    assert.deepEqual(source.split('\n').filter((line) => /grant_type: 'refresh_token'/.test(line)).map((line) => line.includes('fetch(`${ID}/token`')), [true]);
    assert.match(source, /sessionStorage\.setItem/);
});

test('the built page explains itself and is in the sitemap', { skip: !fs.existsSync(page) && 'dist/ not built' }, async () => {
    const html = fs.readFileSync(page, 'utf8');
    const { TWITCH_CLIENT_ID } = await rules;
    for (const said of ['You vs. your chat', 'First to 4', 'You take the round', 'animalbattlestats.com/extreme-diff']) assert.ok(html.includes(said), said);
    assert.ok(/won with \d+ HP left/.test(html));
    // Nothing promises Twitch before it can connect.
    if (!TWITCH_CLIENT_ID) {
        assert.doesNotMatch(html.match(/<meta name="description" content="([^"]+)"/)[1], /Twitch/);
        assert.ok(!fs.readFileSync(path.join(root, 'dist', 'privacy.html'), 'utf8').includes('id="twitch"'));
    }
    assert.ok(fs.readFileSync(path.join(root, 'dist', 'sitemap.xml'), 'utf8').includes('https://animalbattlestats.com/vs-chat<'));
    assert.ok(fs.readFileSync(path.join(root, 'dist', 'llms.txt'), 'utf8').includes('/vs-chat'));
});

test('the computer never sends in a pig by itself', async () => {
    const { computerPicks, NEVER_OURS } = await rules;
    const nearest = ['warthog', 'wild-boar', 'lion', 'giant-forest-hog', 'tiger', 'moose'].map((slug) => ({ slug }));
    for (const ahead of [-3, 0, 2]) for (let roll = 0; roll < 1; roll += 0.05) assert.ok(!NEVER_OURS.includes(computerPicks(nearest, ahead, () => roll)));
    assert.equal(computerPicks([{ slug: 'warthog' }]), null);
});
