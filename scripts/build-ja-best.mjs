// node scripts/build-ja-best.mjs for three photographed answers worth 100 km to every question, whatever the day.
// rare-abroad/ja-best.json has the ones people in Japan know from zoos, books and television, chosen by hand out of the best 24.
// A question without a choice gets the most looked-up names.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { LATIN, makeTongue } from '../astro/src/lib/rare-abroad.mjs';
import { milesOf } from '../astro/src/lib/rare-scale.mjs';
import { BAD } from './rare-abroad/shown.mjs';

const dir = 'data/rare/abroad/ja/';
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const game = read(dir + 'game.json');
const rules = makeTongue('ja', game, game.count);
const photos = new Set(readdirSync('images/rare/s'));
const credits = read('data/rare/credits.json');
const picked = read('scripts/rare-abroad/ja-best.json');
const files = new Map(readdirSync(dir + 'names').map(file => [file.slice(0, -5), read(dir + 'names/' + file)]));
const excluded = new Set(['pig', 'human', 'nothing'].flatMap(key => game.words[key]).map(rules.clean));
// Prefer readable kana and limit kanji to common characters in the book.
const readable = name => /^[ぁ-ゖァ-ヺー・犬猫牛馬鳥魚虫貝黒白赤青水海山川小大田秋野子毛三南北東西極熊化生毒蛇巻船乗熱帯地上性]{1,12}$/.test(name)
    && !LATIN.test(name.split('・').slice(1).join('')) && !BAD.ja.test(name)
    && !excluded.has(rules.clean(name)) && !rules.isQuiet(name) && !rules.isPig(name);

const candidates = new Set();
for (const [, rows] of rules.bookOf(...files.values())) {
    for (const { text, animal } of rows) if (animal[2] && readable(text)) candidates.add(text);
}
// Japanese files depend only on spelling. Keep the same file order as the live lookup.
const books = new Map([...candidates].sort().map(name => [name, rules.bookOf(...rules.filesFor(name).map(key => files.get(key)).filter(Boolean))]));
const best = {};
for (const id of new Set(game.plan.days.join(' ').split(' '))) {
    const choices = [];
    for (const [name, book] of books) {
        const got = rules.judge(id, name, book, true);
        if (got.is !== 'yes' || got.name !== name || !credits[got.photo] || !photos.has(got.photo + '.webp')) continue;
        choices.push(got);
    }
    const place = ({ name }) => { const at = (picked[id] || []).indexOf(name); return at < 0 ? 3 : at; };
    choices.sort((a, b) => place(a) - place(b) || milesOf(b.looks) - milesOf(a.looks) || b.looks - a.looks || a.name.length - b.name.length);
    const rows = best[id] = [];
    for (const { name, looks, photo } of choices) {
        if (rows.some(([other, , image]) => credits[image][2] === credits[photo][2] || rules.keyOf(other) === rules.keyOf(name))) continue;
        rows.push([name, looks, photo]);
        if (rows.length === 3) break;
    }
    if (rows.length < 2) throw new Error(id + ' has only ' + rows.length + ' answers');
}
writeFileSync(dir + 'best.json', JSON.stringify(best));
