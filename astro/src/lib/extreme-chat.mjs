// You vs your chat (/vs-chat): viewers type animals in a stream's chat, the animal most of them typed
// fights, and whoever wins by less takes the round. Pure rules only: scripts/extreme-chat.js draws them and
// test/extreme-chat.test.js checks them. The fights are the daily game's own (lib/extreme-diff.mjs).
import { deal, dealExtra } from './extreme-diff.mjs';

export const WINS = 4; // first to four rounds
export const ROUNDS = 7;
export const YOUR_SECONDS = 30;
export const CHAT_SECONDS = Object.freeze([30, 45, 60]); // a stream runs a few seconds behind, so a chat gets longer

// The id Twitch gave this site. It is meant to be public (dev.twitch.tv/docs/authentication/register-app).
// While it is empty the page leaves Twitch out, and the streamer types what the chat says.
export const TWITCH_CLIENT_ID = '';

// Seven fights that are nobody's daily ones. Today's and tomorrow's opponents never come up, so a viewer who
// hasn't played yet can't see an answer on a stream.
export function dealForChat(seed, pools, today) {
    const taken = new Set([today, today + 1].flatMap((day) => deal(day, pools)).map(({ slug }) => slug));
    const open = (pool) => pool.filter((slug) => !taken.has(slug));
    return dealExtra(seed, { land: open(pools.land), water: open(pools.water) });
}

/* ---------------------------------------------------------------- from a chat message to an animal */

// What people call an animal when it isn't on our list by that name.
export const NICKNAMES = Object.freeze({
    'killer whale': 'orca', 'mountain lion': 'cougar', puma: 'cougar', 'pit bull': 'american-pit-bull-terrier', pit: 'american-pit-bull-terrier',
    gator: 'alligator', jag: 'jaguar', meg: 'megalodon', bunny: 'rabbit', kitty: 'house-cat', 'domestic cat': 'house-cat', budgie: 'budgerigar',
    parakeet: 'budgerigar', caribou: 'reindeer', gnu: 'wildebeest', geese: 'goose', octopi: 'octopus', silverback: 'gorilla', rattler: 'rattlesnake',
    'man of war': 'portuguese-man-o-war', 'man o war': 'portuguese-man-o-war', 'mola mola': 'ocean-sunfish', roo: 'kangaroo',
    'african painted dog': 'african-wild-dog', 'painted dog': 'african-wild-dog', 'wild pig': 'wild-boar', birdeater: 'goliath-birdeater', orangutang: 'orangutan', rino: 'rhinoceros', hipo: 'hippopotamus',
    girrafe: 'giraffe', girraffe: 'giraffe', elefant: 'african-elephant', leapord: 'leopard', gorrila: 'gorilla'
});
const FILLER = new Set(('a an the i id im its it is say says said go going with pick picking picks vote votes voting choose my answer maybe def defo definitely prob probably surely '
    + 'what about how um uh hmm please pls plz lol lmao lmfao kekw ok okay yes no nah bro bruh chat guys man dude for sure just think guess one easy clearly obviously gotta be would').split(' '));

export const plain = (text) => String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/https?:\/\/\S+|@\w+/g, ' ').replace(/['’]/g, '').replace(/[^a-z]+/g, ' ').trim();
const joined = (text) => text.replaceAll(' ', '');
const singles = (word) => [word, word.replace(/ves$/, 'f'), word.replace(/ies$/, 'y'), word.replace(/es$/, ''), word.replace(/s$/, '')];

// How many letters are wrong, missing, extra or swapped, counted up to `most`.
function slips(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    let [before, row] = [[], Array.from({ length: b.length + 1 }, (_, index) => index)];
    for (let i = 1; i <= a.length; i += 1) {
        const next = [i];
        for (let j = 1; j <= b.length; j += 1) {
            const same = a[i - 1] === b[j - 1];
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
        }
        if (Math.min(...next) > most) return most + 1;
        [before, row] = [row, next];
    }
    return row[b.length];
}

// Everyday words that a name starts with or nearly spells. On their own they aren't an answer.
const ORDINARY = new Set(('great king wild giant false common house black white blue red green golden snow snowy water sand sun box fighting flying electric poison vampire emperor '
    + 'monitor fancy mountain praying killer honey american african asian indian german russian japanese mexican eastern northern southern south arctic clouded striped crowned maned musk war slider '
    + 'monster stag army bullet secretary spectacled shepherd other share while combat fight north east sharp horn group africa america main coat hunt sting asia india brazil japan russia mane stock '
    + 'marking mark snap salt angle story drag sword glide hump outer sweep store sheer sheet wall shake culture cloud rattle sleep hammer scatter came stone added crown bush gold window beard stripe '
    + 'port mount secret mast boom buff gaze sail money slide butt breaker worse jack slot bomb badge howl storm stake strip wart leather beet jelly pant butter ladder hedge monk sunny funny love dumb '
    + 'ocean forest amazing tort serve bottle mega closure session section station bask cock stout partner').split(' '));
// Animals we don't have. A mouse is not a moose with a typo.
const NOT_HERE = new Set(('mouse mice sparrow starfish porpoise bulldog crayfish lungfish toadfish flatfish rooster chicken hen duck cow calf pigeon dove robin finch wren swift heron crane egret ibis '
    + 'kestrel merlin harrier buzzard quail pheasant marten mink weasel mole vole shrew civet numbat dormouse gerbil lemming hare pony mule newt toad skink cricket grasshopper moth wasp fly flea tick '
    + 'worm slug snail clam prawn krill salmon trout cod carp perch pike dodo raptor mammoth dinosaur').split(' '));

// Gives back find(text): { slug, sure }, or null for a message that names nobody. `sure` means the message was
// the animal and nothing else.
export function makeFinder(roster) {
    const list = roster.map((animal) => ({ slug: animal.s, rank: animal.r, name: plain(animal.n), words: plain(animal.n).split(' ') }));
    // The same order as the site's own search (scripts/site.js), so "bear" is the same bear here as in the streamer's box.
    const first = (scoreOf) => {
        let [best, most] = [null, 0];
        for (const animal of list) {
            const points = scoreOf(animal);
            if (points && points - animal.rank / 1000 > most) [best, most] = [animal.slug, points - animal.rank / 1000];
        }
        return best;
    };
    const names = new Map(); // every way to write a name in full, with and without its spaces
    for (const { name, slug } of list) for (const way of [name, joined(name)]) if (!names.has(way)) names.set(way, slug);
    const slugs = new Set(list.map(({ slug }) => slug));
    for (const [name, slug] of Object.entries(NICKNAMES)) if (slugs.has(slug)) for (const way of [name, joined(name)]) if (!names.has(way)) names.set(way, slug);
    // The word or two a name ends on: "bear", "wolf", "rhino".
    const general = new Map();
    for (const { words } of list) {
        for (const word of [words.at(-1), words.slice(-2).join(' ')]) {
            if (word.length > 2 && !ORDINARY.has(word) && !names.has(word) && !general.has(word)) general.set(word, first(({ name }) => (name.endsWith(` ${word}`) ? 90 : 0)));
        }
    }
    const spelled = [...new Set([...names.keys(), ...general.keys()])].filter((name) => name.length >= 5);

    const known = (text) => {
        for (const word of singles(text)) {
            if (NOT_HERE.has(word)) return null;
            const slug = names.get(word) || general.get(word) || names.get(joined(word));
            if (slug) return slug;
        }
        return null;
    };
    // "hippo", "chimp", "croc": the start of the word that says what it is, four letters or more.
    const short = (text) => (text.length < 4 || ORDINARY.has(text) ? null
        : first(({ words }) => (words.at(-1).startsWith(text) ? (words.length === 1 ? 80 : 60) : 0)));
    // "komodo", "great white": the start of a whole name.
    const begun = (text) => (text.length < 4 || ORDINARY.has(text) ? null : first(({ name }) => (name.startsWith(text) ? 80 : 0)));
    const misspelled = (text) => {
        if (text.length < 5 || ORDINARY.has(text)) return null;
        const most = text.length < 8 ? 1 : 2;
        let [best, least, doubt] = [null, most + 1, false];
        for (const name of spelled) {
            const wrong = slips(text, name, Math.min(most, least));
            const slug = names.get(name) || general.get(name);
            if (wrong < least) [best, least, doubt] = [slug, wrong, false];
            else if (wrong === least && slug !== best) doubt = true;
        }
        return doubt ? null : best;
    };
    const whole = (text) => (singles(text).some((word) => NOT_HERE.has(word)) ? null : known(text) || short(text) || begun(text) || misspelled(text));

    const find = (text) => {
        // "HIPPOOOO" is a hippo, and so is "hippo hippo hippo".
        for (const loud of [plain(text).replace(/(.)\1{2,}/g, '$1'), plain(text).replace(/(.)\1{2,}/g, '$1$1')]) {
            let words = loud.split(' ').filter(Boolean);
            if (!words.length) return null;
            for (let size = 1; size <= words.length / 2; size += 1) {
                if (words.length % size === 0 && words.every((word, index) => word === words[index % size])) { words = words.slice(0, size); break; }
            }
            if (words.length <= 5) {
                const said = known(words.join(' '));
                if (said) return { slug: said, sure: true };
            }
            while (words.length > 1 && FILLER.has(words[0])) words.shift();
            while (words.length > 1 && FILLER.has(words.at(-1))) words.pop();
            if (words.length <= 5 && !(words.length === 1 && FILLER.has(words[0]))) {
                const said = whole(words.join(' '));
                if (said) return { slug: said, sure: true };
            }
            // Somewhere in a short sentence. The last one counts: "lion, no wait, hippo".
            if (words.length > 1 && words.length <= 8) {
                for (let end = words.length; end > 0; end -= 1) {
                    for (let size = Math.min(5, end); size > 0; size -= 1) {
                        const part = words.slice(end - size, end).join(' ');
                        const said = part.length > 2 && !FILLER.has(part) && (known(part) || (size === 1 && short(part)));
                        if (said) return { slug: said, sure: false };
                    }
                }
            }
        }
        return null;
    };
    // A busy chat repeats itself, so each message is worked out once.
    const seen = new Map();
    return (text) => {
        if (!seen.has(text)) {
            if (seen.size > 3000) seen.clear();
            seen.set(text, String(text).length > 120 ? null : find(text));
        }
        return seen.get(text);
    };
}

/* ---------------------------------------------------------------- the votes of one round */

// One animal a person, and their newest answer counts. An animal seen in passing never replaces one they
// typed on its own. `refuse(slug)` says why an animal can't enter, or nothing when it can.
export function makeTally(refuse = () => '') {
    const votes = new Map(); // person -> { slug, sure, name, at }
    const refused = new Map(); // slug -> { why, people }
    let turn = 0;
    return {
        say(person, name, { slug, sure = true }) {
            const why = refuse(slug);
            if (why && !sure) return false;
            if (why) {
                if (!refused.has(slug)) refused.set(slug, { slug, why, people: new Set() });
                refused.get(slug).people.add(person);
                return false;
            }
            const had = votes.get(person);
            if (had && (had.slug === slug || (had.sure && !sure))) return false;
            votes.set(person, { slug, sure, name, at: turn += 1 });
            return true;
        },
        get people() { return votes.size; },
        // Most votes first. In a tie, the animal that got there first.
        ranking() {
            const animals = new Map();
            for (const [person, { slug, name, at }] of votes) {
                const animal = animals.get(slug) || { slug, count: 0, last: 0, first: Infinity, person: null, name: '' };
                animal.count += 1;
                animal.last = Math.max(animal.last, at);
                if (at < animal.first) Object.assign(animal, { first: at, person, name });
                animals.set(slug, animal);
            }
            return [...animals.values()].sort((a, b) => b.count - a.count || a.last - b.last);
        },
        voters: () => [...votes].map(([person, { slug, name, at }]) => ({ person, name, slug, at })),
        turnedAway: () => [...refused.values()].map(({ slug, why, people }) => ({ slug, why, count: people.size })).sort((a, b) => b.count - a.count)
    };
}

// Everybody in the chat also plays for themselves: the points their own animal would have made.
export function makeBoard() {
    const players = new Map();
    return {
        add(voters, pointsOf) {
            for (const { person, name, slug } of voters) {
                const player = players.get(person) || { name, points: 0, rounds: 0, best: 0 };
                const points = pointsOf(slug);
                Object.assign(player, { name, points: player.points + points, rounds: player.rounds + 1, best: Math.max(player.best, points) });
                players.set(person, player);
            }
        },
        get size() { return players.size; },
        top: (count = 5) => [...players.values()].filter(({ points }) => points > 0).sort((a, b) => b.points - a.points || a.rounds - b.rounds).slice(0, count)
    };
}

// The voter whose animal came closest, and the earliest of them when several said it. Null when nobody's won.
export function bestVoter(voters, pointsOf) {
    let best = null;
    for (const voter of voters) {
        const points = pointsOf(voter.slug);
        if (points > 0 && (!best || points > best.points || (points === best.points && voter.at < best.at))) best = { ...voter, points };
    }
    return best;
}

/* ---------------------------------------------------------------- the match */

// Whoever wins the fight by less takes the round. Same points, or two losses, and nobody gets it.
export const roundWinner = (yours, chats) => (yours.points > chats.points ? 'you' : chats.points > yours.points ? 'chat' : 'tie');

// First to four. After seven rounds the one with more rounds wins, then the one with more points.
export function score(rounds) {
    const won = (side) => rounds.filter(({ winner }) => winner === side).length;
    const points = (side) => rounds.reduce((sum, round) => sum + round[side].points, 0);
    const [you, chat] = [won('you'), won('chat')];
    const over = you >= WINS || chat >= WINS || rounds.length >= ROUNDS;
    const lead = you - chat || points('you') - points('chat');
    return { you, chat, points: { you: points('you'), chat: points('chat') }, over, winner: !over ? null : lead > 0 ? 'you' : lead < 0 ? 'chat' : 'tie' };
}

const LINES = {
    you: ['chat got outnumbered by one person', 'all those people and one of them was right', 'chat had the numbers. just not that one', 'one brain. it was enough', 'chat, explain yourselves'],
    chat: ['chat is actually cooking', 'that’s what happens when you all agree on something', 'someone here watches documentaries', 'chat understood the assignment', 'the streamer has been scaled'],
    tie: ['same points. nobody gets it', 'a perfect tie. everyone go home', 'you two deserve each other'],
    cooked: ['two went in. none came out', 'they got cooked together', 'neither of you should own a pet'],
    silent: ['chat was afk', 'zero animals were named', 'chat is looking it up'],
    ignored: ['it was right there in the chat', 'nobody listened', 'and you all just scrolled past it', 'chat had the answer and voted for something else']
};
export const lineFor = (kind, roll = Math.random) => LINES[kind][Math.floor(roll() * LINES[kind].length)];
export const ALL_LINES = Object.freeze(Object.values(LINES).flat());

// When the rounds are level, somebody watching will ask why there's a winner.
export function whyText({ you, chat, points, winner }, streamer) {
    if (you !== chat) return '';
    return winner === 'tie' ? 'Same rounds, same points.' : `Tied on rounds, so points decide it: ${streamer} ${points.you}, chat ${points.chat}`;
}

export function shareText({ you, chat, winner }, streamer, top) {
    const who = winner === 'chat' ? 'chat' : winner === 'tie' ? 'nobody' : streamer === 'me' ? 'i' : streamer;
    const words = [`EXTREME DIFF: ${streamer} ${you} - ${chat} chat`, `${who} won${you === chat && winner !== 'tie' ? ' on points' : ''}`];
    if (top) words.push(`best in chat: ${top.name}, ${top.points} points`);
    return words.join('\n');
}
