'use strict';

// "Animals that start with N" and "Animals with stripes": the lists (data/letters.json, data/rare-lists.json) and their built pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const letters = require('../data/letters.json');
const lists = require('../data/rare-lists.json');
const credits = require('../data/rare/credits.json');
const rules = import('../astro/src/lib/rare.mjs');
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const photosOf = ({ known, uncommon, rare }) => [...known, ...uncommon, ...rare];
const namesOf = (one) => [...photosOf(one), ...Object.values(one.kinds).flat()];

test('every letter has its animals, and each of them starts with it', async () => {
    const { flat } = await rules;
    assert.deepEqual(Object.keys(letters), LETTERS);
    for (const letter of LETTERS) {
        const names = namesOf(letters[letter]);
        assert.ok(new Set(names.map(([name]) => name)).size >= 40, letter);
        for (const [name, looks] of names) { assert.equal(flat(name)[0], letter, name); assert.ok(looks > 0, name); }
    }
});

test('the game judges every name the way the page shows it', async () => {
    const { ASKS, bookOf, filesFor, judge, pointsOf } = await rules;
    const read = (start) => { const file = path.join(root, 'data', 'rare', 'names', `${start}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] }; };
    const books = new Map();
    const book = (files) => { const key = files.join(); if (!books.has(key)) books.set(key, bookOf(...files.map(read))); return books.get(key); };
    for (const letter of LETTERS) for (const [name, looks] of namesOf(letters[letter])) {
        const got = judge(ASKS[letter] ? letter : 'hasx', name, book(filesFor(name)));
        assert.equal(got.is, 'yes', name);
        assert.equal(got.points, pointsOf(looks), name);
    }
});

test('every list by question has its animals, and the box takes each of them', async () => {
    const { ASKS, bookOf, filesFor, judgeBy, pointsOf } = await rules;
    const { LISTS, example } = await import('../astro/src/lib/rare-lists.mjs');
    assert.deepEqual(Object.keys(lists), LISTS.map(({ id }) => id));
    const read = (start) => { const file = path.join(root, 'data', 'rare', 'names', `${start}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] }; };
    const books = new Map();
    const book = (files) => { const key = files.join(); if (!books.has(key)) books.set(key, bookOf(...files.map(read))); return books.get(key); };
    const say = (rule, words) => judgeBy(rule, words, book(filesFor(words)));
    const ruleOf = ({ id, ask }) => (ask ? ASKS[ask][2] : { only: new Set(Object.values(JSON.parse(fs.readFileSync(path.join(root, 'data', 'rare', 'traits', `${id}.json`), 'utf8'))).flat()) });
    for (const list of LISTS) {
        const rule = ruleOf(list);
        const names = namesOf(lists[list.id]);
        assert.ok(new Set(names.map(([name]) => name).filter((name) => example(list.id, name))).size >= 30, list.id);
        assert.ok(photosOf(lists[list.id]).some(([name]) => name === list.cover && example(list.id, name)) || !list.cover, `${list.id}: ${list.cover}`);
        for (const [name, looks] of names) { const got = say(rule, name); assert.equal(got.is, 'yes', `${list.id}: ${name}`); assert.equal(got.points, pointsOf(looks), `${list.id}: ${name}`); }
    }
    for (const [id, name] of Object.entries({ crab: 'Horseshoe crab', bee: 'Sea wasp', squid: 'Nautilus', lizard: 'Boa orophias', deer: 'Musk deer', colour: 'Orangutan' })) {
        assert.equal(example(id, name), false, name);
    }
    // what people type first is right, and what isn't on a list is never called wrong for good
    const of = (id) => ruleOf(LISTS.find((list) => list.id === id));
    for (const [id, words] of Object.entries({
        horns: 'cow,goat,rhino,deer,moose,impala', stripes: 'zebra,tiger,skunk,okapi,bee', spots: 'cheetah,leopard,ladybug,giraffe', shell: 'turtle,snail,crab,oyster,lobster', flippers: 'seal,dolphin,penguin,manatee',
        webbed: 'duck,frog,otter,platypus,goose', nolegs: 'snake,worm,goldfish,shark,slug', legs8: 'spider,scorpion,tick', tusks: 'elephant,walrus,narwhal,hippo', hooves: 'horse,cow,sheep,giraffe', tail: 'opossum,seahorse,chameleon',
        hibernate: 'hedgehog,groundhog,bat,bear', fisheaters: 'pelican,otter,osprey,seal', bugeaters: 'anteater,frog,bat,mole', sting: 'bee,wasp,scorpion,jellyfish,stingray', blood: 'mosquito,leech,tick,flea,vampire bat', glow: 'firefly,anglerfish',
        noflight: 'ostrich,emu,kiwi,penguin,dodo', extinct: 'dodo,mammoth,trex,megalodon', ocean: 'shark,whale,octopus,crab,tuna,cod', desert: 'camel,meerkat,scorpion', arctic: 'polar bear,walrus,snowy owl,narwhal',
        australia: 'kangaroo,koala,emu,platypus,echidna', africa: 'lion,elephant,giraffe,zebra,gorilla', southamerica: 'llama,sloth,capybara,jaguar,anaconda', northamerica: 'raccoon,bison,coyote,moose,bald eagle', asia: 'tiger,panda,orangutan,king cobra', europe: 'hedgehog,wolf,red fox,badger',
        marsupial: 'kangaroo,koala,wombat,opossum,wallaby', rodent: 'mouse,rat,squirrel,hamster,beaver', crab: 'crab,lobster,shrimp,krill,crayfish',
        catbreed: 'siamese,persian,ragdoll,bengal cat,sphynx', horse: 'thoroughbred,arabian horse,appaloosa,clydesdale,shire horse', bear: 'bear,polar bear,grizzly bear,brown bear,black bear',
        bat: 'bat,vampire bat,flying fox,fruit bat,little brown bat', deer: 'deer,moose,elk,reindeer,caribou', parrot: 'parrot,macaw,cockatoo,budgie,budgerigar',
        duck: 'duck,goose,swan,mallard,canada goose', turtle: 'turtle,tortoise,sea turtle,snapping turtle,green sea turtle', lizard: 'lizard,gecko,iguana,chameleon,komodo dragon',
        butterfly: 'butterfly,moth,monarch butterfly,luna moth,atlas moth', bee: 'bee,ant,wasp,honey bee,bumblebee', squid: 'octopus,squid,giant squid,giant pacific octopus,blue ringed octopus',
        seal: 'seal,sea lion,harbor seal,leopard seal,elephant seal', colour: 'blue whale,red panda,brown bear,black bear,white tiger', endangered: 'tiger,orangutan,gorilla,red panda,vaquita',
        wildcat: 'lion,tiger,lynx,bobcat,serval', arms8: 'octopus,squid,cuttlefish,vampire squid,dumbo octopus', spiny: 'hedgehog,porcupine,echidna,sea urchin,lionfish',
        green: 'green iguana,green anole,green tree python,emerald tree boa,green mamba', bigger: 'elephant,whale,hippo,giraffe,horse', camouflage: 'chameleon,stick insect,octopus,arctic fox,stonefish',
        venomsnake: 'rattlesnake,viper,cobra,black mamba,copperhead', venomous: 'rattlesnake,bee,scorpion,platypus,spider', nocturnal: 'bat,owl,raccoon,kiwi,hedgehog',
        faster: 'cheetah,horse,ostrich,pronghorn,greyhound', meateaters: 'cat,wolf,seal,orca,polar bear', wetland: 'alligator,beaver,heron,capybara,cottonmouth',
        farm: 'cow,sheep,chicken,duck,goose', aquatic: 'whale,dolphin,seal,otter,platypus', primate: 'monkey,ape,gorilla,chimpanzee,bonobo',
        monkey: 'monkey,baboon,macaque,capuchin monkey,howler monkey'
    })) for (const word of words.split(',')) assert.equal(say(of(id), word).is, 'yes', `${id}: ${word}`);
    for (const [id, words] of Object.entries({
        stripes: 'polar bear', australia: 'lion', legs8: 'octopus', noflight: 'eagle',
        arms8: 'nautilus,starfish,ammonite', spiny: 'polar bear,otter', green: 'green sea turtle,greenland shark,green winged teal', bigger: 'fox,cheetah,mouse',
        camouflage: 'panda,flamingo', venomous: 'poison dart frog,pufferfish,python', nocturnal: 'snowy owl,burrowing owl,monarch butterfly', faster: 'sloth,elephant,tortoise',
        meateaters: 'fox,badger,aardwolf', wetland: 'camel,polar bear', farm: 'wolf,lion', aquatic: 'shark,tuna',
        endangered: 'giant panda,polar bear,dodo', primate: 'koala,raccoon', monkey: 'gorilla,lemur,chimpanzee', wildcat: 'cat,liger,feral cat',
        venomsnake: 'python,boa constrictor,corn snake', marsupial: 'platypus,mouse', rodent: 'koala,hedgehog', crab: 'octopus,starfish',
        catbreed: 'tiger,lion', horse: 'zebra,donkey', bear: 'koala,red panda', bat: 'owl,flying squirrel',
        deer: 'antelope,horse', parrot: 'owl,eagle', duck: 'penguin,chicken', turtle: 'crocodile,lizard',
        lizard: 'frog,turtle', butterfly: 'ant,dragonfly', bee: 'fly,mosquito', squid: 'jellyfish,starfish',
        seal: 'otter,dolphin', colour: 'lion,tiger'
    })) for (const word of words.split(',')) assert.equal(say(of(id), word).is, 'no', `${id}: ${word}`);
});

test('one animal is said in the singular, and it fits into the box', async () => {
    const { LISTS, boxOf, wantedOf } = await import('../astro/src/lib/rare-lists.mjs');
    for (const list of LISTS) {
        assert.match(wantedOf(list), /^(an?|deer) /, list.id);
        assert.doesNotMatch(wantedOf(list), /^an? (animal|bird) that (?!can)\w+[^s] /, `${wantedOf(list)}: one animal eats, two eat`);
        assert.ok(boxOf(list).length <= 27, boxOf(list));
    }
    assert.equal(LISTS.find(({ id }) => id === 'bee').path, '/rare-ants-bees-and-wasps');
});

test('every photo is there, with whoever took it, and once per list', () => {
    const pages = { ...letters, ...lists };
    for (const letter of Object.keys(pages)) {
        const photos = photosOf(pages[letter]).map(([, , photo]) => photo);
        assert.equal(new Set(photos).size, photos.length, letter);
        for (const photo of photos) { assert.ok(fs.existsSync(path.join(root, 'images', 'rare', `${photo}.webp`)), photo); assert.equal(credits[photo]?.length, 3, photo); }
    }
});

test('no pigs, no people before people, nothing rude', async () => {
    const { PIG } = await import('../scripts/families.mjs');
    for (const one of [...Object.values(letters), ...Object.values(lists)]) for (const [name] of namesOf(one)) {
        assert.doesNotMatch(name, PIG);
        assert.doesNotMatch(name, /pithecus|anthropus|neanderthal|\b(tits?|cock|booby|ass)\b/i, name);
    }
});

const babies = require('../data/baby-names.json');
const babyRules = import('../astro/src/lib/baby-names.mjs');

test('each baby word has an animal, and each photo belongs to it and is credited', async () => {
    const { babyCards, babyList } = await babyRules;
    const { PIG } = await import('../scripts/families.mjs');
    const { bookOf, filesFor, keyOf } = await rules;
    const { animals } = babyList(babies);
    const { three, rest } = babyCards(babies);
    assert.deepEqual(three.map(({ kind }) => kind), ['known', 'uncommon', 'rare']);
    assert.ok(three.every(({ photo }) => photo));
    const cards = [...three, ...rest];
    assert.ok(babies.words.length > 80);
    assert.equal(new Set(cards.map(({ word }) => word)).size, babies.words.length);
    const used = cards.map(({ photo }) => photo).filter(Boolean);
    assert.equal(new Set(used).size, used.length);
    for (const { word, animals: names, name, photo } of cards) {
        assert.ok(names.length && names.includes(name), word);
        if (photo) assert.equal(photo, babies.photos[name]);
        for (const text of [word, ...names]) {
            assert.doesNotMatch(text, PIG);
            assert.doesNotMatch(text, /\b(piglet|human|person|man|woman|homo sapiens)\b/i);
        }
    }
    const files = new Map();
    for (const [name] of animals) {
        const rows = filesFor(name).flatMap((start) => {
            if (!files.has(start)) files.set(start, bookOf(require(`../data/rare/names/${start}.json`)));
            return files.get(start).get(keyOf(name)) || [];
        });
        const ids = rows.map(({ animal }) => animal[2]).filter(Boolean);
        const photo = babies.photos[name];
        if (!photo) { assert.equal(ids.length, 0, name); continue; }
        assert.ok(ids.includes(photo), name);
        assert.ok(fs.existsSync(path.join(root, 'images', 'rare', `${photo}.webp`)), name);
        assert.ok(credits[photo]?.length === 3 && credits[photo].every(Boolean), name);
    }
});

test('the baby box answers in both directions with all the words and the right articles', async () => {
    const { babyList, babyAnswer } = await babyRules;
    const { animals, lookup } = babyList(babies);
    function say(input) {
        const answer = babyAnswer(input, new Map(), lookup);
        assert.equal(answer.is, 'yes', input);
        for (const [, article, next] of answer.text.matchAll(/(?:^|\s|\()(an?) (\p{L}+)/giu)) {
            assert.equal(article.toLowerCase(), /^[aeiou]/i.test(next) ? 'an' : 'a', answer.text);
        }
        return answer.text;
    }
    for (const { word, animals: [first] } of babies.words) {
        const text = say(word);
        assert.ok(text.includes(first), text);
        assert.ok(text.includes(` ${word} is `), text);
    }
    for (const [name, entries] of animals) {
        const text = say(name);
        for (const { word } of entries) assert.match(text, new RegExp(`\\b${word}\\b`), name);
    }
    assert.equal(say('hare'), 'A baby hare is a leveret.');
    assert.equal(say('leveret'), 'A leveret is a baby hare.');
    assert.match(say('horse'), /^A baby horse is a foal\. A young male is a colt, a young female a filly\./);
    assert.equal(say('an emu'), 'A baby emu is a chick.');
    assert.equal(say('otter'), 'A baby otter is a pup or a whelp.');
});

test('the baby box uses the game’s display names and the most specific group', async () => {
    const { asked, babyList, babyAnswer } = await babyRules;
    const { bookOf, filesFor } = await rules;
    const { lookup } = babyList(babies);
    const say = (typed) => babyAnswer(typed, bookOf(...filesFor(asked(typed)).map((start) => require(`../data/rare/names/${start}.json`))), lookup);
    // the name as it was typed, unless the spelling was off
    for (const [typed, text] of Object.entries({
        labrador: 'A baby labrador is a puppy or a pup.', 'white rhino': 'A baby white rhino is a calf.', 'bald eagl': 'A baby Bald eagle is an eaglet.',
        'what is a baby swan called?': 'A baby swan is a cygnet.', 'baby goat': 'A baby goat is a kid.', 'red fox': 'A baby red fox is a kit or a cub.', 'musk ox': 'A baby musk ox is a calf.'
    })) assert.equal(say(typed).text, text);
    for (const [word, names] of Object.entries({
        chick: ['robin'], eaglet: ['bald eagle'], duckling: ['mandarin duck'], gosling: ['Canada goose'], cygnet: ['black swan'], owlet: ['snowy owl'],
        kitten: ['Maine Coon', 'ocelot'], cub: ['Bengal tiger', 'black bear'], foal: ['Shetland pony'], pup: ['whale shark', 'harbor seal', 'vampire bat'],
        calf: ['blue whale', 'bottlenose dolphin', 'caribou', 'reindeer'], fawn: ['white-tailed deer'], joey: ['numbat'], fry: ['goldfish'],
        tadpole: ['American bullfrog'], hatchling: ['painted turtle', 'green iguana', 'king cobra', 'American crocodile', 'T. rex'],
        caterpillar: ['monarch butterfly'], larva: ['honey bee'], spiderling: ['jumping spider'], zoea: ['blue crab'], paralarva: ['giant squid', 'blue-ringed octopus']
    })) for (const name of names) assert.ok(say(name).text?.endsWith(` ${word}.`), name);
    for (const [typed, is] of Object.entries({ pig: 'pig', human: 'human', asdfgh: 'unknown', sloth: 'no' })) assert.equal(say(typed).is, is, typed);
});

const dist = path.join(root, 'dist');
const built = { skip: !fs.existsSync(path.join(dist, 'animals-a-to-z.html')) && 'the site isn’t built' };
const html = (name) => fs.readFileSync(path.join(dist, `${name}.html`), 'utf8');

test('baby names are in the lists and sitemap, with the full page under 70 KB gzipped', built, () => {
    const page = html('baby-animal-names');
    assert.ok(require('node:zlib').gzipSync(page).length < 70 * 1024);
    assert.ok(page.includes(`<title>Rare and Niche Baby Animal Names: ${JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'baby-names.json'), 'utf8')).words.length} From Cub to Puggle</title>`));
    for (const name of ['animals-a-to-z', 'animals-with-stripes', 'animals-that-start-with-n']) assert.ok(html(name).includes('href="/baby-animal-names"'), name);
    assert.ok(!html('teachers').includes('href="/baby-animal-names"'));
    assert.ok(fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8').includes('/baby-animal-names<'));
    for (const [, href] of page.matchAll(/href="(\/stats\/[a-z0-9-]+)"/g)) assert.ok(fs.existsSync(path.join(dist, `${href}.html`)), href);
});

test('the pages stand on the site: one per letter, all of them linked', built, () => {
    const all = html('animals-a-to-z');
    for (const letter of LETTERS) {
        assert.ok(all.includes(`href="/animals-that-start-with-${letter}"`), letter);
        const page = html(`animals-that-start-with-${letter}`);
        const big = letter.toUpperCase();
        assert.match(page, new RegExp(`<title>Rare and Niche Animals That Start With ${big}: \\d+ Names</title>`));
        assert.match(page, new RegExp(`<h1[^>]*>Animals that start with ${big}</h1>`));
        assert.ok(page.includes(`Mammals that start with ${big}`), letter);
        assert.ok(page.match(/<meta name="description" content="([^"]*)"/)[1].length <= 160, letter);
        for (const [, href] of page.matchAll(/href="(\/stats\/[a-z0-9-]+)"/g)) assert.ok(fs.existsSync(path.join(dist, `${href}.html`)), href);
    }
    assert.ok(html('stats/snow-leopard').includes('href="/animals-that-start-with-s"'));
    assert.ok(html('rare-spawn').includes('href="/animals-a-to-z"'));
    assert.ok(fs.readFileSync(path.join(dist, 'sitemap-lists.xml'), 'utf8').includes('/animals-that-start-with-x<'));
});

test('the lists by question stand on the site and lead to each other', built, async () => {
    const { LISTS, boxOf, called, wantedOf } = await import('../astro/src/lib/rare-lists.mjs');
    const all = html('animals-a-to-z');
    const map = fs.readFileSync(path.join(dist, 'sitemap-lists.xml'), 'utf8');
    for (const list of LISTS) {
        const page = html(list.path.slice(1));
        assert.ok(all.includes(`href="${list.path}"`), list.path);
        assert.ok(map.includes(`${list.path}<`), list.path);
        const title = page.match(/<title>([^<]*)<\/title>/)[1];
        assert.match(title, /^Rare and Niche [\w’, -]+: \d+ Names( \| Animal Battle Stats)?$/);
        assert.ok(title.length <= 65, title);
        assert.ok(page.includes(`Stuck on ${wantedOf(list)} in Krillion?`), list.path);
        assert.ok(page.includes(`placeholder="${boxOf(list)}"`), list.path);
        assert.ok(page.match(/<meta name="description" content="([^"]*)"/)[1].length <= 160, list.path);
        assert.ok(page.includes(`${called(list, 'Rare and niche')}</h1>`), list.path);
        for (const other of LISTS) assert.ok(page.includes(`href="${other.path}"`), `${list.path} to ${other.path}`);
        for (const [, href] of page.matchAll(/href="(\/stats\/[a-z0-9-]+)"/g)) assert.ok(fs.existsSync(path.join(dist, `${href}.html`)), href);
        if (list.only) assert.ok(fs.existsSync(path.join(dist, 'data', 'rare', 'traits', `${list.id}.json`)), list.id);
    }
});

test('a list asks for one fight with an animal of its own, and without one it keeps the button into the game', built, async () => {
    const { NEVER_OURS } = await import('../astro/src/lib/extreme-diff.mjs');
    const { LISTS } = await import('../astro/src/lib/rare-lists.mjs');
    const asked = [];
    for (const path of [...LISTS.map((one) => one.path.slice(1)), ...LETTERS.map((letter) => `animals-that-start-with-${letter}`)]) {
        const page = html(path), top = page.split('data-letter-try=')[1].split('</form>')[0], slug = top.match(/data-barely="([a-z0-9-]+)"/)?.[1];
        assert.equal((top.match(/data-letter-play/g) || []).length, slug ? 0 : 1, path);
        assert.ok(page.split('</form>').pop().includes('data-letter-play'), `${path} leads into the game further down`);
        if (!slug) continue;
        asked.push(slug);
        assert.ok(page.includes(`href="/stats/${slug}"`), `${slug} is on ${path}`);
        assert.equal((top.match(new RegExp(`href="/extreme-diff#${slug}/`, 'g')) || []).length, 3, `${path}: three to tap`);
        for (const pig of NEVER_OURS) assert.ok(!top.includes(`${pig}"`), `${pig} on ${path}`);
    }
    assert.ok(asked.length > 90, `${asked.length} lists ask`);
});

test('an animal’s page leads to the lists it is on, and to no other', built, () => {
    const like = (slug) => html(`stats/${slug}`).split('id="like-title"')[1]?.split('</nav>')[0] || '';
    for (const [slug, on, off] of [['bengal-tiger', 'animals-with-stripes', 'birds-that-cant-fly'], ['great-white-shark', 'rare-sharks', 'animals-with-no-legs'], ['emperor-penguin', 'birds-that-cant-fly', 'animals-with-stripes']]) {
        assert.ok(like(slug).includes(`href="/${on}"`), `${slug}: ${on}`);
        assert.ok(!like(slug).includes(`href="/${off}"`), `${slug}: ${off}`);
        const photos = [...like(slug).matchAll(/src="([^"]+)"/g)].map(([, src]) => src);
        assert.ok(photos.length && new Set(photos).size === photos.length, slug);
        for (const photo of photos) assert.ok(fs.existsSync(path.join(dist, photo)), photo);
    }
});

test('Alldle finds its line on the four daily games', built, () => {
    for (const name of ['rare-spawn', 'extreme-diff', 'mystery-fighter', 'guess-the-animal']) assert.ok(html(name).includes('<meta name="alldle-verify" content="DDSCWP7bWxQOtcbOCautQr9sue_0orbV"'), name);
});

test('Don’t Wake the Lion is on the Games page and in the menu', built, () => {
    assert.match(html('games'), /<a href="\/dont-wake-the-lion" class="gh-daily/);
    assert.match(html('about'), /class="sheet-grid"[\s\S]*?href="\/dont-wake-the-lion"[\s\S]*?<\/nav>/);
});
