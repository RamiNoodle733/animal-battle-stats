'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const src = (name) => read('astro/src/' + name);

test('the page has no answer, photo address or way to choose the hidden opponent', () => {
    for (const dir of ['astro/src', 'astro/public', 'js']) {
        for (const name of fs.readdirSync(path.join(root, dir), { recursive: true })) {
            if (!/\.(?:m?js|astro|ts)$/.test(name)) continue;
            const file = read(path.join(dir, name));
            assert.doesNotMatch(file, /next-opponent\.mjs|\bnextOpponent\s*\(/, name);
            assert.ok(!(/zoom\.json/.test(file) && /extreme-diff-fighters|\bdeal\(/.test(file)), name);
        }
    }
    const box = src('components/NextOpponent.astro');
    const intro = src('components/NextReveal.astro');
    for (const source of [box, intro, src('scripts/next-opponent.js'), src('scripts/next-reveal.js'), src('lib/next-guess.mjs')]) {
        assert.doesNotMatch(source, /\/images\/zoom\/|zoom\.json|\b(?:unhide|hide|deal)\(|extreme-diff-fighters|\bDEALT\b/);
    }
    assert.doesNotMatch(box.match(/<img[^>]*data-no-photo[^>]*>/)[0], /\bsrc(?:set)?=/);
    assert.match(intro, /data-no-who>\?\?\?</);
    const page = src('components/ExtremeDiff.astro');
    const over = page.slice(page.indexOf('data-screen="over"'));
    const order = ['data-title', 'data-total', 'data-strip', 'data-no-paid', 'data-friend-result', 'data-again', 'data-share', '<WeekPlace', 'data-place', 'data-league ', 'data-pay ', '<DailyThree'];
    for (const [i, name] of order.entries()) assert.ok(over.indexOf(name) > (i ? over.indexOf(order[i - 1]) : -1), name);
    const [guess, box2] = ['data-screen="guess"', '<NextOpponent'].map((name) => page.indexOf(name));
    assert.ok(guess < box2 && box2 < page.indexOf('data-screen="game"') && !over.includes('<NextOpponent'), 'the guess has its own screen, the score has none of it');
    const html = 'dist/extreme-diff.html';
    const sections = fs.existsSync(path.join(root, html)) ? read(html).match(/<section[^>]*data-(?:next-opponent|no-reveal)\b[\s\S]*?<\/section>/g) : [box, intro];
    assert.equal(sections.length, 2);
    for (const section of sections) {
        assert.doesNotMatch(section, /\/images\/zoom\/|data-slug|data-animal|\/api\/next\//);
        const text = section.split('<style')[0].split('---').at(-1).replace(/<[^>]+>/g, ' ');
        for (const { name } of require('../animal_stats.json')) assert.ok(!text.includes(name), name);
    }
});

test('the riddle, home link and reminder have all their lines in nine languages', async () => {
    const { TONGUES } = await import('../astro/src/lib/tongue.mjs');
    const lines = [
        "You fight this next.<br>What is it?",
        "Type your guess",
        "Lock it in",
        "+{bp} BP and +{xp} XP if you’re right",
        "A very close photo of an animal",
        "Locked in: {animal}",
        "You’ll know in {time}.",
        "Tell me if I was right",
        "With a free account it pays +{bp} BP if you’re right.",
        "Fight {n} of 7",
        "You called it!",
        "It was {animal}. You said {guess}.",
        "Make a free account and they’re yours.",
        "Name an animal that <b>barely</b> beats {animal}",
        "Fight it",
        "Play today’s fights",
        "Were you right?",
        "The hidden animal is out",
        "Look",
        "The hidden animal is out, and 7 new fights are waiting."
    ];
    const code = ['scripts/next-opponent.js', 'scripts/next-reveal.js', 'scripts/extreme-diff-remind.js', 'scripts/extreme-diff-today.js', 'components/NextOpponent.astro'].map(src).join('\n').replace('<br />', '<br>');
    assert.equal(Object.keys(TONGUES).length, 9);
    for (const line of lines) assert.ok(code.includes(line), line);
    for (const lang of Object.keys(TONGUES).filter((code) => code !== 'en')) {
        const translated = JSON.parse(read(`data/tongues/daily/${lang}.json`)).lines;
        for (const line of lines) assert.ok(translated[line]?.trim(), lang + ' ' + line);
    }
});

test('a guest can see the answer and still claim it, up to seven days later', async (t) => {
    const { keepGuess, readGuess, forgetOld } = await import('../astro/src/lib/next-guess.mjs');
    const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const storage = { getItem(key) { return this[key]; }, setItem(key, value) { this[key] = value; }, removeItem(key) { delete this[key]; } };
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
    t.after(() => { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; });
    keepGuess(3, { guess: 'otter', receipt: 'example' });
    keepGuess(3, { opened: true });
    forgetOld(10);
    assert.deepEqual(readGuess(3), { guess: 'otter', receipt: 'example', opened: true });
    forgetOld(11);
    assert.equal(readGuess(3), null);
});

test('the push changes only on the day left by the game, even across Chicago midnight', async () => {
    const { dayStart } = await import('../astro/src/lib/extreme-diff-day.mjs');
    const events = {};
    const messages = [];
    const midnight = dayStart(12) + 6 * 3600000;
    let now = midnight - 1;
    const self = {
        addEventListener(name, fn) { events[name] = fn; },
        registration: { showNotification(title, { body, data }) { messages.push([title, body, data.url]); } }
    };
    const cache = { match: async (key) => key === '/next-day' ? { json: () => ({ day: 12 }) } : null };
    vm.runInNewContext(read('astro/public/sw.js'), { self, caches: { open: async () => cache }, Date: class extends Date { static now() { return now; } getTimezoneOffset() { return 360; } } });
    const push = () => new Promise((resolve) => events.push({ data: { json: () => ({ title: 'Original', body: 'Ordinary', url: '/extreme-diff' }) }, waitUntil: resolve }));
    await push();
    now += 1;
    await push();
    now = midnight + 86400000;
    await push();
    assert.deepEqual(messages, [
        ['Original', 'Ordinary', '/extreme-diff'],
        ['Were you right?', 'The hidden animal is out, and 7 new fights are waiting.', '/extreme-diff'],
        ['Original', 'Ordinary', '/extreme-diff']
    ]);
});
