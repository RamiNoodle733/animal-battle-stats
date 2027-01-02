// How sure of themselves everybody was in 勝てる気がする。, added up over all days, into data/ja-beat.json. Every guest compares with this file and
// asks our server nothing (docs/tally.md). The shares hardly move from a thousand rounds on, so now and then is enough.
//   node scripts/build-ja-beat-counts.mjs            reads https://animalbattlestats.com/api/tally?beat
//   node scripts/build-ja-beat-counts.mjs t.json     or an answer of it that was saved before
import { readFileSync, writeFileSync } from 'node:fs';

const from = process.argv[2];
const { days } = from ? JSON.parse(readFileSync(from, 'utf8')) : await (await fetch('https://animalbattlestats.com/api/tally?beat')).json();
const all = Object.fromEntries(Array.from({ length: 11 }, (_, i) => ['ja_beat_p' + i * 10, days.all['ja_beat_p' + i * 10] || 0]));
const rounds = Object.values(all).reduce((sum, n) => sum + n, 0);
if (rounds < 1000) throw new Error('Only ' + rounds + ' rounds');
writeFileSync(new URL('../data/ja-beat.json', import.meta.url), JSON.stringify({ days: { all } }, null, 2) + '\n');
console.log(rounds + ' rounds: ' + Object.values(all).join(' '));
