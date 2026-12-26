// You vs your chat (/vs-chat): viewers type animals in a stream's chat, the animal most of them typed
// fights, and whoever wins by less takes the round. Pure rules only: scripts/extreme-chat.js draws them and
// test/extreme-chat.test.js checks them. The fights are the daily game's own (lib/extreme-diff.mjs).
import { NEVER_OURS, dealExtra } from './extreme-diff.mjs';
import { secretOn } from './extreme-sets.mjs';
import { NICKNAMES, ALONE, plain, joined, singles, slips } from './animal-names.mjs';
import { say, tongue } from './tongue.mjs';

export { NEVER_OURS };
// Programs that answer in chat. They have no opinion about animals.
export const BOTS = new Set(['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'sery_bot', 'soundalerts', 'botrixoficial', 'pokemoncommunitygame', 'own3d', 'tangiabot', 'kofistreambot', 'blerp']);
export const WINS = 4; // first to four rounds
export const ROUNDS = 7;
export const YOUR_SECONDS = 30;
export const CHAT_SECONDS = Object.freeze([30, 45, 60]); // a stream runs a few seconds behind, so a chat gets longer

// The id Twitch gave this site. It is meant to be public (dev.twitch.tv/docs/authentication/register-app).
// While it is empty the page leaves Twitch out, and the streamer types what the chat says.
export const TWITCH_CLIENT_ID = '1l6d5tzljzndaflipqbkbgrzovq0n0';

// Seven fights that are nobody's daily ones. Today's and tomorrow's opponents never come up, so a viewer who
// hasn't played yet can't see an answer on a stream.
export function dealForChat(seed, pools, today) {
    const taken = secretOn(today, pools);
    const open = (pool) => pool.filter((slug) => !taken.has(slug));
    return dealExtra(seed, { land: open(pools.land), water: open(pools.water) });
}

/* ---------------------------------------------------------------- from a chat message to an animal */

export const FILLER = new Set(('a an the i id im its it is say says said saying go going goin with pick picks picked picking vote votes voted voting choose chose my answer maybe def defo definitely prob probably surely '
    + 'what about how um uh hmm please pls plz lol lmao lmfao kekw ok okay yes yeah yep no nah bro bruh chat guys man dude for sure just think guess one easy clearly obviously gotta be would '
    + 'send sends sending sent use uses using hey hi hello put try trying do does lets let us get give need needs want wants wanna we you u should can could will ill well me your some any another other like and but so then now here there '
    + 'this that thats these those all everyone everybody spam type typing bring summon in on at to of by from have has had are was am win wins winning beats beat ez gg w l fr ong ngl tbh imo idk rn actually literally really very too also '
    + 'again only again two three team hes hed theyd come cmon omg wait honestly trust obv obvi').split(' '));

// Everyday words that a name starts with, ends on or nearly spells. On their own they aren't an answer.
const ORDINARY = new Set(('great king wild giant false common house black white blue red green golden yellow snow snowy water sand sun box fighting flying electric poison vampire emperor '
    + 'monitor fancy mountain praying killer honey american african asian indian german russian japanese mexican eastern northern southern south arctic clouded striped crowned maned musk war slider '
    + 'monster stag army bullet secretary spectacled shepherd other share while combat fight north east sharp horn group africa america main coat hunt sting asia india brazil japan russia mane stock '
    + 'marking mark snap salt angle story drag sword glide hump outer sweep store sheer sheet wall shake culture cloud rattle sleep hammer scatter came stone added crown bush gold window beard stripe '
    + 'port mount secret mast boom buff gaze sail money slide butt breaker worse jack slot bomb badge howl storm stake strip wart leather beet jelly pant butter ladder hedge monk sunny funny love dumb '
    + 'ocean forest amazing tort serve bottle mega closure session section station bask cock stout partner '
    + 'bird fish hell bald ball barn corn cape coon naked sperm sugar ring dumbo goblin goliath greenland guinea maine martial monarch philippine philippines portuguese pygmy russell sydney syrian tibetan '
    + 'caucasian belgian brazilian ethiopian eurasian siberian amazon devil inland wedge tree sable titan hercules pig snapping basking bearded brown gray grey death horned rosy colossal '
    // One letter away from a whale, a badger, a horse...
    + 'banger bangers timer timed whole taken taking shares shirk shard spark orange badges badged horde hoarse serves serial margin stores strokes quill squad taper snare slosh slunk bearer goode cameo slake floppy browner kitted chime champ '
    + 'taiwan conor connor condon martin benny leonard snider slots elegant steep sheen grouped electrical constrict contractor diego impale hammered adler bulletin puffing allocator chomp chirp cocktail ravines').split(' '));
// Animals we don't have. A mouse is not a moose with a typo.
const NOT_HERE = new Set(('mouse mice sparrow starfish porpoise bulldog crayfish lungfish toadfish flatfish rooster chicken hen duck cow calf pigeon dove robin finch wren swift heron crane egret ibis '
    + 'kestrel merlin harrier buzzard quail pheasant marten mink weasel mole vole shrew civet numbat dormouse gerbil lemming hare pony mule newt toad skink cricket grasshopper moth wasp fly flea tick '
    + 'worm slug snail clam prawn krill salmon trout cod carp perch pike dodo raptor mammoth dinosaur liger tigon beagle husky poodle seagull echidna').split(' '));
// Called a lion, a fox, a hawk and a rat, but nobody who types "lion" means the sea lion.
const NOT_THAT_KIND = new Set(['sea-lion', 'flying-fox', 'tarantula-hawk', 'naked-mole-rat']);
// "he's the goat" is praise. The word counts only when it is the whole message.
const NOT_IN_PASSING = new Set(['goat', 'goats']);

// Gives back find(text), or null for a message that names nobody:
// { slug, sure, also, before }. `sure`: the message was the animal and nothing else. `also`: the other animals the
// same word can mean, strongest first ("bear"). `before`: the animals named earlier in a sentence, last one first.
export function makeFinder(roster) {
    // Strongest first, like the site's own search, so "bear" is the same bear here as in the streamer's box.
    const list = roster.map((animal) => ({ slug: animal.s, rank: animal.r, name: plain(animal.n), words: plain(animal.n).split(' ') })).sort((a, b) => a.rank - b.rank);
    const slugs = new Set(list.map(({ slug }) => slug));
    const names = new Map(); // every way to write a name in full, with and without its spaces
    for (const [name, slug] of [...list.map((animal) => [animal.name, animal.slug]), ...Object.entries(NICKNAMES)]) {
        if (slugs.has(slug)) for (const way of [name, joined(name)]) if (!names.has(way)) names.set(way, { slug });
    }
    // The word or two a name ends on, and every animal it can mean: "bear", "wolf", "eagle owl".
    const general = new Map();
    for (const { slug, words } of list) {
        for (const word of new Set([words.at(-1), words.slice(-2).join(' ')])) {
            if (word.length < 3 || ORDINARY.has(word) || names.has(word) || NOT_THAT_KIND.has(slug)) continue;
            if (general.has(word)) general.get(word).also.push(slug); else general.set(word, { slug, also: [] });
        }
    }
    const spelled = [...names, ...general].filter(([name]) => name.length > 4).map(([name, said]) => ({ words: name.split(' '), said }));

    const known = (text) => {
        for (const word of singles(text)) {
            if (NOT_HERE.has(word)) return null;
            const said = names.get(word) || general.get(word) || names.get(joined(word));
            if (said) return said;
        }
        return null;
    };
    // The first word of a name, "komodo", or the start of a longer one: "saltwater croc".
    const begun = (text) => {
        for (const word of singles(text)) {
            if (word.length < 4 || ORDINARY.has(word)) continue;
            const animal = list.find(({ name }) => name.startsWith(word.includes(' ') ? word : `${word} `));
            if (animal) return { slug: animal.slug };
        }
        return null;
    };
    // A letter wrong, or two in a long word, but never the first. Several words go wrong one by one: "tigr shark" is the
    // tiger shark, and "send lion" is no sea lion.
    const misspelled = (text) => {
        let [best, least, doubt] = [null, 3, false];
        for (const typed of singles(text).map((word) => word.split(' '))) {
            if (typed.length === 1 && (typed[0].length < 5 || ORDINARY.has(typed[0]))) return null;
            for (const { words, said } of spelled) {
                if (words.length !== typed.length) continue;
                let wrong = 0;
                for (let at = 0; at < words.length && wrong < 3; at += 1) {
                    if (words[at] === typed[at]) continue;
                    const most = words[at].length < 5 || words[at][0] !== typed[at][0] ? 0 : words[at].length < (words.length > 1 ? 8 : 9) ? 1 : 2;
                    const missed = most ? slips(typed[at], words[at], most) : 3;
                    wrong += missed > most ? 3 : missed;
                }
                if (wrong < least) [best, least, doubt] = [said, wrong, false];
                else if (wrong === least && best && said.slug !== best.slug) doubt = true;
            }
        }
        return doubt ? null : best;
    };
    const whole = (text) => {
        const said = known(text) || (slugs.has(ALONE[text]) && { slug: ALONE[text] });
        return said || (singles(text).some((word) => NOT_HERE.has(word)) ? null : begun(text) || misspelled(text));
    };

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
                if (said) return { ...said, sure: true };
            }
            const praise = words.includes('the') && NOT_IN_PASSING.has(words.findLast((word) => !FILLER.has(word)));
            if (praise) return null;
            while (words.length > 1 && FILLER.has(words[0])) words.shift();
            while (words.length > 1 && FILLER.has(words.at(-1))) words.pop();
            if (words.length <= 5 && !(words.length === 1 && FILLER.has(words[0]))) {
                const said = whole(words.join(' '));
                if (said) return { ...said, sure: true };
            }
            // Somewhere in a short sentence. The last one counts: "lion, no wait, hippo".
            if (words.length > 1 && words.length <= 8) {
                const named = [];
                for (let end = words.length; end > 0; end -= 1) {
                    for (let size = Math.min(5, end); size > 0; size -= 1) {
                        const part = words.slice(end - size, end).join(' ');
                        const said = part.length > 2 && !FILLER.has(part) && !NOT_IN_PASSING.has(part) && known(part);
                        if (said) { named.push(said); end -= size - 1; break; }
                    }
                }
                if (named.length) return { ...named[0], sure: false, ...(named.length > 1 && { before: named.slice(1) }) };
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
// typed on its own. `refuse(slug)` says why an animal can't enter, or nothing when it can. `opponent` is the
// animal they have to beat.
export function makeTally(refuse = () => '', opponent = null) {
    const votes = new Map(); // person -> { slug, sure, name, at }
    const refused = new Map(); // slug -> { why, people }
    let turn = 0;
    return {
        // Takes what makeFinder() found. Gives back the animal that got the vote, or nothing.
        say(person, name, said) {
            const { sure = true, before = [] } = said;
            // "moose barely beats the raven" is a moose when the raven is the one to beat.
            const meant = [said, ...before].find(({ slug, also = [] }) => slug !== opponent && !also.includes(opponent)) || said;
            // "bear" is the next bear when the first one already fought.
            const slug = [meant.slug, ...(meant.also || [])].find((each) => !refuse(each));
            if (!slug) {
                if (!sure) return '';
                if (!refused.has(meant.slug)) refused.set(meant.slug, { slug: meant.slug, why: refuse(meant.slug), people: new Set() });
                refused.get(meant.slug).people.add(person);
                return '';
            }
            const had = votes.get(person);
            if (had && (had.slug === slug || (had.sure && !sure))) return '';
            votes.set(person, { slug, sure, name, at: turn += 1 });
            return slug;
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
export function makeBoard(before = []) {
    const players = new Map(before);
    return {
        // As it goes into the browser's storage. makeBoard() takes it back.
        entries: () => [...players],
        add(voters, pointsOf) {
            for (const { person, name, slug } of voters) {
                const player = players.get(person) || { name, points: 0, rounds: 0, best: 0 };
                const points = pointsOf(slug);
                Object.assign(player, { name, points: player.points + points, rounds: player.rounds + 1, best: Math.max(player.best, points) });
                players.set(person, player);
            }
        },
        get size() { return players.size; },
        // Everybody who played, best first. The same points share a place.
        all() {
            const list = [...players].map(([person, player]) => ({ person, ...player })).sort((a, b) => b.points - a.points || a.rounds - b.rounds);
            list.forEach((player, index) => { player.place = index && list[index - 1].points === player.points ? list[index - 1].place : index + 1; });
            return list;
        },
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
    chat: ['chat is actually cooking', 'the people have spoken and the people were right', 'someone here watches documentaries', 'chat understood the assignment', 'the streamer has been scaled'],
    tie: ['same points. nobody gets it', 'a perfect tie. everyone go home', 'we have learned nothing'],
    cooked: ['two went in. none came out', 'they got cooked together', 'neither of you should own a pet'],
    silent: ['chat sent nobody. bold', 'an empty corner from chat', 'chat brought no animal to an animal fight'],
    ignored: ['it was right there in the chat', 'nobody listened', 'and you all just scrolled past it', 'chat had the answer and voted for something else'],
    // when the computer has the streamer's seat
    computer: ['the computer has never met an animal. it won anyway', 'all those people and not one of them is a computer', 'it doesn’t even know what fur is', 'the computer took that one'],
    people: ['people: still got it', 'the computer had every number and lost', 'chat understood the assignment', 'chat is actually cooking'],
    random: ['nobody answered, so this one was random', 'nobody said anything, so we just sent somebody', 'this is what you get when nobody answers'],
    // one person against the computer
    beaten: ['people: still got it', 'the computer had every number and lost'],
    beat: ['the computer has never met an animal. it won anyway', 'it doesn’t even know what fur is', 'the computer took that one']
};

// The computer's own answer: one of the closest, but far from always the very closest, so people have a chance.
// `ahead` is how many rounds it leads by. The further ahead it is, the worse it picks.
export const COMPUTER_SECONDS = 12;
export function computerPicks(all, ahead = 0, roll = Math.random) {
    const nearest = all.filter(({ slug }) => !NEVER_OURS.includes(slug));
    const [first, last] = ahead > 0 ? [6, 34] : ahead < -1 ? [0, 9] : [2, 20];
    const open = nearest.slice(Math.min(first, Math.max(0, nearest.length - 4)), last);
    return open[Math.floor(roll() * open.length)]?.slug || null;
}
// Alone against the computer (/vs-chat?solo), it has the chat's corner. Most of its wins are easy ones, and now and then
// one is close, more often when it is behind. So a match stays close to the end, and somebody who knows animals a little
// wins about every other one.
export function computerAlone(all, ahead = 0, roll = Math.random) {
    const open = all.filter(({ slug }) => !NEVER_OURS.includes(slug));
    const sharp = roll() < (ahead > 0 ? 0 : ahead < -1 ? .45 : .15);
    const from = sharp ? open.slice(0, 12) : open.slice(Math.min(50, Math.max(0, open.length - 4)), 240);
    return from[Math.floor(roll() * from.length)]?.slug || null;
}
export const lineFor = (kind, roll = Math.random) => say(LINES[kind][Math.floor(roll() * LINES[kind].length)]);
export const ALL_LINES = Object.freeze(Object.values(LINES).flat());

// When the rounds are level, somebody watching will ask why there's a winner.
export function whyText({ you, chat, points, winner }, streamer, solo = false) {
    if (you !== chat) return '';
    return winner === 'tie' ? say('Same rounds, same points.') : say(solo ? 'Tied on rounds, so points decide it: {who} {you}, the computer {chat}' : 'Tied on rounds, so points decide it: {who} {you}, chat {chat}', { who: streamer, ...points });
}

// `streamer` is their name, or 'me'.
export function shareText({ you, chat, winner }, streamer, top) {
    const who = winner === 'chat' ? 'chat' : winner === 'tie' ? 'nobody' : streamer === 'me' ? 'i' : streamer;
    const words = [say('EXTREME DIFF: {who} {you} - {chat} chat', { who: streamer === 'me' ? say('me') : streamer, you, chat })];
    // Who won stands in the numbers already, and only English has a line for every way to say it.
    if (tongue() === 'en') words.push(`${who} won${you === chat && winner !== 'tie' ? ' on points' : ''}`);
    if (top) words.push(say('best in chat: {name}, {n} points', { name: top.name, n: top.points }));
    return words.join('\n');
}
