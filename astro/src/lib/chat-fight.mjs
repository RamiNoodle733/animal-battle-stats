import { calendarDay, dateKey } from '../../../lib/game-day.mjs';

// !fight, a command for the chat bot a streamer already has (Nightbot, StreamElements, Fossabot). The bot asks
// /api/fight, the Worker answers with one line of plain text (edge/chat-fight.mjs), and the bot says it in the chat.
//
//   !fight                    the chatter's animal of the day against the streamer's
//   !fight @someone           against somebody else's
//   !fight gorilla            the chatter's animal against a gorilla
//   !fight gorilla vs lion    any two animals, 100 men and 5 wolves included
//
// A bot speaks as a moderator, so the answer never repeats what was typed: only our own animal names, the chatter's
// own name and the streamer's. Nothing is stored: who has which animal comes out of the name and the date.
// With ?lang=de the bot speaks German, and the chat can type the names in German or in English. English has its articles
// and plurals here; the other languages have whole lines that a bare name fits into (data/tongues).
// The names are worked out when the site is built (lib/chat-fight-data.mjs), because a free Worker has 10 ms.
import { singles, joined, plain, slips } from './animal-names.mjs';
import { folded, kana } from './tongue-letters.mjs';
import { FIGHT } from './tongue-fight.mjs';
import { healthLeft, gradeFor, LABELS } from './extreme-diff.mjs';
import { mix } from './room.mjs';
import { HUMAN } from '../scripts/human.js';
import { toModel } from '../scripts/fighter.js';
import { plural } from '../../../lib/animal-label.mjs';

export const PAGE = 'animalbattlestats.com/fight';
export const MOST = 1000000; // the same limit as on the Versus page
const TEXT = 120; // nobody needs more to name two animals

// What people get for the day. The bot says it about a real person, so nothing here is also an insult: no apes or
// monkeys, no pigs, rats, dogs, snakes or cows, nothing big and slow, nothing named after a colour of skin.
export const DEALT = Object.freeze(('polar-bear grizzly-bear kodiak-bear siberian-tiger bengal-tiger african-lion rhinoceros bison moose musk-ox yak '
    + 'saltwater-crocodile nile-crocodile komodo-dragon jaguar leopard snow-leopard giraffe zebra elk reindeer ibex markhor bighorn-sheep oryx kudu '
    + 'ostrich emu cassowary gray-wolf arctic-wolf wolverine honey-badger badger lynx bobcat caracal serval ocelot cheetah giant-otter otter tasmanian-devil '
    + 'kangaroo wallaby wombat quokka harpy-eagle golden-eagle bald-eagle martial-eagle philippine-eagle peregrine-falcon snowy-owl great-horned-owl secretary-bird '
    + 'shoebill raven swan goose albatross pelican emperor-penguin puffin porcupine hedgehog mongoose meerkat red-panda arctic-fox fennec-fox stoat '
    + 'capybara platypus pangolin armadillo coconut-crab snapping-turtle galapagos-tortoise llama alpaca praying-mantis hornet bullet-ant emperor-scorpion '
    + 'hercules-beetle ladybug hummingbird rabbit goldfish').split(' '));

const PEOPLE = /^(humans?|m[ae]n|guys?|dudes?|people|persons?)$/;
const ME = /^(me|myself|i)$/;
const VERSUS = /\s+(?:vs?|versus|against|or|x)\.?\s+|\s*,\s*/i;
const HANDLE = /^@?[\p{L}\p{N}_]{2,30}$/u;

// A name goes into the bot's message, so only the letters Twitch, YouTube and Kick allow in one.
export const clean = (name) => String(name || '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 25);
const an = (name) => `${/^(?!eu)[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
const thousands = (number) => String(number).replace(/\B(?=(\d{3})+$)/g, ',');

// How a chat in another language is read, and how the bot answers there.
function tongue(code) {
    const { versus, people, me, the, human, not, stem = (word) => word } = FIGHT[code];
    const typed = code === 'ja' ? (text) => kana(folded(text)).replaceAll(' ', '') : folded;
    const [crowd, mine, articles] = [people, me, the].map((list) => new Set(list.split(' ').map(typed)));
    const nobodys = new Set(not.split(' '));
    const or = versus.split(' ').join('|');
    const person = new Intl.PluralRules(code);
    return {
        typed,
        // Japanese has no spaces: ゴリラ対ライオン. Made here and not written as /.../, because an iPhone before iOS 16.4 can't
        // read (?<!, and then the whole file stops working in every language.
        versus: code === 'ja' ? new RegExp('\\s*(?:対|(?<![a-z])vs?\\.?(?![a-z]))\\s*|\\s*[,、]\\s*', 'iu') : new RegExp(`\\s+(?:vs?|versus|${or})\\.?\\s+|\\s*,\\s*`, 'iu'),
        isMe: (word) => mine.has(word),
        isHuman: (word) => crowd.has(word),
        gets: (slug) => !nobodys.has(slug),
        // The ways a name can stand there: "the lion" is also "lion".
        ways: (word) => {
            const words = word.split(' ');
            while (words.length > 1 && articles.has(words[0])) words.shift();
            const bare = words.join(' ');
            return [...new Set([word, bare, stem(bare)])];
        },
        gap: code === 'ja' ? '' : ' ', // between two sentences
        // オオカミ5匹, 5匹のオオカミ, 100人
        counted: (text) => {
            if (code !== 'ja') return /^(?:(\d{1,7})\s*[x×]?\s+)?(.+)$/iu.exec(text)?.slice(1) || [];
            const [, first, unit, rest] = /^(\d{1,7})\s*([匹頭羽体人名]?)の?\s*(.*)$/u.exec(text) || [];
            if (first) return [first, rest || (/[人名]/.test(unit) ? '人' : '')];
            const [, name, last] = /^(.+?)\s*[x×]?\s*(\d{1,7})\s*[匹頭羽体人名]?$/iu.exec(text) || [];
            return last ? [last, name] : ['', text];
        },
        human: { ...HUMAN, n: human.one },
        called: ({ animal, count }) => {
            const many = count.toLocaleString(code);
            if (animal.s === HUMAN.s) return (human[person.select(count)] || human.other).replace('{n}', many);
            return code === 'ja' ? `${animal.n}×${many}` : `${many}× ${animal.n}`;
        }
    };
}

// The data is lib/chat-fight-data.mjs's. `ways` are the names people type, each in one word, and `lines` what the bot
// says in another language.
export function makeChatFight({ animals: list, ways, code = 'en', lines = {} }, engine) {
    const there = code === 'en' ? null : tongue(code);
    const animals = new Map(list.map((animal) => [animal.s, animal]));
    const slugOf = new Map();
    for (const slug in ways) for (const way of ways[slug].split('|')) slugOf.set(way, slug);
    // The names by first letter and length, for a misspelled one: thousands of them take too long to go through.
    let shelves = null;
    const shelf = (letter, length) => {
        if (!shelves) {
            shelves = new Map();
            for (const way of slugOf.keys()) {
                const key = way[0] + way.length;
                if (shelves.has(key)) shelves.get(key).push(way);
                else shelves.set(key, [way]);
            }
        }
        return shelves.get(letter + length) || [];
    };
    const dealt = DEALT.filter((slug) => animals.has(slug) && (!there || there.gets(slug)));
    const dealtTo = (name, day) => animals.get(dealt[mix(`${clean(name).toLowerCase()} ${day}`)[0] % dealt.length]);
    const called = (one) => (one.count < 2 ? one.animal.n : there ? there.called(one) : `${thousands(one.count)} ${plural(one.animal.n)}`);
    const say = (line, values = {}) => (lines[line] || line).replace(/\{(\w+)\}/g, (_, name) => values[name]);

    // An animal by any of its names, one wrong letter allowed in a longer one.
    function named(text) {
        const word = joined(there ? text : plain(text));
        for (const way of singles(word)) if (slugOf.has(way)) return animals.get(slugOf.get(way));
        if (word.length < 6) return null;
        const slugs = new Set();
        for (const length of [word.length - 1, word.length, word.length + 1]) {
            for (const way of shelf(word[0], length)) if (slips(word, way, 1) < 2) slugs.add(slugOf.get(way));
        }
        return slugs.size === 1 ? animals.get([...slugs][0]) : null;
    }
    // One side of a fight: "gorilla", "100 men", "5 wolves", "me".
    function side(text, mine) {
        const [number, words] = there ? there.counted(text.trim()) : /^(?:(\d{1,7})\s*x?\s+)?(.+)$/i.exec(text.trim())?.slice(1) || [];
        if (!words) return null;
        const count = Math.min(MOST, Math.max(1, Number(number) || 1));
        const word = words.toLowerCase().replace(/^(?:an?|the|one)\s+/, '').replace(/[?!.]+$/, '');
        const written = there?.typed(words);
        if (ME.test(word) || there?.isMe(written)) return { animal: mine, count: 1 };
        const ways = there ? there.ways(written) : [word];
        const animal = PEOPLE.test(word) || ways.some((way) => there?.isHuman(way)) ? there?.human || HUMAN : ways.reduce((found, way) => found || named(way), null);
        return animal ? { animal, count } : null;
    }
    // "gorilla vs lion", or just "gorilla lion".
    function both(text, mine) {
        const parts = text.split(there ? there.versus : VERSUS);
        if (parts.length > 1) return parts.length === 2 ? parts.map((part) => side(part, mine)) : [null, null];
        const words = text.split(' ');
        if (words.length > 7 || text.includes('@') || side(text, mine)) return null;
        for (let at = 1; at < words.length; at += 1) {
            const pair = [words.slice(0, at), words.slice(at)].map((part) => side(part.join(' '), mine));
            if (pair[0] && pair[1]) return pair;
        }
        return null;
    }

    // Who wins (0 is the left one, 1 the right one), and that in words. One on one that's the health the winner has left, as in Extreme Diff. A crowd has no health
    // bar, so there it's the chance, as on the Versus page.
    function result(left, right) {
        const { probability, margin } = engine.compareGroups(toModel(left.animal), toModel(right.animal), left.count, right.count);
        const outcome = engine.outcome(probability);
        if (outcome === 'draw') return { won: null, words: say('It’s a tie. {label}.', { label: say(LABELS.draw) }) };
        const won = outcome === 'left' ? 0 : 1;
        const winner = [left, right][won];
        const percent = engine.percent(Math.abs(margin));
        if (left.count > 1 || right.count > 1) {
            const words = say('The {animal} wins {n} times out of 100.', { animal: called(winner), n: percent });
            return { won, words: !there && winner.count > 1 ? words.replace(' wins ', ' win ') : words };
        }
        const hp = healthLeft(percent);
        return { won, words: say('The {animal} wins with {hp} HP left. {label}.', { animal: winner.animal.n, hp, label: LABELS[gradeFor(hp)] }) };
    }

    // `text`: what came after !fight. `user`: who typed it. `channel`: the streamer. `day`: "2026-12-24".
    // Gives back what the bot says, and the animals in it and which one won for a page that can show them.
    return function answer({ text = '', user = '', channel = '', day = dateKey(calendarDay(Date.now())) } = {}) {
        const [me, host] = [clean(user), clean(channel)];
        const same = (one, other) => Boolean(one) && clean(one).toLowerCase() === other.toLowerCase();
        // With nothing after !fight, StreamElements sends its own unfilled "$(queryescape )".
        const typed = /\$[({]/.test(text) ? '' : String(text).normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, TEXT);
        const mine = dealtTo(me, day);
        const joining = (...said) => said.join(there ? there.gap : ' ');
        const reply = (line, ...shown) => ({ line: `${line} ${PAGE}`, animals: shown.map(({ s }) => s), won: null });
        const fought = (words, left, right) => {
            const end = result(left, right);
            return { ...reply(joining(words, end.words), left.animal, right.animal), won: end.won };
        };
        const mySide = { animal: mine, count: 1 };
        const one = (animal) => (there ? animal.n : an(animal.n)); // "a moose"
        const today = (line, values) => say(line, { me: me ? `@${me}` : say('You'), mine: mine.n, ...values }).replace(/^You has/, 'You have');
        const has = today('{me} has the {mine} today.');
        const help = say('Try: gorilla vs lion, 100 men vs 1 gorilla, or @someone.');
        // Against the streamer, or against somebody whose name was typed.
        const against = (name, itsHost = false) => {
            const animal = dealtTo(name, day);
            const theirs = !there && animal === mine ? `${animal.n} too` : animal.n;
            return fought(itsHost ? today('{me} has the {mine} today, {host} has the {theirs}.', { host, theirs }) : today('{me} has the {mine} today, they have the {theirs}.', { theirs }), mySide, { animal, count: 1 });
        };

        if (!typed) {
            if (!host) return reply(joining(has, help), mine);
            return same(me, host) ? reply(joining(has, say('Who in chat can beat {animal}?', { animal: one(mine) })), mine) : against(host, true);
        }
        const pair = both(typed, mine);
        if (pair) return pair[0] && pair[1] ? fought(say('{left} vs {right}:', { left: called(pair[0]), right: called(pair[1]) }), ...pair) : reply(joining(say('I don’t know one of those animals.'), help));
        const other = !typed.includes('@') && side(typed, mine);
        if (other && other.animal !== mine) return fought(today('{me} has the {mine} today. Against {animal}:', { animal: other.count > 1 ? called(other) : one(other.animal) }), mySide, other);
        // Somebody's name. It isn't repeated, because anything can be typed there.
        const words = typed.split(' ');
        const handle = words.find((word) => word.startsWith('@')) || (words.length === 1 && words[0]) || '';
        if (!HANDLE.test(handle) || same(handle, me)) return reply(joining(has, help), mine);
        return same(handle, host) ? against(host, true) : against(handle);
    };
}
