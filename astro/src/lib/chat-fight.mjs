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
// The names are worked out when the site is built (lib/chat-fight-data.mjs), because a free Worker has 10 ms.
// In another language (lib/chat-fight-tongues.mjs) the lines are built differently, and the English names work there too.
import { singles, joined, plain, slips } from './animal-names.mjs';
import { healthLeft, gradeFor, LABELS } from './extreme-diff.mjs';
import { mix } from './room.mjs';
import { HUMAN } from '../scripts/human.js';
import { toModel } from '../scripts/fighter.js';
import { plural } from '../../../lib/animal-label.mjs';
import { fightWords } from './chat-fight-tongues.mjs';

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
const HELP = 'Try: gorilla vs lion, 100 men vs 1 gorilla, or @someone.';

// A name goes into the bot's message, so only the letters Twitch, YouTube and Kick allow in one.
export const clean = (name) => String(name || '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 25);
const an = (name) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
const thousands = (number) => String(number).replace(/\B(?=(\d{3})+$)/g, ',');

export function makeChatFight({ animals: list, names }, engine, code = 'en') {
    const abroad = code === 'en' ? null : fightWords(code);
    const person = abroad ? { ...HUMAN, n: abroad.lines.one } : HUMAN;
    const animals = new Map(list.map((animal) => [animal.s, animal]));
    const dealt = DEALT.filter((slug) => animals.has(slug));
    const dealtTo = (name, day) => {
        let at = mix(`${clean(name).toLowerCase()} ${day}`)[0] % dealt.length;
        while (abroad?.never.has(dealt[at])) at = (at + 1) % dealt.length;
        return animals.get(dealt[at]);
    };
    const called = ({ animal, count }) => {
        if (count < 2) return animal.n;
        if (!abroad) return `${thousands(count)} ${plural(animal.n)}`;
        return animal === person ? `${count} ${abroad.lines.human(count)}` : `${count}× ${animal.n}`;
    };

    // An animal by any of its names, one wrong letter allowed in a longer one.
    function named(text) {
        const word = abroad ? abroad.fold(text) : plain(text);
        for (const way of singles(word)) {
            const at = names[joined(way)];
            if (at !== undefined) return list[at];
        }
        const typed = joined(word);
        if (typed.length < 6) return null;
        const close = Object.keys(names).filter((way) => way[0] === typed[0] && Math.abs(way.length - typed.length) < 2 && slips(typed, way, 1) < 2);
        const found = new Set(close.map((way) => names[way]));
        return found.size === 1 ? list[[...found][0]] : null;
    }
    // One side of a fight: "gorilla", "100 men", "5 wolves", "me".
    function side(text, mine) {
        const [, number, words] = /^(?:(\d{1,7})\s*x?\s+)?(.+)$/i.exec(text.trim()) || [];
        if (!words) return null;
        const count = Math.min(MOST, Math.max(1, Number(number) || 1));
        const typed = words.toLowerCase().replace(/^(?:an?|the|one)\s+/, '').replace(/[?!.]+$/, '');
        const word = abroad ? abroad.fold(words).replace(abroad.article, '') : typed;
        if (ME.test(typed) || abroad?.me.has(word)) return { animal: mine, count: 1 };
        const animal = PEOPLE.test(typed) || abroad?.people.has(word) ? person : named(word) || (abroad && named(words));
        return animal ? { animal, count } : null;
    }
    // "gorilla vs lion", or just "gorilla lion".
    function both(text, mine) {
        const parts = text.split(abroad ? abroad.versus : VERSUS);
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
        const { probability } = engine.compareGroups(toModel(left.animal), toModel(right.animal), left.count, right.count);
        const outcome = engine.outcome(probability);
        if (outcome === 'draw') return { won: null, words: abroad ? abroad.fill('tie') : `It’s a tie. ${LABELS.draw}.` };
        const won = outcome === 'left' ? 0 : 1;
        const winner = [left, right][won];
        const percent = Math.min(99, Math.round(100 * (outcome === 'left' ? probability : 1 - probability)));
        if (left.count > 1 || right.count > 1) {
            if (abroad) return { won, words: abroad.fill('often', { animal: called(winner), n: percent }) };
            return { won, words: `The ${called(winner)} ${winner.count > 1 ? 'win' : 'wins'} ${percent} times out of 100.` };
        }
        const hp = healthLeft(percent);
        const label = LABELS[gradeFor(hp)];
        if (abroad) return { won, words: `${abroad.fill('won', { animal: winner.animal.n, n: hp })} ${label}.` };
        return { won, words: `The ${winner.animal.n} wins with ${hp} HP left. ${label}.` };
    }

    // `text`: what came after !fight. `user`: who typed it. `channel`: the streamer. `day`: "2026-12-24".
    // Gives back what the bot says, and the animals in it and which one won for a page that can show them.
    return function answer({ text = '', user = '', channel = '', day = new Date().toISOString().slice(0, 10) } = {}) {
        const [me, host] = [clean(user), clean(channel)];
        const same = (one, other) => Boolean(one) && clean(one).toLowerCase() === other.toLowerCase();
        // With nothing after !fight, StreamElements sends its own unfilled "$(queryescape )".
        const typed = /\$[({]/.test(text) ? '' : String(text).normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, TEXT);
        const mine = dealtTo(me, day);
        const say = (line, ...shown) => ({ line: `${line} ${PAGE}`, animals: shown.map(({ s }) => s), won: null });
        const fought = (words, left, right) => {
            const end = result(left, right);
            return { ...say(`${words} ${end.words}`, left.animal, right.animal), won: end.won };
        };
        const mySide = { animal: mine, count: 1 };
        const has = abroad ? abroad.fill(me ? 'has' : 'yours', { name: `@${me}`, animal: mine.n }) : `${me ? `@${me} has` : 'You have'} the ${mine.n} today`;
        // Without a name it's somebody a viewer named, and that isn't repeated.
        const against = (name, shown = '') => {
            const theirs = dealtTo(name, day);
            const them = { animal: theirs, count: 1 };
            if (abroad) return fought(`${has} ${abroad.fill(shown ? 'them' : 'rival', { name: shown, animal: theirs.n })}`, mySide, them);
            return fought(`${has}, ${shown ? `${shown} has` : 'they have'} the ${theirs.n}${theirs === mine ? ' too' : ''}.`, mySide, them);
        };
        const help = () => say(abroad ? `${has} ${abroad.fill('help')}` : `${has}. ${HELP}`, mine);

        if (!typed) {
            if (!host) return help();
            if (!same(me, host)) return against(host, host);
            return say(abroad ? `${has} ${abroad.fill('beat')}` : `${has}. Who in chat can beat ${an(mine.n)}?`, mine);
        }
        const pair = both(typed, mine);
        if (pair) {
            if (!pair[0] || !pair[1]) return say(abroad ? `${abroad.fill('unknown')} ${abroad.fill('help')}` : `I don’t know one of those animals. ${HELP}`);
            return fought(`${called(pair[0])} vs ${called(pair[1])}${abroad ? '.' : ':'}`, ...pair);
        }
        const other = !typed.includes('@') && side(typed, mine);
        if (other && other.animal !== mine) {
            if (abroad) return fought(`${has} ${abroad.fill('rival', { animal: called(other) })}`, mySide, other);
            return fought(`${has}. Against ${other.count > 1 ? called(other) : an(other.animal.n)}:`, mySide, other);
        }
        // Somebody's name. It isn't repeated, because anything can be typed there.
        const words = typed.split(' ');
        const handle = words.find((word) => word.startsWith('@')) || (words.length === 1 && words[0]) || '';
        if (!HANDLE.test(handle) || same(handle, me)) return help();
        return same(handle, host) ? against(host, host) : against(handle);
    };
}
