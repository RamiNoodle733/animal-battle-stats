// node scripts/build-ja-beat-counts.mjs [ja|ar] [saved-response.json]
// One snapshot at build time, never a request from each guest (docs/tally.md).
import { readFileSync, writeFileSync } from 'node:fs';
import { comparison } from '../astro/src/lib/ja-beat.mjs';

const args = process.argv.slice(2);
const lang = ['ja', 'ar'].includes(args[0]) ? args.shift() : 'ja';
const url = 'https://animalbattlestats.com/api/tally?beat' + (lang === 'ar' ? '=ar' : '');
const { days } = args.length ? JSON.parse(readFileSync(args[0], 'utf8')) : await (await fetch(url)).json();
const all = Object.fromEntries(Array.from({ length: 11 }, (_, i) => {
    const name = lang + '_beat_p' + i * 10;
    return [name, days.all[name] ?? 0];
}));
const rounds = Object.values(all).reduce((sum, n) => sum + n, 0);
if (comparison({ all }, 0, lang, 1000) === null) throw new Error('Only ' + rounds + ' rounds');
writeFileSync(new URL('../data/' + lang + '-beat.json', import.meta.url), JSON.stringify({ days: { all } }, null, 2) + '\n');
console.log(rounds + ' rounds: ' + Object.values(all).join(' '));
