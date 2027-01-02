// Only the sentences that settle an animal's size, speed and age, two or three of each, so a block can be read at once.
//   node scripts/more-animals/facts-short.mjs <facts folder> A|B|C|D     writes profiles/<letter>/facts.txt
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , from, letter] = process.argv;
const BLOCKS = { A: [0, 200], B: [200, 350], C: [350, 500], D: [500, 650] };
const [start, end] = BLOCKS[letter];
const list = JSON.parse(readFileSync(new URL('list.json', import.meta.url), 'utf8')).slice(start, end);
const found = new Map();
for (let n = Math.floor(start / 50) + 1; n <= Math.ceil(end / 50); n++) {
    for (const one of JSON.parse(readFileSync(join(from, n + '.json'), 'utf8')).animals) found.set(one.slug, one);
}
const KINDS = {
    weight: /\b\d[\d,.]*\s?(?:kg|kilograms?|g|grams?|mg|t|tonnes?|lb|pounds?|oz)\b/i,
    length: /\b(?:long|length|measures?|wingspan|shell|diameter|wide|grows?)\b[^.]*\d[^.]*\b(?:cm|mm|m|metres?|meters?|centimetres?|centimeters?|ft|in)\b|\b\d[\d,.]*\s?(?:cm|mm|m|metres?|meters?|ft)\b[^.]*\b(?:long|length|wingspan)\b/i,
    height: /\b(?:tall|height|shoulder|withers|stands?)\b/i,
    speed: /\bkm\/h\b|\bmph\b|\bm\/s\b|kilomet(?:re|er)s per hour/i,
    age: /\b(?:live|lives|lived|lifespan|life span|longevity|life expectancy)\b[^.]*\byears?\b|\b(?:live|lives|lifespan|longevity)\b[^.]*\b(?:days|weeks|months)\b/i,
    bite: /\bbite (?:force|strength)|\bpsi\b|\bnewtons?\b/i
};
const GOOD = /^(?:lead|description|size|appearance|characteristics|physical|anatomy|morphology|biology|identification|features|weight|speed|longevity|lifespan|life)/i;
const BAD = /newborn|at birth|neonat|hatchling|\beggs?\b|\bpups?\b|calves|\bcubs?\b|\blitter|fossil|extinct|prehistoric|per day|daily|home range|territor|density|altitude|elevation|above sea|depth|deep|temperature|prey weigh|harvest|catch of|tonnes of|million|price|\bprey|exploited|\bdiet|\bfeeds? on|\bkills?\b|\btaken\b/i;
const score = (heading, text, kind) => (GOOD.test(heading) ? 3 : -3) + (/\badult|\bmales?\b/i.test(text) ? 2 : 0) + (/average|mean|typical|usually|generally|normally|range/i.test(text) ? 1 : 0)
    + (kind === 'weight' && /weigh|mass|weight/i.test(text) ? 3 : 0) - (BAD.test(text) ? 4 : 0) - (/record|largest ever|exceptional|up to/i.test(text) ? 1 : 0) - (text.length > 420 ? 1 : 0);
const out = [];
let bare = 0;
list.forEach((animal, i) => {
    const one = found.get(animal.slug);
    out.push(`\n## ${start + i} ${animal.name} (${animal.species}) ${animal.kind}, ${animal.arena}`);
    if (!one) { out.push('no facts'); bare++; return; }
    let any = 0;
    for (const article of one.articles || []) {
        const taken = new Set();
        const rows = [];
        for (const [kind, form] of Object.entries(KINDS)) {
            const best = article.sentences.filter(({ text }) => form.test(text)).map((s) => [score(s.heading, s.text, kind), s]).filter(([n]) => n > 0)
                .sort((a, b) => b[0] - a[0]).slice(0, kind === 'weight' || kind === 'length' ? 3 : 1);
            for (const [, s] of best) if (!taken.has(s.text)) { taken.add(s.text); rows.push(`${kind} [${s.heading}] ${s.text.slice(0, 420)}`); }
        }
        if (rows.length) out.push(article.permalink, ...rows);
        any += rows.length;
    }
    for (const item of one.items || []) {
        const sizes = item.measurements;
        if (sizes && Object.keys(sizes).length) out.push(item.url + ' ' + JSON.stringify(sizes).slice(0, 320));
    }
    if (!any) bare++;
});
const folder = new URL('profiles/' + letter + '/', import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('facts.txt', folder), out.join('\n').trim() + '\n');
writeFileSync(new URL('BLOCK.txt', folder), `Block ${letter}: list rows ${start} to ${end - 1}\n`);
console.log(`${letter}: ${list.length} animals, ${Math.round(out.join('\n').length / 1024)} KB, ${bare} without a usable sentence`);
