// node scripts/ja-gaps.mjs [game day in Japan]
import { dateAt } from '../lib/game-day.mjs';
import { bookFor } from '../lib/rare.js';
import { gapName } from '../astro/src/lib/ja-gaps.mjs';
import { makeTongue } from '../astro/src/lib/rare-abroad.mjs';
import game from '../data/rare/abroad/ja/game.json' with { type: 'json' };

const rules = makeTongue('ja', game, game.count);
function missing(word) {
    // No question is saved. Ask for the first kana. Even a 'no' means the book knows the animal.
    const id = word[0] === 'ー' ? 'long' : word[0];
    return rules.judge(id, word, bookFor(word, id, 'ja')).is === 'unknown';
}

export async function main([day = String(dateAt(Date.now(), -540)), ...rest], log = console.log) {
    if (rest.length || !/^(0|[1-9]\d{0,8})$/.test(day)) throw new Error('Usage: node scripts/ja-gaps.mjs [game day]');
    const key = process.env.ABS_STREAM_KEY;
    if (!/^[0-9a-f]{48}$/.test(key)) throw new Error('Set ABS_STREAM_KEY to the stream key.');
    const reply = await fetch('https://animalbattlestats.com/api/tally?gaps=' + day, {
        headers: { Authorization: 'Bearer ' + key }, redirect: 'error'
    });
    if (!reply.ok) throw new Error(`Day ${day}: HTTP ${reply.status}`);
    const counts = await reply.json();
    const rows = Object.entries(counts).filter(([word, n]) => gapName(word) && Number.isSafeInteger(n) && n > 0 && missing(word));
    rows.sort(([a, n], [b, m]) => m - n || a.localeCompare(b, 'ja'));
    log(`Day ${day} in Japan, ${rows.length} unknown names (sampled rounds)`);
    for (const [word, n] of rows) log(n + '\t' + word);
}

if (import.meta.main) await main(process.argv.slice(2));
