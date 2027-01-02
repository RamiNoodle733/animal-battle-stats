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
const CODES = fs.readdirSync(folder).filter(code => code !== 'road').sort();
const { smallRoad } = require('../astro/src/lib/rare-editions.mjs');
const indexed = CODES.filter(code => !smallRoad(code));
const answers = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rare-answers-abroad.json'), 'utf8'));
// Keep the earlier fixtures byte-for-byte. Arabic's independent fixture also pins the kilometres.
const { cleanArabic } = require('../astro/src/lib/rare-abroad.mjs');
answers.ar = { ...require('./fixtures/rare-answers-ar.json'), right: {} };
for (const [, ...names] of answers.ar.everyday) for (const word of names) (answers.ar.right[cleanArabic(word)[0]] ||= []).push(word);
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

test('wild animals, names inside names and local look-ups in French, Spanish and Polish', async () => {
    const rows = [];
    const take = (code, id, words, expected = 'yes') => {
        for (const word of words.split('|')) rows.push([code, id, word, expected]);
    };
    for (const [id, adjective, one, many, name] of [
        ['wolf', 'dziki', 'pies', 'psy', 'Likaon'],
        ['cat', 'dziki', 'kot', 'koty', 'Żbik'],
        ['mammal', 'dziki', 'królik', 'króliki', 'Królik europejski'],
        ['mammal', 'dziki', 'osioł', 'osły', 'Osioł nubijski'],
        ['mammal', 'dziki', 'bawół', 'bawoły', 'Arni'],
        ['anybird', 'dziki', 'gołąb', 'gołębie', 'Gołąb skalny'],
        ['duck', 'dzika', 'kaczka', 'kaczki', 'Krzyżówka'],
        ['anybird', 'dzika', 'gęś', 'gęsi', 'Gęgawa'],
        ['mammal', 'dzika', 'koza', 'kozy', 'Koza bezoarowa'],
        ['mammal', 'dzika', 'owca', 'owce', 'Owca dzika'],
        ['mammal', 'dziki', 'koń', 'konie', 'Koń dziki'],
        ['anybird', 'dziki', 'indyk', 'indyki', 'Indyk dziki']
    ]) {
        for (const [word, animal] of [[adjective, one], ['dzikie', many]]) {
            take('pl', id, word + ' ' + animal + '|' + animal + ' ' + word, { name });
        }
    }
    take('pl', 'wolf', 'dzikiego psa|dzikich psów|dziki pies', { name: 'Likaon', photo: 'Q173651' });
    take('pl', 'mammal', 'dzik|dziki|dzika|dzika świnia|dzikie świnie|dziki wieprz|guziec|pekari', 'pig');
    take('pl', 'rodent', 'świnka morska');
    take('pl', 'anybird', 'dzikie|dzikiego|dzikich', 'unknown');
    take('fr', 'beast', 'éléphant|éléphanteau|léopard|léopardeau', 'no');
    take('pl', 'body', 'karaluch', 'no');
    take('pl', 'job', 'pies', 'no');
    take('fr', 'plant', 'pinson|pinscher', 'no');
    take('es', 'plant', 'papamoscas', 'no');

    take('es', 'place', 'dragón de Komodo|tortuga de Florida|pantera de Florida|víbora del Gabón|león del Atlas|mono de Gibraltar');
    take('es', 'place', 'mastín del Pirineo|delfín del Ganges|foca de Baikal|leopardo de Amur|águila filipina|podenco ibicenco');
    take('es', 'place', 'perdiguero de Burgos|terranova|pomerania|chihuahua|labrador');
    take('fr', 'plant', 'sphinx du tilleul|sphinx du laurier-rose|sphinx du liseron|bombyx du mûrier|tarin des aulnes');
    take('fr', 'plant', 'martre des pins|écureuil des pins|requin citron|concombre de mer|anémone de mer|pyrale du buis');
    take('fr', 'plant', 'doryphore de la pomme de terre|teigne du poireau|mouche de la cerise|mouche de l\'olive');
    take('pl', 'job', 'szop pracz|kornik drukarz|monarcha|mrówka faraona|wojownik zbrojny|bojownik syjamski|miecznik');
    take('pl', 'job', 'murarka ogrodowa|krab pustelnik');
    take('pl', 'body', 'nosorożec|koziorożec|nosacz|ostronos|płaskonos|głowomłot|czarnogłówka|dziobak|krocionóg|uszatka|zębacz');
    take('pl', 'body', 'rekin wielkogębowy|żółw czerwonolicy');
    take('es', 'plant', 'escarabajo de la patata|mariposa de la col|tiburón limón|pez limón|anémona de mar');
    take('fr', 'beast', 'éléphant de mer|léopard de mer|chauve-souris');
    take('pl', 'plant', 'ogórek morski|modliszka storczykowa|stonka ziemniaczana|bielinek kapustnik|pokrzywnica|orzesznica');
    take('pl', 'plant', 'żołędnica|trzcinniczek|cytrynek');
    take('pl', 'water', 'żaba jeziorkowa|strumieniówka|brzegówka');
    take('pl', 'body', 'nosorożce|koziorożce|głowomłoty|żółwie czerwonolice|dzioborożec|butlonos');
    take('pl', 'job', 'szopy pracze|wojownicy zbrojni|kraby pustelniki');
    take('fr', 'beast', 'musaraigne éléphant|éléphants de mer|léopards de mer|chauves-souris');
    take('es', 'place', 'dragones de Komodo|leones del Atlas|delfines del Ganges|águilas filipinas|labradores');
    take('es', 'plant', 'peces limón|escarabajo de la papa');

    take('fr', 'mammal', 'hérisson', { looks: 4353, points: 15, photo: 'Q6120' });
    take('fr', 'dog', 'bull terrier', { looks: 4699, points: 13, photo: 'Q38322' });
    take('fr', 'dog', 'bouledogue anglais|bulldog', { looks: 2203, points: 30, photo: 'Q38383' });
    take('fr', 'rodent', 'gerboise', { looks: 1174, points: 45, photo: 'Q273071' });
    take('fr', 'frog', 'rainette', { looks: 832, points: 53, photo: 'Q1144302' });
    take('fr', 'marsupial', 'kangourou roux', { looks: 744, points: 56, photo: 'Q104831614' });
    take('fr', 'frog', 'crapaud accoucheur', { looks: 669, points: 58 });
    take('fr', 'mammal', 'colobe', { looks: 518, points: 64 });
    take('fr', 'shark', 'requin dormeur', { looks: 496, points: 65, photo: 'Q44511' });
    take('es', 'deer', 'gamo', { looks: 1765, points: 40, photo: 'Q912336' });
    take('es', 'deer', 'Dama dama', { looks: 1765, points: 40 });
    take('es', 'lizard', 'lagartija', { looks: 1704, points: 41 });
    take('es', 'dino', 'braquiosaurio', { looks: 1747, points: 40, photo: 'Q14397' });
    take('es', 'dino', 'ceratosaurio', { looks: 767, points: 59, photo: 'Q130902' });
    take('es', 'dino', 'amargasaurus', { looks: 477, points: 70 });
    take('pl', 'anyfish', 'płaszczka', { looks: 1453, points: 27, photo: 'Q5328202' });
    take('pl', 'anyfish', 'arapaima', { looks: 908, points: 38, photo: 'Q9948893' });
    take('pl', 'anyfish', 'glonojad', { looks: 806, points: 41 });
    take('pl', 'shark', 'rekin młot', { looks: 652, points: 46, photo: 'Q208490' });
    take('pl', 'wolf', 'lis srebrny', { looks: 478, points: 53, photo: 'Q2574250' });
    take('pl', 'crab', 'rozwielitka|dafnia', { looks: 953, points: 37 });
    take('pl', 'anyfish', 'latimeria', { looks: 756, points: 42 });
    take('pl', 'marsupial', 'numbat|mrówkożer workowaty', { looks: 521, points: 51, photo: 'Q242419' });

    take('fr', 'insect', 'gerris|frelon japonais|guêpe papier|sphex|philanthe apivore|fourmi moissonneuse|mouche verte|scarabée éléphant');
    take('fr', 'lizard', 'téju');
    take('fr', 'turtle', 'tortue radiée|tortue des Seychelles');
    take('fr', 'marsupial', 'potorou');
    take('fr', 'amphibian', 'olm|mantella dorée');
    take('fr', 'rodent', 'rat géant de Gambie');
    take('fr', 'mammal', 'baudet du Poitou|watusi|musaraigne éléphant|tamarin');
    take('fr', 'squid', 'seiche flamboyante|poulpe noix de coco');
    take('fr', 'shark', 'wobbegong');
    take('fr', 'anybird', 'weka');
    take('fr', 'spider', 'araignée napoléon');
    take('fr', 'owl', 'ninoxe|hibou pêcheur');
    take('fr', 'catbreed', 'chat bengal');
    take('fr', 'anyfish', 'raie aigle');
    take('fr', 'e', 'émerillon');
    take('fr', 'sky', 'panthère nébuleuse|léopard nébuleux');
    take('es', 'duck', 'porrón');
    take('es', 'penguin', 'pingüino crestado|pájaro bobo');
    take('es', 'anyfish', 'pez dragón|pez arquero|mahi mahi|pez hoja|tenca');
    take('es', 'squid', 'calamar volador|pulpo del coco');
    take('es', 'lizard', 'teyú|lagartija colilarga');
    take('es', 'cat', 'cunaguaro');
    take('es', 'insect', 'velutina|isula|hormiga faraón|avispa papelera|avispón japonés|mantis orquídea|picudo rojo|escarabajo elefante');
    take('es', 'rodent', 'pericote|rata gigante de Gambia|puercoespín crestado|ratón de bosque');
    take('es', 'dog', 'spitz alemán|bodeguero andaluz|pointer|pastor mallorquín|perro de aguas');
    take('es', 'deer', 'venado colorado|ciervo de Timor');
    take('es', 'snake', 'krait');
    take('es', 'anybird', 'zarcero');
    take('es', 'mammal', 'antílope tibetano');
    take('pl', 'crab', 'kiełż|krab pająkowaty|kieszeniec');
    take('pl', 'anyfish', 'pyszczak|minóg rzeczny|minóg strumieniowy|molinezja');
    take('pl', 'marsupial', 'bilbi|kangur drzewny');
    take('pl', 'mammal', 'tamaryna|szczur wodny');
    take('pl', 'parrot', 'kakadu białoczuba|papużki nierozłączki|modrolotka|wróbliczka');
    take('pl', 'turtle', 'żółw pudełkowy|żółw żabuti');
    take('pl', 'raptor', 'myszołów towarzyski');
    take('pl', 'seal', 'uchatka stellera|foka harfowa');
    take('pl', 'lizard', 'scynk niebieskojęzyczny');
    take('pl', 'shark', 'wobbegong');
    take('pl', 'horse', 'koń sztumski|kuc feliński|connemara|pinto');
    take('pl', 'insect', 'grabarz pospolity|pszczoła murarka|kwieciak jabłkowiec|korowódka sosnówka');
    take('pl', 'spider', 'pająk krzyżak|pająk wodny');
    take('pl', 'whale', 'delfin rzeczny');
    take('pl', 'number', 'czworook|siedmiokropka|pancernik trójpaskowy');
    take('pl', 'anyfish', 'dafnia', 'no');
    take('fr', 'anyfish', 'gerris', 'no');
    take('es', 'duck', 'serreta', { name: 'Serreta grande' });

    for (const [code, id, typed, expected] of rows) {
        const { ask, game } = await speak(code);
        const got = ask(id, typed);
        const label = [code, id, typed].join(' ');
        assert.equal(got.is, typeof expected === 'string' ? expected : 'yes', label);
        assert.ok(!got.slip, label);
        if (typeof expected === 'string') continue;
        for (const [key, value] of Object.entries(expected)) assert.equal(got[key], value, label);
        if (expected.looks) {
            for (const other of Object.keys(game.asks)) {
                if (other === 'starts' || other === 'has') continue;
                const result = ask(other, typed);
                if (result.is === 'yes') assert.equal(result.looks, expected.looks, label + ' ' + other);
            }
        }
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

test('a well-known animal never counts as another one that shares its name', async () => {
    for (const [code, id, typed, is] of [['es', 'place', 'gato', 'no'], ['es', 's', 'gato', 'no'], ['es', 'hasl', 'perro', 'no'], ['es', 'cat', 'gato', 'yes'], ['es', 'g', 'gato', 'yes'], ['es', 'place', 'gato persa', 'yes'],
        ['pt', 'colour', 'gato', 'no'], ['pt', 'cat', 'gato', 'yes'], ['fr', 'job', 'renard', 'no'], ['fr', 'sky', 'dauphin', 'no'], ['fr', 'r', 'renard', 'yes'], ['fr', 'whale', 'dauphin', 'yes'], ['it', 's', 'pavone', 'no'], ['it', 'p', 'pavone', 'yes']]) {
        const { ask } = await speak(code);
        assert.strictEqual(ask(id, typed).is, is, `${code} ${id} ${typed}`);
    }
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

// On January 1, 2027, twelve thousand people played before one of them wrote that a bee pays the full 100 km. An animal's own entry in
// Wikidata can hang on another page than the one with exactly its name, and then the number is a stranger's.
test('a Japanese name everybody knows never pays like one nobody knows', async () => {
    const { ask, game } = await speak('ja');
    const pays = (name) => [...new Set(game.plan.days.flatMap((line) => line.split(' ')))].map((id) => ask(id, name)).filter(({ is }) => is === 'yes').map(({ points }) => points);
    const most = (name) => { const all = pays(name); assert.ok(all.length, name + ' counts nowhere'); return Math.max(...all); };
    for (const name of ['アブラゼミ', 'ミンミンゼミ', 'ツクツクボウシ', 'ヒグラシ', 'オオクワガタ', 'ノコギリクワガタ', 'カナブン', 'タガメ', 'サワガニ', 'アイガモ', 'リュウグウノツカイ', 'アマガエル', 'トノサマガエル', 'セミ', 'ハエ', 'アメンボ', 'サザエ', 'アサリ', 'メダカ', 'カモメ', '白鳥', '鰻', '蛍', 'ゲンゴロウ', 'マムシ', 'ハブ', 'コブラ', 'イモリ']) assert.ok(most(name) <= 80, name + ' pays ' + most(name) + ' km');
    for (const [name, km] of [['タヌキ', 50], ['狸', 50], ['カワセミ', 68], ['オニヤンマ', 70], ['ウナギ', 73], ['ハクチョウ', 79], ['カモシカ', 35], ['パンダ', 53]]) assert.ok(most(name) <= km, name + ' pays ' + most(name) + ' km');
    assert.ok(ask('mammal', 'テン').points <= 71, 'テン, the marten');
    // a word for a whole kind is as known as the best-known animal in it
    for (const [name, other] of [['ハチ', 'スズメバチ'], ['クモ', 'ジョロウグモ'], ['ヤモリ', 'ニホンヤモリ'], ['インコ', 'ワカケホンセイインコ'], ['トカゲ', 'コモドオオトカゲ'], ['サメ', 'ホホジロザメ']]) assert.equal(most(name), Math.min(...pays(other)), name);
    // and the little-known ones go as far as before
    for (const name of ['サビネコ', 'ニホンアカガエル', 'クリイロナマコ', 'オオセイボウ', 'クレナイオオイカリナマコ']) if (pays(name).length) assert.ok(most(name) >= 90, name + ' pays ' + most(name) + ' km');
    assert.ok(Object.values(game.count.seen).every((looks) => looks > 3000 || looks < 250000), 'numbers');
    assert.equal(ask(game.plan.days[0].split(' ')[0], 'カエンタケ').is === 'yes', false);
});

// The days are out: what friends compare never changes, and a round from a link stays the round it was.
const OUT = {
    ar: [11, 'snake ن ض+ط bear+wolf hasص hasك shark+seal', 'turtle+snake س م bear+wolf hasم hasط bear+shark'],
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
    id: [5, 'anybird c squid colour owl h five', 'duck body deer e crab r g'],
    ja: [11, 'コ wolf frog hasマ squid+crab ミ shark+dino', 'shark+whale hasウ hasケ shark butterfly+bat hasヨ owl+parrot']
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
        assert.deepEqual(others, smallRoad(code) ? {} : { 'x-default': at('en', end), ...Object.fromEntries(['en', ...indexed].map((other) => [other, at(other, end)])) }, `${code}${end}`);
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
    for (const code of indexed) assert.ok(page(`games-like-krillion/${code}`).includes(`href="/${code}/rare-spawn"`), `${code}: the way from the Krillion page`);
});

test('Japanese readings, nicknames and voiced compounds reach the same files and scores', async () => {
    const { alphabet, spell, fileLetter } = await abroad;
    const { rules, ask, game } = await speak('ja');
    const letters = [...alphabet('ja')].map(spell);
    assert.equal(new Set(letters).size, letters.length);
    assert.ok(letters.every(file => /^k-[a-z]+$/.test(file)));
    assert.deepEqual(['ア', 'カ', 'ガ', '虎', 'a'].map(fileLetter), ['k-a', 'k-ka', 'k-ga', 'kanji', 'a']);
    for (const names of [
        ['ライオン', 'らいおん', 'ﾗｲｵﾝ', 'ライオンさん', 'ライオンちゃん', 'らいおんくん', 'ライオンさま', 'ライ・オン（動物）'],
        ['馬', 'お馬さん'], ['ベロキラプトル', 'ヴェロキラプトル'], ['バビブベボ', 'ヴァヴィヴヴェヴォ'],
        ['ジズ', 'ヂヅ'], ['lion', 'ＬＩＯＮ'], ['チーター', 'ちた']
    ]) assert.equal(new Set(names.map(rules.keyOf)).size, 1, names.join(' '));
    for (const [id, name, ...others] of [
        ['cat', 'ライオン', 'らいおん', 'ﾗｲｵﾝ', 'ライオンさん'], ['cat', 'トラ', '虎'], ['mammal', 'ウマ', 'お馬さん'],
        ['mammal', 'ゾウ', '象'], ['bear', '白熊', 'シロクマ'], ['owl', 'フクロウ', '梟'], ['whale', 'イルカ', '海豚'],
        ['wolf', 'オオカミ', 'おおかみさん'], ['mammal', 'サル', 'お猿さん'], ['bear', 'クマ', '熊', 'くまさん'],
        ['dog', 'ゴールデン・レトリバー', 'ゴールデンレトリバー'], ['shark', 'トラザメ', 'トラサメ'],
        ['shark', 'ジンベエザメ', 'じんべえざめ', 'ジンベエサメ']
    ]) {
        // ("said" is the other name of the same animal that was typed, and changes nothing else)
        const same = (typed) => { const { said, ...rest } = ask(id, typed); return rest; };
        assert.equal(ask(id, name).is, 'yes', name);
        for (const typed of others) assert.deepEqual(same(typed), same(name), typed);
    }
    // Another of its own names is shown beside the animal's name, and a wrong spelling of a pterosaur isn't.
    const frog = ask('frog', 'フクラガエル');
    assert.deepEqual(ask('frog', 'アメフクラガエル'), { ...frog, said: 'アメフクラガエル' });
    assert.equal(frog.said, undefined);
    for (const id of ['reptile', 'ケ+コ']) for (const typed of ['ケツァルコアトル', 'ケツァコアトル', 'ケツアルコアトルス']) assert.deepEqual(ask(id, typed), ask(id, 'ケツァルコアトルス'), typed);
    for (const pair of ['サメ ザメ', 'カエル ガエル', 'クモ グモ', 'サル ザル', 'トリ ドリ', 'キツネ ギツネ', 'カメ ガメ', 'カニ ガニ', 'ハチ バチ', 'ハト バト', 'シカ ジカ', 'タヌキ ダヌキ']) {
        const [a, b] = pair.split(' ');
        assert.ok(game.count.heads[a] && game.count.heads[a] === game.count.heads[b], pair);
    }
    for (const name of ['オオサンショウウオ', 'オオサンショウウオ属']) assert.equal(ask('amphibian', name).is, 'yes', name);
    assert.equal(ask('mammal', 'オランウータソ').slip.far, 1);
    for (const name of ['オランウーソソ', 'ライオソ']) assert.equal(ask('mammal', name).is, 'unknown', name);
    for (const [id, name] of [['four', 'チーター'], ['five', 'ハムスター'], ['six', 'チンパンジー'], ['long', 'ミシシッピアカミミガメ'], ['endsn', 'らいおん'], ['four', '白熊'], ['ア', 'あり'], ['beast', 'ネコザメ'], ['colour', 'シロフクロウ'],
        // (whatever stands in the letters counts, like the silver in ペンギン)
        ['colour', 'クロコダイル'], ['colour', 'ペンギン'], ['colour', 'フクロウ']]) {
        assert.equal(ask(id, name).is, 'yes', name);
    }
    for (const [id, name] of [['four', 'チンパンジー'], ['endsn', 'トラ'], ['colour', 'キリン'], ['beast', 'シマリス'], ['shark', 'チョウザメ'], ['shark', 'コバンザメ'], ['shark', 'イルカ'], ['snake', 'カナヘビ']]) {
        assert.equal(ask(id, name).is, 'no', name);
    }
});

test('Japanese names that sound like pigs and names that may never appear as examples', async () => {
    const { BAD } = await import('../scripts/rare-abroad/shown.mjs');
    const { ask, rules, letters, names } = await speak('ja');
    for (const typed of ['ぶた', 'ブタ', '豚', '猪', 'イノシシ', 'ミニブタ', 'イボイノシシ', 'ニホンイノシシ', 'イノブタ', 'ブタさん', 'ﾌﾞﾀ', 'クビワペッカリー', 'バビルサ']) {
        assert.equal(ask('mammal', typed).is, 'pig', typed);
    }
    for (const [id, typed] of [['mammal', 'ツチブタ'], ['whale', '海豚'], ['anyfish', '河豚'], ['mammal', 'ブタバナアナグマ'], ['turtle', 'ブタバナガメ'], ['mammal', 'ミナミブタオザル']]) {
        assert.equal(rules.isPig(typed), false, typed);
        assert.equal(ask(id, typed).is, 'yes', typed);
    }
    for (const [id, typed] of [['insect', 'オニヤンマ'], ['anybird', 'フンボルトペンギン'], ['insect', 'アノフタルムス・ヒトラリ']]) {
        const got = ask(id, typed);
        assert.equal(got.is, 'yes', typed);
        assert.equal(got.photo, 0, typed);
    }
    for (const letter of letters) for (const [name, , photo] of names(letter).animals) {
        assert.ok(!rules.isPig(name), name);
        if (photo) assert.doesNotMatch(name, BAD.ja);
    }
    for (const [name] of Object.values(read('ja', 'ladders')).flat()) assert.doesNotMatch(name, BAD.ja);
});

test('Japanese uses the easy questions and the road distance from day eleven', async () => {
    const { milesOf } = await import('../astro/src/lib/rare-scale.mjs');
    const { rules, game } = await speak('ja');
    assert.equal(game.plan.repeatFrom, 11);
    for (const views of [null, 0, 999, 1000, 1100, 2500, 11734, 65672, 250000]) assert.equal(rules.pointsOf(views), milesOf(views));
    const used = new Set(game.plan.days.join(' ').split(' '));
    for (const id of ['ア', 'カ', 'サ', 'タ', 'ハ', 'マ', 'colour', 'beast', 'four', 'five', 'six', 'long', 'endsn']) assert.ok(used.has(id), id);
    assert.equal(fs.existsSync(path.join(folder, 'ja', 'letters.json')), false);
    const page = read('ja', 'page');
    for (const title of [page.title, page.title_endless]) assert.match(title, /^初耳アニマル/);
    assert.doesNotMatch(JSON.stringify([page, Object.values(game.lines)]), /Rare Spawn/);
    assert.doesNotMatch(page.title + page.title_endless, /Krillion/);
    const typed = require('../scripts/rare-abroad/typed/ja.json');
    const tries = Object.entries(typed).flatMap(([id, list]) => list.map(name => [id, name]));
    const { ask } = await speak('ja');
    assert.ok(tries.length >= 800 && tries.filter(([id, name]) => ask(id, name).is !== 'yes').length < tries.length * .02);
    assert.ok(Object.values(answers.ja.wrong).flat().length >= 30);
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

test('no animal name that everybody in Japan knows is unknown there', async () => {
    const { ask } = await speak('ja');
    const names = fs.readFileSync(path.join(__dirname, 'fixtures', 'famous-names-ja.txt'), 'utf8').split(/\r?\n/).filter(Boolean);
    assert.ok(names.length > 480, String(names.length));
    assert.deepEqual(names.filter((name) => ask('mammal', name).is === 'unknown'), []);
    const spiny = ask('insect', 'トゲアリトゲナシトゲトゲ');
    assert.deepEqual([spiny.is, spiny.name, spiny.looks], ['yes', 'トゲアリトゲナシトゲトゲ', 1378]);
    for (const id of ['food', 'number']) assert.equal(ask(id, 'スベスベマンジュウガニ').is, 'yes', id);
});

test('the questions that go by a word in the name take what people in Japan type first', async () => {
    const { ask } = await speak('ja');
    const lists = require('./ja-word-questions.json');
    assert.equal(Object.keys(lists).length, 11);
    const wrong = Object.entries(lists).flatMap(([id, { yes, no }]) => [...yes.map(name => [id, name, 'yes']), ...no.map(name => [id, name, 'no'])]).map(([id, name, is]) => [id, name, is, ask(id, name).is]).filter(([, , is, got]) => is !== got);
    assert.deepEqual(wrong, []);
});

test('a fossil by both its names is the one the Japanese game has by the first, and only then', async () => {
    const { ask } = await speak('ja');
    for (const [typed, name] of [['ブラキオサウルス・アルティトラクス', 'ブラキオサウルス'], ['トリケラトプス プロルスス', 'トリケラトプス'], ['アンキロサウルス・マグニヴェントリス', 'アンキロサウルス']]) {
        const got = ask('dino', typed);
        assert.deepEqual([got.is, got.name], ['yes', name], typed);
    }
    assert.equal(ask('shark', 'ブラキオサウルス・アルティトラクス').is, 'no', 'and it stays a dinosaur');
    // The letters are those of the name the game has, whatever stands behind it.
    assert.equal(ask('endsn', 'ブラキオサウルス・アルティトラクスン').is, 'unknown');
    for (const typed of ['コアラ・ゴリラ', 'ゴリラ・コアラ', 'ゴリラ アメリカ', 'オオカミ・ゴリラ'])
        assert.equal(ask('mammal', typed).is, 'unknown', typed);
    assert.equal(ask('dino', 'ステゴサウルス・ゴリラ').is, 'unknown');
    assert.equal(ask('mammal', 'ゴリラ・ゴリラ').is, 'yes', 'a repeated genus can be a real species name');
    assert.equal(ask('mammal', 'コアラ').is, 'yes');
    for (const typed of ['ライオン・キング', 'タイガー・ウッズ', 'ミッキー・マウス', 'モモ・スケ']) assert.equal(ask('dino', typed).is, 'unknown', typed);
});

test('the Japanese game knows the animals on the long list, by every spelling, and none of them is a pig', async () => {
    const { ask, rules } = await speak('ja');
    const { animals, names } = require('../scripts/rare-abroad/more/ja.json');
    assert.ok(animals.length > 5900 && Object.values(names).flat().length > 1290);
    const unknown = [...animals.map(([, , , name]) => name), ...Object.values(names).flat()].filter((name) => rules.isPig(name) || ask('four', name).is === 'unknown');
    assert.deepEqual(unknown, []);
    // What players wrote under our film, and what phones in Japan turn a name into.
    for (const name of ['スライゴオオサンショウウオ', 'パラオオウムガイ', 'ミナミヌマエビ', 'ランチュウ', '琉金', 'らんちゅう', '名古屋コーチン', '和牛', '茶トラ', 'トマトガエル', 'ラティメリア・メナドエンシス', 'フォーゲルコップカタカケフウチョウ', 'フライシュマンアマガエルモドキ', 'セーシェルガエル', 'フタバスズキリュウ', 'ミジンコ', '鈴虫', '栄螺', '翡翠', '青大将', '女郎蜘蛛']) assert.notEqual(ask('four', name).is, 'unknown', name);
});

test('a real animal that doesn\'t fit hears why, and a question with two choices never just says "again"', async () => {
    const { ask, rules } = await speak('ja');
    const near = require('../data/rare/abroad/ja/near.json');
    const game = require('../data/rare/abroad/ja/game.json');
    const all = Object.entries(near).flatMap(([id, lines]) => Object.entries(lines).map(([name, why]) => ({ id, name, why })));
    assert.ok(all.length > 330, String(all.length));
    for (const { id, name, why } of all) {
        assert.ok(game.asks[id], id);
        assert.match(why, /。$/);
        assert.ok(why.length <= 24 && !rules.isPig(name), why);
        const got = ask(id, name);
        assert.ok(got.is === 'no' && got.of.includes(name), `${id} ${name} ${JSON.stringify(got)}`);
    }
    // What players typed for "a shark or a dinosaur" and took for a hole in our list.
    for (const [id, typed, why] of [['dino', 'ケツァルコアトルス', 'ケツァルコアトルスは翼竜。'], ['dino', 'フタバスズキリュウ', 'フタバスズキリュウは首長竜。'], ['shark', 'サカタザメ', 'サカタザメはエイの仲間。'], ['shark', 'ヘリコプリオン', 'ヘリコプリオンはギンザメの仲間。']]) {
        const { is, of } = ask('shark+dino', typed);
        assert.equal(is, 'no', typed);
        assert.equal(of.map(name => near[id][name]).find(Boolean), why);
    }
    for (const [id, [asked, line]] of Object.entries(game.asks)) {
        if (!id.includes('+')) continue;
        assert.match(line, /でどうぞ。$/, id);
        assert.ok(line.length <= 24, line);
        for (const part of id.split('+')) if (part.length === 1) assert.ok(line.includes(`「${part}」`) && asked.includes(`「${part}」`), line);
    }
    assert.equal(rules.askOf('shark+dino')[1], 'サメか、恐竜でどうぞ。');
    // and jumping spiders are spiders, although their names end like birds'
    for (const name of ['チャスジハエトリ', 'ネコハエトリ', 'カラスハエトリ']) assert.equal(ask('spider', name).is, 'yes', name);
    assert.equal(ask('spider', 'ルリオーストラリアムシクイ').is, 'no');
});

test('a name with another animal in it: whatever stands in the letters counts, and at the end only another kind of animal', async () => {
    const { ask } = await speak('ja');
    for (const name of ['ネコザメ', 'ウシガエル', 'スズメバチ', 'カモシカ', 'アリクイ', 'クモザル', 'オオカミウオ', 'ヤブイヌ', 'ウミウシ', 'ウミネコ', 'アライグマ', 'カナヘビ']) assert.equal(ask('beast', name).is, 'yes', name);
    for (const name of ['シマリス', 'クロヤマアリ']) assert.notEqual(ask('beast', name).is, 'yes', name);
    // What players in Japan typed and weren't given.
    for (const name of ['エメラルドゴキブリバチ', 'ヒトコブラクダ', 'フタコブラクダ', 'カツオノエボシ', 'カワセミ', 'ヤマセミ', 'ゴキブリ', 'クロゴキブリ', 'カイツブリ', 'ウミウシ', 'アオウミウシ', 'アオミノウミウシ', 'ヨツユビハリネズミ', 'レッサーパンダ', 'アシカ', 'カリフォルニアアシカ', 'カモシカ', 'ニホンカモシカ', 'キリギリス', 'スローロリス', 'カメレオン', 'カメムシ', 'イワシ', 'マイワシ', 'カクレクマノミ', 'クマムシ', 'ヤブイヌ', 'ウミネコ', 'アライグマ', 'ハリモグラ', 'シロアリ', 'ライチョウ', 'イワシクジラ', 'ミンククジラ', 'オオカミウオ', 'トラツグミ', 'ネコザメ', 'タイノエ', 'アジサシ', 'シジュウカラガン', 'サンゴヘビ', 'ハブクラゲ', 'オヒョウ', 'ワカサギ', 'トリケラトプス', 'アブラゼミ', 'テントウムシ', 'ウサギ', 'ワライカワセミ', 'ヘビクイワシ', 'イヌワシ', 'カモノハシ', 'コウモリダコ', 'シジミチョウ', 'アリクイ', 'クイナモドキ']) assert.equal(ask('beast', name).is, 'yes', name);
    for (const name of ['ネコ', 'イエネコ', 'ライオン', 'キリン', 'ヒグマ', 'ツキノワグマ', 'ゴリラ', 'ジンベエザメ', 'シロナガスクジラ', 'コウテイペンギン', 'ニホンザル', 'インドゾウ', 'キングコブラ', 'ジョロウグモ', 'オニヤンマ', 'クロマグロ', 'ニホンジカ', 'カピバラ', 'ダイオウイカ']) assert.equal(ask('beast', name).is, 'no', name);
});

test('Arabic spelling, keyboard variants and plural endings share a key without merging separate animals', async () => {
    const { rules: { keyOf } } = await speak('ar');
    const same = [['الأسد', 'اسد'], ['أَسَد', 'أسد'], ['أســـد', 'أسد'], ['قطة', 'قطه'], ['القطة', 'قط'], ['أرنب', 'ارنب'], ['فأر', 'فار'], ['زرافة', 'الزرافه'], ['سلحفاة', 'سلحفاه'], ['أفعى', 'افعي'], ['حرباء', 'حربا'], ['دب قطبي', 'الدب القطبى'], ['دب قطبي', 'دب قطبی'], ['أم 44', 'ام ٤٤'], ['آكل النمل', 'اكل النمل'], ['نحلة', 'النحل'], ['كلب', 'کلب'], ['ببغاء', 'الببغاء'], ['أبو بريص', 'ابوبريص'], ['ابن آوى', 'ابن اوى'], ['ألباكا', 'الباكا'], ['فلامنغو', 'الفلامنغو']];
    const apart = [['حمار', 'حمام'], ['نمل', 'نمر'], ['نسر', 'نسناس'], ['عقرب', 'عقاب'], ['ضبع', 'ضب'], ['بط', 'بطريق'], ['جمل', 'جعل'], ['فيل', 'فأر'], ['ذئب', 'دب'], ['غراب', 'غرير'], ['سمك', 'سمان'], ['ديك', 'ديناصور']];
    for (const [a, b] of same) assert.equal(keyOf(a), keyOf(b), a + ' / ' + b);
    for (const [a, b] of apart) assert.notEqual(keyOf(a), keyOf(b), a + ' / ' + b);
});
