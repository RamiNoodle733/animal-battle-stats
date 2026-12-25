// The rules of the Animal Ladder (/animal-ladder): from the ladybug to the elephant, and every animal somebody names has to beat the
// last one. Who beats whom is our usual fight, one against one, on land. So small steps make a long ladder, and a minute is all there
// is. The browser plays by these rules, and the server climbs a finished ladder again with them before it pays (lib/ladder.js).
import { NEVER_OURS, canFight, fight } from './extreme-diff.mjs';
import { plain, singles } from './animal-names.mjs';

export const START = 'ladybug';
export const SECONDS = 60;
export const WRONG = 3; // seconds an animal costs that doesn't beat the last one
export const HELP = 10; // seconds for a name when somebody is stuck
export const BACK = 3; // seconds for a real animal that we don't have
export const LONGEST = 60; // steps nobody can type in a minute

// No pigs, nobody whose only picture is a drawing, and nobody twice under two names.
const NOT_HERE = new Set([...NEVER_OURS, 'megalodon', 'anaconda', 'python']);
export const inGame = (slug) => !NOT_HERE.has(slug);
export const canClimb = (animal) => inGame(animal.s) && canFight(animal, 'land');

// `models` holds everybody who can climb, slug -> what the battle engine reads.
export const meet = (engine, models, mine, theirs) => fight(engine, models.get(mine), models.get(theirs), 'land');
export const beats = (engine, models, mine, theirs) => meet(engine, models, mine, theirs).end === 'win';
export const above = (engine, models, slug, used = []) => [...models.keys()].filter((other) => other !== slug && !used.includes(other) && beats(engine, models, other, slug));
// Everybody who would have fitted in between two of them.
export const between = (engine, models, from, to, used = []) => above(engine, models, from, used).filter((slug) => slug !== to && beats(engine, models, to, slug));

// How high a ladder goes, or null when it breaks somewhere. chain: the animals after the first one.
export function heightOf(engine, models, chain, start = START) {
    if (!models.has(start) || chain.length > LONGEST) return null;
    const used = new Set([start]);
    let last = start;
    for (const slug of chain) {
        if (used.has(slug) || !models.has(slug) || !beats(engine, models, slug, last)) return null;
        used.add(slug);
        last = slug;
    }
    return chain.length;
}

// What a step is called: the fewer animals it goes past, the better. In between it has no name.
export const stepName = (skipped) => (skipped < 3 ? 'perfect' : skipped < 9 ? 'small' : skipped < 45 ? '' : skipped < 100 ? 'big' : 'huge');

// Three of the animals somebody went past, well known ones first and evenly spread.
export function some(engine, models, slugs, known, count = 3) {
    const familiar = slugs.filter((slug) => known.has(slug));
    const pool = (familiar.length >= count ? familiar : slugs).map((slug) => [slug, above(engine, models, slug).length]).sort((a, b) => b[1] - a[1]).map(([slug]) => slug);
    return [...new Set(Array.from({ length: Math.min(count, pool.length) }, (_, index) => pool[Math.floor(((index + 0.5) / count) * pool.length)]))];
}

// For somebody who is stuck: a well known animal that gets past the last one by little.
export function helper(engine, models, last, used, known) {
    const open = above(engine, models, last, used);
    const pool = open.filter((slug) => known.has(slug));
    return (pool.length ? pool : open).map((slug) => [slug, meet(engine, models, slug, last).hp]).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
}

/* ---------------------------------------------------------------- what people type */

// "dog" is no name on our list, but everybody types it. Which of ours are one, the well known ones first.
const KINDS = {
    dog: ['german-shepherd', 'rottweiler', 'greyhound', 'american-pit-bull-terrier', 'belgian-malinois', 'kangal', 'tibetan-mastiff', 'caucasian-shepherd-dog'],
    bird: ['crow', 'magpie', 'raven', 'canary', 'toucan', 'peacock', 'swan', 'stork', 'flamingo', 'vulture', 'ostrich'],
    snake: ['rattlesnake', 'king-cobra', 'ball-python', 'boa-constrictor', 'green-anaconda', 'black-mamba'],
    lizard: ['gecko', 'chameleon', 'iguana', 'bearded-dragon', 'gila-monster', 'monitor-lizard', 'komodo-dragon'],
    monkey: ['capuchin-monkey', 'howler-monkey', 'spider-monkey', 'japanese-macaque', 'proboscis-monkey', 'baboon', 'mandrill'],
    deer: ['red-deer', 'reindeer', 'elk', 'moose'],
    antelope: ['gazelle', 'impala', 'pronghorn', 'kudu', 'wildebeest', 'oryx'],
    parrot: ['budgerigar', 'cockatiel', 'african-grey-parrot', 'cockatoo', 'macaw', 'kea'],
    beetle: ['stag-beetle', 'hercules-beetle', 'titan-beetle', 'bombardier-beetle'],
    ant: ['army-ant', 'bullet-ant'],
    ape: ['gibbon', 'bonobo', 'chimpanzee', 'orangutan', 'gorilla']
};
export function kindOf(query) {
    const word = singles(plain(query)).find((each) => KINDS[each]);
    return word ? { word, slugs: KINDS[word] } : null;
}

// Real animals that everybody knows and that we don't have. Somebody who types one gets a moment back for it.
const NOT_YET = new Set(['mouse', 'mice', 'chicken', 'hen', 'rooster', 'chick', 'duck', 'duckling', 'cow', 'calf', 'toad', 'snail', 'slug', 'worm', 'earthworm', 'moth', 'caterpillar', 'grasshopper', 'cricket', 'locust', 'cicada',
    'cockroach', 'roach', 'termite', 'firefly', 'tick', 'flea', 'louse', 'fly', 'housefly', 'gnat', 'pigeon', 'dove', 'sparrow', 'robin', 'seagull', 'gull', 'swallow', 'finch', 'blackbird', 'blue jay', 'woodpecker', 'heron',
    'crane', 'quail', 'pheasant', 'partridge', 'cuckoo', 'kingfisher', 'roadrunner', 'weasel', 'hare', 'jackrabbit', 'chipmunk', 'gerbil', 'shrew', 'vole', 'lemming', 'muskrat', 'groundhog', 'marmot', 'gopher', 'prairie dog', 'dormouse', 'newt',
    'pony', 'mule', 'lamb', 'tarsier', 'marmoset', 'tamarin', 'mink', 'marten', 'polecat', 'civet', 'numbat', 'bilby', 'echidna', 'skink', 'millipede', 'scarab', 'weevil', 'mite']);
export const notYet = (query) => [plain(query), ...singles(plain(query))].find((word) => NOT_YET.has(word)) || null;

/* ---------------------------------------------------------------- what it pays */

// The day's best ladder pays for every animal, and for no more than `most` of them, because nobody can prove how long it took. A better
// one on the same day pays what it has more. An animal that somebody climbs with for the first time ever pays a bit on top, so another
// way up is worth more than the same one again.
export const PAY = Object.freeze({ coins: 10, xp: 4, most: 30 });
export const FIRST = Object.freeze({ coins: 10, xp: 5 });
export const WAITING = 12; // ladders of a guest that an account takes over

// Which animals somebody has climbed with, one bit each, in the order of data/ladder-animals.json (it only ever grows at its end).
const bitsOf = (seen) => { try { return BigInt(`0x${seen || 0}`); } catch { return 0n; } };
export function meetFirst(seen, chain, list) {
    let bits = bitsOf(seen);
    const fresh = [];
    for (const slug of chain) {
        const at = list.indexOf(slug), bit = 1n << BigInt(Math.max(0, at));
        if (at < 0 || bits & bit) continue;
        bits |= bit;
        fresh.push(slug);
    }
    return { seen: bits.toString(16), fresh };
}
export const together = (one, other) => (bitsOf(one) | bitsOf(other)).toString(16);
export const seenOf = (seen, list) => { const bits = bitsOf(seen); return list.filter((_, at) => bits & (1n << BigInt(at))); };

// Somebody's ladders. day: the last one that was paid, height: how high its best was, best: the highest from the ladybug ever.
export const newSave = () => ({ day: null, height: 0, best: 0, seen: '0' });

// What ladders [{ start, chain }] pay together, and what is saved afterwards. `more` is false when nothing about them is new.
export function payOut(ladders, save, list, day) {
    const paid = save.day === day ? save.height : 0;
    const height = Math.max(0, ...ladders.map(({ chain }) => chain.length));
    const best = Math.max(save.best, ...ladders.filter(({ start }) => start === START).map(({ chain }) => chain.length));
    const { seen, fresh } = meetFirst(save.seen, ladders.flatMap(({ chain }) => chain), list);
    const animals = Math.max(0, Math.min(PAY.most, height) - Math.min(PAY.most, paid));
    return {
        animals, paid, fresh: fresh.length,
        coins: animals * PAY.coins + fresh.length * FIRST.coins,
        xp: animals * PAY.xp + fresh.length * FIRST.xp,
        more: animals > 0 || fresh.length > 0 || best > save.best,
        save: { day, height: Math.max(height, paid), best, seen }
    };
}

/* ---------------------------------------------------------------- a ladder in a link */

// Two letters for every animal: /animal-ladder#ladybug/a1b2c3
export const pack = (chain, list) => chain.map((slug) => list.indexOf(slug).toString(36).padStart(2, '0')).join('');
export const unpack = (text, list) => (/^([0-9a-z]{2})+$/.test(text || '') ? text.match(/../g).map((two) => list[Number.parseInt(two, 36)]) : []);
