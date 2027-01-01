// node scripts/new-game-animal.mjs feral card.json [--try]   (also savannah or pixel)
//
// JSON input. read is YYYY-MM-DD, updated is Roblox's ISO timestamp with a zone.
// all: true means every card was read again. Otherwise only new/changed cards get read.
// Omit new for a correction. Its required fields (plus slug, name, health, damage,
// speed, price) and optional fields in brackets are:
//   feral     bites stamina class lb region ability does [effect, rage: {under, faster}]
//   savannah  grow swim diet [special, fly, extra]
//   pixel     grow stamina diet plates ability does [reach, extra]
// Any card can have photoOf. Use the site's photo slug. A guest needs a credited
// entry in data/guest-animals.json first and only fights on the game's list.
// FERAL also links every fighter to its own stats page, so it needs a site animal.
// changed: { "slug": { "damage": 23 } }, classes: { "Tank": { "armor": 0.1 } }.
// answers: { "Exact question?": "Answer." } or [["Exact question?", "Answer."]].
// For a new FERAL animal, quick (three sets), hour, quests, rewards (daily amounts)
// and seen (YYYY-MM-DD) default individually to the giraffe's plan.
// --try runs the same rebuild and source tests and restores the original bytes.
// The separate full site suite checks the built pages after npm run build.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import metrics from '../lib/animal-metrics.js';
import { NEVER_OURS } from '../astro/src/lib/extreme-diff.mjs';
import { fight, fullHealth, gameRanking, gameQuestions, shown, format } from '../astro/src/lib/game-fight.mjs';
import { matchups, questions, valueFor } from '../astro/src/lib/game-animal.mjs';
import { longDay } from '../astro/src/lib/game-codes.mjs';
import { dayAt } from '../astro/src/lib/game-day.mjs';
import { latestDay } from '../lib/game-day.mjs';

const paths = {
    numbers: 'data/game-numbers.json', games: 'data/roblox-animal-games.json',
    days: 'data/game-days.json', codes: 'data/game-day-codes.json', clips: 'data/game-clips.json',
    news: 'data/news-lines.json', google: 'astro/src/lib/google.mjs'
};
const schema = {
    feral: ['bites stamina class lb region ability does', 'effect rage'],
    savannah: ['grow swim diet', 'special fly extra'],
    pixel: ['grow stamina diet plates ability does', 'reach extra']
};
const plans = ['quick', 'hour', 'quests', 'rewards', 'seen'];
const nextUpdate = 'When is the next FERAL update?';
const fast = name => `How do I get the ${name} in FERAL fast?`;
const json = JSON.stringify;
const read = path => readFileSync(path, 'utf8');
const own = (obj, key) => Object.hasOwn(obj, key);

function check(ok, message) {
    if (!ok) throw new Error(message);
}

function fields(obj, label, allowed) {
    check(obj && typeof obj === 'object' && !Array.isArray(obj), label + ' must be an object');
    if (allowed) for (const key of Object.keys(obj)) check(allowed.includes(key), `Unknown field ${label}.${key}`);
}

function text(value, label) {
    check(typeof value === 'string' && value.trim() && value === value.trim() && !/[\r\n<>—–]/.test(value),
        label + ' needs plain text without markup, line breaks or long dashes');
    check(!/\b(pigs?|hogs?|boars?|warthogs?|holiday\w*|music|people)\b/i.test(value), label + ' contains excluded words');
}

function number(value, label, max = 10000, zero = false, integer = false) {
    check(Number.isFinite(value) && value <= max && (zero ? value >= 0 : value > 0) && (!integer || Number.isInteger(value)),
        `${label} needs a ${zero ? 'nonnegative' : 'positive'} ${integer ? 'whole ' : ''}number up to ${max}`);
}

function date(day, label) {
    check(typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day))
        && new Date(day).toISOString().startsWith(day), label + ' needs a real date (YYYY-MM-DD)');
}

function validateCard(code, cards, card, label, fresh) {
    const [main, extra] = schema[code];
    const required = ('name health damage speed price ' + main).split(' ');
    fields(card, label, [...required, ...extra.split(' '), 'photoOf', ...(fresh ? ['slug'] : [])]);
    if (fresh) for (const key of ['slug', ...required]) check(own(card, key), `Missing ${label}.${key}`);
    for (const [key, value] of Object.entries(card)) {
        const at = label + '.' + key;
        if (key === 'rage') {
            fields(value, at, ['under', 'faster']);
            for (const k of ['under', 'faster']) number(value[k], at + '.' + k, 1);
        } else if (key === 'class') {
            check(typeof value === 'string' && own(cards.classes, value), at + ' is not a FERAL class');
        } else if (key === 'diet') {
            check(['Herbivore', 'Carnivore', 'Omnivore'].includes(value), at + ' must be Herbivore, Carnivore or Omnivore');
        } else if (['slug', 'name', 'region', 'ability', 'does', 'effect', 'extra', 'photoOf'].includes(key)) {
            text(value, at);
        } else if (key === 'price' || key === 'plates') {
            number(value, at, key === 'price' ? 100000000 : 10000, true, true);
        } else if (key === 'reach') {
            check(value === 3, at + ' must be 3 to match the rule on the page');
        } else {
            number(value, at, { health: 100000, bites: 100, speed: 1000, swim: 1000, fly: 1000, lb: 1000000 }[key]);
        }
    }
}

function validate(code, input, cards) {
    check(own(schema, code), 'Game must be feral, savannah or pixel');
    fields(input, 'card', ['read', 'updated', 'all', 'new', 'changed', 'answers', ...(code === 'feral' ? ['classes', ...plans] : [])]);
    const { read, updated, all = false, changed = {}, classes = {}, answers = {} } = input;
    date(read, 'read');
    check(typeof updated === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(updated)
        && Number.isFinite(Date.parse(updated)), 'updated needs the Roblox timestamp with its time zone');
    date(updated.slice(0, 10), 'updated');
    check(typeof all === 'boolean', 'all must be true or false');
    if (input.new != null) {
        validateCard(code, cards, input.new, 'new', true);
        const { slug } = input.new;
        check(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && !NEVER_OURS.includes(slug), 'Invalid or excluded new.slug');
        check(!own(cards.animals, slug), slug + ' is already in ' + code + '. Use changed.');
    }
    fields(changed, 'changed');
    for (const [slug, edits] of Object.entries(changed)) {
        check(own(cards.animals, slug), 'Unknown slug in changed: ' + slug);
        validateCard(code, cards, edits, 'changed.' + slug, false);
        check(Object.keys(edits).length, 'No fields in changed.' + slug);
    }
    fields(classes, 'classes');
    for (const [name, edits] of Object.entries(classes)) {
        check(own(cards.classes, name), 'Unknown FERAL class: ' + name);
        fields(edits, 'classes.' + name, Object.keys(cards.classes[name]));
        for (const [key, value] of Object.entries(edits)) {
            const at = 'classes.' + name + '.' + key;
            if (key === 'words') text(value, at);
            else number(value, at, 1, true);
        }
    }
    for (const key of plans.filter(k => own(input, k))) {
        check(input.new, key + ' needs a new FERAL animal');
        if (key === 'seen') date(input.seen, key);
        else if (key === 'rewards') {
            check(Array.isArray(input.rewards) && input.rewards.length, 'rewards needs an array of daily amounts');
            input.rewards.forEach((value, i) => number(value, 'rewards.' + i, 1000000, true, true));
        } else number(input[key], key, 1000000, key !== 'hour', true);
    }
    if (!Array.isArray(answers)) fields(answers, 'answers');
    const pairs = Array.isArray(answers) ? answers : Object.entries(answers);
    const seen = new Set();
    for (const pair of pairs) {
        check(Array.isArray(pair) && pair.length === 2, 'answers needs [question, answer] pairs');
        text(pair[0], 'question');
        text(pair[1], 'answer');
        check(!seen.has(pair[0]), 'Duplicate question in answers: ' + pair[0]);
        seen.add(pair[0]);
    }
    return pairs;
}

const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
function words(n) {
    if (n < 20) return small[n];
    if (n < 100) return ['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'][Math.floor(n / 10)] + (n % 10 ? '-' + small[n % 10] : '');
    return words(Math.floor(n / 100)) + ' hundred' + (n % 100 ? ' ' + words(n % 100) : '');
}

function updateHistory(previous, name, day) {
    // Keep the original names as written in the notes (some differ from card names).
    const parts = previous?.match(/^(.*?from \w+ \d+, \d{4}, to )([^:]+): the (.+)\.$/);
    check(parts, 'Cannot read the animal history in "' + nextUpdate + '"');
    const animals = parts[3].split(/, the | and the /).concat(name);
    const regular = /Tuesday or (?:a )?Friday/.test(parts[2]) && [2, 5].includes(new Date(day).getUTCDay());
    const list = new Intl.ListFormat('en-GB').format(animals.map(a => 'the ' + a));
    return parts[1] + longDay(day) + ', ' + words(animals.length) + ' updates brought a new animal each'
        + (regular ? ', all on Tuesday or Friday' : '') + ': ' + list + '.';
}

function setAnswer(game, q, a) {
    const row = game.asked.find(([question]) => question === q);
    if (row) row[1] = a;
    else game.asked.push([q, a]);
}

function feralAnswers(game, input, animal) {
    const day = new Date(input.updated).toISOString().slice(0, 10);
    const answer = q => game.asked.find(([question]) => question === q)?.[1];
    setAnswer(game, nextUpdate, updateHistory(answer(nextUpdate), animal.name, day));
    const name = animal.name.toLowerCase(), article = /^[aeiou]/.test(name) ? 'an' : 'a';
    const price = animal.price ? `It costs ${format(animal.price)} Amber.` : 'Everybody starts with it.';
    setAnswer(game, `Is there ${article} ${name} in FERAL?`,
        `Yes, since the update of ${longDay(day)}. ${price} With ${animal.ability} it ${animal.does.replace(/\.$/, '')}.`);
    const base = answer(fast('giraffe'));
    check(base?.hour, 'Missing the giraffe’s Amber plan');
    const overrides = Object.fromEntries(plans.filter(key => own(input, key)).map(key => [key, input[key]]));
    setAnswer(game, fast(name), animal.price ? { ...base, ...overrides, to: animal.slug } : price);
}

function bouts(me, ranked) {
    return ranked.filter(a => a !== me).map(other => {
        const { winner } = fight(me, other);
        return { other, winner, won: winner?.animal === me, margin: winner ? winner.left / fullHealth(winner.animal) : 0 };
    }).sort((a, b) => a.margin - b.margin || a.other.name.localeCompare(b.other.name, 'en'));
}

function feature(game, me, ranked, asked) {
    const safe = bouts(me, ranked).filter(({ other, winner, won }) => !winner || !asked.has(won ? other.slug : me.slug));
    const chosen = new Set();
    const take = predicate => {
        const bout = safe.find(row => !chosen.has(row) && predicate(row));
        if (bout) chosen.add(bout);
    };
    take(row => row.won);
    take(row => row.winner && !row.won);
    for (const slug of ['african-lion', 'siberian-tiger']) {
        if (chosen.size < 3) take(row => row.other.slug === slug);
    }
    for (const row of safe) if (chosen.size < 3) chosen.add(row);
    check(chosen.size === 3, 'No three different fights without revealing an open daily answer');
    const pairs = [...chosen].map(({ other }) => {
        const rival = game.profiles.find(([slug]) => slug === other.slug)?.[1] || other.name.toLowerCase();
        return [me.slug, other.slug, `${me.name} or ${rival}: who wins`];
    });
    game.first = pairs[0].slice(0, 2);
    game.matchups.unshift(...pairs);
    game.profiles.unshift([me.slug, me.name.toLowerCase()]);
}

// A correction can flip the winner of a previously safe opening fight.
function protectOpening(game, ranked, asked) {
    const bySlug = new Map(ranked.map(a => [a.slug, a]));
    const safe = ([a, b]) => {
        const { winner } = fight(bySlug.get(a), bySlug.get(b));
        return !winner || !asked.has(winner.animal.slug === a ? b : a);
    };
    const front = game.matchups.filter(safe).slice(0, 3);
    check(front.length === 3, 'No three existing fights without revealing an open daily answer');
    if (!safe(game.first)) game.first = front[0].slice(0, 2);
    game.matchups = [...front, ...game.matchups.filter(pair => !front.includes(pair))];
}

function summary(me, ranked) {
    const count = (n, word) => n + ' ' + (n === 1 ? word : word === 'loss' ? 'losses' : word + 's');
    const near = bouts(me, ranked).slice(0, 3).map(({ other, winner, won }) =>
        other.name + (winner ? ` (${won ? 'win' : 'loss'}, ${shown(winner.left)} left)` : ' (draw)'));
    return [
        `${me.name}: #${ranked.indexOf(me) + 1} of ${ranked.length}, ${count(me.wins, 'win')}, ${count(me.losses, 'loss')}, ${count(me.draws, 'draw')}`,
        'Closest: ' + near.join(' | '),
        'Beaten by: ' + (me.losesTo.map(a => a.name).join(', ') || 'nobody')
    ];
}

function photo(slug, game, catalog) {
    const animal = catalog.get(slug);
    const guest = JSON.parse(read('data/guest-animals.json')).animals[slug];
    const image = (animal || guest)?.image?.split('?')[0];
    const valid = image?.startsWith('/images/animals/') && existsSync('.' + image);
    const credit = guest?.credit;
    check(valid && (animal || (guest.name && guest.page === '/tier-list/' + game.key + '#' + slug && typeof guest.left === 'boolean'
        && ['title', 'artist', 'license', 'sourcePage'].every(key => credit?.[key]))),
    `Unknown slug or no credited photo for ${slug}. Check the site slug. For a guest add animals.${slug} in data/guest-animals.json with name, image (a real local photo), left, page (/tier-list/${game.key}#${slug}) and credit (title, sourcePage, artist, license, licenseUrl, modified).`);
    check(animal || !game.pages, game.short + ' links each fighter to a stats page. A guest photo alone cannot supply that page.');
    return !!animal;
}

// Preserve the compact rows, line endings, unrelated games and other hand-written formatting.
// Replace only the changed fields of the selected object. Verify the result before any write.
function editBlock(source, block, target, indent) {
    const before = JSON.parse(block);
    const space = ' '.repeat(indent), eol = source.includes('\r\n') ? '\r\n' : '\n';
    const list = row => '[' + row.map(v => Array.isArray(v) ? list(v) : json(v)).join(', ') + ']';
    const lines = (open, rows, close) => [open, ...rows.map((row, i) =>
        space + '  ' + row + (i === rows.length - 1 ? '' : ',')), space + close].join(eol);
    function render(key, value) {
        if (key === 'animals' && !Array.isArray(value)) {
            return lines('{', Object.entries(value).map(([slug, card]) => json(slug) + ': ' + json(card)), '}');
        }
        if (key === 'asked' || key === 'matchups') {
            const existing = new Map(block.split(/\r?\n/).filter(line => line.startsWith(space + '  ["'))
                .map(line => line.trim().replace(/,$/, '')).map(line => [json(JSON.parse(line)), line]));
            return lines('[', value.map(row => existing.get(json(row)) ?? (key === 'asked' ? json(row) : list(row))), ']');
        }
        return Array.isArray(value) ? list(value) : json(value);
    }
    let after = block;
    for (const [key, value] of Object.entries(target)) {
        if (isDeepStrictEqual(before[key], value)) continue;
        const line = space + json(key) + ': ' + render(key, value);
        if (!own(before, key)) {
            check(key === 'added', 'Unknown roster field ' + key);
            after = after.replace(/^      "first":/m, match => line + ',' + eol + match);
        } else {
            const field = new RegExp('^' + space + '"' + key + '": [\\s\\S]*?(?=,?\\r?\\n' + space.slice(2) + '(?:  "|}))', 'm');
            after = after.replace(field, () => line);
        }
    }
    check(isDeepStrictEqual(JSON.parse(after), target), 'Could not preserve the file format for ' + target.code);
    return source.replace(block, () => after);
}

function serialize(files, game, cards, news, page) {
    const result = {};
    const numbers = files.numbers.match(new RegExp('^  "' + game.code + '": (\\{[\\s\\S]*?^  \\})', 'm'))[1];
    const row = files.games.match(/^    \{\r?\n[\s\S]*?^    \}/gm).find(block => JSON.parse(block).code === game.code);
    result.numbers = editBlock(files.numbers, numbers, cards, 4);
    result.games = editBlock(files.games, row, game, 6);
    if (news) {
        const line = `    { "at": ${json(news.at)}, "words": ${json(news.words)}, "href": ${json(news.href)} },`;
        result.news = files.news.replace(/^    \{ "at": "\d/m, match => line + (files.news.includes('\r\n') ? '\r\n' : '\n') + match);
        check(JSON.parse(result.news).some(item => isDeepStrictEqual(item, news)), 'Cannot insert news line');
    }
    if (page) {
        check(!files.google.includes("'" + page + "'"), 'Page already in NEW_ANIMALS: ' + page);
        result.google = files.google.replace(/(export const NEW_ANIMALS = \[)([^\]]*)\];/,
            (_, start, list) => start + list + (list ? ', ' : '') + "'" + page + "'];");
        check(result.google !== files.google, 'Cannot find NEW_ANIMALS in ' + paths.google);
    }
    return result;
}

export function prepare(code, input, files, now = Date.now()) {
    const cards = JSON.parse(files.numbers)[code];
    const game = JSON.parse(files.games).games.find(g => g.code === code);
    const answers = validate(code, input, cards);
    const plan = JSON.parse(files.days)[code], open = latestDay(now);
    check(open >= plan.first && open < plan.first + plan.days.length, 'No open schedule for ' + code + ' day ' + open);
    const catalog = new Map(metrics.rankAnimals(JSON.parse(read('animal_stats.json'))).map(a => [a.slug, a]));
    const roster = () => game.animals.map(slug => catalog.get(slug)).sort((a, b) => a.rank - b.rank);
    const faq = ranked => {
        const rows = gameQuestions({ ...game, animals: roster() }, ranked, longDay(cards.read), cards);
        if (game.pages) for (const a of ranked) {
            const fights = matchups(a, ranked);
            rows.push(...questions(game, a, fights, valueFor(a, fights, cards.currency)?.cost));
        }
        return rows;
    };
    const old = new Map(faq(gameRanking(roster(), cards)).map(({ q, a }) => [q, a]));
    const { read: day, updated, all, changed = {}, classes = {} } = input;
    cards.updated = updated;
    if (all) {
        cards.read = day;
        for (const card of Object.values(cards.animals)) delete card.read;
    }
    if (all || input.new) game.read = day;
    const amended = new Set(Object.keys(changed));
    for (const [slug, edits] of Object.entries(changed)) {
        Object.assign(cards.animals[slug], edits);
        if (!all) cards.animals[slug].read = day;
    }
    for (const [name, edits] of Object.entries(classes)) {
        Object.assign(cards.classes[name], edits);
        for (const [slug, card] of Object.entries(cards.animals)) if (card.class === name) amended.add(slug);
    }
    const slug = input.new?.slug;
    let news, page;
    if (slug) {
        const card = { ...input.new };
        delete card.slug;
        const regular = photo(slug, game, catalog);
        if (!all) card.read = day;
        card.since = day; // stays when its card is read again: the daily fights leave it out until its clip is two days old
        if (regular) {
            game.animals.push(slug);
            game.animals.sort();
            (game.added ??= []).push(slug);
        } else card.photo = false;
        cards.animals[slug] = card;
        game.listed++;
    }
    const ranked = gameRanking(roster(), cards);
    check(ranked, 'Incomplete game cards');
    const me = ranked.find(a => a.slug === slug);
    const asked = new Set([open - 1, open].flatMap(day => dayAt(plan, day)?.fights ?? []));
    if (me) {
        feature(game, me, ranked, asked);
        if (code === 'feral') feralAnswers(game, input, me);
        const path = '/tier-list/' + game.key;
        if (game.pages) page = path + '/' + slug;
        const href = page || path + '#' + game.first.join('/');
        news = { at: new Date(now).toISOString(), words: `The ${me.name.toLowerCase()} is in ${game.short} now. What beats it?`, href };
    } else protectOpening(game, ranked, asked);
    for (const [q, a] of answers) setAnswer(game, q, a);
    const next = faq(ranked);
    check(new Set(next.map(row => row.q)).size === next.length, 'Repeated question. Use the exact question from asked or update its source card.');
    const report = (me ? [me] : ranked.filter(a => amended.has(a.slug))).flatMap(a => summary(a, ranked));
    for (const { q, a } of next) if (old.get(q) !== a) report.push(q, a);
    for (const q of old.keys()) if (!next.some(item => item.q === q)) report.push('Removed: ' + q);
    const writes = serialize(files, game, cards, news, page);
    return { writes, report, plan, open };
}

const tests = ['game-fight', 'game-day', 'feral-animal', 'animal-games', 'animal-search', 'google-lists',
    'search-contracts', 'game-rate', 'game-record', 'tally', 'streak', 'news', 'new-game-animal'];

function run(args) {
    const result = spawnSync(process.execPath, args, {
        encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, PUBLIC_ABS_VIP: 'on', GAME_CARDS_ONLY: 'source tests before the site build' }
    });
    if (result.error) throw result.error;
    if (args[0] === '--test') {
        console.log((result.stdout.match(/^# (?:pass|fail|skipped|duration_ms) .+$/gm) || []).join(' ') + ' (source tests, no build)');
        const red = result.stdout.match(/^\s*not ok .+|^  (?:location|error): .+/gm);
        if (red) console.error(red.join('\n'));
    }
    if (result.status !== 0) throw new Error(result.stderr.trim() || args[0] + ' failed' + (result.signal ? ' (' + result.signal + ')' : ''));
}

// Keep an exact snapshot, including uncommitted changes, across both child processes.
// A failed real run rolls back too. No git checkout, no edits outside these files.
export function apply(code, trial, before, { writes, report, plan, open }, io = { read, write: writeFileSync, run, log: console.log }) {
    const touched = new Set();
    function restore() {
        const failed = [];
        for (const key of touched) {
            try { io.write(paths[key], before[key]); touched.delete(key); }
            catch { failed.push(paths[key]); }
        }
        check(!failed.length, 'Could not restore ' + failed.join(', '));
    }
    process.once('exit', restore);
    let success = false;
    try {
        for (const [key, content] of Object.entries(writes)) if (before[key] !== content) {
            touched.add(key);
            io.write(paths[key], content);
        }
        touched.add('days');
        touched.add('codes');
        touched.add('clips'); // the builder takes the newest list of our clips over first (docs/game-day.md)
        io.run(['scripts/build-game-days.mjs', code, '--keep', 'open']);
        const after = JSON.parse(io.read(paths.days))[code];
        const kept = open - plan.first + 1;
        check(after.first === plan.first && isDeepStrictEqual(plan.days.slice(0, kept), after.days.slice(0, kept)), 'An open day changed');
        const scores = plan.best.slice(0, kept).flatMap((n, i) => n !== after.best[i] ? [plan.first + i] : []);
        io.log(report.join('\n'));
        io.log(`Days ${plan.first} to ${open} kept the same fights. Best scores changed on: ${scores.join(', ') || 'none'}.`);
        io.run(['--test', '--test-concurrency=1', '--test-reporter=tap', ...tests.map(name => 'test/' + name + '.test.js')]);
        success = true;
    } finally {
        if (trial || !success) restore();
        process.off('exit', restore);
    }
}

function main([code, file, option, ...extra]) {
    check(own(schema, code) && file && (!option || option === '--try') && !extra.length,
        'Usage: node scripts/new-game-animal.mjs feral|savannah|pixel card.json [--try]');
    let input;
    try { input = JSON.parse(read(file).replace(/^\uFEFF/, '')); }
    catch (err) { throw new Error(err.code || 'Invalid card JSON. Check quotes, numbers and commas.'); }
    const before = Object.fromEntries(Object.entries(paths).map(([key, path]) => [key, read(path)]));
    apply(code, !!option, before, prepare(code, input, before));
    console.log(option ? 'READY (trial restored)' : 'READY');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try { main(process.argv.slice(2)); }
    catch (err) { console.error('RED: ' + err.message); process.exitCode = 1; }
}
