// node scripts/keep-counts.mjs <file.json> [until, like 2027-01-03T00:00Z]   with ABS_STREAM_KEY
//
// While the counter's share of the day is used up, what the Japanese pages count waits in our own server's memory (server/tally-relay.js), and a
// restart empties it. This takes a copy every five minutes, and when the server has started anew it puts the copy back. Once the counter takes
// numbers again it stops, because then the server hands everything on by itself.
import fs from 'node:fs';

const [, , FILE, UNTIL] = process.argv, KEY = process.env.ABS_STREAM_KEY, FROM = process.env.ABS_BACKEND || 'https://animal-battle-stats.onrender.com';
if (!FILE || !KEY) throw new Error('node scripts/keep-counts.mjs <file.json> [until], with ABS_STREAM_KEY');
const EVERY = Number(process.env.EVERY || 300000), PIECE = 200, end = UNTIL ? Date.parse(UNTIL) : Infinity;
const ask = (query, options = {}) => fetch(`${FROM}/api/tally${query}`, { signal: AbortSignal.timeout(30000), ...options, headers: { Authorization: `Bearer ${KEY}` } })
    .then((answer) => (answer.ok ? answer.json() : Promise.reject(new Error(`${answer.status}`))));
let kept = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { boot: '', waiting: {} };
const lines = (waiting) => Object.values(waiting).reduce((sum, rows) => sum + rows.length, 0);

async function look() {
    const hour = new Date(Date.now() - 3600000).toISOString().slice(0, 13); // hours before the last one don't change anymore
    let told = await ask(`?copy=${kept.boot ? hour : ''}`);
    if (told.open) return 'the counter is back, so nothing waits for long anymore';
    if (kept.boot && told.boot !== kept.boot) {
        for (const [name, rows] of Object.entries(kept.waiting)) for (let i = 0; i < rows.length; i += PIECE) {
            await ask('', { method: 'PUT', body: JSON.stringify({ piece: `${kept.boot} ${name} ${i}`, hour: name, rows: rows.slice(i, i + PIECE) }) });
        }
        console.log(new Date().toISOString(), 'the server had started anew,', lines(kept.waiting), 'lines are back');
        told = await ask('?copy=');
        kept = { boot: told.boot, waiting: {} };
    }
    kept = { boot: told.boot, at: new Date().toISOString(), waiting: { ...kept.waiting, ...told.waiting } };
    fs.writeFileSync(FILE, JSON.stringify(kept));
    return '';
}

while (Date.now() < end) {
    const over = await look().catch((error) => { console.log(new Date().toISOString(), 'no answer:', error.message); return ''; });
    if (over) { console.log(over); break; }
    await new Promise((done) => setTimeout(done, EVERY));
}
