// Rooms for You vs. your chat: the streamer opens one on /vs-chat, viewers type its code on /join and answer from
// their own phone. This file is all that the two pages and the room (edge/rooms.mjs, at Cloudflare) say to each
// other. Everything a page can put on somebody else's screen is an animal of ours, a number or a name from CALLED,
// and both ends check that here, so nobody can write words on a stream or on a phone.
//
//   a viewer says      { t: 'in', me }              letters their own browser made up for this room
//                      { t: 'vote', round, slug }   the last one counts, until the time is up
//   the streamer says  { t: 'host', key }           the key that came with the code
//                      { t: 'now', now, each }      where the match stands (NOW below). each, at the end only:
//                                                   [[person, points, place]]
//                      { t: 'close' }
//   the room tells a viewer    { t: 'you', name, host }          their name here, and whether the streamer is there
//                              { t: 'now', now, people, mine }   on every step, and to whoever comes in later.
//                                                                mine, at the end only: [points, place]
//                              { t: 'took', round, slug }        their vote is in
//                              { t: 'host', on }                 the streamer's line dropped, or is back
//   the room tells the streamer  { t: 'room', people, now }
//                                { t: 'people', people }
//                                { t: 'votes', round, votes }    [[person, name, slug]], a few times a second
// A room hangs up with one of ENDS. Any other way a line ends is an accident, and the page calls again.

// Digits: a phone opens its number pad, and no code ever spells something.
export const CODE = /^[1-9]\d{4}$/;
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){0,7}$/;
export const LETTERS = /^[\w-]{16,64}$/; // what a browser makes up: a viewer's `me`, a streamer's `key`
export const ENDS = Object.freeze({
    4400: 'odd', // the page said something no page of ours says
    4404: 'gone', // no room has this code
    4409: 'moved', // the same person came in again, on another tab or a new line
    4410: 'closed', // the streamer closed it, or nobody has been there for a while
    4429: 'full',
    4503: 'spent' // Cloudflare's free share of the day is used up
});
// That share comes back at midnight UTC. On this clock: "tomorrow at 6:00 PM".
export function opensAgain(now = new Date()) {
    const then = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    const clock = then.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ');
    return `${then.toDateString() === now.toDateString() ? 'today' : 'tomorrow'} at ${clock}`;
}

// NOW: { match, step, round, slug, arena, seconds, left, used, picks, count, people, won, winner, best, top, computer }
//   match    a number for this match, so a phone that was away knows that another one has begun. 0 before the first
//   step     'wait'    the match hasn't started
//            'vote'    the viewers' turn, the only step that takes votes
//            'turn'    the streamer's turn: picks.chat is known, and how many said it (count, of people)
//            'fight'   both animals are fighting
//            'result'  who took the round (winner), the closest viewer (best)
//            'over'    who won the match (winner), the five best viewers (top)
//   round    0 to 6, against `slug` in `arena`
//   left     milliseconds on the clock, out of `seconds`. The room counts on, so a latecomer gets what is left
//   used     { chat: [slug], you: [slug] }   animals that can't be sent again
//   picks    { chat: slug, you: slug }       null for nobody
//   won      { chat, you }                   rounds so far
//   best     { name, slug }
//   top      [{ name, points }]
//   computer whether a computer has the streamer's seat (/vs-chat?auto)
export const STEPS = Object.freeze(['wait', 'vote', 'turn', 'fight', 'result', 'over']);

// What a viewer is called: one of these and a number, "Goose 41". Each is an animal of ours, so it comes with a picture. No apes, pigs, snakes, rats, dogs or donkeys, and
// nothing big or slow: it is said out loud about a person.
export const CALLED = Object.freeze(('Albatross Alpaca Armadillo Axolotl Badger Barracuda Beaver Bison Bobcat Capybara Caracal Cassowary Chameleon Cheetah Chinchilla Condor Dingo Dragonfly '
    + 'Eagle Emu Falcon Ferret Flamingo Fox Gazelle Gecko Goose Hawk Hedgehog Hornet Hummingbird Ibex Iguana Jaguar Kangaroo Koala Kookaburra Kudu Lemur Leopard Lion Llama Lobster '
    + 'Lynx Macaw Magpie Marlin Meerkat Mongoose Moose Narwhal Nautilus Ocelot Octopus Okapi Oryx Osprey Ostrich Otter Owl Panda Pangolin Panther Peacock Pelican Penguin Platypus Porcupine '
    + 'Puffin Quokka Quoll Raven Sailfish Seal Serval Shark Stingray Stoat Stork Swan Swordfish Tapir Tiger Tortoise Toucan Wallaby Wolf Wolverine Wombat Yak Zebra').split(' '));
const UNSAID = new Set([13, 69, 88, 420, 666]);
const NAME = /^([A-Z][a-z]+) ([1-9]\d{0,2})$/;
export const isName = (value) => typeof value === 'string' && CALLED.includes(NAME.exec(value)?.[1]);

// Two numbers of 26 bits each out of some letters (cyrb53). Not a secret, only hard to land on by accident.
export function mix(letters) {
    let [a, b] = [0xdeadbeef, 0x41c6ce57];
    for (const char of letters) {
        a = Math.imul(a ^ char.charCodeAt(0), 2654435761);
        b = Math.imul(b ^ char.charCodeAt(0), 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return [a >>> 0, b >>> 0];
}
export const idOf = (letters) => mix(letters).map((number) => number.toString(36)).join('');

// The same person is called the same, unless that name is taken in this room.
export function nameFor(letters, taken = new Set()) {
    const [a, b] = mix(letters);
    for (let step = 0; step < 999 * CALLED.length; step += 1) {
        // Two digits first. A crowd that has used them all up goes on to three.
        const number = step < 40 ? ((b + step * 7) % 99) + 1 : ((b + step) % 999) + 1;
        const name = `${CALLED[(a + (step < 40 ? 0 : step)) % CALLED.length]} ${number}`;
        if (!UNSAID.has(number) && !taken.has(name)) return name;
    }
    return `${CALLED[a % CALLED.length]} 1`;
}

/* ---------------------------------------------------------------- what each end accepts */

const slugOf = (value) => (typeof value === 'string' && value.length <= 40 && SLUG.test(value) ? value : null);
const upTo = (value, most) => (Number.isFinite(value) ? Math.min(most, Math.max(0, Math.round(value))) : 0);
const slugs = (value) => (Array.isArray(value) ? value.slice(0, 7).map(slugOf).filter(Boolean) : []);
const side = (value) => (['you', 'chat', 'tie'].includes(value) ? value : null);

// The match as the room keeps it and passes it on, or null when this isn't one.
export function cleanNow(raw) {
    if (!raw || typeof raw !== 'object' || !STEPS.includes(raw.step)) return null;
    const { step, used, picks, won, best, top } = raw;
    return {
        match: upTo(raw.match, 1e6),
        step,
        round: upTo(raw.round, 6),
        slug: slugOf(raw.slug),
        arena: raw.arena === 'water' ? 'water' : 'land',
        seconds: upTo(raw.seconds, 120),
        left: upTo(raw.left, 120000),
        used: { chat: slugs(used?.chat), you: slugs(used?.you) },
        picks: { chat: slugOf(picks?.chat), you: slugOf(picks?.you) },
        count: upTo(raw.count, 1e6),
        people: upTo(raw.people, 1e6),
        won: { chat: upTo(won?.chat, 7), you: upTo(won?.you, 7) },
        winner: side(raw.winner),
        best: isName(best?.name) && slugOf(best.slug) ? { name: best.name, slug: best.slug } : null,
        top: (Array.isArray(top) ? top.slice(0, 5) : []).filter((one) => isName(one?.name)).map(({ name, points }) => ({ name, points: upTo(points, 700) })),
        computer: raw.computer === true
    };
}

// [person, points, place] for everybody who voted in the match.
export const cleanEach = (raw) => (Array.isArray(raw) ? raw : []).slice(0, 32768)
    .filter((one) => Array.isArray(one) && typeof one[0] === 'string' && one[0].length <= 16)
    .map(([person, points, place]) => [person, upTo(points, 700), upTo(place, 32768)]);

// A vote as the streamer's page takes it from the room.
export const cleanVotes = (raw) => (Array.isArray(raw) ? raw : []).filter((one) => Array.isArray(one) && typeof one[0] === 'string' && isName(one[1]) && slugOf(one[2]));
