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
const load = (...folder) => Object.fromEntries(fs.readdirSync(path.join(root, 'data', 'tongues', ...folder)).filter((name) => name.endsWith('.json')).map((name) => [name.slice(0, 2), JSON.parse(read('data', 'tongues', ...folder, name))]));
const FILES = load();
const DAILY = load('daily');
for (const [code, { lines }] of Object.entries(load('vip'))) Object.assign(DAILY[code].lines, lines); // the seven fights of the day: their lines, and the jokes under a fight
test('the Japanese certificate uses the local names and contains no English copy', () => {
    const mid = JSON.parse(read('data', 'tongues', 'small', 'ja-mid.json'));
    const more = JSON.parse(read('data', 'tongues', 'more', 'ja.json'));
    for (const slug of Object.keys(mid.remarks)) assert.ok((FILES.ja.names[slug] || more[slug]).name, slug);
    for (const line of [...Object.values(mid).filter(s => typeof s === 'string'), ...mid.notes, ...mid.levels.flat(), ...Object.values(mid.remarks)]) {
        assert.doesNotMatch(line.replace(/\{\w+\}/g, ''), /[a-z]/i);
    }
});

const CHAT = JSON.parse(read('test', 'fixtures', 'tongues-chat.json'));
const speaking = import('../astro/src/lib/tongue.mjs');
const finding = import('../astro/src/lib/tongue-finder.mjs');

test('Japanese One Ton keeps the gaps from every English gloss', () => {
    const gaps = text => (text.match(/\{\w+\}/g) || []).sort();
    for (const [key, line] of Object.entries(require('../data/tongues/small/ja-ton.json'))) {
        assert.deepEqual(gaps(line), gaps(key), key);
        assert.doesNotMatch(line.replace(/\{\w+\}|kg/g, ''), /[a-z]/i);
    }
});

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
            assert.doesNotMatch(said, /[—–]/, `${code}: ${line} => ${said}`);
        }
    }
});

// The words that stand in the page itself, without the ones a script writes over.
function standing(source) {
    const page = source.slice(source.indexOf('---', 3) + 3).replace(/<(style|script|noscript)\b[\s\S]*?<\/\1>/g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    const words = [...page.matchAll(/>([^<>{}]+)</g)].map(([, said]) => said).concat([...page.matchAll(/(?:placeholder|title|aria-label)="([^"{]+)"/g)].map(([, said]) => said));
    return words.map((said) => said.replace(/\s+/g, ' ').trim()).filter((said) => /[a-z]{2}/i.test(said));
}

test('the way to the games that only exist in English shows in English only', () => {
    assert.match(read('astro', 'src', 'components', 'DailyThree.astro'), /\.dt:not\(:lang\(en\)\) \{ display: none; \}/);
    assert.match(read('astro', 'src', 'components', 'ExtremeDiff.astro'), /\.xd:not\(:lang\(en\)\) \.xd-own \{ display: none; \}/);
});

test('the seven fights of the day: every line in every language, and jokes for every moment', async () => {
    assert.deepEqual(Object.keys(DAILY).sort(), Object.keys(FILES).sort());
    const wanted = new Set();
    for (const line of linesIn(read('astro', 'src', 'lib', 'record-line.mjs'))) wanted.add(line);
    for (const line of linesIn(read('astro', 'src', 'scripts', 'extreme-keeps.js'))) wanted.add(line);
    for (const line of linesIn(read('astro', 'src', 'scripts', 'fight-picker.js'))) wanted.add(line);
    for (const file of ['lib/prize.mjs', 'scripts/levels.js', 'scripts/ground.js', 'scripts/extreme-diff.js', 'scripts/extreme-diff-finish.js', 'scripts/take-it.js', 'scripts/held.js', 'scripts/still-free.js', 'scripts/extra-rounds.js', 'scripts/past-days.js', 'scripts/next-opponent.js', 'scripts/week-place.js', 'lib/week-standing.mjs', 'scripts/next-reveal.js', 'scripts/extreme-diff-pay.js', 'scripts/waiting-line.js', 'scripts/extreme-diff-remind.js', 'scripts/extreme-diff-rivals.js', 'scripts/extreme-diff-world.js', 'scripts/extreme-diff-league.js', 'lib/league.mjs', 'lib/extreme-world.mjs']) for (const line of linesIn(read('astro', 'src', file))) wanted.add(line);
    for (const file of ['extreme-more.js', 'trial-end.js', 'round-wall.js', 'dare.js', 'fight-review.js', 'review-panel.js']) for (const line of linesIn(read('astro', 'src', 'scripts', file))) wanted.add(line);
    for (const line of linesIn(read('astro', 'src', 'lib', 'fight-review.mjs'))) wanted.add(line);
    for (const line of linesIn(read('astro', 'src', 'pages', 'whats-new.astro'))) wanted.add(line);
    for (const line of ['account', 'hours', 'min', 'sec', 'for a free round', 'You were cooking.', 'Don’t stop now.']) wanted.add(line);
    for (const line of linesIn(read('astro', 'src', 'scripts', 'rivals.js').replaceAll('inWords(', 'say('))) wanted.add(line);
    const { rankOf } = await import('../astro/src/lib/extreme-diff.mjs');
    for (const [score, grade] of [[0, 'none'], [0, 'loss'], [0, 'no'], [650, 'extreme'], [550, 'extreme'], [450, 'high'], [350, 'mid'], [100, 'mid']]) wanted.add(rankOf(score, Array(7).fill(grade)).title);
    const english = ['Extreme', 'Diff', 'HP', 'BattlePoints', 'Google', 'Roblox', 'Extreme Diff', 'Extreme Diff, the daily animal fight game', // names
        'Your animal', 'New every day:', 'fights,', 'seconds each', 'HP left', 'Say you’re fighting a', 'gray wolf', 'Name an animal that wins the fight,', 'but only barely.', // written by a script, or part of a line
        'Or pick 7 animals for them to beat']; // hidden in other languages, the page behind it is English
    for (const file of ['ExtremeDiff.astro', 'ExtraLimit.astro', 'RoundReminder.astro']) {
        for (const line of standing(read('astro', 'src', 'components', file))) if (!english.includes(line)) wanted.add(line);
    }
    for (const line of ['Name an animal that wins the fight,<br>but only barely.', 'Say you’re fighting a <b>gray wolf</b>', 'How Extreme Diff works']) wanted.add(line);
    for (const line of ['You fight this next.<br>What is it?', 'Type your guess', 'Lock it in', 'The hidden animal is out', 'Look']) wanted.add(line);
    const page = read('astro', 'src', 'lib', 'extreme-questions.js') + read('astro', 'src', 'components', 'ExtremeAbout.astro');
    for (const [line] of page.matchAll(/^ {4}\{ q: .*$/gm)) if (!line.includes('onlyHere')) for (const [, , said] of line.matchAll(/\b(q|a|text): '([^']+)'/g)) wanted.add(said);
    wanted.add('By how close it was. If your animal wins with 1 HP left, that’s 100 points. With 40 HP left it’s 60, and with 90 left it’s 10. Losing or drawing scores nothing. A perfect day is 700.');
    const animals = require('../animal_stats.json').length + require('../data/more-animals.json').length;
    wanted.add(`Any of ${animals}, from the ant to the blue whale. Each one once a day, and it has to suit the arena: a whale can’t fight on land.`);
    assert.ok(wanted.size > 170, `only ${wanted.size} lines found in the code`);
    const parts = (line) => (line.match(/\{\w+\}|<\/?\w+>/g) || []).sort();
    const moments = Object.keys(DAILY.de.jokes).sort();
    for (const [code, { lines, jokes }] of Object.entries(DAILY)) {
        assert.deepEqual([...wanted].filter((line) => !Object.hasOwn(lines, line) && !Object.hasOwn(FILES[code].lines, line)), [], `${code}: missing`);
        assert.deepEqual(Object.keys(lines).filter((line) => !wanted.has(line)), [], `${code}: said nowhere`);
        for (const [line, said] of Object.entries(lines)) {
            assert.deepEqual(parts(said), parts(line), `${code}: ${line} => ${said}`);
            assert.ok(said.trim() === said && said, `${code}: ${line}`);
            assert.doesNotMatch(said, /[—–]/, `${code}: ${line} => ${said}`);
        }
        assert.deepEqual(Object.keys(jokes).sort(), moments, code);
        const all = Object.entries(jokes).flatMap(([moment, said]) => said.map((joke) => [moment, joke]));
        assert.equal(new Set(all.map(([, joke]) => joke)).size, all.length, `${code}: a joke that is there twice`);
        for (const [moment, joke] of all) {
            assert.ok(joke.length <= (/^(crowd\.(?!any)|taunt)/.test(moment) ? 32 : 70), `${code} ${moment}: too long: ${joke}`);
            assert.doesNotMatch(joke, /—|\{(?!hp\})/, `${code} ${moment}: ${joke}`);
        }
    }
});

test('the page to make an account: every line, in each language that has them', () => {
    const wanted = new Set(linesIn(read('astro', 'src', 'scripts', 'auth.js')));
    for (const line of linesIn(read('astro', 'src', 'lib', 'visit.mjs'))) wanted.add(line);
    const accounts = load('account');
    assert.deepEqual(Object.keys(accounts).sort(), [...Object.keys(FILES), 'ar'].sort());
    for (const file of ['profile-settings.js', 'join-form.js', 'safe-name.js', 'connect-account.js']) {
        for (const line of linesIn(read('astro', 'src', 'scripts', file))) wanted.add(line);
    }
    for (const line of ['Free', 'Taken', 'Couldn’t check that name.']) wanted.add(line);
    const page = read('astro', 'src', 'components', 'AuthScreen.astro');
    for (const [, heading, sub] of page.matchAll(/heading: '([^']+)', sub: '([^']+)'/g)) for (const line of [heading, sub]) wanted.add(line);
    for (const [, title, about] of page.matchAll(/\['\w+', '([^']+)', '([^']+)'\]/g)) for (const line of [title, about]) wanted.add(line);
    const legal = 'By continuing you agree to the <a>terms</a> and to play nice. We never sell your data (<a>privacy</a>).';
    assert.ok(page.includes(legal.replace('<a>terms', '<a class="link" href="/terms">terms').replace('<a>privacy', '<a class="link" href="/privacy">privacy')), 'the first link is the terms, the second the privacy page');
    for (const line of standing(page).filter((said) => !['Account', ','].includes(said))) if (!legal.replace(/<\/?a>/g, '|').split('|').some((part) => part.trim() === line)) wanted.add(line);
    for (const line of [legal, 'Password', 'You already have an email.', 'Save your score', 'Create account', 'Send reset link', 'Save password']) wanted.add(line);
    const server = read('api', 'auth.js') + read('lib', 'moderation.js');
    for (const line of ['Unable to complete this request. Please check your details and try again later.', 'That name, email or password is wrong. If you use Google sign-in, Roblox sign-in or GitHub sign-in, continue with that button.',
        'That name isn\\\'t allowed here. Please choose another one.', 'Please provide a valid email address', 'Reset link is invalid or expired.']) {
        assert.ok(server.includes(line), `the server doesn't say it like this any more: ${line}`);
        wanted.add(line.replace('\\', ''));
    }
    for (const field of ['email', 'username']) {
        const line = `An account with this ${field} already exists`;
        assert.ok(server.includes(line));
        wanted.add(line);
    }
    const parts = (line) => (line.match(/\{\w+\}|<\/?\w+>/g) || []).sort();
    for (const [code, { lines }] of Object.entries(accounts)) {
        assert.deepEqual([...wanted].filter((line) => !Object.hasOwn(lines, line)), [], `${code}: missing`);
        assert.deepEqual(Object.keys(lines).filter((line) => !wanted.has(line)), [], `${code}: said nowhere`);
        for (const [line, said] of Object.entries(lines)) {
            assert.deepEqual(parts(said), parts(line), `${code}: ${line} => ${said}`);
            assert.doesNotMatch(said, /[—–]/, `${code}: ${line}`);
            assert.equal(DAILY[code]?.lines[line] ?? said, said, `${code}: the daily game says it differently: ${line}`);
        }
    }
});

test('a finished fight has something to say in every language', async () => {
    const { comments, shout, taunt, pinned, notAnAnimal, speakAs } = await import('../astro/src/lib/extreme-diff-comments.mjs');
    const [mine, them] = [{ s: 'gorilla', n: 'Gorilla', w: 160 }, { s: 'gray-wolf', n: 'Wolf', w: 45 }];
    const ends = [...['extreme', 'high', 'mid', 'low', 'no'].map((grade, index) => ({ end: 'win', grade, hp: [8, 30, 50, 65, 90][index] })), ...[10, 50, 90].map((hp) => ({ end: 'loss', grade: 'loss', hp })), { end: 'draw', grade: 'draw', hp: 0 }, { end: 'none', grade: 'none', hp: 0 }];
    try {
        for (const [code, { jokes }] of Object.entries(DAILY)) {
            speakAs(jokes);
            const ours = new Set(Object.values(jokes).flat());
            for (const result of ends) for (let day = 0; day < 40; day += 1) {
                const said = comments({ words: `${day}:${result.end}${result.hp}`, result, mine: result.end === 'none' ? null : mine, them });
                assert.ok(said.length >= 1, `${code}: nobody says anything`);
                for (const { text } of said) assert.ok(ours.has(text) || ours.has(text.replaceAll(String(result.hp), '{hp}')), `${code}: ${text}`);
            }
            for (const beat of ['start', 'hit', 'hush', 'end', 'stomp', 'none']) assert.ok(ours.has(shout(beat)), `${code} ${beat}`);
            for (const [when, more] of [['start', {}], ['start', { wet: true }], ['start', { final: true }], ['late', {}]]) assert.ok(ours.has(taunt(when, { them, ...more })), `${code} ${when}`);
            for (const key of ['menace', 'scaler', 'cooking', 'mid', 'prep', 'bully', 'cooked', 'gone']) assert.ok(ours.has(pinned(key, []).text), `${code} ${key}`);
            assert.ok(jokes.empty.includes(notAnAnimal('goku')));
            assert.equal(notAnAnimal('gorilla'), null);
        }
    } finally { speakAs(); }
    assert.equal(notAnAnimal('batman'), 'only with prep time', 'English is what it was');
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

test('every game offers a name and password, including all localized Rare Spawn editions', () => {
    const line = 'Just a name and a password';
    for (const game of ['ExtremeDiff', 'AnimalBracket', 'BeatAnimals', 'KeepOffer', 'KeepScore', 'LionGame', 'MysteryFighter', 'RareSpawn']) {
        const source = read('astro', 'src', 'components', game + '.astro');
        assert.ok(source.includes(line) && source.includes('/signup?returnTo=') && source.includes('data-join-email'), game);
    }
    const extra = JSON.parse(read('data', 'rare', 'join.json'));
    const passwords = JSON.parse(read('data', 'extra-password.json'));
    const needed = [...linesIn(read('astro', 'src', 'scripts', 'join-form.js')), ...linesIn(read('astro', 'src', 'scripts', 'safe-name.js')), 'Free', 'Taken', 'Couldn’t check that name.', 'An account with this username already exists', "That name isn't allowed here. Please choose another one."];
    for (const code of [...Object.keys(DAILY).filter((code) => code !== 'ja'), 'tr', 'nl', 'sv', 'id']) {
        const game = JSON.parse(read('data', 'rare', 'abroad', code, 'game.json'));
        assert.ok(game.lines[line] && game.lines[line] === (DAILY[code]?.lines[line] || JSON.parse(read('scripts', 'rare-abroad', 'said', 'extra.json'))[code][line]));
        const words = DAILY[code] ? load('account')[code].lines : { ...extra[code], ...passwords[code] };
        for (const key of needed) assert.ok(words[key] && !/[—–]/.test(words[key]), code + ' ' + key);
    }
});

test('one day and one point are singular in every language', async () => {
    const { say, speak } = await import('../astro/src/lib/tongue.mjs');
    const lines = (code) => code === 'en' ? {} : JSON.parse(fs.readFileSync(path.join(__dirname, `../data/tongues/daily/${code}.json`), 'utf8'));
    const all = { en: ['1 day in a row', '11 days in a row'], de: ['1 Tag in Folge', '11 Tage in Folge'], es: ['1 día seguido', '11 días seguidos'], fr: ["1 jour d'affilée", "11 jours d'affilée"],
        it: ['1 giorno di fila', '11 giorni di fila'], pt: ['1 dia seguido', '11 dias seguidos'], pl: ['Dni z rzędu: 1', 'Dni z rzędu: 11'], ru: ['1 дн. подряд', '11 дн. подряд'], ja: ['1日連続', '11日連続'] };
    try {
        for (const [code, wanted] of Object.entries(all)) {
            speak(code, lines(code));
            assert.deepEqual([1, 11].map(n => say('{n} days in a row', { n })), wanted, code);
            for (const n of [2, 4, 11, 21, 102]) {
                const goal = say('Make it {n}.', { n });
                assert.ok(goal.includes(String(n)), code);
                assert.equal(goal === `Make it ${n}.`, code === 'en', code);
            }
            assert.doesNotMatch(say('Fight {n}: {label}, {points} points', { n: 3, label: 'No diff', points: 1 }), /1 (Punkte|puntos|points|punti|pontos)/, code);
        }
    } finally { speak(); }
});
