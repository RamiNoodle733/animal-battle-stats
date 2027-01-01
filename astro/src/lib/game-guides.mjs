// Used at build time on the home pages, and only on opening quick search in the browser.
import languages from '../../../data/tongues/guides/lines.json' with { type: 'json' };
import { TITLE } from './heard.mjs';

export const guides = [
    { slug: 'feral-animal-survival', name: 'FERAL Animal Survival', animal: 'african-lion' },
    { slug: 'savannah-life', name: 'Savannah Life', animal: 'african-elephant' },
    { slug: 'pixel-savannah', name: 'Pixel Savannah', animal: 'rhinoceros' }
];

export const copy = (lang) => languages[lang] || languages.en;

const games = [
    ...guides.map(({ slug, name }) => [name, '/tier-list/' + slug, 'guide']),
    ['Extreme Diff', '/extreme-diff', 'diff'],
    ['One Ton', '/one-ton', 'ton'],
    [TITLE, '/rare-spawn', 'rare'],
    ['Mystery Fighter', '/mystery-fighter', 'mystery'],
    ['Games like Krillion', '/games-like-krillion', 'krillion']
];

export function gameFor(query, lang) {
    const typed = query.trim().toLowerCase().replace(/[-\s]+/g, ' ');
    if (typed.length < 3) return null;
    const match = games.find(([name, , key]) => name.toLowerCase().startsWith(typed) ||
        (key === 'rare' && 'rare spawn'.startsWith(typed)) ||
        (key === 'krillion' && key.startsWith(typed)));
    if (!match) return null;
    const [name, href, key] = match;
    return { name: key === 'rare' && lang && lang !== 'en' ? 'Rare Spawn' : name, href, line: copy(lang)[key] };
}
