// "Animals I could beat in a fight" (/animals-i-could-beat-in-a-fight): 20 animals, you against each of them with no weapons. You sort
// them into five tiers, then the numbers look at every pick. The page, its tests and the server (lib/beat.js) use this file.
//
// A tier is a number: 0 easy, 1 I'd win, 2 50/50, 3 I'd lose, 4 no chance. A list is 20 of them in the order of its animals, "0312…",
// and a link carries its number and those 20 (#1-03120…). People have these in their chats: a list never changes, new ones go to the end.

export const TIERS = Object.freeze([
    { id: 's', letter: 'S', name: 'Easy', from: 90 },
    { id: 'a', letter: 'A', name: 'I’d win', from: 60 },
    { id: 'b', letter: 'B', name: '50/50', from: 40 },
    { id: 'c', letter: 'C', name: 'I’d lose', from: 10 },
    { id: 'f', letter: 'F', name: 'No chance', from: 0 }
]);
export const SIZE = 20;
export const PAY = Object.freeze({ coins: 200, xp: 80 }); // the first list of a day, the same for everybody
export const newSave = () => ({ last: null, done: [] });

// What each animal says when it walks in. Everybody is in one list only.
const SAYS = [
    {
        goose: 'you know how this goes', 'german-shepherd': 'i do this for work', raccoon: 'i have hands', kangaroo: 'both feet. same time',
        'house-cat': 'i know where you sleep', 'king-cobra': 'i can look you in the eye', emu: 'look up the emu war', chimpanzee: 'don’t let the smile fool you',
        'bald-eagle': 'i’m on your money', 'american-pit-bull-terrier': 'i’m nice actually', capybara: 'can we just sit', ostrich: 'everybody forgets the legs',
        'honey-badger': 'i’ve had worse days', 'gray-wolf': 'alone? fine', coyote: 'i’ve seen your trash', cheetah: 'running won’t help btw',
        gorilla: 'take your time', 'african-lion': 'cute', 'grizzly-bear': 'is that all of you', 'african-elephant': 'where did you go'
    },
    {
        swan: 'i look nicer from far away', rottweiler: 'whose yard is this', beaver: 'i cut down trees with my teeth', donkey: 'go ahead. stand behind me',
        'red-fox': 'i heard you a while ago', baboon: 'you don’t want to see me yawn', alpaca: 'i will spit', cassowary: 'there’s a sign about me for a reason',
        opossum: 'if it goes bad i’m lying down', hippopotamus: 'people think i’m friendly', wolverine: 'this is me calm', koala: 'i was asleep',
        'giant-panda': 'everyone forgets i’m a bear', 'boa-constrictor': 'i just want a hug', lynx: 'you won’t hear me', 'saltwater-crocodile': 'the water’s nice',
        'emperor-penguin': 'i’ve stood in worse', moose: 'keep walking. good', orangutan: 'i don’t even have to get up', 'siberian-tiger': 'i was behind you the whole time'
    },
    {
        'wild-turkey': 'ask your mailman about me', 'belgian-malinois': 'i have a job. do you', skunk: 'you can win. you won’t enjoy it', llama: 'i guard sheep for a living',
        porcupine: 'please hit me first', camel: 'i can wait two weeks', peacock: 'not the feathers', 'green-anaconda': 'this’ll be slow',
        'snapping-turtle': 'put your finger here', wombat: 'i’m basically a rock', leopard: 'i’d carry you up a tree', 'barn-owl': 'you’d never hear it',
        giraffe: 'i kick lions', mandrill: 'it’s not face paint', bobcat: 'call me kitty again', zebra: 'i’m not a horse. horses are nice',
        'golden-eagle': 'i saw you from a mile away', anteater: 'i don’t need teeth', 'giant-otter': 'nobody warned you about me', 'polar-bear': 'you look warm'
    },
    {
        'maine-coon': 'i’m just a cat. relax', 'tibetan-mastiff': 'guarding is the whole job', 'tasmanian-devil': 'i scream first', 'black-bear': 'you climb? so do i',
        hedgehog: 'i’m just gonna be a ball', 'monitor-lizard': 'i hiss. then i don’t', gazelle: 'you’d have to catch me', 'galapagos-tortoise': 'i have all century',
        vulture: 'i can wait', hyena: 'it’s not a laugh', badger: 'you’re standing on my house', reindeer: 'the antlers aren’t decoration',
        'reticulated-python': 'i’m longer than your car', impala: 'i can jump over you', 'red-panda': 'i’ll put my arms up. that’s it', cougar: 'you walked past me twice',
        dingo: 'i’m not a dog. don’t whistle', 'sun-bear': 'small bear. still a bear', 'african-wild-dog': 'i usually bring friends', bison: 'you’re the one with the phone out, right'
    },
    {
        flamingo: 'one leg is all i need', kangal: 'wolves avoid me', rattlesnake: 'this is the nice part', 'wild-horse': 'nobody rides me',
        pelican: 'i’ll try to eat anything', 'clouded-leopard': 'i climb down head first', otter: 'i’m cute for ten seconds', 'komodo-dragon': 'one bite. then i follow you',
        gibbon: 'you can’t reach me', tapir: 'you don’t know what i am, do you', 'harpy-eagle': 'look at my feet', rhinoceros: 'i don’t see well. i don’t need to',
        aardvark: 'i’m early in the dictionary', armadillo: 'i come with armor', 'bighorn-sheep': 'headbutting is how i say hi', serval: 'i catch birds in the air',
        elk: 'you’ve heard me scream, right', bonobo: 'can we not', 'striped-hyena': 'i’m not the one that laughs', jaguar: 'i bite through turtle shells'
    }
];
export const LISTS = Object.freeze(SAYS.map((says) => Object.freeze(Object.keys(says))));
export const says = (slug) => SAYS.find((some) => some[slug])?.[slug] || '';

// How it takes it: `over` is how many tiers too high somebody thinks of themselves (minus: too low).
const TAKES = {
    far: ['bro', 'ok. outside', 'who told you that', 'say it to my face', 'you wrote that with confidence', 'i’m showing this to my friends'],
    over: ['generous', 'on a good day maybe', 'bold', 'we’ll see', 'i like the confidence'],
    right: ['fair', 'respect', 'no notes', 'finally somebody honest', 'yeah that’s about right'],
    under: ['you could’ve had me', 'give yourself some credit', 'wait really', 'i’m not that good', 'i’ll take it'],
    humble: ['of ME?', 'stand up straight', 'i’m telling everyone', 'i’ve never felt so tall', 'have you seen you']
};
export const takesOn = (over) => TAKES[over >= 3 ? 'far' : over > 0 ? 'over' : over === 0 ? 'right' : over > -3 ? 'under' : 'humble'];

// The tier the numbers would pick, from how many of 100 fights a person wins.
export const tierOf = (wins) => TIERS.findIndex(({ from }) => wins >= from);

// What Americans said when YouGov asked 1,224 of them which of 15 animals they could beat with no weapon (April 2021), in percent.
// `as` is the word YouGov used where ours is one of a kind.
export const POLL = Object.freeze({
    link: 'https://yougov.com/en-us/articles/35852-lions-and-tigers-and-bears-what-animal-would-win-f',
    said: Object.freeze([
        ['fancy-rat', 72, 'a rat'], ['house-cat', 69, 'a house cat'], ['goose', 61, 'a goose'], ['american-pit-bull-terrier', 49, 'a medium-sized dog'], ['bald-eagle', 30, 'an eagle'],
        ['german-shepherd', 23, 'a large dog'], ['chimpanzee', 17, 'a chimpanzee'], ['king-cobra', 15, 'a king cobra'], ['kangaroo', 14, 'a kangaroo'], ['gray-wolf', 12, 'a wolf'],
        ['saltwater-crocodile', 9, 'a crocodile'], ['gorilla', 8, 'a gorilla'], ['african-elephant', 8, 'an elephant'], ['african-lion', 8, 'a lion'], ['grizzly-bear', 6, 'a grizzly bear']
    ].map(([slug, percent, as]) => Object.freeze({ slug, percent, as })))
});

/* ---------------------------------------------------------------- a finished list */

export const isDone = (picks) => typeof picks === 'string' && /^[0-4]{20}$/.test(picks);
export const linkOf = (id, picks) => `#${id}-${picks}`;
export function readLink(hash) {
    const found = /^#(\d{1,3})(?:-([0-4]{20}))?$/.exec(hash || '');
    return found && LISTS[found[1] - 1] ? { id: Number(found[1]), picks: found[2] || null } : null;
}

// picks: "0312…". wins: how many of 100 fights a person wins, for each of the 20.
//   said, real   how many of them somebody said they'd beat, and how many they'd win more than half their fights against
//   over         for each of them, how many tiers too high somebody thinks of themselves (minus: too low)
//   off          1 too brave, -1 too shy, 0 fair enough: "I'd win" is fair for one you beat 97 times out of 100
//   delusion     0: never too brave. 100: everything is easy
//   humble       0: never too shy. 100: no chance against anybody
export function judge(picks, wins) {
    const mine = [...picks].map(Number), theirs = wins.map(tierOf), last = TIERS.length - 1;
    const sum = (list) => list.reduce((all, one) => all + one, 0);
    const over = mine.map((tier, index) => theirs[index] - tier);
    const off = mine.map((tier, index) => {
        if (Math.abs(over[index]) > 1 || tier === 2) return Math.sign(over[index]);
        return tier < 2 && wins[index] < 50 ? 1 : tier > 2 && wins[index] > 50 ? -1 : 0;
    });
    return {
        over, off,
        said: mine.filter((tier) => tier < 2).length,
        real: wins.filter((many) => many > 50).length,
        delusion: Math.round(100 * sum(over.map((one) => Math.max(0, one))) / sum(theirs)),
        humble: Math.round(100 * sum(over.map((one) => Math.max(0, -one))) / sum(theirs.map((tier) => last - tier)))
    };
}
// The number everybody remembers, and what to say to it.
export function verdict({ delusion, humble }) {
    if (humble > delusion && humble >= 10) return { big: humble, word: 'too humble', line: humble >= 60 ? 'some of these fit in a backpack' : humble >= 30 ? 'stand up straight. you’re bigger than you think' : 'give yourself some credit' };
    return { big: delusion, word: 'delusional', line: delusion === 0 ? 'painfully honest. no notes' : delusion < 10 ? 'you’d be fine out there' : delusion < 25 ? 'a little brave. it’s cute' : delusion < 45 ? 'please stay in the car' : delusion < 70 ? 'whoever told you this isn’t your friend' : 'do not go outside' };
}
// The picks that were the furthest off, the bravest first. Then the ones who are bigger than they think.
export const worst = ({ over, off }, wins, many = 3) => over.map((by, index) => ({ index, by })).filter(({ index }) => off[index]).sort((a, b) => Math.abs(b.by) - Math.abs(a.by) || (b.by > 0) - (a.by > 0) || wins[a.index] - wins[b.index]).slice(0, many);

// Two lists of the same animals: how often they agree, and where they are the furthest apart.
export function between(mine, theirs) {
    const far = [...mine].map((tier, index) => ({ index, by: Math.abs(tier - theirs[index]) }));
    return { same: far.filter(({ by }) => by === 0).length, apart: far.filter(({ by }) => by).sort((a, b) => b.by - a.by).slice(0, 3).map(({ index }) => index) };
}
