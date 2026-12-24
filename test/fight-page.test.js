'use strict';

// /fight, where a streamer copies the line for a chat bot. What the bot says: test/chat-fight.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dist = path.join(__dirname, '..', 'dist');
const file = path.join(dist, 'fight.html');
const skip = !fs.existsSync(file) && 'dist/ isn’t built';
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');

test('the lines to copy are the ones each bot’s help pages describe', { skip }, () => {
    const lines = [...read('fight.html').matchAll(/<code data-line[^>]*>([^<]+)<\/code>/g)].map(([, line]) => line.replaceAll('&amp;', '&'));
    const at = 'https://animalbattlestats.com/api/fight';
    assert.deepEqual(lines, [
        `!commands add !fight $(urlfetch ${at}?q=$(querystring))`,
        `!command add !fight $(customapi ${at}?c=$(channel)&u=$(sender)&q=$(queryescape \${1:}))`,
        `!addcmd !fight $(customapi ${at}?q=$(querystring))`
    ]);
    for (const line of lines) assert.ok(line.length < 400, 'it fits in one chat message');
});

test('the Worker’s files hold every animal, and the finder’s names for them', { skip }, () => {
    const everybody = JSON.parse(read('data/animals-lite.json')).length;
    for (const [file, name] of [['chat-fight', 'polarbear'], ['chat-fight-de', 'eisbar'], ['chat-fight-es', 'osopolar'], ['chat-fight-fr', 'ourspolaire'], ['chat-fight-it', 'orsopolare'], ['chat-fight-pl', 'niedzwiedzpolarny'], ['chat-fight-pt', 'ursopolar'], ['chat-fight-ru', 'белыимедведь']]) {
        const { animals, names } = JSON.parse(read(`data/${file}.json`));
        assert.equal(animals.length, everybody, file);
        for (const [way, at] of Object.entries(names)) assert.ok(animals[at], `${file}: ${way}`);
        assert.equal(animals[names[name]]?.s, 'polar-bear', `${file}: ${name}`);
        assert.equal(animals[names.gorilla].s, 'gorilla', `${file}: English names work too`);
        assert.ok(Buffer.byteLength(read(`data/${file}.json`)) < 200000, `${file}: a free Worker reads it in 10 ms`);
    }
});

test('people can find the page', { skip }, () => {
    assert.ok(read('sitemap.xml').includes('https://animalbattlestats.com/fight<'));
    assert.ok(read('llms.txt').includes('/fight'));
    assert.ok(read('vs-chat.html').includes('href="/fight"'));
});
