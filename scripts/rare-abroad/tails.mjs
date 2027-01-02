// node scripts/rare-abroad/tails.mjs : data/rare/abroad/ja/tails.json, the names 初耳アニマル looks for at the end of a name it doesn't know
// (astro/src/lib/ja-offer.mjs). Everyday names in the book by their look-ups, and the ones of more/ja-tails.json that nobody looks up but that
// end many others. The page fetches the file at the first name it doesn't know.
import fs from 'node:fs';
import { root } from './where.mjs';
import { BAD } from './shown.mjs';

const read = (file) => JSON.parse(fs.readFileSync(`${root}/${file}`, 'utf8')), dir = 'data/rare/abroad/ja';
const { makeTongue } = await import(`file:///${root}/astro/src/lib/rare-abroad.mjs`);
const game = read(`${dir}/game.json`), rules = makeTongue('ja', game, game.count), best = new Map();
// at the end of another name these mean something else: a flying fish is no bird, and many a チョウ is 鳥
const LEFT_OUT = new Set(('アント クラブ ドッグ タートル キャット バード フィッシュ フロッグ スネーク シャーク ラット ピッグ ライト クレーン サッカー フライ ドリル ボンゴ ボクサー マロン オスカー ソマリ パティ テンス カンク チョウ チロリ ドラス ドラド '
    + 'マルタ ベタラ ペルカ カガシ スイバ コルゴ フェレ メガロ コーラル シーガル クロウ ガエル ギツネ オーカミ イッヌ ニャオ ヘコキ').split(' '));
// what we never show as an example, old insults in names, and whole families (the page asks this of every offer)
const NEVER = new RegExp(BAD.ja.source + '|メクラ|盲|[属科類目]$');
const also = new Set(read('scripts/rare-abroad/more/ja-tails.json'));
for (const file of fs.readdirSync(`${root}/${dir}/names`)) {
    const { animals, names } = read(`${dir}/names/${file}`);
    for (const line of names) {
        const at = line.lastIndexOf('|'), name = line.slice(0, at), looks = animals[line.slice(at + 1)][1], key = rules.keyOf(name);
        if (!/^[ァ-ヺー・]+$/.test(name) || key.length < 3 || (!(looks >= 100) && !also.has(name)) || LEFT_OUT.has(name) || NEVER.test(name) || rules.isQuiet(name) || rules.isPig(name)) continue;
        if (!best.has(key) || (looks ?? -1) > best.get(key)[1]) best.set(key, [name, looks ?? -1]);
    }
}
const tails = [...best.values()].map(([name]) => name).sort();
fs.writeFileSync(`${root}/${dir}/tails.json`, `{\n"never": ${JSON.stringify(NEVER.source)},\n"names": [\n` + tails.map((name) => JSON.stringify(name)).join(',\n') + '\n]\n}\n');
console.log(tails.length, 'names for the end of a name');
