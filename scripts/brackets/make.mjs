// Draws new brackets for data/animal-brackets.json. A bracket that is there never changes, because people have printed it and sent its
// number around: this only adds to the end. node scripts/brackets/make.mjs <how many more of each theme> [--write]
// In a good one "the heavier one wins" and "the meat eater wins" are both right about nine times out of 15, the fights are close, the final
// closest of all, and no two of its animals would ever draw.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { canFight, random, shuffled } from '../../astro/src/lib/extreme-diff.mjs';
import { play, score } from '../../astro/src/lib/bracket.mjs';
import { THEMES } from './themes.mjs';

const need = createRequire(import.meta.url);
const engine = need('../../js/battle-engine.js');
const { fightersOf } = need('../../lib/extreme.js');
const file = new URL('../../data/animal-brackets.json', import.meta.url);
const known = new Set(need('../../data/mystery-fighters.json').order);
const eats = need('../../data/animal-clues.json');
// The animals as the page gets them: from the last build here, or from the live site.
const built = new URL('../../dist/data/animals-lite.json', import.meta.url);
const roster = fs.existsSync(built) ? JSON.parse(fs.readFileSync(built, 'utf8')) : await (await fetch('https://animalbattlestats.com/data/animals-lite.json')).json();
const weight = new Map(roster.map((animal) => [animal.s, animal.w]));
const models = fightersOf(roster);

const [more = '1', flag] = process.argv.slice(2);
const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { themes: [], brackets: [] };
const brackets = [...old.brackets];

// Somebody who follows a simple rule all the way to the end.
function follow(animals, better) {
    const winners = [];
    for (let index = 0; index < 15; index += 1) {
        const [a, b] = index < 8 ? [animals[index * 2], animals[index * 2 + 1]] : [winners[(index - 8) * 2], winners[(index - 8) * 2 + 1]];
        winners.push(better(a, b) ? a : b);
    }
    return winners;
}
const heavier = (a, b) => weight.get(a) >= weight.get(b);
const meat = (name) => (eats[name].eats === 'animals' ? 2 : eats[name].eats === 'both' ? 1 : 0);
const hunter = (a, b) => (meat(a) === meat(b) ? heavier(a, b) : meat(a) > meat(b));

const drawn = (a, b, arena) => engine.outcome(engine.compareGroups(models[arena].get(a), models[arena].get(b), 1, 1, { arena }).probability) === 'draw';
function rate(animals, arena, against, ties) {
    const fighters = models[arena];
    const fights = play(engine, fighters, animals, arena);
    const byWeight = score(follow(animals, heavier), fights).count;
    const byTeeth = score(follow(animals, hunter), fights).count;
    const mean = fights.reduce((sum, { hp }) => sum + hp, 0) / 15;
    const top = [...animals].sort((a, b) => weight.get(b) - weight.get(a))[0];
    const again = Math.max(0, ...against.map((other) => animals.filter((one) => other.includes(one)).length - 8));
    const strange = animals.filter((one) => !known.has(one)).length;
    return { fights, byWeight, byTeeth, mean, value: -1.5 * (Math.abs(byWeight - 9) + Math.abs(byTeeth - 9)) - mean / 8 - fights[14].hp / 20 - (fights[14].winner === top ? 2 : 0) - again - Math.max(0, strange - 4) * 0.5 - 6 * ties.filter(([a, b]) => animals.includes(a) && animals.includes(b)).length };
}

for (let round = 0; round < Number(more); round += 1) {
    for (const { key, arena, animals: pool, only, first = [] } of THEMES) {
        const mine = brackets.filter((one) => one.theme === key).map((one) => one.animals);
        // With few animals to choose from, a fourth bracket would be an old one in another order.
        if (mine.length >= Math.min(only || 4, Math.max(2, Math.floor((pool.length - 12) / 4)))) continue;
        const missing = pool.filter((one) => !models[arena].has(one));
        if (missing.length || pool.length < 16) throw new Error(`${key}: ${pool.length} animals, can't fight there: ${missing}`);
        const next = random(`${key}-${mine.length + 1}`);
        const ties = pool.flatMap((a, i) => pool.slice(i + 1).filter((b) => drawn(a, b, arena)).map((b) => [a, b]));
        // The animals everybody expects are in a theme's first bracket.
        const must = mine.length ? [] : first;
        let best = null;
        for (let start = 0; start < 60; start += 1) {
            const name = `${key}-${mine.length + 1}-${start}`;
            let now = shuffled([...must, ...shuffled(pool.filter((one) => !must.includes(one)), name)].slice(0, 16), name);
            let rated = rate(now, arena, mine, ties);
            for (let step = 0; step < 260; step += 1) {
                const try_ = [...now];
                const at = Math.floor(next() * 16);
                const out = pool.filter((one) => !now.includes(one));
                if (out.length && !must.includes(now[at]) && next() < 0.5) try_[at] = out[Math.floor(next() * out.length)];
                else { const to = Math.floor(next() * 16); [try_[at], try_[to]] = [try_[to], try_[at]]; }
                const again = rate(try_, arena, mine, ties);
                if (again.value > rated.value) { now = try_; rated = again; }
            }
            if (mine.some((other) => now.every((one) => other.includes(one)))) continue;
            if ((!best || rated.value > best.rated.value) && !ties.some(([a, b]) => now.includes(a) && now.includes(b))) best = { now, rated };
        }
        if (!best && mine.length) continue;
        if (!best) throw new Error(`${key}: nothing without a draw`);
        brackets.push({ theme: key, animals: best.now });
        const { fights, byWeight, byTeeth, mean } = best.rated;
        console.log(`${brackets.length} ${key}: weight ${byWeight}/15, teeth ${byTeeth}/15, ${Math.round(mean)} HP left on average. ${fights.map(({ pair, winner, hp }) => `${pair[0] === winner ? pair.join(' > ') : pair.join(' < ')} ${hp}`).join(' | ')}`);
    }
}
if (flag === '--write') {
    const themes = Object.fromEntries(THEMES.map(({ key, name, face, arena }) => [key, { name, face, arena }]));
    fs.writeFileSync(file, `{\n "themes": {\n${Object.entries(themes).map(([key, theme]) => `  ${JSON.stringify(key)}: ${JSON.stringify(theme)}`).join(',\n')}\n },\n "brackets": [\n${brackets.map((one) => `  ${JSON.stringify(one)}`).join(',\n')}\n ]\n}\n`);
}
