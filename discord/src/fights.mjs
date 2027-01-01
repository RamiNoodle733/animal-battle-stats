// A fight only needs the two cards. No Discord user, server, store or network here.
import engine from '../../js/battle-engine.js';
import { toModel } from '../../astro/src/scripts/fighter.js';
import { LABELS, gradeFor, healthLeft } from '../../astro/src/lib/extreme-diff.mjs';
import { longDay } from '../../astro/src/lib/game-codes.mjs';
import { fight, MOST, packFight, packLink, packName, packWords, resultWords } from '../../astro/src/lib/game-fight.mjs';
import fighters from '../.build/fighters.json' with { type: 'json' };
import data from '../.build/fights.json' with { type: 'json' };
import { FIGHTS } from './setup.mjs';

const SITE = 'https://animalbattlestats.com';
const MAX_CHOICES = 25;
const PEOPLE = /^(humans?|m[ae]n|persons?|people|me|myself|i)$/;
const pairs = new Set(data.pairs);
const normal = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/[’']/g, '').replace(/[\s-]+/g, ' ') : '';
const popular = ['siberian-tiger', 'african-lion', 'gray-wolf', 'african-elephant', 'gorilla', 'grizzly-bear', 'orca', 'great-white-shark'];
const real = fighters.filter(a => Object.hasOwn(data.photos, a.s)).map(a => ({
    name: a.n, slug: a.s, photo: data.photos[a.s], model: toModel(a)
}));
const lists = {};
for (const { code } of Object.values(FIGHTS)) {
    const animals = code === '1v1' ? real : data.games[code].animals;
    // Stable sort keeps the game's featured animals first among the remaining matches.
    const rank = a => popular.includes(a.slug) ? popular.indexOf(a.slug) : popular.length;
    lists[code] = animals.map(a => ({ ...a, search: normal(a.name) })).sort((a, b) => rank(a) - rank(b));
}

// Autocomplete values are slugs, but people also just type "tiger". The whole name counts first, then the animals whose
// name ends with the word, because a Tiger Shark is a shark. Among hundreds of real animals the best known one is meant:
// "lion" is the African Lion, not the Sea Lion. A game has so few that two bears are a real question.
function matches(code, value) {
    const list = lists[code], query = normal(value);
    if (!query) return [];
    const exact = list.find(a => a.slug === value || a.search === query);
    if (exact) return [exact];
    const kind = list.filter(a => a.search.endsWith(' ' + query));
    const known = code === '1v1' ? kind.filter(a => popular.includes(a.slug)) : [];
    if (known.length === 1) return known;
    return kind.length ? kind : list.filter(a => a.search.includes(query));
}

// Discord takes the first suggestion when someone just presses Enter, so the one they mean has to be on top.
function place(a, query) {
    const name = ` ${a.search} `;
    if (!name.includes(query)) return -1;
    const starts = name.includes(' ' + query);
    if (starts && popular.includes(a.slug)) return 0;
    if (name.includes(` ${query} `)) return 1;
    if (a.search.startsWith(query)) return 2;
    return starts ? 3 : 4;
}

export function suggestions({ name, options = [] }) {
    const { code } = FIGHTS[name] || {};
    const focus = options.find(option => option.focused);
    if (!code || !focus) return [];
    const query = normal(focus.value);
    const first = focus.name === 'second' ? matches(code, options.find(o => o.name === 'first')?.value) : [];
    return lists[code].map(a => [place(a, query), a])
        .filter(([at, a]) => at >= 0 && !(first.length === 1 && first[0] === a))
        .sort(([a], [b]) => a - b).slice(0, MAX_CHOICES).map(([, a]) => ({ name: a.name, value: a.slug }));
}

function inGame(game, a, b, count) {
    // packFight takes the lone defender first. Discord's count belongs to the first choice.
    const pack = count > 1;
    const result = pack ? packFight(b, a, count) : fight(a, b);
    const words = pack ? packWords(result, count, game.short) : resultWords(result, game.short, game.close);
    const hash = pack ? packLink(b, a, count) : `#${a.slug}/${b.slug}`;
    const dates = [...new Set([a.read || game.read, b.read || game.read])].map(longDay).join(' and ');
    return {
        ...words, photo: result.winner?.animal.photo,
        matchup: `${game.short} · ${packName(a, count)} vs ${b.name}`,
        foot: `From the game’s own cards, ${dates}. Abilities not counted. Not made by the game’s makers.`,
        path: `/tier-list/${game.key}${hash}`
    };
}

function compare(a, b) {
    const result = engine.compare(a.model, b.model, { arena: 'neutral' });
    const side = engine.outcome(result.probability);
    const percent = engine.percent(Math.abs(result.margin));
    // The same ladder as in Extreme Diff, on neutral ground.
    const grade = gradeFor(healthLeft(percent));
    const winner = side === 'draw' ? null : side === 'left' ? a : b;
    // Only published pairs have their own page. All others use the live comparison tool.
    const pair = [`${a.slug}-vs-${b.slug}`, `${b.slug}-vs-${a.slug}`].find(slug => pairs.has(slug));
    const same = a === b; // readMatchup rejects two identical slugs.
    return {
        title: winner ? `${winner.name} wins, ${LABELS[grade].toLowerCase()}` : 'It’s a draw',
        detail: !winner ? `${percent}% each.`
            : `${percent === 100 ? 'More than 99' : percent}% win chance.${grade === 'extreme' ? ' It could go either way.' : ''}`,
        matchup: `${a.name} vs ${b.name}`, photo: winner?.photo,
        foot: 'Real animals, by our own model, on neutral ground.',
        path: same ? `/stats/${a.slug}` : pair ? `/compare/${pair}` : `/compare?a=${a.slug}&b=${b.slug}`,
        label: same ? 'See animal stats' : 'See why'
    };
}

const link = (label, url) => ({ type: 2, style: 5, label, url });
export function fightMessage({ name, options = [] }) {
    const { code, name: gameName } = FIGHTS[name];
    const choices = Object.fromEntries(options.map(o => [o.name, o.value]));
    const count = choices.how_many ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > MOST) return { error: `Choose a number from 1 to ${MOST}.` };
    const animals = [];
    for (const field of ['first', 'second']) {
        if (code === '1v1' && PEOPLE.test(normal(choices[field]))) {
            return { error: `People aren’t in /1v1. Which animals could you beat? ${SITE}/could-you-beat` };
        }
        const found = matches(code, choices[field]);
        if (!found.length) {
            return { error: code === '1v1' ? 'No match for /1v1. Pick a real animal from the list.'
                : `No match in ${gameName}. Pick an animal from the list.` };
        }
        if (found.length > 1) {
            const broad = found.length > MAX_CHOICES;
            const names = found.slice(0, broad ? 3 : MAX_CHOICES).map(a => a.name).join(', ');
            return { error: `Which one? ${names}${broad ? ' and more. Type a few more letters.' : '.'}` };
        }
        animals.push(found[0]);
    }
    const result = code === '1v1' ? compare(...animals) : inGame(data.games[code], ...animals, count);
    const url = new URL(result.path, SITE);
    url.searchParams.set('utm_source', 'discord');
    url.searchParams.set('utm_medium', 'app');
    url.searchParams.set('utm_campaign', code);
    return {
        allowed_mentions: { parse: [] },
        embeds: [{
            color: 0xf6b400, author: { name: result.matchup }, title: result.title, description: result.detail,
            ...(result.photo && { thumbnail: { url: new URL(result.photo, SITE).href } }),
            footer: { text: result.foot }
        }],
        components: [{ type: 1, components: [
            link(result.label || 'Watch the fight', url.href),
            link('Add it to your Discord', 'https://play.animalbattlestats.com/add')
        ] }]
    };
}
