/* global URLSearchParams */
import * as names from './animal-names.mjs';
import { escapeHtml, searchAnimals } from './animal-search.mjs';
import { gameFor } from './game-guides.mjs';

export { meant } from './animal-names.mjs';

// "lion vs tiger", "100 men vs gorilla", "orca or great white": a matchup to jump to.
const VS_PATTERN = /^(.+?)\s+(?:vs\.?|v\.?|versus|against|or)\s+(.+)$/i;
const HUMAN_WORDS = /^(human|humans|man|men|person|people|guy|guys|homo sapiens)$/i;
function fighterFrom(list, text) {
    const match = String(text).trim().match(/^(\d[\d,]*)\s*[x×]?\s+(.+)$/i);
    const count = match ? Math.min(1000000, Math.max(1, Number(match[1].replace(/,/g, '')) || 1)) : 1;
    const name = (match ? match[2] : text).trim();
    if (HUMAN_WORDS.test(name)) return { slug: 'human', name: count > 1 ? 'Humans' : 'Human', img: '/images/human/human.svg', count };
    const words = name.split(/\s+/);
    // "gorillas" finds "gorilla": try the name, then without a plural s.
    const first = (word) => names.lookUp(list, word, searchAnimals).found[0];
    const animal = first(name) || first(name.replace(/e?s$/i, '')) || names.spelledLike(list, name, 1)[0] || (words.length > 1 ? first(words.at(-1)) : null);
    return animal ? { slug: animal.s, name: animal.n, img: animal.i, count } : null;
}
export function matchupFor(list, query) {
    const parts = String(query || '').trim().match(VS_PATTERN);
    if (!parts) return null;
    const a = fighterFrom(list, parts[1]);
    const b = fighterFrom(list, parts[2]);
    if (!a || !b || a.slug === b.slug) return null;
    const params = new URLSearchParams({ a: a.slug, b: b.slug });
    if (a.count > 1) params.set('na', String(a.count));
    if (b.count > 1) params.set('nb', String(b.count));
    const label = (fighter) => `${fighter.count > 1 ? `${fighter.count.toLocaleString('en-US')} × ` : ''}${fighter.name}`;
    return { href: `/compare?${params}`, a, b, title: `${label(a)} vs ${label(b)}` };
}

export function suggestion(list, query, lang) {
    const matchup = matchupFor(list, query);
    const game = !matchup && gameFor(query, lang);
    return { matchup, row: leadingRow(matchup, game, lang) };
}

function leadingRow(matchup, game, lang) {
    if (matchup) return `
        <li><a class="sr-vs" href="${matchup.href}" role="option" aria-selected="true">
            <span class="sr-pair"><img src="${matchup.a.img}" alt="" width="40" height="40"><em>VS</em><img src="${matchup.b.img}" alt="" width="40" height="40"></span>
            <span><span class="sr-name">${escapeHtml(matchup.title)}</span><span class="sr-meta">Who would win? Open the fight</span></span>
        </a></li>`;
    if (!game) return '';
    return `
        <li><a class="sr-vs" href="${game.href}" role="option" aria-selected="true" style="min-height:44px">
            <span style="grid-column:1/-1;overflow-wrap:anywhere"><span class="sr-name">${escapeHtml(game.name)}</span>
            <span class="sr-meta" lang="${escapeHtml(lang)}">${escapeHtml(game.line)}</span></span>
        </a></li>`;
}
