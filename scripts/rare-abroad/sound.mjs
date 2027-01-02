// node scripts/rare-abroad/sound.mjs <sound-names.json> : data/rare/abroad/ja/sound/<00 to ff>.json, the names 初耳アニマル knows by
// their sound (astro/src/lib/ja-sound.mjs). The list holds "key name" for an animal of our book and "key Latin_name groups" for one we don't
// have. It was made on January 2, 2027 from Wikidata's and iNaturalist's genera, iNaturalist's English names and the way JMdict writes
// English words in katakana.
import fs from 'node:fs';
import { boxOf, keyOfKana } from '../../astro/src/lib/ja-sound.mjs';
import { fixOf } from './where.mjs';

const { boxes } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const folder = new URL('../../data/rare/abroad/ja/sound/', import.meta.url);
const files = {};
// No pig and no peccary counts by its English or Latin name, and nothing that sounds the same: Phacocerus is a beetle, Phacochoerus a warthog.
const { pig_sounds, gone } = fixOf('ja'), pigs = new Set(pig_sounds.map(keyOfKana));
for (const kind of ['ways', 'latin']) {
    for (const row of Object.values(boxes).flatMap((box) => box[kind] || [])) {
        const at = row.indexOf(' '), key = row.slice(0, at);
        if (pigs.has(key) || (kind === 'ways' && gone.includes(row.slice(at + 1)))) continue;
        const box = files[boxOf(key)] ||= { ways: {}, latin: {} };
        box[kind][key] ??= row.slice(at + 1).replace(/_\d+(?= |$)/, '');
    }
}
fs.rmSync(folder, { recursive: true, force: true });
fs.mkdirSync(folder, { recursive: true });
for (const [name, { ways, latin }] of Object.entries(files)) {
    const part = (rows) => '{\n' + Object.keys(rows).sort().map((key) => JSON.stringify(key) + ':' + JSON.stringify(rows[key])).join(',\n') + '}';
    fs.writeFileSync(new URL(name + '.json', folder), `{"ways":${part(ways)},\n"latin":${part(latin)}}\n`);
}
console.log(Object.keys(files).length + ' files');
