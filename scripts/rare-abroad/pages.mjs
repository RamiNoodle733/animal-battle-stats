// The pages of the everyday words that Wikidata doesn't lead to: "Schleiereule" stands on another item than the English "Barn owl".
// Asks each language's Wikipedia by title and writes got/pages.json: { de: { "Barn owl": [id, title] } }. One request at a time.
//   node scripts/rare-abroad/pages.mjs [codes]
import fs from 'node:fs';
import { cache, here, ours, root } from './where.mjs';
import { flat } from '../../astro/src/lib/rare-abroad.mjs';
const read = (file, or) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { if (or !== undefined) return or; throw error; } };
const wait = (ms) => new Promise((go) => setTimeout(go, ms)), file = `${cache}/got/pages.json`, got = read(file, {});
const { names } = read(`${cache}/got/labels.json`), looks = read(`${cache}/got/looks.json`), en = await import('../../astro/src/lib/rare.mjs'), byName = new Map(ours().map((one) => [en.keyOf(one.n), one]));
const codes = process.argv.slice(2).length ? process.argv.slice(2) : ['de', 'es', 'fr', 'it', 'pl', 'pt'];
for (const code of codes) {
    const { names: fighters, general } = read(`${root}/data/tongues/${code}.json`), ask = new Map(), said = new Map(), mineTitles = read(`${here}/fix/${code}.json`, {}).pages || {};
    for (const [word, { name }] of [...Object.entries(fighters).map(([slug, one]) => [slug.replace(/-/g, ' '), one]), ...Object.entries(general)]) {
        const mine = byName.get(en.keyOf(word)); if (mine && looks[code][mine.q] > 0 && names[mine.q]?.[code]?.[1]) continue;
        const title = mineTitles[word] || name; ask.set(title[0].toUpperCase() + title.slice(1), word); said.set(word, name);
    }
    got[code] = {}; const titles = [...ask.keys()];
    for (let i = 0; i < titles.length; i += 50) {
        const body = new URLSearchParams({ action: 'query', titles: titles.slice(i, i + 50).join('|'), redirects: '1', prop: 'pageprops', ppprop: 'wikibase_item|disambiguation', format: 'json', formatversion: '2' });
        for (let turn = 0; turn < 8; turn += 1) {
            const answer = await fetch(`https://${code}.wikipedia.org/w/api.php`, { method: 'POST', headers: { 'user-agent': 'animal-names-check/1.0', 'content-type': 'application/x-www-form-urlencoded' }, body }), text = await answer.text();
            if (!answer.ok || !text.startsWith('{')) { await wait(1000 * Math.max(Number(answer.headers.get('retry-after')) || 0, 4 * (turn + 1))); continue; }
            const { query } = JSON.parse(text), pages = new Map(query.pages.map((page) => [page.title, page])), to = new Map([...(query.normalized || []), ...(query.redirects || [])].map((one) => [one.from, one.to]));
            for (const title of titles.slice(i, i + 50)) { let at = title; for (let k = 0; k < 4 && to.has(at); k += 1) at = to.get(at); const page = pages.get(at); if (page && !page.missing && page.pageprops?.wikibase_item && page.pageprops.disambiguation === undefined) got[code][ask.get(title)] = [page.pageprops.wikibase_item, at, said.get(ask.get(title))]; }
            break;
        }
        await wait(1200);
    }
    console.log(code, 'asked', titles.length, 'found', Object.keys(got[code]).length, '| without a page', titles.filter((title) => !got[code][ask.get(title)]).join(', '));
    fs.writeFileSync(file, JSON.stringify(got));
}
