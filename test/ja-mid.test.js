'use strict';

const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { registerHooks } = require('node:module');
const engine = require('../js/battle-engine.js');
const { rankAnimals } = require('../lib/animal-metrics.js');
const { toModel } = require('../astro/src/scripts/fighter.js');
const { makeTongue } = require('../astro/src/lib/tongue-finder.mjs');
const { NEVER_OURS } = require('../astro/src/lib/extreme-diff.mjs');
const { midness } = require('../astro/src/lib/most-mid.mjs');
const { allowed, certificate, closest, isPerson, meant, quick, shareMessage, standings } = require('../astro/src/lib/ja-mid.mjs');
const { chances, enter } = require('../astro/src/lib/ja-mid-count.mjs');
const award = require('../data/most-mid.json');
const book = require('../data/tongues/ja.json');
const copy = require('../data/tongues/small/ja-mid.json');
const read = file => fs.readFileSync(file, 'utf8');
const out = process.env.JA_MID_DIST || 'dist';
const path = '/ja/most-mid';
const rows = standings(award.table);
const cards = new Map();
let animals, sums, fitSize, remarkLines;

before(async () => {
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json') && !fs.existsSync('.cache/image-variants/manifest.json')) {
                const source = 'export default new Proxy({}, { get: (_, s) => ({ width: 512, height: 512, variants: [{ src: "/images/animals/v/" + s + "-0123456789-512.webp", width: 512 }] }) })';
                return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
            }
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        ({ fitSize, remarkLines } = await import('../astro/src/scripts/ja-mid-picture.js'));
        const first = await (await import('../astro/src/pages/data/animals-lite.json.js')).GET().json();
        const more = await (await import('../astro/src/pages/data/animals-more-[code].json.js')).GET({ params: { code: 'ja' } }).json();
        sums = chances(award.table, first);
        animals = new Map([...first.map(a => ({ ...a, en: a.n, n: book.names[a.s].name })), ...more.map(a => ({ ...a, r: 1000 }))].map(a => [a.s, a]));
        for (const [slug, animal] of animals) {
            const row = rows.find(r => r.slug === slug) || await enter(animal, award.table, sums, animals);
            cards.set(slug, certificate(row, animal.n, copy));
        }
    } finally { hooks.deregister(); }
});

// Independent complete round robin, using the uncompressed catalogue for the original animals.
function recount(extra) {
    const traits = engine.traitIndex(require('../data/battle-traits.json'));
    const field = rankAnimals(require('../animal_stats.json')).filter(a => !award.doubles.some(([s]) => s === a.slug))
        .map(a => ({ ...a, special: a.special ?? a.special_attack, traits: traits.traitsFor(a.name) }));
    if (extra) field.push({ ...toModel({ ...extra, n: extra.en }), slug: extra.s });
    const results = field.map(({ slug }) => ({ slug, won: 0, lost: 0, drawn: 0, chance: 0 }));
    for (let i = 0; i < field.length; i++) for (let j = i + 1; j < field.length; j++) {
        const { probability } = engine.compare(field[i], field[j]);
        const outcome = engine.outcome(probability);
        results[i].chance += probability;
        results[j].chance += 1 - probability;
        results[i][outcome === 'draw' ? 'drawn' : outcome === 'left' ? 'won' : 'lost']++;
        results[j][outcome === 'draw' ? 'drawn' : outcome === 'right' ? 'won' : 'lost']++;
    }
    const points = a => a.won + .5 * a.drawn;
    return results.sort((a, b) => points(b) - points(a) || b.chance - a.chance);
}

test('every record and tie breaker matches the award, including hidden opponents', () => {
    assert.equal(award.model, engine.VERSION);
    assert.equal(award.fights, 345 * 344 / 2);
    assert.equal(award.animals, 345);
    const all = recount();
    assert.deepEqual(all.map(a => [a.slug, a.won, a.lost, a.drawn]), award.table);
    assert.deepEqual(all.map(a => a.chance), sums);
    assert.equal(cards.size, require('../animal_stats.json').length + require('../data/more-animals.json').length);
    for (const [slug, card] of cards) {
        const { won, lost, drawn, total, place, record, percent, name, rank } = card;
        assert.equal(total, award.table.some(([s]) => s === slug) ? 345 : 346);
        assert.equal(won + lost + drawn, total - 1, slug);
        assert.ok(place > 0 && place <= total);
        assert.equal(percent, midness(place, total));
        assert.equal(record, won + '勝' + lost + '敗' + (drawn ? drawn + '分' : ''));
        assert.equal(rank, '強さは' + total + '種中' + place + '位');
        assert.ok(name && animals.get(slug).m && animals.get(slug).i && card.line && card.seal, slug);
        assert.doesNotMatch(card.words, /[a-z{}]/i);
    }
    assert.deepEqual(closest(rows).map(r => r.place), [173, 172, 174, 171, 175, 170, 176, 169, 177, 168]);
    assert.deepEqual(['megalodon', 'alpaca', 'mosquito'].map(s => cards.get(s).percent), [0, 100, 0]);
    assert.equal(new Set([...cards.values()].map(c => c.seal)).size, 9);
});

test('ten insertions including both second names match full 346-animal counts', () => {
    for (const slug of ['python', 'anaconda', 'dog', 'cow', 'chicken', 'duck', 'penguin', 'shiba-inu', 'chihuahua', 'dobermann']) {
        const all = recount(animals.get(slug));
        const at = all.findIndex(r => r.slug === slug);
        assert.equal(all.length, 346);
        const { won, lost, drawn, place, later } = cards.get(slug);
        assert.deepEqual([place, won, lost, drawn, later], [at + 1, all[at].won, all[at].lost, all[at].drawn, true], slug);
    }
});

test('names, aliases, kana and breeds work, unknown and excluded animals cannot yield a certificate', () => {
    const roster = [...animals.values()].filter(a => allowed(a.s));
    const { lookUp } = makeTongue(roster, book, 'ja');
    assert.deepEqual([...animals.keys()].filter(s => !allowed(s)).sort(), [...NEVER_OURS].sort());
    for (const animal of roster) assert.equal(lookUp(animal.n, true).found[0].s, animal.s, animal.n);
    for (const [query, slug] of [['かぴばら', 'capybara'], ['猫', 'house-cat'], ['わんこ', 'dog'], ['しばいぬ', 'shiba-inu'], ['柴犬', 'shiba-inu'], ['あるぱか', 'alpaca']]) {
        assert.equal(lookUp(query, true).found[0].s, slug);
    }
    for (const query of ['該当なし', ...NEVER_OURS.map(s => book.names[s].name)]) assert.deepEqual(lookUp(query, true).found, []);
    for (const slug of [...quick, ...closest(rows).map(r => r.slug), rows[0].slug, rows.at(-1).slug]) assert.ok(allowed(slug));
    assert.match(read('astro/src/scripts/ja-mid.js'), /if \(!allowed\(slug\)\) return/);
});

test('a certificate only goes to the animal somebody meant', () => {
    const { lookUp } = makeTongue([...animals.values()].filter(a => allowed(a.s)), book, 'ja');
    const got = text => meant(text, lookUp(text, true))?.s;
    for (const [text, slug] of [['カピバラ', 'capybara'], ['かぴばら', 'capybara'], ['柴犬', 'shiba-inu']]) assert.equal(got(text), slug);
    // Accept only the matching species. Longer partial matches must not win before the photo arrives.
    for (const [text, slug] of Object.entries({ メジロ: 'white-eye', タイ: 'red-sea-bream', アジ: 'horse-mackerel',
        カツオ: 'skipjack-tuna', ブリ: 'yellowtail', ヤマガラ: 'varied-tit', シマエナガ: 'long-tailed-tit',
        コツメカワウソ: 'small-clawed-otter', 文鳥: 'java-sparrow', メンダコ: 'flapjack-octopus',
        チンアナゴ: 'garden-eel', イワトビペンギン: 'rockhopper-penguin', ダンゴムシ: 'pill-bug' })) {
        assert.equal(got(text), animals.has(slug) ? slug : undefined, text);
    }
    for (const text of ['オニ', 'カツオムシ']) assert.equal(got(text), undefined, text);
    for (const text of ['人間', 'ヒト', 'にんげん']) assert.ok(isPerson(text), text);
    assert.ok(!isPerson('ヒトコブラクダ'));
});

test('numbers in the headline, instructions and individual lines are true', () => {
    assert.equal(copy.intro, award.animals + '種で総当たり、' + award.fights.toLocaleString('en-US') + '試合。');
    assert.ok(copy.description.includes(copy.intro) && copy.description.endsWith(cards.get('alpaca').record + '。'));
    assert.ok(copy.headline.includes(cards.get('alpaca').name));
    assert.deepEqual([copy.top, copy.later, ...copy.notes].join('').match(/\d+/g), ['10', '345', '345', '1', '1']);
    assert.ok(Object.keys(copy.remarks).length >= 40);
    for (const [slug, line] of Object.entries(copy.remarks)) {
        assert.doesNotMatch(line, /\d/);
        const card = cards.get(slug);
        assert.ok(card);
        for (const [, n, unit] of card.line.matchAll(/(\d+)(勝|敗|位|回)/g)) {
            assert.equal(+n, card[{ 勝: 'won', 敗: 'lost', 位: 'place', 回: 'drawn' }[unit]], slug);
        }
    }
    const score = s => cards.get(s).won + cards.get(s).drawn / 2;
    const place = s => cards.get(s).place;
    assert.equal(score('boa-constrictor') - score('alpaca'), .5);
    assert.equal(place('alpaca') - place('ethiopian-wolf'), 2);
    assert.equal(cards.get('otter').lost, cards.get('capybara').lost);
    assert.ok(place('sea-otter') < place('otter'));
    assert.equal(place('siberian-tiger'), place('bengal-tiger') + 1);
    assert.ok(place('bengal-tiger') < place('african-lion'));
    assert.equal(cards.get('badger').record, cards.get('steller-s-sea-eagle').record);
    assert.equal(cards.get('raccoon').record, cards.get('red-fox').record);
    for (const slug of ['duck', 'bobcat']) assert.equal(cards.get(slug).drawn, 0);
    assert.equal(cards.get('mosquito').lost, 344);
    assert.equal(cards.get('honey-badger').won, 200);
    assert.ok(place('kangaroo') < place('alpaca') && place('gorilla') < place('alpaca'));
    assert.ok(place('emperor-penguin') < place('alpaca') && place('cheetah') < place('alpaca'));
    assert.ok(place('japanese-macaque') - place('alpaca') === 6);
    assert.equal(cards.get('shiba-inu').percent, 97);
    assert.ok(score('coyote') > 172 && cards.get('bobcat').percent > 95);
    assert.equal(cards.get('megalodon').won, 344);
});

test('the picture keeps each name inside the paper and each remark on at most two lines', () => {
    const measure = (text, size = 1) => [...text].length * size;
    assert.equal(fitSize('abc', 54, 720, measure), 54);
    assert.equal(fitSize('a'.repeat(20), 54, 720, measure), 36);
    assert.deepEqual(remarkLines('abc、def。', 8, measure), ['abc、def。']);
    assert.deepEqual(remarkLines('a、bcdef。', 6, measure), ['a、', 'bcdef。']);
    assert.deepEqual(remarkLines('a、bc。def', 5, measure), ['a、bc。', 'def']);
    assert.deepEqual(remarkLines('abcdef', 4, measure), ['abc', 'def']);
    assert.deepEqual(remarkLines('abcde。', 4, measure), ['abc', 'de。']);
    assert.deepEqual(remarkLines('iiiW', 3, s => s.replace('W', 'WWW').length), ['iii', 'W']);
    for (const { name, line } of cards.values()) {
        const size = fitSize(name, 54, 720, measure);
        assert.ok(size > 0 && measure(name, size) <= 720, name);
        const lines = remarkLines(line, 729, text => measure(text, 38.25));
        assert.equal(lines.join(''), line);
        assert.ok(lines.length <= 2);
        if (lines.length === 2 && /[、。]./.test(line)) assert.match(lines[0], /[、。]$/);
    }
});

test('the picture caption ends with the matching animal link on its own line', () => {
    const origin = 'https://animalbattlestats.com';
    for (const card of cards.values()) {
        const url = origin + path + '?animal=' + card.slug;
        assert.deepEqual(shareMessage(card, origin), { url, text: card.words + '\n' + url });
    }
});

test('every post, even with two links and the longest name, fits X', async t => {
    global.document = { addEventListener() {} };
    global.location = new URL('http://localhost' + path);
    t.after(() => { delete global.document; delete global.location; });
    const { intentFor } = await import('../astro/src/scripts/post-on-x.js');
    for (const { slug, name, percent, words, record, line } of cards.values()) {
        if (!allowed(slug)) continue;
        assert.equal(words, name + 'の平均度は' + percent + '%。\n' + record + '\n' + line);
        const query = '?animal=' + slug;
        const url = 'https://animalbattlestats.com' + path + query;
        for (const film of ['', 'https://x.com/example/status/123']) {
            const params = new URL(intentFor('mid', words, film, query)).searchParams;
            assert.equal(params.get('url'), film || url);
            assert.equal(params.get('text'), words + '\n' + (film ? url + '\n' : ''));
            const weight = [...words].reduce((n, c) => n + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
            assert.ok(weight + (film ? 48 : 24) < 280, slug);
        }
    }
});

test('the art, noindex and sitemap exclusion are present at source', async () => {
    for (const [file, width, height] of [['ja-mid/preview-ja.jpg', 1200, 630], ['ja-mid/tile.webp', 640, 336],
        ['ui/made/award-paper.webp', 900, 1200], ['ui/made/seal-red.webp', 400, 400]]) {
        const meta = await require('sharp')('images/' + file).metadata();
        assert.deepEqual([meta.width, meta.height], [width, height]);
        if (file.includes('seal')) assert.ok(meta.hasAlpha);
    }
    assert.match(read('astro/src/pages/ja/most-mid.astro'), /lang="ja" google=\{false\}/);
    assert.match(read('scripts/generate-sitemap.mjs'), /most-mid.*continue;/);
    assert.ok(!read('data/page-updates.json').includes(path));
});

test('built page has only Japanese controls, real ranks, no certificate on entry and no discovery links', {
    skip: !process.env.JA_MID_DIST && !fs.existsSync('dist/sitemap.xml')
}, () => {
    const html = read(out + path + '.html');
    assert.match(html, /<html lang="ja"/);
    assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
    assert.match(html, /data-arrival="ja_mid"/);
    assert.match(html, /data-result hidden/);
    assert.match(html, /172<small>勝<\/small><\/span>\s*<span>172<small>敗/);
    const plain = html.replace(/<[^>]+>/g, '');
    assert.ok(plain.includes(copy.intro) && plain.includes(copy.headline));
    assert.match(html, /property="og:image" content="[^"]+\/ja-mid\/preview-ja.jpg/);
    assert.doesNotMatch(html, /hreflang=/);
    const buttons = [...html.matchAll(/data-pick="([^"]+)"[^>]*>(.*?)<\/button>/g)];
    assert.deepEqual(buttons.map(m => m[1]), [...quick, ...closest(rows).map(r => r.slug), 'megalodon', 'mosquito']);
    for (const [, slug, text] of buttons.slice(3)) {
        assert.ok(text.includes(cards.get(slug).name) && text.includes('>' + cards.get(slug).percent + '%<'), slug);
    }
    const body = html.split(/<body[^>]*>/)[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
    for (const text of [body.replace(/<[^>]*>/g, ''), ...Array.from(body.matchAll(/(?:aria-label|alt|placeholder)="([^"]*)"/g), m => m[1])]) {
        assert.doesNotMatch(text.replace(/animalbattlestats\.com|EXTREME DIFF|kg|Animal Battle Stats/g, ''), /[a-z]/i);
    }
    for (const file of fs.readdirSync(out).filter(name => /^sitemap.*\.xml$|^llms\.txt$/.test(name))) assert.ok(!read(out + '/' + file).includes(path));
});
