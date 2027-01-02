// Build-time only. The exports and the file they produce never travel to the browser.
import { readFileSync } from 'node:fs';
import { getAnimal, matchup, oddsInWords } from './catalog.js';
import { MATCHUP_PAGES } from './rank-places.js';
import { pairSlug } from './matchups.js';

const number = n => n.toLocaleString('en-US');
const list = new Intl.ListFormat('en-GB');
const month = date => new Date(date).toLocaleString('en-US', { timeZone: 'UTC', month: 'long' });
function range(from, to) {
    const start = month(from) + ' ' + Number(from.slice(8));
    const year = to.slice(0, 4);
    if (from === to) return start + ', ' + year;
    const left = from.startsWith(year) ? start : start + ', ' + from.slice(0, 4);
    const right = from.slice(0, 7) === to.slice(0, 7) ? '' : month(to) + ' ';
    return left + ' to ' + right + Number(to.slice(8)) + ', ' + year;
}

function pickSentence({ slug, sent, won, lost, draw, hp }) {
    const intro = `Players sent the ${getAnimal(slug).name} into ${number(sent)} fights of our daily game.`;
    if (won === sent) return intro + ` It won all ${number(sent)}` + (hp ? `, with ${hp} HP left on average.` : '.');
    const outcomes = [['won', won], ['lost', lost], ['drew', draw]].filter(([, n]) => n);
    const result = outcomes.length === 1 ? outcomes[0][0] + ' all of them'
        : list.format(outcomes.map(([verb, n]) => verb + ' ' + number(n)));
    return intro + ' It ' + result + (won && hp ? `, with ${hp} HP left on average when it won.` : '.');
}

function ranking(best, note) {
    const [first, second, third] = best;
    if (!first) return null;
    const score = row => row.won === row.sent ? 'all ' + number(row.sent) : number(row.won) + ' of ' + number(row.sent);
    let a = `The ${first.name} won ${score(first)} fights our players sent it into.`;
    if (second) a += ` The ${second.name} won ${score(second)}` + (third ? `, the ${third.name} ${score(third)}.` : '.');
    return { id: 'player-picks', q: 'Which animal wins most when people choose?', a, note, animals: best.slice(0, 3).map(r => r.slug), sources: [] };
}

const pages = new Set(MATCHUP_PAGES.map(p => p.slug));
export function playerPicks(data) {
    if (!(data?.picks >= 2000)) return null;
    const { picks, players, from, to, compare } = data;
    const note = `${number(picks)} picks by ${number(players)} players with an account, ${range(from, to)}. Who wins comes from our own numbers.`;
    const animals = data.animals.map(row => ({ ...row, name: getAnimal(row.slug).name }));
    const trusted = animals.filter(a => a.won * 100 <= a.sent * 65 && a.lost)
        .sort((a, b) => b.lost - a.lost || b.sent - a.sent).slice(0, 5);
    const best = [...animals].sort((a, b) => b.won / b.sent - a.won / a.sent || b.sent - a.sent).slice(0, 5);
    const lead = trusted[0];
    const more = lead && lead.slug === data.most ? ', more than any other animal,' : '';
    const tier = lead && {
        heading: `The most overrated animal? The ${lead.name.replace(/ (\w+)$/, word => word.toLowerCase())}`,
        intro: `In our daily game you see one animal and send another one to beat it. Players sent the ${lead.name} ${number(lead.sent)} times${more} and it lost ${number(lead.lost)} of those fights.`,
        trusted, best, note,
        hardest: data.opponents.map(({ slug, fights, beaten, top, times }) => ({
            slug, name: getAnimal(slug).name,
            result: beaten ? `Only ${number(beaten)} of ${number(fights)} beat it.` : `Nobody beat it in ${number(fights)} fights.`,
            most: top && `Most sent: ${list.format(top.map(s => getAnimal(s).name))} (${number(times)} of ${number(fights)}${top.length > 1 ? ' each' : ''}).`
        }))
    };

    const profiles = new Map(animals.map(row => [row.slug, { sent: pickSentence(row), rivals: [] }]));
    const popular = [];
    for (const { a, b, fights } of compare.pairs) {
        const left = getAnimal(a), right = getAnimal(b);
        const slug = pairSlug(left, right);
        const page = pages.has(slug) && '/compare/' + slug;
        // An unlisted pair can still open directly in the simulator.
        const href = page || `/compare?a=${a}&b=${b}`;
        for (const [one, other] of [[left, right], [right, left]]) {
            if (!profiles.has(one.slug)) profiles.set(one.slug, { rivals: [] });
            const { rivals } = profiles.get(one.slug);
            if (rivals.length < 3) rivals.push({ href, label: 'the ' + other.name });
        }
        if (popular.length === 12 || [a, b].includes('african-lion') && [a, b].includes('siberian-tiger')) continue;
        const { winner, odds, draw } = matchup(left, right);
        popular.push({
            a: left, b: right, href, page: Boolean(page), fights, name: left.name + ' vs ' + right.name, count: 'Checked ' + number(fights) + ' times',
            result: draw ? 'Our simulator calls it a draw.' : `The ${winner.name} wins ${oddsInWords(odds)} of 100.`
        });
    }
    // Visitors choose the twelve. The number beside each fight sets the order people see.
    popular.sort((x, y) => y.fights - x.fights);
    for (const { rivals } of profiles.values()) {
        rivals.forEach((rival, i) => {
            rival.before = !i ? 'In our simulator people check it most against ' : i === rivals.length - 1 ? ' and ' : ', ';
        });
    }
    return {
        profiles, tier, question: ranking(best, note), popular,
        heading: 'The animal matchups people check most',
        intro: `Out of ${number(compare.fights)} fights we counted on this page since ${month(compare.from)} ${compare.from.slice(0, 4)}.`
    };
}

export function readPicks(file = 'data/player-picks.json') {
    let text;
    try { text = readFileSync(file, 'utf8'); }
    catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
    return playerPicks(JSON.parse(text));
}
export const picks = readPicks();
