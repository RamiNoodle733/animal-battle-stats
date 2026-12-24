'use strict';

// You vs. your chat and its phones in other languages (data/tongues): every line is there, every animal has a name nobody
// else has, and a chat in that language is understood without its small talk becoming votes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (...file) => fs.readFileSync(path.join(root, ...file), 'utf8');
const lite = path.join(root, 'dist', 'data', 'animals-lite.json');
const built = { skip: !fs.existsSync(lite) && 'dist/ not built' };
const FILES = Object.fromEntries(fs.readdirSync(path.join(root, 'data', 'tongues')).map((name) => [name.slice(0, 2), JSON.parse(read('data', 'tongues', name))]));
const CHAT = JSON.parse(read('test', 'fixtures', 'tongues-chat.json'));
const speaking = import('../astro/src/lib/tongue.mjs');
const finding = import('../astro/src/lib/tongue-finder.mjs');

test('every language on the list has its file, and the other way round', async () => {
    const { TONGUES } = await speaking;
    assert.deepEqual(Object.keys(FILES).sort(), Object.keys(TONGUES).filter((code) => code !== 'en').sort());
});

// `The ${rival()} wins` is a line for each rival, and `won${far ? ' far' : ''}` is one with and one without the end.
function written(said) {
    const at = said.indexOf('${');
    if (at < 0) return [said];
    let end = at + 2;
    for (let depth = 1, quote = ''; depth; end += 1) {
        const letter = said[end];
        if (quote) quote = letter === quote ? '' : quote;
        else if (letter === "'") quote = letter;
        else depth += { '{': 1, '}': -1 }[letter] || 0;
    }
    const inside = said.slice(at + 2, end - 1);
    const ways = inside === 'rival()' ? ['streamer', 'computer'] : [...inside.matchAll(/[?:]\s*'([^']*)'/g)].map(([, way]) => way);
    return ways.flatMap((way) => written(said.slice(0, at) + way + said.slice(end)));
}
// Every string inside a say(...), also the ones after a ? or a :.
function linesIn(source) {
    const lines = new Set();
    for (const { index } of source.matchAll(/\bsay\(/g)) {
        let depth = 0;
        let end = index + 3;
        for (let quote = ''; end < source.length; end += 1) {
            const letter = source[end];
            if (quote) { if (letter === '\\') end += 1; else if (letter === quote) quote = ''; continue; }
            if (`'"\``.includes(letter)) quote = letter;
            else if (letter === '(') depth += 1;
            else if (letter === ')' && (depth -= 1) === 0) break;
        }
        const call = source.slice(index, end);
        if (/^say\(person, name/.test(call)) continue; // somebody in chat says something: another say()
        for (const [, , said] of call.matchAll(/(['`])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
            if (!/^[A-Z<{]|\s/.test(said)) continue; // 'chat', 'water': what the code compares with
            for (const line of written(said)) lines.add(line);
        }
    }
    return lines;
}

test('every line of the game is in every language, with its gaps and its tags', async () => {
    const { ALL_LINES } = await import('../astro/src/lib/extreme-chat.mjs');
    const wanted = new Set(ALL_LINES);
    for (const file of ['lib/extreme-chat.mjs', 'lib/tongue.mjs', 'scripts/extreme-chat.js', 'scripts/join-room.js', 'scripts/extreme-diff-picker.js', 'scripts/extreme-diff-arena.js', 'lib/chat-fight.mjs', 'scripts/chat-fight.js']) for (const line of linesIn(read('astro', 'src', file))) wanted.add(line);
    assert.ok(wanted.size > 150, `only ${wanted.size} lines found in the code`);
    const first = Object.keys(Object.values(FILES)[0].lines).sort();
    const parts = (line) => (line.match(/\{\w+\}|<\/?\w+>/g) || []).sort();
    for (const [code, { lines }] of Object.entries(FILES)) {
        assert.deepEqual([...wanted].filter((line) => !Object.hasOwn(lines, line)), [], `${code}: missing`);
        assert.deepEqual(Object.keys(lines).sort(), first, `${code}: not the lines the others have`);
        for (const [line, said] of Object.entries(lines)) {
            assert.deepEqual(parts(said), parts(line), `${code}: ${line} => ${said}`);
            assert.ok(said.trim() === said && said, `${code}: ${line}`);
            assert.doesNotMatch(said, /—/, `${code}: ${line} => ${said}`);
        }
    }
});

test('every animal has a name of its own, and every way to say it finds that animal', built, async () => {
    const { speak, named } = await speaking;
    const { makeTongue } = await finding;
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    try {
        for (const [code, file] of Object.entries(FILES)) {
            assert.deepEqual(Object.keys(file.names).sort(), roster.map(({ s }) => s).sort(), `${code}: not our animals`);
            speak(code, file);
            const { find, lookUp } = makeTongue(named(roster), file, code);
            const owners = new Map();
            for (const [slug, { name, also = [] }] of Object.entries(file.names)) {
                assert.equal(owners.get(name.toLowerCase()), undefined, `${code}: two animals called ${name}`);
                owners.set(name.toLowerCase(), slug);
                for (const said of [name, ...also]) assert.equal(find(said)?.slug, slug, `${code}: ${said}`);
                assert.equal(lookUp(name).sure?.s, slug, `${code}: ${name} in the search box`);
            }
            // English names work everywhere: many people type them on a stream in any language.
            for (const { s, en = '' } of named(roster).filter((_, index) => index % 9 === 0)) assert.equal(find(en)?.slug, s, `${code}: ${en}`);
        }
    } finally { speak(); }
});

test('a chat in its own language is understood, and small talk is no vote', built, async () => {
    const { speak, named } = await speaking;
    const { makeTongue } = await finding;
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    try {
        for (const [code, file] of Object.entries(FILES)) {
            speak(code, file);
            const { find } = makeTongue(named(roster), file, code);
            const { votes, talk } = CHAT[code];
            for (const [text, slug] of Object.entries(votes)) assert.equal(find(text)?.slug, slug, `${code}: ${text}`);
            assert.deepEqual(talk.map((text) => [text, find(text)?.slug]).filter(([, slug]) => slug), [], `${code}: small talk that became a vote`);
        }
    } finally { speak(); }
});
