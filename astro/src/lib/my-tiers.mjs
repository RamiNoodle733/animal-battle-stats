// "Make your own" on /tier-list: what a list can be about, how it travels in a link, and what two lists have in common.
// scripts/tier-maker.js runs it in the browser, scripts/tier-picture.js draws the picture, test/tier-maker.test.js checks this file.

export const LETTERS = ['S', 'A', 'B', 'C', 'D', 'F'];
export const LEAST = 3; // from this many animals on it's a list
export const MORE = 10; // so many come with "10 more"

// Twenty animals to start with for every question. After them anybody can go on with any other.
export const ASKS = [
    { key: 'strongest', label: 'Strongest', animals: 'african-lion gorilla hippopotamus honey-badger polar-bear saltwater-crocodile african-elephant gray-wolf great-white-shark giraffe komodo-dragon orca kangaroo bengal-tiger moose cassowary rhinoceros cheetah harpy-eagle goose'.split(' ') },
    { key: 'coolest', label: 'Coolest', animals: 'snow-leopard orca peregrine-falcon octopus red-panda mantis-shrimp great-white-shark barn-owl komodo-dragon manta-ray gray-wolf chameleon shoebill axolotl bald-eagle king-cobra giraffe cheetah platypus black-panther'.split(' ') },
    { key: 'cutest', label: 'Cutest', animals: 'red-panda capybara koala emperor-penguin sea-otter fennec-fox quokka hedgehog giant-panda axolotl puffin meerkat house-cat rabbit sugar-glider raccoon dumbo-octopus sloth chinchilla otter'.split(' ') },
    { key: 'scariest', label: 'Scariest', animals: 'great-white-shark saltwater-crocodile king-cobra goliath-birdeater hippopotamus box-jellyfish polar-bear anglerfish giant-centipede hyena goblin-shark black-mamba leopard-seal hornet komodo-dragon piranha electric-eel shoebill sydney-funnel-web-spider goose'.split(' ') }
];
export const labelOf = (key) => ASKS.find((ask) => ask.key === key).label.toLowerCase();

// Three letters and digits for an animal, made from its address. They stand in links that people have sent, so they never change.
export function code(slug) {
    let hash = 0x811c9dc5;
    for (const letter of `${slug}.`) hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193) >>> 0;
    return ((hash ^ (hash >>> 15)) >>> 0).toString(36).padStart(7, '0').slice(-3);
}

// A list is six rows of animals, S first. In a link: #mine-cutest-<S>.<A>.<B>.<C>.<D>.<F>. A chat may cut dots off the end, so there are none.
export const empty = () => LETTERS.map(() => []);
export const linkOf = (ask, tiers) => `#mine-${ask}-${tiers.map((row) => row.map(code).join('')).join('.').replace(/\.+$/, '')}`;
export function readLink(hash, slugOf) {
    const [, ask, text] = /^#mine-([a-z]+)-((?:[0-9a-z]{3})*(?:\.(?:[0-9a-z]{3})*){0,5})$/.exec(hash) || [];
    if (!ASKS.some(({ key }) => key === ask)) return null;
    const tiers = empty(), seen = new Set();
    for (const [tier, row] of text.split('.').entries()) for (const one of row.match(/.{3}/g) || []) {
        const slug = slugOf(one);
        if (slug && !seen.has(slug)) { seen.add(slug); tiers[tier].push(slug); }
    }
    return seen.size ? { ask, tiers } : null;
}

// Two lists: of the animals in both, how many stand in the same tier, and which ones they'd argue about, the furthest apart first.
const tierOf = (tiers) => new Map(tiers.flatMap((row, tier) => row.map((slug) => [slug, tier])));
export function between(mine, theirs) {
    const other = tierOf(theirs);
    const both = [...tierOf(mine)].flatMap(([slug, tier]) => (other.has(slug) ? [{ slug, mine: tier, theirs: other.get(slug), gap: Math.abs(tier - other.get(slug)) }] : []));
    return { both: both.length, same: both.filter(({ gap }) => !gap).length, apart: both.filter(({ gap }) => gap > 1).sort((a, b) => b.gap - a.gap).slice(0, 3) };
}

// What goes into a chat with the link: the best and the worst, the way people write about lists.
export function wordsOf(ask, tiers, nameOf) {
    const row = (tier) => tiers[tier].slice(0, 4).map(nameOf).join(', ') + (tiers[tier].length > 4 ? ` and ${tiers[tier].length - 4} more` : '');
    const used = LETTERS.map((_, tier) => tier).filter((tier) => tiers[tier].length);
    const ends = [...new Set([used[0], used.at(-1)])].map((tier) => `${LETTERS[tier]}: ${row(tier)}`);
    return `my ${labelOf(ask)} animals, S to F\n${ends.join('\n')}\nwhat would you change?`;
}
