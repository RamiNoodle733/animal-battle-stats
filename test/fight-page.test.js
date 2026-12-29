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

test('the Worker’s files hold every animal, and the names people type', { skip }, () => {
    const everybody = JSON.parse(read('data/animals-lite.json')).map(({ s }) => s).sort();
    const bears = { '': 'polarbear', '-de': 'eisbar', '-es': 'osopolar', '-fr': 'ourspolaire', '-it': 'orsopolare', '-ja': 'ホッキョクグマ', '-pl': 'niedzwiedzpolarny', '-pt': 'ursopolar', '-ru': 'белыимедведь' };
    for (const [file, bear] of Object.entries(bears)) {
        const { animals, ways } = JSON.parse(read(`data/chat-fight${file}.json`));
        assert.deepEqual(animals.map(({ s }) => s).sort(), everybody, file);
        assert.deepEqual(Object.keys(ways).sort(), everybody, `${file}: every animal has a name`);
        assert.ok(ways['polar-bear'].split('|').includes(bear), `${file}: ${ways['polar-bear']}`);
        assert.ok(ways.gorilla.split('|').includes('gorilla'), `${file}: English names work too`);
        assert.ok(Buffer.byteLength(read(`data/chat-fight${file}.json`)) < 200000, `${file}: a free Worker reads it in 10 ms`);
    }
});

test('people can find the page', { skip }, () => {
    assert.ok(read('sitemap.xml').includes('https://animalbattlestats.com/fight<'));
    assert.ok(read('llms.txt').includes('/fight'));
    assert.ok(read('vs-chat.html').includes('href="/fight"'));
});

test('all three bot rows have the supplied marks, a preview and a selectable full command', { skip }, () => {
    const html = read('fight.html');
    const rows = html.split('class="cf-bots"').slice(1);
    assert.equal(rows.length, 3);
    for (const [i, bot] of ['Nightbot', 'StreamElements', 'Fossabot'].entries()) {
        const row = rows[i].split('</details>')[0];
        const logo = 'images/ui/bots/' + bot.toLowerCase() + '.webp';
        assert.ok(row.includes('/' + logo) && fs.existsSync(path.join(dist, logo)));
        assert.ok(row.includes(`data-copy="${bot}"`));
        assert.match(row, /<details[^>]*>\s*<summary[^>]*>Show the whole line/);
        const commands = [...row.matchAll(/<code[^>]*>([^<]+)<\/code>/g)].map(m => m[1]);
        assert.equal(commands.length, 2);
        assert.equal(commands[0], commands[1]);
    }
    const platforms = html.split('class="cf-platforms"')[1].split('</div>')[0];
    assert.equal((platforms.match(/<svg /g) || []).length, 3);
    for (const name of ['Twitch', 'YouTube', 'Kick']) assert.ok(platforms.includes(name));
});
