// What people type, against the finished files: which right answers are refused? node typed.mjs [codes…]
import fs from 'node:fs';
import { cache, here, root } from './where.mjs';

const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const { ABROAD, makeTongue } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
export function open(code) {
    const dir = `${root}/data/rare/abroad/${code}`, game = read(`${dir}/game.json`), T = makeTongue(code, game, game.count);
    const file = (l) => (fs.existsSync(`${dir}/names/${l}.json`) ? read(`${dir}/names/${l}.json`) : { animals: [], names: [] });
    const cache = new Map(); const one = (l) => { if (!cache.has(l)) cache.set(l, file(l)); return cache.get(l); };
    const ask = (id, typed) => { const f = T.filesFor(typed, id); return f.length ? T.judge(id, typed, T.bookOf(...f.map(one))) : { is: 'unknown' }; };
    return { T, game, ask };
}
if (process.argv[1].endsWith('typed.mjs')) for (const code of process.argv.slice(2).length ? process.argv.slice(2) : ABROAD) {
    const { T, ask } = open(code), typed = read(`${here}/typed/${code}.json`); let all = 0; const no = {}, points = [], slip = [];
    for (const [id, list] of Object.entries(typed)) for (const word of list) {
        const at = id === 'plain' ? 'plain' : id; const question = id === 'plain' ? T.keyOf(word)[0] : id.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace('ł', 'l');
        if (id === 'plain' && !/[a-z]/.test(question)) continue; all += 1; const start = Date.now(); const got = ask(question, word); points.push(Date.now() - start);
        if (got.is !== 'yes') (no[at] ??= []).push(`${word}${got.is === 'no' ? ' (NO)' : got.is === 'unknown' ? '' : ` (${got.is})`}`); else if (got.slip) slip.push(`${word}>${got.name}`);
    }
    const bad = Object.values(no).flat().length;
    console.log(`== ${code}: ${all} answers, refused ${bad} (${Math.round(bad / all * 100)}%), slowest ${Math.max(...points)} ms`);
    fs.writeFileSync(`${cache}/${code}/refused.txt`, Object.entries(no).map(([id, list]) => `${id}: ${list.join(', ')}`).join('\n')); fs.writeFileSync(`${cache}/${code}/slips.txt`, slip.join('\n'));
    console.log(Object.entries(no).map(([id, list]) => `${id}: ${list.join(', ')}`).join('\n').slice(0, Number(process.env.MAX || 3500)));
}
