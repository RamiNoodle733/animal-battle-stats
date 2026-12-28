'use strict';

const { randomInt } = require('node:crypto');

// Keep the order stable. Old links for unlisted animals depend on it.
const WORDS = Object.freeze([
    'Capybara', 'SnowLeopard', 'RedFox', 'GrayWolf', 'PolarBear', 'Axolotl', 'Cheetah', 'Jaguar',
    'Falcon', 'BaldEagle', 'Orca', 'GreatWhite', 'Megalodon', 'Wolverine', 'HoneyBadger', 'Pangolin',
    'RedPanda', 'Okapi', 'Giraffe', 'Bison', 'Moose', 'Otter', 'Lynx', 'Puffin', 'Kiwi', 'Chinchilla',
    'OceanSunfish', 'MantisShrimp', 'Aardwolf', 'Dingo', 'Wildebeest', 'ArcticFox', 'ArcticWolf',
    'BarnOwl', 'Bobcat', 'Caracal', 'CloudedLeopard', 'EmperorPenguin', 'FennecFox', 'Gazelle',
    'GoldenEagle', 'GrizzlyBear', 'Hummingbird', 'Ibex', 'Impala', 'Koala', 'MantaRay', 'Narwhal',
    'Ocelot', 'Osprey', 'Quokka', 'Sailfish', 'SeaOtter', 'Serval', 'SnowyOwl', 'SunBear',
    'Swordfish', 'Toucan', 'BengalTiger', 'GiantPanda', 'Rottweiler', 'BoaConstrictor',
    'Squid', 'Viper'
]);
// What somebody is called until they pick a name: like a player, not like a machine.
const STYLES = Object.freeze([
    word => word + 'Main', word => word + 'Fan', word => word + 'Enjoyer', word => word + 'Energy', word => word + 'OnTop',
    word => 'NoDiff' + word, word => 'LowDiff' + word, word => 'MidDiff' + word, word => 'HighDiff' + word, word => '1HP' + word,
    word => 'Solo' + word, word => 'Average' + word, word => 'Underrated' + word, word => 'Unbothered' + word, word => 'Lowkey' + word,
    word => 'Sleepy' + word, word => 'Hungry' + word, word => 'Speedy' + word, word => 'Tiny' + word, word => 'Captain' + word,
    word => 'NotA' + (/^[AEIOU]/.test(word) ? 'n' : '') + word
]);
const words = new Map(WORDS.map(word => [word.toLowerCase(), word]));
words.set('greatwhiteshark', 'GreatWhite');
words.set('peregrinefalcon', 'Falcon');
words.set('vampiresquid', 'Squid');
words.set('sawscaledviper', 'Viper');
const animalWord = animal => words.get(String(animal || '').replace(/[^a-z]/gi, '').toLowerCase());
const machine = /^trainer_(\d{4,6}|[a-f0-9]{10})$/i;
const isMachineName = name => machine.test(name);
const reservedName = name => /^(?:trainer_|(?:google|github|roblox)_user\d*$)/i.test(name);

function standIn(user) {
    const suffix = machine.exec(user.username)?.[1];
    if (!suffix) return user.username;
    const digits = suffix.length === 10 ? suffix.slice(-4).replace(/[a-f]/gi, ch => parseInt(ch, 16) % 10) : suffix;
    return (animalWord(user.profileAnimal) || WORDS[Number(digits) % WORDS.length]) + digits;
}

const exact = name => new RegExp('^' + String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');

// Any previous picture still routes to the owner. Include the original handle after the first choice.
function nameQuery(name) {
    const match = /^([a-z]+)(\d{4,6})$/i.exec(name);
    let alias;
    if (match && animalWord(match[1])) {
        const digits = match[2];
        const hex = digits.replace(/[0-5]/g, d => '[' + d + 'abcdef'[Number(d)] + ']');
        alias = new RegExp('^trainer_(?:' + digits + (digits.length === 4 ? '|[a-f0-9]{6}' + hex : '') + ')$', 'i');
    } else if (isMachineName(name)) alias = exact(name);
    const current = { username: exact(name) };
    if (!alias) return current;
    return { $or: [current, ...(match ? [{ username: alias }] : []), { startedAs: alias }] };
}

async function standInTaken(User, name, id) {
    const query = nameQuery(name);
    return Boolean(query.$or && await User.exists({ $or: query.$or.slice(1), _id: { $ne: id } }));
}

function nameError(name) {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return 'Use 3 to 20 letters, numbers or underscores.';
    return require('./moderation').validatePublicName(name, { newName: true }).error || null;
}

async function available(User, name, id) {
    return !nameError(name) && !await User.exists({ ...nameQuery(name), ...(id && { _id: { $ne: id } }) });
}

async function startingName(User, animal, exclude = []) {
    const word = animalWord(animal) || WORDS[randomInt(WORDS.length)];
    const styles = [...STYLES];
    while (styles.length) {
        const name = styles.splice(randomInt(styles.length), 1)[0](word);
        if (!exclude.includes(name) && await available(User, name)) return name;
    }
    // All of them are taken for this animal.
    for (let i = 0; i < 40; i++) {
        const name = word + randomInt(10, 10000);
        if (!exclude.includes(name) && await available(User, name)) return name;
    }
    throw new Error('No free starting name found');
}

async function nameCheck(User, name, user) {
    const starter = user?.username && standIn(user);
    const word = animalWord(user?.profileAnimal) || animalWord((starter || name).replace(/\d+$/, '')) || WORDS[randomInt(WORDS.length)];
    const error = nameError(name);
    const free = !error && await available(User, name, user?._id);
    const ideas = [];
    for (const idea of name ? [word + 'Main', 'NoDiff' + word] : []) {
        if (idea.toLowerCase() !== name.toLowerCase() && await available(User, idea)) ideas.push(idea);
    }
    while (ideas.length < 2) ideas.push(await startingName(User, word, [name, ...ideas]));
    return { free, error, ideas };
}

module.exports = { WORDS, STYLES, animalWord, isMachineName, reservedName, standIn, nameQuery, standInTaken, startingName, nameCheck };
