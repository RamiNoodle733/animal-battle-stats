// Seven fights with a theme, for a streamer whose viewers know it: /vs-chat#siege, or /vs-chat#thaqil with the
// streamer's own name on the screen. /extreme-diff#siege plays them alone, and they don't count for the day.
// Nothing on the site links to these. test/extreme-sets.test.js checks that every one can be beaten by a little.
import { ROUNDS, shuffled } from './extreme-diff.mjs';

export { secretOn } from './extreme-diff.mjs';

// [animal, how the question names it when that isn't its own name, 'water' when it fights there]
// Words are English, or { en, fr, … }: what isn't said in the page's language falls back to the animal's own name there.
const SETS = {
    // One wild horse for both teams. The bull's closest loss leaves 21 HP.
    nfl: ['Every opponent is an NFL team', [
        ['bison', 'the Bills, a Bison'], ['bottlenose-dolphin', 'the Dolphins, a Bottlenose Dolphin', 'water'],
        ['jaguar', 'the Jaguars, a Jaguar'], ['wild-horse', 'the Broncos and Colts, a Wild Horse'],
        ['bengal-tiger', 'the Bengals, a Bengal Tiger'], ['raven', 'the Ravens, a Raven'],
        ['grizzly-bear', 'the Bears, a Grizzly Bear'], ['bighorn-sheep', 'the Rams, a Bighorn Sheep'],
        ['bald-eagle', 'the Eagles, a Bald Eagle'], ['black-panther', 'the Panthers, a Black Panther'],
        ['osprey', 'the Seahawks, an Osprey'], ['african-lion', 'the Lions, an African Lion'],
        ['peregrine-falcon', 'the Falcons, a Peregrine Falcon']]],
    // For our own streams: strangers drop in at any minute, and each of them should know who is standing there.
    famous: ['Every opponent is an animal everybody knows', [
        ['gorilla'], ['african-lion'], ['bengal-tiger'], ['siberian-tiger'], ['grizzly-bear'], ['polar-bear'], ['black-bear'], ['gray-wolf'], ['nile-crocodile'],
        ['saltwater-crocodile'], ['leopard'], ['jaguar'], ['cheetah'], ['cougar'], ['snow-leopard'], ['hyena'], ['cape-buffalo'], ['moose'], ['bison'], ['giraffe'], ['zebra'], ['camel'], ['kangaroo'], ['ostrich'],
        ['wild-horse'], ['giant-panda'], ['chimpanzee'], ['orangutan'], ['honey-badger'], ['wolverine'], ['komodo-dragon'], ['king-cobra'], ['bald-eagle'], ['golden-eagle'],
        ['red-fox'], ['raccoon'], ['house-cat'], ['goose'], ['swan'], ['baboon'], ['walrus'], ['emperor-penguin'],
        ['hammerhead-shark', '', 'water'], ['tiger-shark', '', 'water'], ['bull-shark', '', 'water'], ['sea-lion', '', 'water'], ['bottlenose-dolphin', '', 'water'], ['octopus', '', 'water']], 'round and round'],
    siege: ['Every opponent is a Siege operator', [
        ['jackal'], ['oryx'], ['african-lion', 'Lion, an African Lion'], ['red-deer', 'Buck, a Red Deer'], ['bighorn-sheep', 'Ram, a Bighorn Sheep'],
        ['tiger-shark', 'Tubarão, a Tiger Shark', 'water'], ['rattlesnake', 'Snake, a Rattlesnake'], ['hornet', 'Osa, a Hornet']]],
    cs: ['Every opponent is out of Counter-Strike', [
        ['jaguar', 'the AK-47 Jaguar'], ['chameleon', 'the AUG Chameleon'], ['king-cobra', 'Cobra Strike, a King Cobra'], ['alligator', 'See Ya Later, an Alligator'],
        ['capuchin-monkey', 'Monkey Business, a Capuchin Monkey'], ['tiger-shark', 'Blood in the Water, a Tiger Shark', 'water'], ['gray-wolf', 'Howl, a Gray Wolf'],
        ['golden-eagle', 'the Deagle, a Golden Eagle'], ['bison', 'the PP-Bizon, a Bison']]],
    brawl: ['Every opponent is out of Brawl Stars', [
        ['crow'], ['emperor-penguin', 'Mr. P, an Emperor Penguin'], ['grizzly-bear', 'Nita’s bear, a Grizzly Bear'], ['alligator', 'Alli, an Alligator'],
        ['lobster', 'Clancy, a Lobster', 'water'], ['mantis-shrimp', 'Hank, a Mantis Shrimp', 'water'], ['house-cat', 'Kit, a House Cat'], ['capuchin-monkey', 'Mico, a Capuchin Monkey']]],
    monkeys: ['Every opponent is a monkey, and none of them throw darts', [
        ['capuchin-monkey'], ['howler-monkey'], ['spider-monkey'], ['proboscis-monkey'], ['japanese-macaque'], ['mandrill'], ['baboon']]],
    minecraft: [{ en: 'Every opponent lives in Minecraft', de: 'Jeder Gegner lebt in Minecraft', fr: 'Tous les adversaires vivent dans Minecraft', es: 'Todos los rivales viven en Minecraft', pt: 'Todo adversário vive no Minecraft' }, [
        ['gray-wolf', 'a Wolf'], ['polar-bear'], ['giant-panda', 'a Panda'], ['llama'], ['ocelot'], ['red-fox', { en: 'a Fox', de: 'Fuchs' }], ['mountain-goat', { en: 'a Goat', de: 'Ziege' }], ['donkey'], ['armadillo'],
        ['axolotl', '', 'water'], ['bottlenose-dolphin', { en: 'a Dolphin', de: 'Delfin' }, 'water'], ['pufferfish', '', 'water']]],
    onepiece: ['Every opponent is somebody from One Piece', [
        ['reindeer', 'Chopper, a Reindeer'], ['leopard', 'Lucci, a Leopard'], ['giraffe', 'Kaku, a Giraffe'], ['gray-wolf', 'Jabra, a Wolf'], ['jackal', 'Chaka, a Jackal'],
        ['peregrine-falcon', 'Pell, a Falcon'], ['bison', 'Dalton, a Bison'], ['polar-bear', 'Bepo, a Polar Bear']]],
    flags: ['Every opponent is on a flag', [
        ['african-lion', 'the lion of Sri Lanka'], ['golden-eagle', 'Mexico’s Golden Eagle'], ['condor', 'Ecuador’s Condor'], ['grizzly-bear', 'California’s Grizzly Bear'],
        ['bison', 'Wyoming’s Bison'], ['bald-eagle', 'American Samoa’s Bald Eagle'], ['pelican', 'Louisiana’s Pelican'], ['moose', 'Maine’s Moose']]],
    overwatch: ['Every opponent is out of Overwatch', [
        ['gorilla', 'Winston, a Gorilla'], ['syrian-hamster', 'Hammond, a Hamster'], ['house-cat', 'Jetpack Cat, a House Cat'], ['black-widow', 'Widowmaker’s spider, a Black Widow'],
        ['african-lion', 'Reinhardt’s lion'], ['rabbit', 'D.Va’s bunny, a Rabbit'], ['fancy-rat', 'Junkrat, a Rat']]],
    emotes: ['Six of the opponents are Twitch emotes', [
        ['komodo-dragon', 'PogChamp, a Komodo Dragon'], ['sloth', 'SeriousSloth, a Sloth'], ['raccoon', 'RaccAttack, a Raccoon'], ['house-cat', 'CoolCat, a House Cat'],
        ['red-eyed-tree-frog', 'OSFrog, a Red-Eyed Tree Frog'], ['giant-squid', 'Squid1 to Squid4, a Giant Squid', 'water']]],
    chickens: ['Every opponent steals chickens', [
        ['red-fox'], ['raccoon'], ['coyote'], ['bobcat'], ['opossum'], ['skunk'], ['great-horned-owl'], ['stoat'], ['fisher']]],
    catsandfoxes: ['Every opponent is a cat or a fox', [
        ['house-cat'], ['sand-cat'], ['black-footed-cat'], ['pallas-s-cat'], ['bobcat'], ['lynx'], ['ocelot'], ['red-fox'], ['arctic-fox'], ['fennec-fox']]],
    // For streams in other languages, so most of these go by the animals' own names.
    named: [{ en: 'Every opponent’s German name says what it is', de: 'Jeder Gegner heißt genau so, wie er ist' }, [
        ['sloth'], ['skunk'], ['wolverine'], ['platypus'], ['raccoon'], ['armadillo'], ['anteater'], ['polar-bear'], ['flying-fox']]],
    countries: [{ en: 'Every opponent lives wild in just one country', de: 'Jeder Gegner lebt wild nur in einem einzigen Land' }, [
        ['kangaroo'], ['kiwi'], ['giant-panda'], ['komodo-dragon'], ['okapi'], ['ring-tailed-lemur'], ['ethiopian-wolf'], ['philippine-eagle'], ['galapagos-tortoise']]],
    stubborn: [{ en: 'You can’t skip any of these opponents', de: 'Keinen dieser Gegner kannst du skippen' }, [
        ['honey-badger'], ['wolverine'], ['goose'], ['cassowary'], ['cape-buffalo'], ['snapping-turtle'], ['tasmanian-devil'], ['moose']]],
    rabbits: [{ en: 'Every opponent hunts rabbits', de: 'Jeder Gegner jagt Kaninchen', pt: 'Todo adversário caça coelho' }, [
        ['red-fox'], ['stoat'], ['bobcat'], ['golden-eagle'], ['great-horned-owl'], ['lynx'], ['coyote'], ['eurasian-eagle-owl'], ['ferret']]],
    night: [{ en: 'Every opponent comes out at night', fr: 'Tous les adversaires sortent la nuit', pt: 'Todos os adversários saem à noite' }, [
        ['barn-owl'], ['great-horned-owl'], ['brown-hyena'], ['aardwolf'], ['fennec-fox'], ['tasmanian-devil'], ['flying-fox'], ['hedgehog'], ['aardvark']]],
    redpanda: [{ en: 'The red panda and its neighbors', fr: 'Le panda roux et ses voisins' }, [
        ['red-panda'], ['giant-panda'], ['snow-leopard'], ['clouded-leopard'], ['takin'], ['yak'], ['dhole'], ['bearded-vulture'], ['leopard']]],
    cars: [{ en: 'Every opponent is also a car', es: 'Todos los rivales también son un coche' }, [
        ['jaguar'], ['impala'], ['cougar', { en: 'the Ford Puma, a Cougar', es: 'Ford Puma' }], ['giant-panda', { en: 'the Fiat Panda, a Giant Panda', es: 'Fiat Panda' }],
        ['wild-horse', { en: 'the Mustang, a Wild Horse', es: 'Ford Mustang' }], ['king-cobra', { en: 'the Shelby Cobra, a King Cobra', es: 'Shelby Cobra' }],
        ['gaboon-viper', { en: 'the Dodge Viper, a Gaboon Viper', es: 'Dodge Viper' }],
        ['stingray', { en: 'the Corvette Stingray', es: 'Corvette Stingray' }, 'water'], ['barracuda', { en: 'the Plymouth Barracuda', es: 'Plymouth Barracuda' }, 'water']]],
    florida: [{ en: 'Every opponent lives in Florida', es: 'Todos los rivales viven en Florida' }, [
        ['alligator'], ['black-bear'], ['bobcat'], ['raccoon'], ['osprey'], ['pelican'], ['armadillo'], ['bald-eagle'], ['bull-shark', '', 'water']]],
    brazil: [{ en: 'Every opponent lives in Brazil', pt: 'Todo adversário vive no Brasil' }, [
        ['jaguar'], ['capybara'], ['maned-wolf'], ['harpy-eagle'], ['tapir'], ['green-anaconda'], ['black-caiman'], ['anteater'], ['toucan'], ['ocelot']]],
    africa: [{ en: 'Every opponent lives in Africa', pt: 'Todo adversário vive na África' }, [
        ['african-lion'], ['nile-crocodile'], ['cape-buffalo'], ['giraffe'], ['zebra'], ['ostrich'], ['hyena'], ['black-mamba']]],
    shells: ['Every opponent has a shell, and most of them are turtles', [
        ['snapping-turtle'], ['alligator-snapping-turtle'], ['galapagos-tortoise'], ['red-eared-slider'], ['russian-tortoise'], ['armadillo'], ['king-crab', '', 'water']]]
};
// Made for somebody: the name as they write it, and their theme. Their link says the language: /vs-chat?lang=de#lennli
const FOR = {
    thaqil: ['thaqil', 'siege'], ohnepixel: ['ohnePixel', 'cs'], reckers: ['Reckers', 'brawl'], isab: ['ISAB', 'monkeys'],
    kingsammelot: ['KingSammelot', 'minecraft'], jackthebus: ['JackTheBus', 'onepiece'], jackbing: ['Jack Bing', 'flags'], nymn: ['NymN', 'emotes'], supertf: ['supertf', 'overwatch'],
    gleggmire: ['Gleggmire', 'named'], lennli: ['lennli', 'countries'], lesleybunny: ['LesleyBunny', 'rabbits'], netami: ['Netami', 'stubborn'], arikate: ['ARIKATE', 'minecraft'],
    lease: ['Lease', 'night'], keola: ['Keola', 'redpanda'], amir19k: ['Amir19k', 'florida'], heikki360es: ['Heikki360ES', 'cars'],
    jotta: ['jotta', 'night'], tocadoscoelhos: ['TocaDosCoelhos', 'rabbits'], eudinha: ['eudinha', 'brazil'], africaalbion: ['AfricaAlbion', 'africa'], danilskinem: ['Danilskinem', 'brazil'],
    turtlesandgaming: ['TurtlesAndGaming', 'shells'], jynxzi: ['Jynxzi', 'siege'], lospollostv: ['LosPollosTV', 'chickens'], mikestrosity: ['Mikestrosity', 'catsandfoxes']
};
export const THEMES = Object.freeze(Object.keys(SETS));
export const NAMES = Object.freeze(Object.keys(FOR));

// What the end of the address asks for, in the page's language: { theme, name, line, foes }, or null.
export function setFrom(hash, code = 'en') {
    const key = String(hash || '').replace(/^#/, '').toLowerCase();
    const [name, theme] = Object.hasOwn(FOR, key) ? FOR[key] : ['', key];
    if (!Object.hasOwn(SETS, theme)) return null;
    const [line, foes, always] = SETS[theme];
    const words = (said) => (typeof said === 'string' ? { en: said } : said);
    return { key, theme, name, always: Boolean(always), line: words(line)[code] || words(line).en, foes: foes.map(([slug, say = '', arena = 'land']) => ({ slug, arena, say: words(say)[code] || '' })) };
}

// Seven fights: the theme's in a new order each time, without the ones already `met`, and ordinary ones when it runs out.
// The secret ones go last, where a match rarely gets.
export function dealSet({ foes, always = false }, seed, { secret, ordinary, met = new Set() }) {
    // An evening is longer than any list. One that goes round and round starts over when it can't fill a match any more.
    if (always && foes.filter(({ slug }) => !met.has(slug) && !secret.has(slug)).length < ROUNDS) for (const { slug } of foes) met.delete(slug);
    const theirs = shuffled(foes, `set:${seed}`).filter(({ slug }) => !met.has(slug));
    const others = ordinary.filter(({ slug }) => !foes.some((foe) => foe.slug === slug));
    return [...theirs.filter(({ slug }) => !secret.has(slug)), ...theirs.filter(({ slug }) => secret.has(slug)), ...others].slice(0, ROUNDS);
}

export { whom } from './extreme-diff.mjs';
