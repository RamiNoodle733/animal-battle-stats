// What the animals say in Extreme Diff: the crowd's shouts while a fight is on, the comments under a
// finished one, and the one pinned to the final score. Every account is an animal from the roster.
// House style: lower case, short, dry, clean enough for a ten year old, and nothing that will be an old
// meme next year. test/extreme-diff.test.js checks the length, the wording and that every speaker exists.
//
// Words in braces are filled in: {me} your animal, {them} the opponent, {a me} with its article,
// {hp} the winner's health, {lb} the speaker's weight, {foe lb} the other side's.
import { random, shuffled, weight } from './extreme-diff.mjs';

/* ---------------------------------------------------------------- the two fighters */

// Your animal, by how the fight went.
const ME = {
    extreme: [
        'light work', 'never in doubt', 'all part of the plan', 'easy. can someone carry me home',
        '{hp} hp is a lot if you think about it', 'typing this from the hospital', 'tell my mom i won',
        'i saw my whole life flash by. it was mostly naps', 'W. anyway where am i', 'i would like to never do that again',
        'wasnt even trying (i was trying so hard)', 'who won', 'im fine. is the floor supposed to be spinning',
        'my whole body said no and i said one more', 'not bad for {lb}', 'i had it under control. i did not have it under control'
    ],
    high: [
        'ok that one hurt a little', 'gonna feel that tomorrow', 'we are never speaking about the middle part',
        'i had it the whole time. most of the time', 'a win is a win', 'ok who trained him', 'respect. but also i won',
        'i need a snack and a nap', 'that was closer than i told my family it would be'
    ],
    mid: [
        'decent warm up', 'didnt even spill my drink', 'cardio is done for the day', 'he was brave ill give him that',
        'solid 6 out of 10 fight', 'i could go again', 'that was ok i guess', 'he had a good first two seconds'
    ],
    low: [
        'thats it?', 'didnt even mess up my hair', 'i was on my phone for half of that', 'woke up. did that. back to bed',
        'can we skip to the next one', 'do i still get paid for this', 'i forgot we were fighting at one point'
    ],
    no: [
        'wait that was the whole fight?', 'is he ok', 'i was just stretching', 'i thought we were shaking hands',
        'my bad i sneezed', 'oh. that was him?', 'that was the tutorial right', 'i didnt know we started',
        'in my defense he weighs {foe lb}'
    ],
    close: [
        'WE WERE SO CLOSE', 'run it back', 'one more hit. i needed ONE', 'i had him. i literally had him',
        'he is on {hp} hp somebody finish this for me', 'dont talk to me for 3 to 5 business days', 'blaming the referee for this one'
    ],
    loss: [
        'who picked me. i just wanna talk', 'i did my best and my best was bad', 'tell my kids i won',
        'my whole group chat saw that', 'you said this would be fun', 'i peaked in practice', 'so we lied to me about my chances'
    ],
    cooked: [
        'you saw him and thought of ME?', 'im {a me}. what was the plan here', 'you said this was a petting zoo',
        'i was literally just eating', 'be honest. did you even look at him', 'we need to talk about your decision making',
        'never type my name again. promise me', 'i weigh {lb}. he weighs {foe lb}. do the math', 'i thought you liked me'
    ],
    draw: ['same time tomorrow?', 'we are best friends now', 'nobody won so nobody lost', 'ill get up in a minute. or tuesday']
};

// The opponent, about the same fight.
const THEM = {
    extreme: [
        'lag', 'i slipped', 'my controller died', 'run it back. right now', 'i let him win. he has kids', 'best of 3',
        'i wasnt ready', '{hp} HP??? HE WAS ON {hp} HP???', 'one more hit. ONE.', 'i want to see the replay', 'he got lucky and i got sleepy'
    ],
    high: [
        'i skipped breakfast', 'rematch with prep time', 'i was holding back', 'that was 20 percent of my power',
        'i slept weird ok', 'im not mad. (im so mad)', 'moral victory', 'he is good. dont tell him i said that'
    ],
    mid: [
        'ow', 'i have a cold ok', 'i only came for the snacks', 'i peaked in high school', 'my uncle works here hes getting banned',
        'can we go back to the part where i was winning', 'that did not go like it did in my head'
    ],
    low: [
        'do i get a turn or', 'who matched us up i just wanna talk', 'i pressed block', 'this is bullying',
        'so nobody was gonna warn me', 'matchmaking is broken', 'i would like to pick a different fight please'
    ],
    no: [
        'i can see my house from up here', 'update: still going up', 'passing the moon now. its nice', 'hello?? what year is it',
        'uninstalling', 'i had plans today', 'i blinked', 'was that a fight or a truck', 'landed in another country. they seem nice'
    ],
    close: [
        'ok that one scared me', 'im fine. nobody ask me to stand up', 'light work', 'who trained him. seriously',
        'i need a minute. and a doctor', '{hp} hp and a dream'
    ],
    loss: ['next', 'good effort. bad result', 'you can keep trying i have all day', 'he was nice about it though', 'gg. mostly me'],
    cooked: [
        'i didnt order this but ok', 'you guys keep sending snacks', 'was that the opening act', 'send a real one',
        'he said hi first. now i feel bad', 'is there a bigger one', 'i thought this was my lunch break'
    ],
    draw: ['nobody tell anyone about this', 'ill get up when he gets up', 'i demand a rematch after this nap'],
    none: [
        'so is anyone showing up or', 'i got dressed up for this', 'best win of my career', 'still undefeated btw',
        'they saw me and left. i get it', 'hello?'
    ]
};
// Only said when it is true.
const WHEN = {
    dry: { them: { extreme: ['the sun was in my eyes', 'i got sand in everything'] } },
    wet: { them: { extreme: ['there was water in my eyes'], high: ['i swallowed so much water'] }, me: { extreme: ['i forgot i had to breathe'] } },
    // the speaker is a quarter of the other side's weight, or less
    tiny: { me: { extreme: ['he weighs {foe lb}. i weigh {lb}. put some respect on my name'], high: ['size is a mindset'] } }
};

// Somebody's mother is always watching.
const MOM = {
    close: ['THATS MY BABY', 'skipped breakfast and still did that', 'come home right now', 'im framing this'],
    win: ['thats my baby', 'he gets it from my side', 'proud of you. call me'],
    stomp: ['be nice honey he was small', 'we raised you better than that. good job though'],
    loss: ['who sent my baby in there. WHO', 'you told me you were at practice', 'im on my way', 'put him on the phone. now']
};

/* ---------------------------------------------------------------- the regulars */

// close: a photo finish either way. stomp: over in one hit. none: nobody was picked. any: whenever.
export const REGULARS = {
    goose: { any: ['let me in', 'i could take both of them'], stomp: ['boring. let me in'], none: ['IM RIGHT HERE'] },
    capybara: { any: ['they both seem nice tbh', 'we could all just sit in a pond'], close: ['can everyone take a deep breath'] },
    vulture: { any: ['not to be weird but is anyone gonna eat that', 'no rush. im just circling'], stomp: ['lunch is served'], none: ['i came all this way'] },
    sloth: { any: ['wait it started??', 'been typing this since monday', 'go w'], stomp: ['is it starting soon'] },
    hyena: { any: ['not laughing at you thats just my face'], stomp: ['HAHAHAHAHA', 'sorry thats just how i laugh'] },
    octopus: { any: ['clapping with all 8'], close: ['i have 3 hearts and they all stopped'] },
    'emperor-penguin': { close: ['walked 60 miles to see this. worth it'], stomp: ['i walked 60 miles for THAT'], none: ['i walked 60 miles for THAT'] },
    koala: { any: ['woke up for this. going back to sleep'], stomp: ['slept through it who won'] },
    giraffe: { any: ['best seat in the house. any house'] },
    'mantis-shrimp': { close: ['got too hyped and punched my screen'] },
    chameleon: { any: ['im in the front row btw. nobody said hi'] },
    skunk: { any: ['whole row to myself. weird'] },
    'electric-eel': { any: ['every time i clap the lights go out'] },
    porcupine: { any: ['anyone wanna sit together. anyone'] },
    raccoon: { any: ['the trash cans here are 10 out of 10'], stomp: ['its over? i just found a sandwich'] },
    crow: { any: ['i never forget a face. good fight btw'] },
    'african-elephant': { close: ['gonna remember this for 60 years'] },
    'vampire-bat': { any: ['couldnt see a thing. sounded great'] },
    'blue-whale': { any: ['heard that hit from 500 miles away'] },
    'honey-badger': { any: ['walk it off'], close: ['finally. a real fight'], none: ['ill do it'] },
    platypus: { any: ['and people say IM weird'] },
    'house-cat': { any: ['i could have stopped it. i chose not to', 'knocked a glass over watching this. on purpose'] },
    // repeats whatever was said just above it
    macaw: { any: ['{echo}'] },
    anglerfish: { any: ['turned my light on to see better. everyone left'] },
    moose: { any: ['walked in by accident. im invested now'] },
    meerkat: { close: ['we all stood up at the same time'] },
    opossum: { any: ['got scared and fainted. who won'] },
    // says the same thing every time, because it always is
    goldfish: { any: ['first time watching this. is it always this good'] },
    quokka: { any: ['good job to both of them'] },
    axolotl: { any: ['if you lose a leg just grow another one'] },
    pufferfish: { close: ['got nervous and inflated. send help'] },
    flamingo: { any: ['been on one leg this whole fight'] },
    hummingbird: { close: ['my heart rate is 1200. thats normal but still'] },
    'red-panda': { any: ['i put my arms up to look scary and everyone said aww'] },
    'sea-otter': { close: ['holding hands with my guy rn. we are so nervous'] },
    pangolin: { close: ['rolled into a ball at the first hit. still in it'] },
    hippopotamus: { any: ['im mostly vegetarian and id still fight both of them'] },
    peacock: { any: ['is anyone looking at me'] },
    narwhal: { any: ['yes its real. great fight'] },
    'betta-fish': { any: ['let me at him (i live in a bowl)'] },
    'syrian-hamster': { any: ['ran all night to get here. still on the wheel'] },
    'mountain-goat': { any: ['i ate my ticket'] },
    shoebill: { any: ['ive been staring at you this whole time'] },
    'galapagos-tortoise': { any: ['good fight. the one in 1911 was better'], close: ['best one since 1911'] },
    kangaroo: { any: ['somebody teach them to box'] },
    ostrich: { close: ['is it over can i look'], none: ['i wouldnt look either'] },
    'snowy-owl': { any: ['who'], none: ['who'] },
    cheetah: { stomp: ['got here at 70 mph and still missed it'] },
    'monarch-butterfly': { stomp: ['flew 3000 miles. missed it by 2 seconds'] },
    'german-shepherd': { any: ['i dont know whats happening but im so happy', 'whos the good boy here. is it still me'] },
    beaver: { any: ['watch the walls. i just built those'] },
    mosquito: { any: ['what blood type is everyone. just curious'] },
    'red-eyed-tree-frog': { any: ['i have not blinked once'] },
    'howler-monkey': { close: ['IM NOT YELLING THIS IS MY NORMAL VOICE'] },
    llama: { any: ['i spat out my drink. then i just spat'] },
    zebra: { any: ['as the referee i saw nothing wrong'] },
    stonefish: { any: ['someone is sitting on me'] },
    rattlesnake: { close: ['ignore the rattling im just nervous'] },
    'giant-panda': { any: ['fell off my chair. unrelated'] },
    'secretary-bird': { any: ['taking notes'] },
    'guinea-pig': { close: ['WHEEEEEEEEK'] }
};

/* ---------------------------------------------------------------- while it is on */

const SHOUTS = {
    start: ['here we go', 'turn it up', 'nobody blink', 'oh this is gonna be good', 'im so nervous', 'front row lets go', 'shhh its starting'],
    hit: ['OHHH', 'GET UP', 'that had to hurt', 'NOT THE NOSE', 'ow', 'hit him back', 'why did i look away', 'im screaming', 'NO WAY', 'my popcorn', 'do something', 'WAIT', '😭😭😭', 'this is so stressful'],
    hush: ['i cant look', 'one hit. ONE', 'everybody be quiet', 'my heart', 'im gonna be sick', 'nobody breathe'],
    end: ['OH WOW', 'LETS GOOO', 'I KNEW IT', 'what did i just watch', '💀💀💀', 'NOOOO', 'I WAS HERE'],
    stomp: ['oh', 'well', 'goodbye', 'he just got here', 'somebody check on him', 'and hes gone', 'that was quick', 'was that it'],
    none: ['hello?', 'is this thing on', 'they left', 'awkward']
};

/* ---------------------------------------------------------------- the opponent, while you think */

const TAUNTS = {
    start: ['send whoever', 'who wants it', 'im not even warmed up', 'pick somebody. ill wait', 'bring a friend', 'be so serious rn', 'i have lunch plans after this', 'never lost (dont look it up)', 'make it interesting', 'i can do this all day', 'you sure about this', 'i woke up like this'],
    small: ['im small but im angry', 'dont let the size fool you', 'i bite ankles'],
    huge: ['is that everybody', 'i take up 3 parking spots', 'bring 2 if you want'],
    wet: ['waters nice. come in', 'hope you can swim', 'no lifeguard on duty'],
    final: ['last one. send your best', 'so you made it this far', 'everybody else was the warm up'],
    late: ['hello??', 'did you fall asleep', 'i can hear you thinking', 'im aging', 'tick tock', 'so im just standing here']
};

// People will type these. None of them are in the roster, so the search comes up empty.
const NOT_ANIMALS = [
    [/goku|vegeta|naruto|luffy|saitama|sukuna/, 'hed no diff this. animals only'],
    [/gojo/, 'nah. animals only'],
    [/batman/, 'only with prep time'],
    [/superman|spider-? ?man|iron ?man|hulk|thanos|wolverine x/, 'wrong universe'],
    [/godzilla/, 'banned for life. he knows why'],
    [/kong/, 'try a gorilla. same guy, less budget'],
    [/shrek/, 'let him rest in his swamp'],
    [/pikachu|pok[eé]mon|charizard/, 'closest thing we have is the electric eel'],
    [/unicorn|mermaid|big ?foot|yeti|kraken|pegasus|phoenix/, 'not real. (dont tell him i said that)'],
    [/rex\b|dinosaur|raptor|triceratops|stegosaurus|mammoth|dodo/, 'extinct. already took the L'],
    [/your mom|yo mama|my mom/, 'she said no'],
    [/^(a )?(human|person|man|guy|dude|baby|kid|teacher|me)\b/, 'be so serious'],
    [/\b(tank|truck|nuke|bomb|sword|laser)\b/, 'animals only. put that away']
];

/* ---------------------------------------------------------------- the last word */

const PINNED = {
    menace: ['honey-badger', 'ok fine. you can sit with us'],
    scaler: ['crow', 'this one did the homework'],
    cooking: ['goose', 'not bad. id still fight you'],
    mid: ['house-cat', 'it was fine'],
    prep: ['sloth', 'take your time. i always do'],
    bully: ['meerkat', 'pick on somebody your own size'],
    cooked: ['vulture', '{n} free meals. thank you for everything'],
    gone: ['ostrich', 'i didnt look either']
};

/* ---------------------------------------------------------------- another language */

// What they say in German is written in German (data/tongues/daily/de.json), by the same moments: "me.extreme", "crowd.hit",
// "taunt.late". Those lines fit any animal, so the regulars only lend their faces there, and nobody's mother calls.
let theirs = null;
export const speakAs = (jokes = null) => { theirs = jokes; };
const oneOf = (lines, roll = Math.random) => lines[Math.floor(roll() * lines.length)];

/* ---------------------------------------------------------------- choosing */

const article = (name) => `${/^(?!eu)[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
const fill = (text, speaker, other, hp) => text
    .replaceAll('{a me}', article(speaker.n.toLowerCase()))
    .replaceAll('{foe lb}', weight(other.w).toLowerCase())
    .replaceAll('{lb}', weight(speaker.w).toLowerCase())
    .replaceAll('{hp}', String(hp));

export const moodOf = ({ end, hp }) => (end === 'none' ? 'none' : end === 'draw' || hp <= 15 ? 'close' : hp > 70 ? 'stomp' : 'good');
const keyFor = (result) => (result.end !== 'loss' ? result.grade : result.hp <= 15 ? 'close' : result.hp <= 70 ? 'loss' : 'cooked');

function linesFor(side, result, speaker, other, wet) {
    const key = keyFor(result);
    if (theirs) return theirs[`${side}.${key}`] || [];
    const lines = [...((side === 'me' ? ME : THEM)[key] || [])];
    const extra = [wet ? WHEN.wet : WHEN.dry, speaker.w * 4 <= other.w ? WHEN.tiny : null];
    for (const set of extra) lines.push(...(set?.[side]?.[key] || []));
    return lines;
}

// Two comments for a finished fight: one from a fighter, then one from somebody watching. `said` keeps a
// game from repeating a line or a regular. The same fight on the same day always reads the same.
export function comments({ words, result, mine, them, wet = false, said = new Set() }) {
    const roll = random(words);
    const mood = moodOf(result);
    const fresh = (list, name) => shuffled(list, `${words}:${name}`).find((line) => !said.has(line)) ?? null;
    const out = [];
    const speak = (side) => {
        const [speaker, other] = side === 'me' ? [mine, them] : [them, mine || them];
        const line = fresh(linesFor(side, result, speaker, other, wet), side);
        if (!line) return;
        said.add(line);
        const winner = result.end === 'win' ? 'me' : 'them';
        const hp = result.end === 'draw' ? 0 : side === winner ? result.hp : 0;
        out.push({ slug: speaker.s, name: speaker.n, text: fill(line, speaker, other, result.hp), hp });
    };
    const first = result.end === 'none' ? 'them' : roll() < 0.55 ? 'me' : 'them';
    speak(first);
    const then = roll();
    if (mine && then < 0.14) speak(first === 'me' ? 'them' : 'me');
    else if (mine && then < 0.26 && !theirs) {
        const line = fresh(MOM[result.end === 'win' ? (mood === 'good' ? 'win' : mood) : 'loss'], 'mom');
        if (line) { said.add(line); out.push({ slug: mine.s, name: `${mine.n}’s mom`, text: line, hp: null }); }
    }
    if (out.length < 2) {
        for (const slug of shuffled(Object.keys(REGULARS), `${words}:regulars`)) {
            if (slug === mine?.s || slug === them.s || said.has(slug)) continue;
            // A line made for this kind of fight beats one that fits any.
            const echo = REGULARS[slug].any?.[0] === '{echo}';
            const line = theirs && !echo ? fresh(theirs['crowd.any'], slug) : fresh(REGULARS[slug][mood] || REGULARS[slug].any || [], slug);
            if (!line || (mood === 'none' && !REGULARS[slug].none)) continue;
            said.add(slug);
            if (theirs && !echo) said.add(line);
            out.push({ slug, name: null, text: line === '{echo}' ? out[0].text : line, hp: null });
            break;
        }
    }
    return out;
}

// One line from the stands. `beat` is where the fight is: start, hit, hush, end, stomp or none.
export const shout = (beat, roll = Math.random) => oneOf(theirs ? theirs[`crowd.${beat}`] : SHOUTS[beat], roll);

// The opponent's trash talk: one line when it walks in, another when you're nearly out of time.
export function taunt(when, { them, wet = false, final = false }, roll = Math.random) {
    if (theirs) return oneOf(when === 'late' ? theirs['taunt.late'] : final ? theirs['taunt.final'] : [...theirs['taunt.start'], ...(wet ? theirs['taunt.wet'] : [])], roll);
    const lines = when === 'late' ? TAUNTS.late : final ? TAUNTS.final
        : [...TAUNTS.start, ...(wet ? [...TAUNTS.wet, ...TAUNTS.wet] : []), ...(them.w < 3 ? [...TAUNTS.small, ...TAUNTS.small] : them.w > 600 ? TAUNTS.huge : [])];
    return oneOf(lines, roll);
}

// What to say when someone looks for a fighter who isn't an animal.
export function notAnAnimal(query) {
    const joke = NOT_ANIMALS.find(([words]) => words.test(query.toLowerCase()))?.[1] ?? null;
    return joke && theirs ? oneOf(theirs.empty, random(query)) : joke;
}

// The comment pinned under the final score.
export function pinned(key, results) {
    const [slug, english] = PINNED[key];
    const text = theirs ? oneOf(theirs[`pinned.${key}`]) : english;
    const lost = results.filter((result) => result.end === 'loss' || result.end === 'draw').length;
    return { slug, text: text.replace('{n}', String(lost)) };
}

// Everything above, for the test.
export const ALL_LINES = [ME, THEM, MOM, SHOUTS, TAUNTS].flatMap((set) => Object.values(set).flat())
    .concat(Object.values(WHEN).flatMap((sides) => Object.values(sides).flatMap((lines) => Object.values(lines).flat())))
    .concat(Object.values(REGULARS).flatMap((moods) => Object.values(moods).flat()), Object.values(PINNED).map(([, text]) => text), NOT_ANIMALS.map(([, text]) => text));
