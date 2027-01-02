// Every matchup that has a page of its own, grouped by animal and by first letter: the list
// under the Versus screen on /compare (components/MatchupIndex.astro). A matchup is listed
// under both of its animals, so each matchup page is linked twice.
//
// The rows are built as an HTML string. As Astro elements each of the 3,300 links would
// carry the scoped-style attribute, about 80 KB more on the page.
import { MATCHUP_PAGES } from './rank-places.js';
import { HUMAN_OPPONENTS, humanPairSlug } from './human.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const escapeText = (text) => String(text).replace(/[&<>]/g, (char) => ESCAPES[char]);
const byName = (x, y) => x.localeCompare(y, 'en');

export function matchupIndex() {
    // animal slug -> its name and every matchup page it is in
    const groups = new Map();
    const add = (slug, name, href, rival) => {
        if (!groups.has(slug)) groups.set(slug, { name, links: [] });
        groups.get(slug).links.push({ href, rival });
    };
    for (const pair of MATCHUP_PAGES) {
        add(pair.a.slug, pair.a.name, `/compare/${pair.slug}`, pair.b.name);
        add(pair.b.slug, pair.b.name, `/compare/${pair.slug}`, pair.a.name);
    }
    for (const animal of HUMAN_OPPONENTS) {
        const href = `/compare/${humanPairSlug(animal)}`;
        add('human', 'Human', href, animal.name);
        add(animal.slug, animal.name, href, 'Human');
    }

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
        total: MATCHUP_PAGES.length + HUMAN_OPPONENTS.length,
        animals: groups.size,
        letters: [...byLetter].map(([letter, list]) => ({ letter, id: `matchups-${letter.toLowerCase()}`, html: list.map(row).join('') }))
    };
}
