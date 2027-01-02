// Puts the rows, other names, look-ups and words of fix/<code>.json into the finished files of a language, without the raw data and without
// touching anything that's already there: node scripts/rare-abroad/add.mjs ja. Run it again as often as you like, it only adds what's missing.
//
// A letter that would get too heavy for a phone keeps its file, and everything new goes into pieces by the second letter: "k-a0", "k-a1" ...
// The page reads the letter's own file and the one piece it needs (filesFor in rare-abroad.mjs, "split" in game.json).
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { eitherJa, fixOf, root } from './where.mjs';
import { BAD } from './shown.mjs';

const { fileLetter, makeTongue } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const HEAVY = 60 * 1024; // packed, as it goes over the line
const weigh = (file) => gzipSync(JSON.stringify(file), { level: 9 }).length;
for (const code of process.argv.slice(2)) {
    const out = `${root}/data/rare/abroad/${code}`, fix = fixOf(code), game = read(`${out}/game.json`);
    if (code !== 'ja' && Object.keys(game.count.split || {}).length) throw new Error(`${code}: its letters come in pieces, use build.mjs`);
    for (const [id, more] of Object.entries(fix.words || {})) game.words[id] = [...new Set([...(game.words[id] || []), ...more])];
    for (const key of ['no_words', 'no_parts', 'yes_words', 'quiet']) if (fix[key]) game.words[key] = fix[key];
    if (code === 'ja') for (const [id, ask] of Object.entries(game.asks)) if (id.includes('+')) ask[1] = eitherJa(id);
    const rules = makeTongue(code, game, game.count), files = new Map(), changed = new Set(), had = new Map();
    for (const file of fs.readdirSync(`${out}/names`)) files.set(file.slice(0, -5), read(`${out}/names/${file}`));
    for (const { animals } of files.values()) for (const animal of animals) if (!animal[5]) had.set(animal[0], animal);
    // An animal the lists call something strange ("siberian", or a name with an invisible sign in front) goes by a better name. The old one
    // still leads to it, and where the better name has an animal already, it's that one.
    for (const [letter, file] of files) for (const animal of file.animals) {
        const name = fix.instead?.[animal[0]];
        if (!name) continue;
        animal.splice(0, animal.length, ...(had.get(name) || [name, animal[1], animal[2], animal[3]]));
        changed.add(letter);
    }
    fix.rows = (fix.rows || []).filter(([, , , name]) => !fix.gone?.includes(name)).map(([id, english, groups, name, ...others]) => [id, english, groups, fix.instead?.[name] || name, ...others, ...(fix.instead?.[name] ? [name] : [])]);
    for (const [was, name] of Object.entries(fix.instead || {})) if (had.has(was)) { if (!had.has(name)) had.set(name, had.get(was)); had.delete(was); }
    // by any of its names, and the best known one if there are two
    const find = (name) => had.get(name) || files.get(fileLetter(rules.keyOf(name)))?.names.filter((line) => line.slice(0, line.lastIndexOf('|')) === name).map((line) => files.get(fileLetter(rules.keyOf(name))).animals[line.slice(line.lastIndexOf('|') + 1)]).sort((x, y) => (y[1] || 0) - (x[1] || 0))[0];
    const split = () => (game.count.split ||= {});
    const pieceOf = (key) => { const letter = fileLetter(key), cuts = game.count.split?.[letter]; return cuts === undefined || key.length < 2 ? letter : letter + [...cuts].filter((cut) => key[1] >= cut).length; };
    // Every file with what stands in it: a name's key -> the animals that go by it, and an animal -> its place.
    const pages = new Map();
    const pageOf = (name) => {
        if (pages.has(name)) return pages.get(name);
        if (!files.has(name)) files.set(name, { animals: [], names: [] });
        const file = files.get(name), keys = new Map(), places = new Map(file.animals.map((animal, at) => [JSON.stringify(animal), at]));
        for (const line of file.names) { const at = line.lastIndexOf('|'), key = rules.keyOf(line.slice(0, at)); keys.set(key, [...(keys.get(key) || []), file.animals[line.slice(at + 1)][0]]); }
        pages.set(name, { file, keys, places });
        return pages.get(name);
    };
    const taken = (key) => [...new Set([fileLetter(key), pieceOf(key)])].flatMap((name) => (files.has(name) ? pageOf(name).keys.get(key) || [] : []));
    const put = (text, animal) => {
        const key = rules.keyOf(text), had = taken(key);
        if (had.includes(animal[0])) return 0;
        if (had.length) console.log(`${text} is ${had.join(', ')} already, now ${animal[0]} too`);
        // (all animals of one name stand in the same file)
        const name = had.length && pageOf(fileLetter(key)).keys.has(key) ? fileLetter(key) : pieceOf(key), { file, keys, places } = pageOf(name), one = JSON.stringify(animal);
        if (!places.has(one)) places.set(one, file.animals.push(animal) - 1);
        file.names.push(`${text}|${places.get(one)}`); keys.set(key, [...had, animal[0]]); changed.add(name);
        return 1;
    };
    // Which letters need pieces, before anything is written: as many as it takes, cut where the second letter changes.
    const coming = new Map();
    for (const [id, english, groups, name, ...others] of fix.rows || []) for (const text of [name, ...others]) { const key = rules.keyOf(text); if (!taken(key).length) coming.set(key, [text, had.get(name) || [name, fix.looks?.[id || english] ?? null, 0, groups]]); }
    const byLetter = Map.groupBy(coming, ([key]) => fileLetter(key));
    for (const [letter, list] of code === 'ja' ? byLetter : []) {
        if (split()[letter] || !files.has(letter)) { if (!files.has(letter)) throw new Error(`${code}: no file for ${list[0][1][0]}`); continue; }
        const old = files.get(letter), whole = (rows) => ({ animals: [...old.animals, ...rows.map(([, [, animal]]) => animal)], names: [...old.names, ...rows.map(([, [text]], at) => `${text}|${old.animals.length + at}`)] });
        if (weigh(whole(list)) < HEAVY) continue;
        const long = list.filter(([key]) => key.length > 1).sort(([a], [b]) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)), alone = (rows) => weigh({ animals: rows.map(([, [, animal]]) => animal), names: rows.map(([, [text]], at) => `${text}|${at}`) });
        const many = Math.ceil(alone(long) / (HEAVY * .7)), cuts = [];
        for (let piece = 1; piece < many; piece += 1) { const at = long[Math.floor(long.length * piece / many)][0][1]; if (at !== cuts.at(-1) && at !== long[0][0][1]) cuts.push(at); }
        split()[letter] = cuts;
    }
    let animals = 0, names = 0;
    for (const [id, english, groups, name, ...others] of fix.rows || []) {
        // (one that came in by its Latin name has a Japanese one since then)
        if (!had.has(name) && !/[ぁ-んァ-ヺ一-龠]/.test(name) && find(name)) had.set(name, find(name));
        if (!had.has(name)) { had.set(name, [name, fix.looks?.[id || english] ?? null, 0, groups]); animals += 1; }
        for (const text of [name, ...others]) names += put(text, had.get(name));
    }
    for (const name of Object.values(fix.instead || {})) if (had.has(name)) names += put(name, had.get(name));
    for (const [name, more] of Object.entries(fix.more || {})) {
        const animal = find(name);
        if (!animal) throw new Error(`${code}: ${name} isn't an animal of this language`);
        for (const text of more) names += put(text, animal);
    }
    // what an animal is, corrected, and names that turned out to be no animal, one by one or an entry with all its names: nobody can type them
    // anymore (an animal's place in its file stays, the names count on it)
    for (const [letter, file] of files) {
        for (const animal of file.animals) if (fix.kinds?.[animal[0]] !== undefined && animal[3] !== fix.kinds[animal[0]]) { animal[3] = fix.kinds[animal[0]]; changed.add(letter); }
        const left = file.names.filter((line) => !fix.gone?.includes(file.animals[line.slice(line.lastIndexOf('|') + 1)][0]) && !fix.gone?.includes(line.slice(0, line.lastIndexOf('|'))));
        if (left.length < file.names.length) { file.names = left; changed.add(letter); }
    }
    // An animal that only had a Latin or English name to show gets its first Japanese one (but none for a whole family, and none we don't show).
    if (code === 'ja') {
        const own = /[ぁ-んァ-ヺ一-龠]/, called = new Map();
        for (const file of files.values()) for (const line of file.names) { const at = line.lastIndexOf('|'), [name] = file.animals[line.slice(at + 1)], text = line.slice(0, at); if (!own.test(name) && own.test(text) && !BAD.ja.test(text) && !called.has(name)) called.set(name, text); }
        for (const [letter, file] of files) for (const animal of file.animals) if (called.has(animal[0])) { animal[0] = called.get(animal[0]); changed.add(letter); }
    }
    // Names that are better known than their animal's own number says (the page of タヌキ was opened 29,875 times, its animal's entry hangs on
    // another one with 934). seen: the page with exactly that name. like: a word for a whole kind is as known as the best-known animal in it.
    // everyone: names every child knows pay KNOWN km at most, also when nobody looks up a cicada in November.
    if (fix.seen || fix.like || fix.everyone) {
        const lines = (key) => [...new Set([fileLetter(key), pieceOf(key)])].flatMap((letter) => (files.get(letter)?.names || []).filter((line) => rules.keyOf(line.slice(0, line.lastIndexOf('|'))) === key).map((line) => files.get(letter).animals[line.slice(line.lastIndexOf('|') + 1)]));
        const most = (name) => Math.max(fix.seen?.[name] || 0, ...lines(rules.keyOf(name)).map((animal) => animal[1] || 0)), known = {}, KNOWN = 80;
        let least = game.count.top; while (rules.pointsOf(least) < KNOWN) least -= 1;
        for (const name of [...Object.keys(fix.seen || {}), ...Object.keys(fix.like || {}), ...(fix.everyone || [])]) {
            const key = rules.keyOf(name), rows = lines(key);
            if (!rows.length) { console.log(`${code}: nobody can type ${name}`); continue; }
            if (fix.like?.[name] && !most(fix.like[name])) throw new Error(`${code}: ${fix.like[name]} has no number`);
            const looks = Math.max(most(name), fix.like?.[name] ? most(fix.like[name]) : 0, fix.everyone?.includes(name) ? least : 0);
            if (rows.some((animal) => (animal[1] || 0) < looks)) known[key] = looks;
        }
        game.count.seen = known;
        const ladders = read(`${out}/ladders.json`), now = makeTongue(code, game, game.count), book = now.bookOf(...files.values());
        for (const [id, rows] of Object.entries(ladders)) {
            const kept = rows.map(([name, , photo]) => [name, now.judge(id, name, book), photo]).filter(([name, got]) => got.is === 'yes' && got.name === name).map(([name, got, photo]) => [name, got.looks, photo]);
            if (kept.length < 3) throw new Error(`${code} ${id}: ${kept.length} examples`);
            ladders[id] = kept.sort((a, b) => b[1] - a[1]);
        }
        fs.writeFileSync(`${out}/ladders.json`, JSON.stringify(ladders));
        console.log(`${code}: ${Object.keys(known).length} names are better known than their animal's number`);
    }
    // (near.json says why an animal doesn't fit, by its name)
    if (fix.instead) {
        let whys = fs.readFileSync(`${out}/near.json`, 'utf8');
        for (const [was, name] of Object.entries(fix.instead)) whys = whys.replaceAll(JSON.stringify(was) + ':', () => JSON.stringify(name) + ':');
        fs.writeFileSync(`${out}/near.json`, whys);
    }
    game.count.known += animals;
    for (const letter of changed) fs.writeFileSync(`${out}/names/${letter}.json`, JSON.stringify(files.get(letter)));
    const heavy = [...changed].map((letter) => [letter, weigh(files.get(letter))]).sort((a, b) => b[1] - a[1]);
    if (heavy.length) console.log(`heaviest: ${heavy.slice(0, 6).map(([letter, size]) => `${letter} ${Math.round(size / 1024)} KB`).join(', ')}; in pieces: ${Object.entries(game.count.split || {}).map(([letter, cuts]) => letter + ' ' + (cuts.length + 1)).join(', ') || 'none'}`);
    fs.writeFileSync(`${out}/game.json`, JSON.stringify(game));
    console.log(`${code}: ${animals} animals and ${names} names are new, in ${changed.size} files; ${game.count.known} animals`);
}
