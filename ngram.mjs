// How often each name stands in English books (Google Books Ngram Viewer, corpus "en", 2018 to 2022). One of eight machines takes every eighth request.
import fs from 'node:fs';
const [part, of] = process.argv.slice(2).map(Number), all = JSON.parse(fs.readFileSync('names.json', 'utf8')), out = {}, groups = [];
for (let i = 0; i < all.length; i += 12) groups.push(all.slice(i, i + 12));
const mine = groups.filter((_, i) => i % of === part), wait = (ms) => new Promise((done) => setTimeout(done, ms)); let failed = 0;
const bare = (text) => text.toLowerCase().replace(/_noun$/, '').replace(/[^\p{L}\p{N}]/gu, '');
for (const group of mine) {
    const url = `https://books.google.com/ngrams/json?content=${encodeURIComponent(group.join(','))}&year_start=2018&year_end=2022&corpus=en&smoothing=0`;
    for (let turn = 0; ; turn += 1) {
        const answer = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; word-list)' } }).catch(() => null);
        if (answer?.ok) {
            const got = await answer.json();
            for (const ask of group) out[ask] = 0;
            for (const { ngram, timeseries } of got) { const capital = /^\p{Lu}/u.test(ngram), ask = group.find((one) => bare(one) === bare(ngram) && /^\p{Lu}/u.test(one) === capital); if (ask) out[ask] = timeseries.reduce((a, b) => a + b, 0) / timeseries.length; else console.log('?', ngram); }
            break;
        }
        if (turn > 5) { failed += 1; console.log('gave up', answer?.status, group[0]); break; }
        await wait(answer?.status === 429 ? 20000 * (turn + 1) : 3000);
    }
    await wait(1500);
}
fs.mkdirSync('out', { recursive: true }); fs.writeFileSync(`out/ngram-${part}.json`, JSON.stringify(out)); console.log(Object.keys(out).length, 'names,', failed, 'requests failed');
