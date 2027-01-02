// Puts the rows, other names, look-ups and words of fix/<code>.json into the finished files of a language, without the raw data and without
// touching anything that's already there: node scripts/rare-abroad/add.mjs ja. Run it again as often as you like, it only adds what's missing.
import fs from 'node:fs';
import { eitherJa, fixOf, root } from './where.mjs';

const { fileLetter, makeTongue } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
for (const code of process.argv.slice(2)) {
    const out = `${root}/data/rare/abroad/${code}`, fix = fixOf(code), game = read(`${out}/game.json`);
    if (Object.keys(game.count.split || {}).length) throw new Error(`${code}: its letters come in pieces, use build.mjs`);
    for (const [id, more] of Object.entries(fix.words || {})) game.words[id] = [...new Set([...game.words[id], ...more])];
    for (const key of ['no_words', 'no_parts', 'yes_words']) if (fix[key]) game.words[key] = fix[key];
    if (code === 'ja') for (const [id, ask] of Object.entries(game.asks)) if (id.includes('+')) ask[1] = eitherJa(id);
    const rules = makeTongue(code, game, game.count), files = new Map(), changed = new Set(), had = new Map();
    for (const file of fs.readdirSync(`${out}/names`)) files.set(file.slice(0, -5), read(`${out}/names/${file}`));
    for (const { animals } of files.values()) for (const animal of animals) if (!animal[5]) had.set(animal[0], animal);
    // by any of its names, and the best known one if there are two
    const find = (name) => had.get(name) || files.get(fileLetter(rules.keyOf(name)))?.names.filter((line) => line.slice(0, line.lastIndexOf('|')) === name).map((line) => files.get(fileLetter(rules.keyOf(name))).animals[line.slice(line.lastIndexOf('|') + 1)]).sort((x, y) => (y[1] || 0) - (x[1] || 0))[0];
    const put = (text, animal) => {
        const key = rules.keyOf(text), letter = fileLetter(key), file = files.get(letter);
        if (!file) throw new Error(`${code}: no file for ${text}`);
        const taken = file.names.filter((line) => rules.keyOf(line.slice(0, line.lastIndexOf('|'))) === key).map((line) => file.animals[line.slice(line.lastIndexOf('|') + 1)]);
        if (taken.some((one) => one[0] === animal[0])) return 0;
        if (taken.length) console.log(`${text} is ${taken.map((one) => one[0]).join(', ')} already, now ${animal[0]} too`);
        let at = file.animals.findIndex((one) => JSON.stringify(one) === JSON.stringify(animal));
        if (at < 0) at = file.animals.push(animal) - 1;
        file.names.push(`${text}|${at}`); changed.add(letter);
        return 1;
    };
    let animals = 0, names = 0;
    for (const [id, english, groups, name, ...others] of fix.rows || []) {
        if (!had.has(name)) { had.set(name, [name, fix.looks?.[id || english] ?? null, 0, groups]); animals += 1; }
        for (const text of [name, ...others]) names += put(text, had.get(name));
    }
    for (const [name, more] of Object.entries(fix.more || {})) {
        const animal = find(name);
        if (!animal) throw new Error(`${code}: ${name} isn't an animal of this language`);
        for (const text of more) names += put(text, animal);
    }
    // what an animal is, corrected, and names that turned out to be no animal: nobody can type them anymore (an animal's place in its file stays, the names count on it)
    for (const [letter, file] of files) {
        for (const animal of file.animals) if (fix.kinds?.[animal[0]] !== undefined && animal[3] !== fix.kinds[animal[0]]) { animal[3] = fix.kinds[animal[0]]; changed.add(letter); }
        const left = file.names.filter((line) => !fix.gone?.includes(file.animals[line.slice(line.lastIndexOf('|') + 1)][0]));
        if (left.length < file.names.length) { file.names = left; changed.add(letter); }
    }
    game.count.known += animals;
    for (const letter of changed) fs.writeFileSync(`${out}/names/${letter}.json`, JSON.stringify(files.get(letter)));
    fs.writeFileSync(`${out}/game.json`, JSON.stringify(game));
    console.log(`${code}: ${animals} animals and ${names} names are new, in ${changed.size} files; ${game.count.known} animals`);
}
