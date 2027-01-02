// Each pair has one address, even if the second animal comes first alphabetically.
// Build the links together without repeating a scoped-style attribute on every link.
import { MATCHUP_PAGES } from './rank-places.js';
import { HUMAN_OPPONENTS, humanPairSlug } from './human.js';
import { NEVER_OURS } from './extreme-diff.mjs';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const escapeText = (text) => String(text).replace(/[&<>]/g, (char) => ESCAPES[char]);
const byName = (x, y) => x.localeCompare(y, 'en');

export const matchupTotal = MATCHUP_PAGES.length + HUMAN_OPPONENTS.length;
export const directoryTitle = `All ${matchupTotal.toLocaleString('en-US')} Animal Matchups, A to Z`;
export function matchupIndex(both = false) {
    // animal slug -> its name and every matchup page it is in
    const groups = new Map();
    const add = (slug, name, href, rival) => {
        if (!groups.has(slug)) groups.set(slug, { name, links: [] });
        groups.get(slug).links.push({ href, rival });
    };
    const pair = (a, b, slug) => {
        const href = '/compare/' + slug;
        // Existing pages stay reachable without featuring an excluded animal by name.
        if (NEVER_OURS.includes(a.slug)) [a, b] = [b, a];
        if (NEVER_OURS.includes(b.slug)) return add(a.slug, a.name, href, 'opponent ranked #' + b.rank);
        if (byName(a.name, b.name) > 0) [a, b] = [b, a];
        add(a.slug, a.name, href, b.name);
        if (both) add(b.slug, b.name, href, a.name);
    };
    for (const { a, b, slug } of MATCHUP_PAGES) pair(a, b, slug);
    for (const animal of HUMAN_OPPONENTS) pair({ slug: 'human', name: 'Human' }, animal, humanPairSlug(animal));

    const byLetter = new Map();
    for (const group of [...groups.values()].sort((x, y) => byName(x.name, y.name))) {
        const letter = group.name[0].toUpperCase();
        if (!byLetter.has(letter)) byLetter.set(letter, []);
        byLetter.get(letter).push(group);
    }
    const row = (group) => {
        const links = group.links
            .sort((x, y) => byName(x.rival, y.rival))
            .map((link) => `<a href="${link.href}">vs ${escapeText(link.rival)}</a>`);
        return `<div><dt>${escapeText(group.name)}</dt><dd>${links.join(' ')}</dd></div>`;
    };
    return {
        total: matchupTotal,
        animals: groups.size,
        letters: [...byLetter].map(([letter, list]) => ({ letter, id: `matchups-${letter.toLowerCase()}`, html: list.map(row).join('') }))
    };
}
