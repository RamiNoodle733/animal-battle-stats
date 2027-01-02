#!/usr/bin/env node
// Only public aggregates cross from the two exports into the site.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import metrics from '../lib/animal-metrics.js';
import { bothNames, NEVER_OURS } from '../astro/src/lib/extreme-diff.mjs';

const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const roster = new Set(read(new URL('../animal_stats.json', import.meta.url)).map(a => metrics.slugify(a.name)));
const allowed = slug => roster.has(slug) && slug !== 'human' && !NEVER_OURS.includes(slug) && bothNames(slug).at(-1) === slug;
const count = n => Number.isSafeInteger(n) && n >= 0;
const bySlug = (a, b) => a.slug.localeCompare(b.slug, 'en');
function dates({ from, to }) {
    for (const day of [from, to]) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(day).toISOString().slice(0, 10) !== day) throw Error('Invalid export date');
    }
    if (from > to) throw Error('Reversed export dates');
    return { from, to };
}

export function buildPlayerPicks(send, fight) {
    const { picks, animals, opponents } = send.both;
    const players = send.players_with_account;
    const { visitors, fights } = fight;
    if (![picks, players, visitors, fights].every(count)) throw Error('Invalid export totals');
    const records = [];
    let sentTotal = 0, foughtTotal = 0;
    for (const [slug, row] of Object.entries(animals)) {
        const { sent, won, lost, draw, hp_left_when_won: hp } = row;
        if (![sent, won, lost, draw, row.players].every(count) || won + lost + draw !== sent ||
            row.players > sent || (won && !(Number.isFinite(hp) && hp >= 0 && hp <= 100))) throw Error('Invalid pick record');
        sentTotal += sent;
        if (allowed(slug) && sent >= 20 && row.players >= 5) records.push({ slug, sent, won, lost, draw, hp: won ? Math.round(hp) : null });
    }
    records.sort(bySlug);
    const eligible = new Set(records.map(a => a.slug));
    const most = records.find(a => Object.entries(animals).every(([slug, b]) => slug === a.slug || b.sent < a.sent));
    const foes = [];
    for (const [slug, row] of Object.entries(opponents)) {
        const { fights, beaten, most_sent_times: times } = row;
        if (![fights, beaten, times].every(count) || beaten > fights || times > fights) throw Error('Invalid opponent record');
        foughtTotal += fights;
        if (!allowed(slug) || fights < 20) continue;
        const top = [row.most_sent, ...row.also_that_often].filter(s => eligible.has(s)).sort();
        foes.push({ slug, fights, beaten, ...(top.length && times ? { top, times } : {}) });
    }
    if (sentTotal !== picks || foughtTotal !== picks) throw Error('Pick and opponent totals must match the export');
    foes.sort((a, b) => a.beaten / a.fights - b.beaten / b.fights || b.fights - a.fights || bySlug(a, b));

    // This export omits long-tail pairs. Its overall count cannot be reconstructed by adding the rows.
    const seen = new Set(fight.animals.filter(a => allowed(a.slug) && count(a.visitors) && a.visitors >= 5).map(a => a.slug));
    const pairs = fight.pairs.filter(({ a, b, visitors, fights }) =>
        a !== b && seen.has(a) && seen.has(b) && count(visitors) && visitors >= 5 && count(fights) && fights >= visitors)
        .map(({ a, b, fights, visitors }) => ({ a, b, fights, visitors }))
        .sort((x, y) => y.visitors - x.visitors || y.fights - x.fights || x.a.localeCompare(y.a, 'en') || x.b.localeCompare(y.b, 'en'));
    return {
        ...dates(send), picks, players, most: most?.slug ?? null, animals: records, opponents: foes,
        compare: { ...dates(fight), fights, visitors, pairs: pairs.map(({ a, b, fights }) => ({ a, b, fights })) }
    };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const [send, fight] = process.argv.slice(2);
    if (!send || !fight) throw Error('Usage: node scripts/build-player-picks.mjs SEND.json FIGHT.json');
    const result = buildPlayerPicks(read(send), read(fight));
    writeFileSync(new URL('../data/player-picks.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
    console.log(`Wrote ${result.picks} picks, ${result.animals.length} records, ${result.opponents.length} opponents and ${result.compare.pairs.length} pairs.`);
}
