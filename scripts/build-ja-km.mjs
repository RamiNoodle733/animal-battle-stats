// How far the finished rounds of the Japanese road game got, added up over all days our counter still knows, into data/ja-km.json.
//   node scripts/build-ja-km.mjs            reads https://animalbattlestats.com/api/tally
//   node scripts/build-ja-km.mjs t.json     or an answer of it that was saved before
import { readFileSync, writeFileSync } from 'node:fs';
import { STEPS } from '../astro/src/lib/ja-km.mjs';

const from = process.argv[2];
const { days } = from ? JSON.parse(readFileSync(from, 'utf8')) : await (await fetch('https://animalbattlestats.com/api/tally')).json();
const steps = Array.from({ length: STEPS }, (_, i) => Object.values(days).reduce((sum, day) => sum + (day['ja_km' + i] || 0), 0));
const until = Object.keys(days).filter((day) => steps.some((_, i) => days[day]['ja_km' + i])).sort().at(-1) || '';
writeFileSync(new URL('../data/ja-km.json', import.meta.url), JSON.stringify({ until, rounds: steps.reduce((a, b) => a + b, 0), steps }, null, 2) + '\n');
console.log(steps.join(' '));
