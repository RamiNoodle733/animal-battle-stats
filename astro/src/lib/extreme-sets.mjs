// Seven fights with a theme, for a streamer whose viewers know it: /vs-chat#siege, or /vs-chat#thaqil with the
// streamer's own name on the screen. /extreme-diff#siege plays them alone, and they don't count for the day.
// Nothing on the site links to these. test/extreme-sets.test.js checks that every one can be beaten by a little.
import { ROUNDS, deal, shuffled } from './extreme-diff.mjs';

// [animal, how the question names it when that isn't its own name, 'water' when it fights there]
const SETS = {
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
    minecraft: ['Every opponent lives in Minecraft', [
        ['gray-wolf', 'a Wolf'], ['polar-bear'], ['giant-panda', 'a Panda'], ['llama'], ['ocelot'], ['red-fox', 'a Fox'], ['mountain-goat', 'a Goat'], ['donkey'], ['armadillo'],
        ['axolotl', '', 'water'], ['bottlenose-dolphin', 'a Dolphin', 'water'], ['pufferfish', '', 'water']]],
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
        ['red-eyed-tree-frog', 'OSFrog, a Red-Eyed Tree Frog'], ['giant-squid', 'Squid1 to Squid4, a Giant Squid', 'water']]]
};
// Made for somebody: the name as they write it, and their theme.
const FOR = {
    thaqil: ['thaqil', 'siege'], ohnepixel: ['ohnePixel', 'cs'], reckers: ['Reckers', 'brawl'], isab: ['ISAB', 'monkeys'],
    kingsammelot: ['KingSammelot', 'minecraft'], jackthebus: ['JackTheBus', 'onepiece'], jackbing: ['Jack Bing', 'flags'], nymn: ['NymN', 'emotes'], supertf: ['supertf', 'overwatch']
};
export const THEMES = Object.freeze(Object.keys(SETS));
export const NAMES = Object.freeze(Object.keys(FOR));

// What the end of the address asks for: { theme, name, line, foes }, or null.
export function setFrom(hash) {
    const key = String(hash || '').replace(/^#/, '').toLowerCase();
    const [name, theme] = Object.hasOwn(FOR, key) ? FOR[key] : ['', key];
    if (!Object.hasOwn(SETS, theme)) return null;
    const [line, foes] = SETS[theme];
    return { key, theme, name, line, foes: foes.map(([slug, say = '', arena = 'land']) => ({ slug, arena, say })) };
}

// Today's and tomorrow's opponents, so nobody sees an answer to a day they haven't played yet.
export const secretOn = (today, pools) => new Set([today, today + 1].flatMap((day) => deal(day, pools)).map(({ slug }) => slug));

// Seven fights: the theme's in a new order each time, without the ones already `met`, and ordinary ones when it runs out.
// The secret ones go last, where a match rarely gets.
export function dealSet({ foes }, seed, { secret, ordinary, met = new Set() }) {
    const theirs = shuffled(foes, `set:${seed}`).filter(({ slug }) => !met.has(slug));
    const others = ordinary.filter(({ slug }) => !foes.some((foe) => foe.slug === slug));
    return [...theirs.filter(({ slug }) => !secret.has(slug)), ...theirs.filter(({ slug }) => secret.has(slug)), ...others].slice(0, ROUNDS);
}

// Who the question is about: "a Jackal", or "Buck, a Red Deer".
export const whom = ({ say } = {}, { n: name }) => say || `a${/^[aeiou]/i.test(name) ? 'n' : ''} ${name}`;
