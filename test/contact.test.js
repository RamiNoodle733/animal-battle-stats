'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { contactIn, postWarning, nameWarning } = require('../astro/src/lib/contact.mjs');
const { listAnimals } = require('../lib/canonical-animals');

const found = {
    email: [
        'fin@example.com', 'fin [at] example (dot) com', 'fin at example dot com',
        'fin gmail com', 'fin at gmail dot com', 'f i n [at] e x a m p l e (dot) c o m',
        'fín(AT)example[dot]com', 'fin\u200B@example.com', 'fin @ example . com'
    ],
    phone: [
        '555-0123', '(555) 0123', '555.0124', '+1 (212) 555-0125', '555 01 26', '5550127',
        'five five five zero one two eight', 'five 55 zero 12 nine', '５５５０１３０',
        '555\u200d0131', '5\ufe0f\u20e35\ufe0f\u20e35\ufe0f\u20e30132', '[555] [0133]',
        '5 5 5 0 1 3 4', '555-01-35', '5-5-5-0-1-3-6'
    ],
    link: [
        'http://example.com', 'https://example.com/abc', 'www.example', 'example dot gg',
        'example (dot) xyz', 'example.fun/path', 'youtu.be/abc', 'example.com.au', 'abcanimalbattlestats.com',
        'animalbattlestats.com.example.com', 'example.co.uk', 'www.example.com',
        ...'com net org gg io tv co ly app xyz link site online info edu gov'.split(' ').map(end => 'example.' + end)
    ],
    handle: [
        '@orca', 'my snap is', 'snap: x', 'insta x_y', 'ig:', 'sc:', 'add me on discord',
        'add me', 'dm me', 'text me', 'hmu', 'whats ur snap', 'give me your number',
        'my discord is', 'my roblox user is', 'friend me on roblox', 'follow me on tiktok',
        'my username on steam is', 'my s n a p is', 'my s.n.a.p is', 'MY $náp IS', 'my sn@p is',
        'my dís\u200bcord is', 'what’s your instagram', 'tell me your snap',
        ...'Snapchat Instagram Discord TikTok WhatsApp Telegram Facebook Messenger Twitter X YouTube Twitch Roblox Fortnite Epic Xbox PlayStation PSN Steam Minecraft Kik FaceTime Skype Zoom'.split(' ').map(app => 'my ' + app + ' is'),
        'my Google Chat is'
    ],
    address: ['123 Main Street', '45 oak ave', '14 blue hill lane', '88 south fern rd'],
    age: ["I'm 9", 'im only 11', 'I am eleven years old', 'as a 10 year old', 'I turned 12',
        "I'm in 4th grade", '5th grader here', 'i am four', 'I’m seventeen', 'I just turned 15'],
    school: ['I go to Pine Elementary', 'my school is Fern Hill', 'my name is Fin Reed', 'I attend Fern Hill Academy']
};
const safe = [
    '3000 lbs', '1 HP', '12-3', '540 of 700', '2 lions vs 100 hyenas', '1000000 ants', '1,000,000 ants',
    '10 000 000 bees', 'vs 1 billion ants', '10-0 10-0 10-0 9-1', 'I got 700, 650 and 540',
    'i got 7 7 7 7 7 7 7', '1990, 2010 and 2020', '2026-12-28', '12/28/2026', '100 200 300 400',
    'bite force 16460 N', '3.5 m tall', "who's here from tiktok", 'saw this on youtube',
    'we have a discord?', 'snapping turtle', 'the croc snaps it in half', 'oh snap', 'add me to the leaderboard',
    'add the honey badger', 'call me crazy but the goose wins', 'text says 97', "I'm 9-0", "I'm 5 for 7",
    'im 10 times stronger', "I'm 100% sure", "i'm 2 points away", "i'm 6'2", 'my lion is 9 years old',
    'a 9 year old lion', 'I go to school with a goose', '2nd street racer', '1 lion way stronger',
    '3 bears on the road', '5 st bernards', 'lion.The bear', 'gg', "I'm level 9", '@ me when the hippo loses',
    'animalbattlestats.com', 'www.animalbattlestats.com', 'https://animalbattlestats.com/vote',
    'http://play.animalbattlestats.com/path', 'my name is Fin', 'my name is Fin and I like geese',
    "I'm 18", 'I am three', 'I am 10 points behind', 'on xbox', 'snap the branch', 'Steam games',
    'I play minecraft', 'a lion at the zoo', '50000', 'two plus two', 'what is a twitch', 'long live the hippo',
    'my school team won', 'add me to that list', 'a dot on the map', 'I saw a 12 year old bear'
];

// What people really write about animal fights, and what a pattern can take for a phone number, a street or somebody's handle.
const talk = [
    '10 wolves win either way', 'gorilla wins 9 times out of 10 either way', '1000 ants take 1st place', '5 lions have no way', 'lion x 3',
    'wolf x 10 beats the bear', 'saw this on tiktok 2 days ago', 'came from tiktok', 'i watched it on youtube 5 times', 'a croc would snap me in half',
    'call me old fashioned but the tiger wins', 'call me when the gorilla wins', 'please add me to the game', 'epic 10/10', 'epic 100kg gorilla',
    'im 12 points behind', 'i am 5 wins ahead', "i'm 10 levels up", 'im 7 for 7 today', 'i got 7 of 7', 'i am 6 foot tall',
    'im 6ft and 180 pounds i can beat a goose', "i'm 100% sure", 'i am 4 rounds in', 'a lion is 12 years old at most', 'my cat is 7 years old',
    'my dog is 12', 'elephants live 70 years', 'the snake is 20 feet long and 200 lbs', '1,000,000 ants vs 1 elephant', '2 vs 1 is not fair',
    'score was 412, 388, 501, 467', 'my name is on the leaderboard', 'my name is not bob', 'the boa beat the python 99 times out of 100',
    'snap turtle bite force is crazy', 'discord is down lol', 'is there a discord', 'you should make a discord', 'add a discord server please',
    'do you have a youtube channel', 'roblox game is fire', 'the roblox game is 10/10', 'i play this at school', 'we did this in school',
    'my teacher showed us this', 'my school blocked it', 'high school level question', 'a middle school of fish', 'school of 200 fish',
    'my high score is 512', 'i am in 3rd place', 'im in 4th place now', 'i was 2nd grade material', '5th grade bully lion', '1 bear on the road',
    '2 lions cross the street', '3 hyenas in the way', 'a lion 1 on 1 any place', '100 men vs 1 gorilla no way', '50 rats go all the way',
    'user name ideas', 'what does my username say', 'give me your animal', 'give me your best shot', 'tell me your pick',
    'my number 1 is the honey badger', 'my number one pick', 'call me later alligator', 'text wall', 'x', 'epic', 'x2', 'lion.wins', 't.rex', 'no.way',
    'lol.ok', 'gg.wp', 'the end.but wait', 'wait.what', 'ok.so the lion', '3.5 tons', 'v2.0', '24/7', '2026-12-27', '12/27/2026', '9:30 pm',
    '555 pounds', '1200 psi', 'weighs 13,000 pounds and runs 25 mph', '1-0 2-1 3-2', '100 000 ants', 'ratio 1:1000', 'im 10x better',
    'i am 8 feet away from the bear', 'if i was 12 feet tall', 'as a 10 year fan', 'as a 5 star chef', '900-1600 lbs', 'a polar bear is 900-1600',
    '1400-1500 pounds', '1000000 rats', '99999999 ants', '5000000 people', '1 000 000 000 ants', 'top 10 from 2010-2020'
];
const names = [
    'epic_lion', 'Epic_Wolf', 'epicgamer12', 'x_lion_x', 'X_Tiger', 'dark_x_lion', 'xX_Lion_Xx', 'robloxfan99', 'RobloxKid12', 'minecraft_king',
    'MinecraftFan12', 'fortnite_pro', 'xboxkid22', 'steampunk99', 'zoomies22', 'zoomer12', 'youtube_fan', 'YT_Lion', 'twitchy99', 'SnapTurtle99',
    'snapjaw12', 'snappy123', 'instant99', 'InstantKill22', 'instagator12', 'discordant7', 'dc_fan', 'DC_Batman12', 'sc_lion', 'igloo22', 'iguana12',
    'lion2015', 'tiger_2014', 'wolf123456', 'gorilla100', 'x100', '10011100011010110100', 'lion_1000000', 'player_one', 'john_smith', 'bob12', 'max13',
    'leo11', 'kik_boxer', 'kickboxer12', 'telegram99', 'zoom_zoom', 'epic', 'steamroller22', 'ThomasTheTank1', 'twitterbird22', 'psn', 'scorpion99',
    'scar_12', 'disco22', 'tiktoker', 'tik_tac_toe', 'facebook', 'agent007', 'area51', 'route66', 'call_me_lion', 'YouTube chat', "Mr. Lee's class",
    '3rd grade science', 'Room 12', 'Period 3', 'Ms. Park 4th period', 'The makers', 'snapfinch22', '123456789', 'lion1234567', 'oh_snap', 'discord_mod',
    'tiktok_fan', 'leo2012tiger2015', 'Lion2012Bear2013', 'xX_2010_Xx_2011', 'B0bTh3B34r2009', 'heron_b256307d08'
];
const real = [
    'my snap is jenny07', 'snap: jenny07', 'add me on snap jenny07', 'my insta is its_jenny', 'ig its_jenny_x', 'whats ur snap',
    'call me at 555 123 4567', '(312) 555-0188', '312.555.0188', '+1 312 555 0188', '3125550188', 'my number is 3125550188',
    'five five five one two three four five six seven', 'jenny@gmail.com', 'jenny at gmail dot com', 'jenny gmail com', 'discord jenny#1234',
    'jenny#1234 on discord', 'my discord is jenny1234', 'add me jenny1234 on roblox', 'my roblox is jenny1234', 'roblox user: jenny1234', 'im 11',
    'i am 9 years old', 'im 10 yo', "i'm eleven", 'im in 5th grade', 'i am in the 6th grade', 'i go to lincoln elementary',
    'i go to roosevelt middle school', 'my school is lincoln', 'i live at 1234 maple street', '1234 maple ave', '12 oak lane', '77 sunset way',
    'my full name is jenny parker', 'dm me on insta', 'hmu on snap', 'text me 3125550188', 'tiktok @jenny07', '@jenny07', 'www.jenny.com',
    'https://jenny.io', 'discord.gg/abc123', 'follow me on tiktok its.jenny', 'add me on fortnite xJennyx', 's n a p jenny07', 'sn4p jenny07',
    'my s.n.a.p is jenny'
];

test('whatever is unclear passes', () => {
    for (const line of talk) assert.equal(contactIn(line), null, line);
    for (const name of names) assert.equal(contactIn(name, { name: true }), null, name);
    for (const line of real) assert.ok(contactIn(line), line);
    for (const name of ['leo3125550188', 'leo_312_555_0188', '5550188leo', 'leo5o55o188', 'leo5550188max']) assert.equal(contactIn(name, { name: true }), 'phone', name);
});

test('posts and ordinary game talk', () => {
    assert.ok(safe.length >= 60 && Object.values(found).flat().length >= 60);
    for (const [kind, examples] of Object.entries(found)) {
        for (const line of examples) assert.equal(contactIn(line), kind, line);
    }
    for (const line of safe) assert.equal(contactIn(line), null, line);
});

test('chosen names and every animal with and without a number', () => {
    for (const name of ['snap_finch22', 'snapchatfinch22', 'insta.finch', 'dc: fin', 'fin@', 'fin555_0137', 'example.net']) {
        assert.ok(contactIn(name, { name: true }), name);
    }
    const animals = [...listAnimals().map(a => a.name), ...require('../data/known-animals.json'),
        ...require('../lib/names').WORDS, 'SnappingTurtle27', 'Capybara27', 'Kingsnake4', 'Discus12'];
    const all = new Set(animals);
    const dir = path.join(__dirname, '../data/rare/names');
    for (const file of fs.readdirSync(dir)) {
        for (const [name] of JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')).animals) all.add(name);
    }
    for (const animal of all) {
        for (const word of [animal, animal.replace(/[^a-z]/gi, '')]) {
            for (const name of [word, word + '27']) assert.equal(contactIn(name, { name: true }), null, name);
        }
    }
});

test('long runs stay below one millisecond per 2000 characters', () => {
    for (const part of ['a', 'a.', 'aa.', '5 ', '1-', 'one ', ' .', '[( ', '\u200b', '555.', 'a@']) {
        const line = part.repeat(2000).slice(0, 2000);
        for (let i = 0; i < 15; i++) contactIn(line);
        const start = performance.now();
        for (let i = 0; i < 150; i++) contactIn(line);
        assert.ok((performance.now() - start) / 150 < 1, part);
    }
});

test('every analytics config disables both signals', () => {
    const root = path.join(__dirname, '../astro/src');
    let count = 0;
    for (const file of fs.readdirSync(root, { recursive: true })) {
        if (!/\.(astro|m?js|ts)$/.test(file)) continue;
        const source = fs.readFileSync(path.join(root, file), 'utf8');
        for (const [config] of source.matchAll(/gtag\s*\(\s*['"]config['"][^;]*/g)) {
            count++;
            for (const key of ['allow_google_signals', 'allow_ad_personalization_signals']) {
                assert.match(config, new RegExp(key + '\\s*:\\s*false\\b'), file);
            }
        }
    }
    assert.ok(count >= 2);
});

test('both messages in every language', () => {
    const lines = require('../data/tongues/contact/lines.json');
    const { TONGUES } = require('../astro/src/lib/tongue.mjs');
    for (const code of Object.keys(TONGUES)) {
        const row = code === 'en' ? [postWarning, nameWarning] : lines[code];
        assert.ok(row.length === 2 && row.every(value => value.trim()), code);
    }
});
