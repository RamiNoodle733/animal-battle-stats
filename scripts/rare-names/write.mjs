import fs from 'node:fs';
import { extend } from './extend.mjs';
import { root, here, output, pairs, local, readJSON } from './files.mjs';

const bad = new Set(readJSON(local('bad.json')).ids);
// Five previously excluded photos were replaced after that review.
for (const [, , id] of pairs('photos')) bad.delete(id);
const photos = new Set(fs.readdirSync(root + 'images/rare').filter(f => f.endsWith('.webp')));
export const has = q => q && !bad.has(q) && photos.has(q + '.webp') ? q : 0;

// The dump lost the reviewers' candidate sheets. Only these tied groups differ from
// their last export. Preserve the order inside a tie, which also breaks scoring ties.
function restore(shards) {
    const corrected = new Map(pairs('photos').map(([name, views, id]) => [name + '|' + views, id]));
    const result = new Map();
    for (const [id, shard] of Object.entries(shards)) {
        const rows = shard.animals.map(info => {
            const [name, views, photo] = info;
            return { info: [name, views, has(corrected.get(name + '|' + views) ?? photo), ...info.slice(3)], words: [] };
        });
        for (const word of shard.names) {
            const [text, index] = word.split('|');
            rows[index].words.push(text);
        }
        result.set(id, rows);
    }
    for (const [id, views, json] of pairs('recovered')) {
        const rows = result.get(id) || [];
        const replacement = JSON.parse(json).map(([name, photo, ...rest]) => {
            const words = rest.pop();
            return { info: [name, +views, has(photo), ...rest], words };
        });
        result.set(id, rows.filter(row => row.info[1] !== +views).concat(replacement));
    }
    return result;
}

export function finish(shards, views, lost) {
    if (lost.length) throw Error('Missing pages: ' + lost.join(', '));
    const result = restore(shards);
    if (!process.argv.includes('--baseline')) extend(result, views);
    const latin = new Set();
    const files = new Map();
    for (const [id, rows] of result) {
        const animals = [], names = [];
        for (const { info, words } of rows.sort((a, b) => b.info[1] - a.info[1])) {
            if (info[4]) latin.add(info[0]);
            for (const word of words) names.push(word + '|' + animals.length);
            animals.push(info);
        }
        files.set(id + '.json', JSON.stringify({ animals, names, requiresKind: rows.requiresKind }));
    }
    const dir = output + 'names/';
    fs.mkdirSync(dir, { recursive: true });
    for (const file of fs.readdirSync(dir)) if (file.endsWith('.json') && !files.has(file)) throw Error('Unexpected old shard ' + file);
    for (const [file, data] of files) fs.writeFileSync(dir + file, data);
    fs.writeFileSync(here + 'rebuilt-latin.json', JSON.stringify([...latin]));
    console.log(files.size, 'files, peak RSS', Math.ceil(process.resourceUsage().maxRSS / 1024), 'MiB');
}
