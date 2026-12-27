import { keyOf, filesFor } from '../../astro/src/lib/rare.mjs';
import { local, readJSON } from './files.mjs';

// In November page-view order. ! means the stem needs a kind ("Polish chicken").
// The fourth field records the reviewed word questions for the displayed name.
const kinds = {
    cattle: ['M', 'Cow', 'cattle', 'cow', 'bull'],
    sheep: ['M', 'Sheep', 'sheep', 'ram', 'ewe'],
    goat: ['M', 'Goat', 'goat'],
    rabbit: ['M', 'Rabbit', 'rabbit', 'bunny'],
    donkey: ['M', 'Donkey', 'donkey'],
    buffalo: ['M', 'Water buffalo', 'water buffalo', 'buffalo'],
    chicken: ['v', 'Chicken', 'chicken', 'hen', 'rooster'],
    duck: ['uv', 'Duck', 'duck'],
    goose: ['v', 'Goose', 'goose', 'geese'],
    turkey: ['v', 'Turkey', 'turkey'],
    pigeon: ['v', 'Domestic pigeon', 'pigeon', 'dove']
};
const alone = new Set([
    'Wagyu', 'Merino', 'Holstein Friesian', 'Texas Longhorn', 'Silkie', 'Carabao',
    'Belted Galloway', 'Aberdeen Angus', 'Rhode Island Red', 'Beefalo', 'Plymouth Rock',
    'Spanish Fighting Bull', 'Miniature Zebu', 'Delaware Blue Hen'
]);
const bare = stem => stem.replace(/^!/, '');
export const breeds = readJSON(local('breeds.json')).map(([kind, views, stem, questions, ...aliases]) => {
    const [groups, farm, ...ends] = kinds[kind];
    const base = bare(stem);
    const name = alone.has(base) || base.toLowerCase().endsWith(ends[0]) ? base : base + ' ' + ends[0];
    return { name, views, groups, farm, questions, ends, stem, aliases };
});

export function addBreeds(shards, byName, add) {
    // Old names, photos, spellings and scores win. A measured breed also has
    // priority over another breed's alias, e.g. Ankole and Ankole-Watusi.
    const used = new Map();
    for (const rows of shards.values()) for (const row of rows) {
        for (const word of row.words) used.set(keyOf(word), row.info);
    }
    const blocked = new Set(['norfolk', 'french', 'japanese', 'plymouth', 'holland', 'american', 'british', 'english']);
    function put(word, info) {
        const key = keyOf(word);
        const previous = used.get(key);
        if (previous && (!previous[6]?.farm || previous[3].includes('M') === info[3].includes('M'))) return;
        used.set(key, info);
        add(word, info);
    }
    const entries = breeds.map(({ name, views, groups, farm, questions, ends, stem, aliases }) => {
        const info = byName.get(name) || [name, views, 0, groups, 0, 0, { farm, questions }];
        put(name, info);
        function spellings(s) {
            const text = bare(s);
            if (s.startsWith('!')) blocked.add(keyOf(text));
            else put(text, info);
            // keyOf already folds cows, hens, bunnies and other regular plurals.
            if (ends.some(end => text.toLowerCase().endsWith(' ' + end))) return;
            for (const end of ends) {
                if (end === ends[0] && text.toLowerCase().endsWith(end)) continue;
                put(text + ' ' + end, info);
            }
        }
        return { spellings, stem, aliases };
    });
    for (const { spellings, stem } of entries) spellings(stem);
    for (const { spellings, aliases } of entries) aliases.forEach(spellings);

    // No measured cattle page in this dump. Keep the horse on its old questions.
    for (const breed of ['Charolais', 'Limousin']) {
        const cattle = byName.get('Cattle');
        for (const end of ['cow', 'bull', 'cattle']) put(breed + ' ' + end, cattle);
    }
    for (const end of ['chicken', 'hen', 'rooster']) put('Bantam ' + end, byName.get('Bantam'));
    for (const key of blocked) {
        if (used.has(key)) continue;
        const rows = shards.get(filesFor(key).at(-1));
        if (rows) (rows.requiresKind ||= []).push(key);
    }
}
