// Rare Spawn in other languages (/de/rare-spawn …; astro/src/lib/rare-abroad.mjs, data/rare/abroad): every line is there, a right answer is
// taken in every language, a real animal never becomes another one, and the server judges like the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.resolve(__dirname, '..');
const source = (...file) => fs.readFileSync(path.join(root, 'astro', 'src', ...file), 'utf8');
const folder = path.join(root, 'data', 'rare', 'abroad');
const read = (code, file) => JSON.parse(fs.readFileSync(path.join(folder, code, `${file}.json`), 'utf8'));
const CODES = fs.readdirSync(folder).sort();
const answers = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rare-answers-abroad.json'), 'utf8'));
const abroad = import('../astro/src/lib/rare-abroad.mjs');
const english = import('../astro/src/lib/rare.mjs');
const days = import('../astro/src/lib/rare-day.mjs');

const made = new Map();
async function speak(code) {
    if (made.has(code)) return made.get(code);
    const { makeTongue } = await abroad;
    const game = read(code, 'game');
    const rules = makeTongue(code, game, game.count);
    const files = new Map();
    const letters = fs.readdirSync(path.join(folder, code, 'names')).map((file) => file.replace('.json', ''));
    const names = (letter) => {
        if (!files.has(letter)) files.set(letter, letters.includes(letter) ? read(code, `names/${letter}`) : { animals: [], names: [] });
        return files.get(letter);
    };
    const ask = (id, typed) => {
        const starts = rules.filesFor(typed, id);
        return starts.length ? rules.judge(id, typed, rules.bookOf(...starts.map(names))) : { is: 'unknown' };
    };
    made.set(code, { game, rules, ask, letters, names });
    return made.get(code);
}

test('the languages are the ones the page knows', async () => {
    assert.deepEqual(CODES, [...(await abroad).ABROAD].sort());
});

// What the code says through say(…), also when it picks one of two lines
function linesIn(code) {
    const lines = new Set();
    for (const { index } of code.matchAll(/\bsay\(/g)) {
        let depth = 0;
        let end = index + 3;
        do { if (code[end] === '(') depth += 1; if (code[end] === ')') depth -= 1; end += 1; } while (depth);
        for (const [, , said] of code.slice(index, end).matchAll(/(['`])((?:(?!\1)[^\\]|\\.)*)\1/g)) if (/^[A-Z{]|\s/.test(said) && /[a-z]{2}/i.test(said.replace(/\{\w+\}/g, '')) && !said.includes('${') && !said.startsWith('<')) lines.add(said);
    }
    return lines;
}

test('every line of the game is there in every language, with its gaps and its links', () => {
    const wanted = new Set(['Playing today', 'Your points', 'Language', 'Name an owl']);
    for (const file of [['scripts', 'rare-spawn.js'], ['scripts', 'day-pay.js'], ['scripts', 'week-place.js'], ['scripts', 'waiting-line.js'], ['scripts', 'ground.js'], ['lib', 'week-standing.mjs'], ['components', 'RareSpawn.astro']]) for (const line of linesIn(source(...file))) wanted.add(line);
    assert.ok(wanted.size > 50, `only ${wanted.size} lines found in the code`);
    const parts = (line) => (line.match(/\{\w+\}|<\/?\w+>/g) || []).sort();
    for (const code of CODES) {
        const { lines, kinds, jokes, verdicts, asks } = read(code, 'game');
        assert.deepEqual([...wanted].filter((line) => !lines[line]), [], `${code}: missing`);
        for (const [line, said] of Object.entries(lines)) {
            assert.deepEqual(parts(said), parts(line), `${code}: ${line} => ${said}`);
            assert.ok(said.trim() === said && said, `${code}: ${line}`);
        }
        assert.deepEqual(Object.keys(kinds), ['common', 'uncommon', 'rare', 'epic', 'legendary'], code);
        assert.equal(verdicts.length, 5, code);
        for (const said of Object.values(jokes)) assert.ok(said.length >= 3 && said.every((joke) => joke.length <= 70), code);
        for (const [id, [ask, no]] of Object.entries(asks)) assert.ok(ask.length <= 48 && no, `${code} ${id}: ${ask}`);
        assert.doesNotMatch(JSON.stringify([lines, jokes, verdicts, asks, read(code, 'page')]), /[—–]/, `${code}: no dashes in anything public`);
    }
});

test('it takes the right answers people type, in every language', async () => {
    const refused = [];
    for (const code of CODES) {
        const { ask } = await speak(code);
        const { right } = answers[code];
        assert.ok(Object.values(right).flat().length > 700, code);
        for (const [id, list] of Object.entries(right)) for (const typed of list) {
            const { is } = ask(id, typed);
            if (is !== 'yes') refused.push(`${code} ${id}: ${typed} (${is})`);
        }
    }
    assert.deepEqual(refused, []);
});

test('a word that shares its stem with a better known animal is its own animal, a female or a plural isn’t', async () => {
    for (const [code, id, typed, name] of [
        ['es', 'c', 'caballa', 'Caballa'], ['es', 'c', 'caballo', 'Caballo'], ['pt', 'l', 'lagarto', 'Lagarto-monitor'], ['pt', 'c', 'cavala', 'Cavala'], ['pt', 'g', 'gata', 'Gato'],
        ['it', 'u', 'uria', 'Uria'], ['it', 'a', 'alca', 'Alca'], ['pl', 'g', 'gil', 'Gil zwyczajny'], ['de', 'e', 'eulen', 'Eule']
    ]) assert.equal((await speak(code)).ask(id, typed).name, name, `${code} ${typed}`);
    // "bola" is a ball, and "bois" are oxen
    const { ask } = await speak('pt');
    assert.equal(ask('b', 'bola').is, 'unknown');
    assert.equal(ask('b', 'bois').is, 'yes');
});

test('Italian owl and desman names give the right animal, photo and score', async () => {
    const { ask } = await speak('it');
    for (const [id, typed, name, looks, photo, points] of [
        ['owl', ['civetta nana', 'Civetta nana', 'Glaucidium passerinum'], 'Civetta nana', 273, 'Q191155', 68],
        ['owl', ['glaucidium'], 'Glaucidium', 51, 'Q831376', 100],
        ['mammal', ['desman dei Pirenei', 'desmano dei Pirenei', 'Desman pirenaico', 'Galemys pyrenaicus'], 'Desman pirenaico', 111, 'Q754036', 89]
    ]) {
        for (const word of typed) assert.deepEqual(ask(id, word), { is: 'yes', name, looks, photo, points }, word);
    }
});

test('it refuses what is no answer', async () => {
    const taken = [];
    for (const code of CODES) {
        const { ask, game, rules } = await speak(code);
        for (const [id, list] of Object.entries(answers[code].wrong)) for (const typed of list) {
            const { is, name } = ask(id, typed);
            if (is === 'yes') taken.push(`${code} ${id}: ${typed} (${name})`);
        }
        for (const typed of ['blorptonk', 'asdfghjkl', 'qwerty', 'zzzzzz', 'lkjhgf', 'skibidi', 'computer', 'grimblewhomp', ...answers[code].nothing]) for (const id of [...(answers[code].nothing.includes(typed) ? Object.keys(game.asks).filter((id) => !['has', 'starts'].includes(id)) : game.plan.days[0].split(' ')), rules.keyOf(typed)[0]]) {
            const { is, name } = ask(id, typed);
            if (is === 'yes') taken.push(`${code} ${id}: ${typed} became ${name}`);
        }
    }
    assert.deepEqual(taken, []);
});

test('pigs and people get their own answer', async () => {
    for (const code of CODES) {
        const { ask, game } = await speak(code);
        const pigs = new Set(game.words.pig);
        for (const typed of game.words.pig) assert.equal(ask('mammal', typed).is, 'pig', `${code}: ${typed}`);
        for (const typed of game.words.human.slice(0, 6)) assert.equal(ask('mammal', typed).is, 'human', `${code}: ${typed}`);
        for (const file of fs.readdirSync(path.join(folder, code, 'names'))) for (const [name] of JSON.parse(fs.readFileSync(path.join(folder, code, 'names', file), 'utf8')).animals) assert.ok(!pigs.has(name.toLowerCase()), `${code}: ${name}`);
    }
});

test('the points follow the look-ups, and every question has examples the game itself takes', async () => {
    for (const code of CODES) {
        const { ask, rules, game } = await speak(code);
        const { top, low, known } = game.count;
        assert.deepEqual([rules.pointsOf(top * 3), rules.pointsOf(top), rules.pointsOf(low), rules.pointsOf(0)], [10, 10, 100, 100], code);
        assert.ok(top > low * 20 && known > 5000, `${code}: ${top}, ${low}, ${known}`);
        const ladders = read(code, 'ladders');
        for (const id of new Set(game.plan.days.flatMap((line) => line.split(' ')))) {
            assert.ok(ladders[id]?.length >= 3, `${code} ${id}: ${ladders[id]?.length} examples`);
            for (const [name, looks, photo] of ladders[id]) {
                const got = ask(id, name);
                assert.equal(got.is, 'yes', `${code} ${id}: its own example ${name}`);
                assert.equal(got.name, name, `${code} ${id}: example changed after judging`);
                assert.equal(got.points, rules.pointsOf(looks), `${code} ${id}: ${name} is worth ${got.points} in the game`);
                assert.ok(fs.existsSync(path.join(root, 'images', 'rare', `${photo}.webp`)), `${code} ${id}: ${name} has no photo`);
            }
        }
    }
});

// The days are out: what friends compare never changes, and a round from a link stays the round it was.
const OUT = {
    de: [5, 'dog i spider place owl b six', 'wolf body crab s whale e b'],
    es: [5, 'dog d snake body spider g hasx', 'anybird sky bee j seal b h'],
    fr: [5, 'dog e squid food spider g six', 'cat job seal d lizard o l'],
    it: [5, 'snake l butterfly job cat f five', 'duck plant marsupial k dog b z'],
    pl: [5, 'cat f dino place insect i four', 'shark job dino d parrot i t'],
    pt: [5, 'cat i bear food owl b four', 'anybird water raptor u penguin o t'],
    ru: [5, 'cat б snake colour duck е four', 'cat direction parrot ш penguin ж а'],
    tr: [5, 'dog c dino food marsupial l four', 'mammal size horse f deer e y'],
    nl: [5, 'insect c snake body spider l same', 'dog sky amphibian k squid z m'],
    sv: [5, 'dog d bear job butterfly b same', 'insect sky whale o frog b p'],
    id: [5, 'anybird c squid colour owl h five', 'duck body deer e crab r g']
};

test('every day has seven different questions, and none comes back within three days', async () => {
    const { SIZE } = await english;
    const { newRound, questionsOn, roundOf } = await days;
    for (const code of CODES) {
        const { game: { plan } } = await speak(code);
        assert.ok(plan.days.length >= 420, code);
        for (let day = plan.first; day < plan.first + plan.days.length; day += 1) {
            const today = questionsOn(day, plan);
            assert.equal(new Set(today).size, SIZE, `${code} day ${day}`);
            for (const id of today) for (const back of [1, 2, 3]) assert.ok(!(questionsOn(day - back, plan) || []).includes(id), `${code} day ${day}: ${id} again after ${back}`);
        }
        for (let turn = 0; turn < 40; turn += 1) assert.equal(new Set(roundOf(newRound(plan.first + turn, plan), plan)).size, SIZE);
        if (!OUT[code]) { assert.equal(plan.first, 7, code); continue; }
        assert.deepEqual([plan.first, plan.days[0], roundOf('k7m2x', plan).join(' ')], OUT[code], `${code}: its days are out`);
    }
});

test('titles and descriptions fit into Google’s lines', () => {
    for (const code of CODES) {
        const page = JSON.parse(fs.readFileSync(path.join(folder, code, 'page.json'), 'utf8'));
        for (const [name, most] of [['title', 65], ['title_endless', 65], ['description', 160], ['description_endless', 160]]) {
            const text = page[name].replace('{n}', '7').replace('{s}', '30').replace('{max}', '700');
            assert.ok(text.length <= most && !text.includes('{'), `${code} ${name}: ${text.length}`);
        }
    }
});

test('each file with names stays small enough for a phone, and its photos are there', async () => {
    const photos = new Set(fs.readdirSync(path.join(root, 'images', 'rare', 's')).map((file) => file.replace('.webp', '')));
    for (const code of CODES) {
        const { letters, names } = await speak(code);
        for (const letter of letters) {
            assert.match(letter, /^[a-z0-9-]+$/);
            const size = zlib.gzipSync(fs.readFileSync(path.join(folder, code, 'names', `${letter}.json`))).length;
            assert.ok(size < 65 * 1024, `${code} ${letter}: ${Math.round(size / 1024)} KB`);
            for (const [name, , photo] of names(letter).animals) assert.ok(!photo || photos.has(photo), `${code}: ${name} has no photo ${photo}`);
        }
    }
});

test('the server judges a game in its own language and pays a day once', async () => {
    const { checkRares, replay } = require('../lib/rare');
    const { dayStart } = require('../astro/src/lib/extreme-diff-day.mjs');
    for (const code of CODES) {
        const { game } = await speak(code);
        const ladders = read(code, 'ladders');
        const used = new Set();
        const typed = game.plan.days[0].split(' ').map((id) => { const [name] = ladders[id].find(([one]) => !used.has(one)); used.add(name); return name; });
        const mine = replay({ day: game.plan.first, typed, tongue: code });
        assert.equal(mine.tongue, code);
        assert.ok(mine.picks.every(Boolean), `${code}: ${JSON.stringify(mine.picks)}`);
        assert.equal(mine.points, mine.picks.reduce((sum, [, points]) => sum + points, 0));
        const now = dayStart(game.plan.first) + 3600000;
        assert.equal(checkRares([{ day: game.plan.first, typed, tongue: code }, { day: game.plan.first, typed }], now).length, 1, 'one a day, whatever language');
    }
    for (const tongue of ['xx', 'en ', '../de', { de: 1 }, 5]) assert.equal(replay({ day: 6, typed: Array(7).fill('tiger'), tongue }), null, String(tongue));
});

test('the pages know each other', { skip: !fs.existsSync(path.join(root, 'dist', 'de', 'rare-spawn.html')) && 'dist/ isn’t built' }, async () => {
    const page = (address) => fs.readFileSync(path.join(root, 'dist', `${address}.html`), 'utf8');
    const at = (code, end) => `https://animalbattlestats.com${code === 'en' ? '' : `/${code}`}/rare-spawn${end}`;
    for (const end of ['', '/unlimited']) for (const code of ['en', ...CODES]) {
        const html = page(`${code === 'en' ? '' : `${code}/`}rare-spawn${end}`);
        assert.ok(html.includes(`<html lang="${code}"`), code);
        assert.ok(html.includes(`<link rel="canonical" href="${at(code, end)}"`), code);
        const others = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, lang, href]) => [lang, href]));
        assert.deepEqual(others, { 'x-default': at('en', end), ...Object.fromEntries(['en', ...CODES].map((other) => [other, at(other, end)])) }, `${code}${end}`);
        for (const other of ['en', ...CODES]) assert.ok(html.includes(`href="${at(other, end).replace('https://animalbattlestats.com', '')}" lang="${other}"`), `${code}${end}: no way to ${other}`);
        if (code === 'en') continue;
        const [, title] = /<title>([^<]+)<\/title>/.exec(html);
        const [, description] = /<meta name="description" content="([^"]+)"/.exec(html);
        const plain = (text) => text.replace(/&#?\w+;/g, '’');
        assert.ok(plain(title).length <= 65 && plain(description).length <= 160, `${code}${end}: ${title.length}, ${description.length}`);
        assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /\{(n|s|max|top|low|easy|hard|more|count)\w*\}/, `${code}${end}: a gap nobody filled`);
        // a small style sheet stands in the page itself, so only the markup counts
        assert.ok(!html.replace(/<style[\s\S]*?<\/style>/g, '').includes('data-league'), `${code}: leagues are in English only`);
    }
    for (const code of CODES) assert.ok(page(`games-like-krillion/${code}`).includes(`href="/${code}/rare-spawn"`), `${code}: the way from the Krillion page`);
});

test('Russian letters, endings and slips stay distinct from the ASCII file names', async () => {
    const { flat, spell } = await abroad;
    const { rules, ask } = await speak('ru');
    assert.equal(flat('Ёж Й'), 'еж й');
    assert.equal(flat('Й'.normalize('NFD')), 'й');
    assert.notEqual(rules.keyOf('йод'), rules.keyOf('иод'));
    assert.equal(spell('ж'), 'zh');
    assert.equal(spell('щ'), 'shch');
    assert.equal(new Set(['акулы', 'акул', 'акула'].map(rules.keyOf)).size, 1);
    assert.equal(rules.keyOf('белая'), rules.keyOf('белый'));
    for (const word of ['акула', 'акулы', 'акул', 'белая акула']) assert.equal(ask('shark', word).is, 'yes', word);
    for (const [id, name] of [['four', 'рысь'], ['long', 'гиппопотам'], ['double', 'горилла'], ['same', 'акула'], ['hasй', 'сойка'], ['ж', 'жираф']]) assert.ok(rules.fits(id, name, ''), id);
    assert.equal(ask('mammal', 'медвед').name, ask('mammal', 'медведь').name);
    assert.ok(ask('mammal', 'медвед').slip);
    assert.equal(ask('mammal', 'лос').name, 'Лось');
    const sample = { animals: [['Съедобная лягушка', 1, 0, 'g']], names: ['съедобная лягушка|0'] };
    assert.ok(rules.judge('frog', 'седобная лягушка', rules.bookOf(sample)).slip);
    assert.equal(ask('mammal', 'я').is, 'human');
});

test('local compounds and keyboard spellings, including Turkish dotted and dotless I', async () => {
    const { ask, rules } = await speak('tr');
    for (const text of ['köpekbalığı', 'köpek balığı', 'köpekbalıkları', 'kopekbaligi', 'KÖPEK BALIĞI']) {
        assert.equal(rules.keyOf(text), rules.keyOf('köpekbalığı'), text);
        assert.equal(ask('shark', text).is, 'yes', text);
    }
    assert.equal(rules.nice('ıstakoz'), 'Istakoz');
    assert.equal(rules.nice('inek'), 'İnek');
    assert.equal(ask('s', 'su aygırı').name, 'Su aygırı');
    for (const [letter, word] of [['s', 'Şahin'], ['c', 'Çita'], ['u', 'Üveyik'], ['i', 'Istakoz'], ['i', 'İnek']]) assert.ok(rules.fits(letter, word, ''));
    assert.ok((await speak('nl')).rules.fits('job', 'Koningspinguïn', ''));
    assert.ok((await speak('sv')).rules.fits('job', 'Kungsfågel', ''));
    assert.ok((await speak('sv')).rules.fits('a', 'Älg', ''));
    const indonesian = await speak('id');
    assert.equal(indonesian.ask('shark', 'ikan hiu putih').name, indonesian.ask('shark', 'hiu putih').name);
    for (const [id, word] of [['owl', 'burung hantu'], ['snake', 'ular kobra'], ['anybird', 'burung elang']]) assert.equal(indonesian.ask(id, word).is, 'yes');
});

test('a monk seal and a cardinal have a job in their name, in every language', async () => {
    const { CLERGY } = await import('../scripts/rare-abroad/shown.mjs');
    for (const [code, word] of Object.entries({ de: 'Mönchsrobbe', es: 'foca monje', fr: 'phoque moine', it: 'foca monaca', pl: 'foka mniszka', pt: 'foca-monge', ru: 'тюлень-монах', nl: 'rode kardinaal', sv: 'munksäl', id: 'anjing laut biarawan' })) {
        assert.ok(CLERGY[code].length);
        assert.equal((await speak(code)).ask('job', word).is, 'yes', `${code}: ${word}`);
    }
});

test('the five new editions have real examples, distinct letter addresses and working language links', async () => {
    const { allIn, pathOf, lettersOf } = await import('../astro/src/lib/letters-abroad.js');
    const { fightIn, nameOf, rareIn, versions } = await import('../astro/src/lib/rare-tongues.js');
    const { playFor, roomFor } = await import('../astro/src/lib/like-krillion.mjs');
    for (const [code, route] of Object.entries({ ru: 'zhivotnye-na-bukvu-n', tr: 'n-ile-baslayan-hayvanlar', nl: 'dieren-met-n', sv: 'djur-pa-n', id: 'hewan-dari-huruf-n' })) {
        assert.equal(pathOf(code, code === 'ru' ? 'н' : 'n'), `/${code}/${route}`);
        assert.ok(nameOf(code));
        // a link names a language only when the fight game speaks it
        assert.equal(fightIn(code), code === 'ru' ? '/extreme-diff?lang=ru' : '/extreme-diff');
        for (const link of [fightIn(code), playFor(code), roomFor(code)]) assert.equal(link.includes('lang='), code === 'ru', link);
        const { example, page, text } = rareIn(code);
        assert.equal(new Set(example.rows.map((row) => row.name)).size, 3);
        for (const ending of ['', '_endless']) {
            assert.ok(text(page[`title${ending}`]).length <= 65);
            assert.ok(text(page[`description${ending}`]).length <= 160);
            assert.ok(versions(!!ending).some(([lang]) => lang === code));
        }
        const paths = allIn(code).letters.map(({ letter }) => pathOf(code, letter));
        assert.ok(paths.every((at) => /^\/[a-z]{2}\/[a-z-]+$/.test(at)));
        assert.equal(new Set(paths).size, paths.length);
        for (const l of { tr: 'çşıiöü', sv: 'åäö', ru: 'ейжщ' }[code] || '') assert.ok(lettersOf(code).includes(l), l);
    }
});
