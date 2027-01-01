import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { gameRanking } from '../astro/src/lib/game-fight.mjs';
import { answersFor } from '../astro/src/lib/game-day.mjs';
import { shuffled } from '../astro/src/lib/extreme-diff.mjs';
import { latestDay, utcDay } from '../lib/game-day.mjs';
import games from '../data/roblox-animal-games.json' with { type: 'json' };
import numbers from '../data/game-numbers.json' with { type: 'json' };
import clips from '../data/game-clips.json' with { type: 'json' };

const known = ['polar-bear', 'siberian-tiger', 'gray-wolf', 'african-lion', 'saltwater-crocodile',
    'hippopotamus', 'grizzly-bear', 'gorilla', 'cheetah', 'bison', 'alligator', 'cougar'];
const slugOf = key => key.split('*').at(-1);
// The first day dealt, how much health the best answer may have left (percent, against one animal and against a group), and which
// of the seven are groups. Savannah Life has few animals: with FERAL's limits the same opponents came back every other day.
// opens: fights set by hand on a day. data/game-clips.json: from which day to which a clip of ours shows who barely beats one of them (the clip's day and two more).
// later: what came into the cards after the days were dealt and decides no fight.
const RULES = {
    feral: { first: 6, limits: [20, 12], groups: [3, 6], opens: { 6: { 0: 'polar-bear', 3: '2*gray-wolf' } } },
    savannah: {
        first: 9, limits: [30, 20], groups: [1, 3, 6], opens: { 10: { 0: 'african-lion' } }, later: ['currency', 'price', 'checked', 'table', 'older']
    },
    pixel: {
        first: 9, limits: [20, 12], groups: [1, 3, 6], opens: { 9: { 0: 'siberian-tiger' } },
        later: ['read', 'updated', 'checked', 'table', 'videos', 'stage', 'older', 'currency', 'price', 'speed', 'stamina', 'grow', 'diet', 'ability', 'does', 'extra', 'reach']
    }
};

export function catalog(code, source = { games: games.games, numbers }) {
    const { first, limits, groups, opens = {}, later = [] } = RULES[code] || { ...RULES.feral, opens: {} };
    const roster = source.games.find(game => game.code === code).animals;
    // A newcomer gets its clip the day it comes (`since` on its card). Until that is two days old nobody is asked about it.
    const shown = { ...(source.clips ?? clips)[code] };
    for (const slug of roster) {
        const day = utcDay(Date.parse(source.numbers[code].animals[slug]?.since));
        if (day >= 0) shown[slug] = [...(shown[slug] ?? []), [day, day + 2]];
    }
    const ranked = gameRanking(roster.map(slug => ({ slug })), source.numbers[code]);
    // Without a photo an animal is in the 1v1 only.
    const animals = new Map(ranked.filter(a => a.photo !== false).map(a => [a.slug, a]));
    const order = [...known, ...animals.keys()];
    const pools = [[], []];
    const answers = new Map();
    for (const slug of animals.keys()) for (let n = 1; n <= 4; n++) {
        const key = n === 1 ? slug : n + '*' + slug;
        const wins = answersFor(key, animals);
        answers.set(key, wins);
        if (wins.length >= 3 && wins[0].hp <= limits[Number(n > 1)]) pools[Number(n > 1)].push(key);
    }
    // Preserve the original schedule seed. Only the health scale existed when it was dealt.
    // The same numbers read again on a later day deal the same schedule.
    const { dealt, ...cards } = source.numbers[code];
    const inputs = { ...cards, ...dealt };
    if (cards.letters?.health) inputs.letters = cards.letters.health;
    const fingerprint = createHash('sha256').update(JSON.stringify([roster, inputs], (key, value) => later.includes(key) ? undefined : value)).digest('hex');
    return { pools, answers, animals, fingerprint, first, limits, opens, shown, positions: Array.from({ length: 7 }, (_, i) => Number(groups.includes(i))), priority: slug => order.indexOf(slug) };
}

// Mask the seven fights already won. Traversing masks backwards lets each animal
// improve any number of alternatives, but never take two fights in one alternative.
export function bestTotal(fights, answers) {
    const scores = new Map();
    fights.forEach((key, i) => {
        for (const { slug, points } of answers.get(key)) {
            if (!scores.has(slug)) scores.set(slug, []);
            scores.get(slug).push([1 << i, points]);
        }
    });
    const best = new Uint16Array(1 << fights.length);
    for (const wins of scores.values()) {
        for (let mask = best.length - 1; mask >= 0; mask--) {
            for (const [bit, points] of wins) {
                if (!(mask & bit)) best[mask | bit] = Math.max(best[mask | bit], best[mask] + points);
            }
        }
    }
    return Math.max(...best);
}

// May this opponent come on that day? Not while a clip of ours about it is fresh.
export const freeOn = (shown, key, day) => !shown[key]?.some(([from, to]) => from <= day && day <= to);

// A newer list of our clips joins the one in the repository, from the first new day on: the days that stay keep the list they were dealt with.
// A day that a clip has left again stays free too, that costs nothing.
export function nextClips(old = {}, fresh = {}, keep = 0) {
    const list = {};
    for (const key of new Set([...Object.keys(old), ...Object.keys(fresh)])) {
        const spans = [...(old[key] ?? []),
            ...(fresh[key] ?? []).filter(([, to]) => to > keep).map(([from, to]) => [Math.max(from, keep + 1), to])].sort((a, b) => a[0] - b[0]);
        const joined = [];
        for (const [from, to] of spans) {
            if (joined.length && from <= joined.at(-1)[1] + 1) joined.at(-1)[1] = Math.max(joined.at(-1)[1], to);
            else joined.push([from, to]);
        }
        if (joined.length) list[key] = joined;
    }
    return list;
}

export function buildDays(code, size = 60, previous = null, keep = 0, book = catalog(code)) {
    const { pools, answers, priority, positions, opens, shown } = book;
    const first = previous?.first ?? book.first;
    const days = previous?.days.slice(0, Math.max(0, keep - first + 1)) ?? [];
    if (keep && (!previous || keep < first || days.length !== keep - first + 1)) throw new Error('Unknown day to keep');
    const remaining = [[], []];
    // Consume a kept prefix in the same two cycles. Who was left of a cycle goes first: they can stand in any place of their
    // day. Somebody who wasn't left any more began the next one.
    for (const row of days) {
        const kinds = new Map(row.map((key, i) => [key, positions[i]]));
        const waited = key => remaining[kinds.get(key)].includes(key);
        for (const key of row.toSorted((a, b) => waited(b) - waited(a))) {
            const kind = kinds.get(key);
            if (pools[kind].includes(key) && !waited(key)) remaining[kind] = [...pools[kind]];
            const at = remaining[kind].indexOf(key);
            if (at >= 0) remaining[kind].splice(at, 1);
        }
    }
    let attempts = 0;
    let stuck = false;
    function deal(left) {
        if (days.length === size) return true;
        if (++attempts > 10000) throw new Error('Cannot fill a day from these pools');
        const day = first + days.length;
        const seed = [code, book.fingerprint, keep, day, attempts].join('/');
        // Retry the whole day if the tail of either cycle conflicts. Back up a
        // day if no arrangement works. First place must respect cycle order too.
        // Rather nobody who was asked about yesterday or the day before.
        const lately = new Set(days.slice(-2).flat());
        for (let trial = 0; trial < (stuck ? 160 : 80); trial++) {
            const swap = trial >= 80 && !opens[day];
            const next = left.map(list => list.slice());
            const row = [];
            const used = new Set();
            for (const [i, kind] of positions.entries()) {
                // A cycle is over, too, when a clip has just shown all who are left, or they are all one animal that is in
                // this day already (2, 3 and 4 of it). They come in the next one, like a newcomer.
                if (!next[kind].some(key => freeOn(shown, key, day) && !used.has(slugOf(key)))) next[kind] = [...pools[kind]];
                const forced = opens[day]?.[i];
                const fits = shuffled(next[kind], seed + '/' + trial + '/' + i).filter(key =>
                    (!forced || forced === key) && !used.has(slugOf(key)) && freeOn(shown, key, day) &&
                    (swap || kind || !i || priority(key) > priority(row[0])));
                const key = fits.find(key => !lately.has(key)) ?? fits[0];
                if (!key) break;
                next[kind].splice(next[kind].indexOf(key), 1);
                row.push(key);
                used.add(slugOf(key));
            }
            if (row.length !== positions.length) continue;
            if (swap) {
                const best = row.reduce((at, key, i) => !positions[i] && priority(key) < priority(row[at]) ? i : at, 0);
                [row[0], row[best]] = [row[best], row[0]];
            }
            days.push(row);
            if (deal(next)) return true;
            days.pop();
        }
        return false;
    }
    // Who waited for a clip may be the last of a cycle and has to come first then, but the best known opens a day.
    // On such a day the two change places.
    if (!deal(remaining)) {
        stuck = true;
        if (!deal(remaining)) throw new Error('No schedule for ' + code);
    }
    return { first, days, best: days.map(row => bestTotal(row, answers)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [, , code = 'feral', ...words] = process.argv;
    const args = Object.fromEntries(words.flatMap((word, i) => i % 2 ? [] : [[word, words[i + 1] ?? '']]));
    if (Object.keys(args).some(key => !['--keep', '--clips'].includes(key)) || !/^(\d+|open)$/.test(args['--keep'] ?? '0') || (args['--clips'] !== undefined && !existsSync(args['--clips'])))
        throw new Error('Use <code> --keep open, or a day instead of open, and --clips <file> for a newer list of our clips');
    const keep = args['--keep'] === 'open' ? latestDay(Date.now()) : Number(args['--keep'] || 0);
    const file = name => new URL('../data/' + name + '.json', import.meta.url);
    const read = name => existsSync(file(name)) ? JSON.parse(readFileSync(file(name), 'utf8')) : {};
    const plans = read('game-days');
    // Without --clips the file counts that this computer's git names (git config abs.clips <file>), and without one the list in the repository.
    let newer = args['--clips'];
    if (!newer) try { newer = execFileSync('git', ['config', '--get', 'abs.clips'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* none named */ }
    if (newer && existsSync(newer)) {
        const fresh = JSON.parse(readFileSync(newer, 'utf8'))[code] ?? {};
        clips[code] = nextClips(clips[code], fresh, keep);
        const late = Object.entries(fresh).flatMap(([key, spans]) => spans.flatMap(([from, to]) => (plans[code]?.days ?? []).flatMap((row, i) =>
            plans[code].first + i <= keep && from <= plans[code].first + i && plans[code].first + i <= to && row.includes(key) ? [key + ' on day ' + (plans[code].first + i)] : [])));
        console.log('Clips: ' + Object.keys(fresh).length + ' animals, list of ' + statSync(newer).mtime.toLocaleString('en-US') + (late.length ? '. Shown by a clip on a day that stays: ' + late.join(', ') : ''));
    } else console.log('Clips: the list in data/game-clips.json' + (newer ? ', because ' + newer + ' is not there' : ''));
    const book = catalog(code);
    plans[code] = buildDays(code, 60, plans[code], keep, book);
    // Tiny registry for shared code, so other pages never import cards or schedules.
    const codes = read('game-day-codes');
    codes[code] = book.fingerprint;
    for (const key of Object.keys(codes)) if (!games.games.some(g => g.daily && g.code === key)) delete codes[key];
    writeFileSync(file('game-days'), JSON.stringify(plans, null, 2).replace(/\[\s+("[^\]]+")\s+\]/g, (_, row) => '[' + row.replace(/,\s+/g, ', ') + ']') + '\n');
    writeFileSync(file('game-day-codes'), JSON.stringify(codes, null, 2) + '\n');
    writeFileSync(file('game-clips'), '{\n' + Object.entries(clips).map(([key, list]) => '  "' + key + '": {\n' + Object.entries(list).map(([who, spans]) =>
        '    ' + JSON.stringify(who) + ': ' + JSON.stringify(spans).replace(/,/g, ', ')).join(',\n') + '\n  }').join(',\n') + '\n}\n');
}
