// Apply the second reading after the original scoring pass. A new alias must
// never contribute views, affect the raw suffix pass, or enter the popular shard.
import { filesFor, keyOf } from '../../astro/src/lib/rare.mjs';
import { pairs } from './files.mjs';
import { addBreeds } from './breeds.mjs';

export function extend(shards, views) {
    const byName = new Map();
    for (const rows of shards.values()) for (const { info } of rows) {
        if (!byName.has(info[0]) || byName.get(info[0])[1] < info[1]) byName.set(info[0], info);
    }
    const source = name => {
        const row = byName.get(name);
        if (!row) throw Error('Unknown score source: ' + name);
        return row;
    };
    function add(word, info) {
        const id = filesFor(word).at(-1);
        if (!id || id.length === 1) throw Error('No English prefix: ' + word);
        const rows = shards.get(id) || [];
        let row = rows.find(r => r.info[0] === info[0] && r.info[1] === info[1]);
        if (!row) {
            row = { info, words: [] };
            rows.push(row);
            shards.set(id, rows);
        }
        if (!row.words.some(w => keyOf(w) === keyOf(word))) row.words.push(word);
    }
    for (const [name, groups, page] of pairs('pages')) {
        const count = views.get(page);
        if (!count || byName.has(name)) throw Error('Missing page or duplicate: ' + name);
        const info = [name, count, 0, groups];
        add(name, info);
        byName.set(name, info);
    }
    for (const [name, groups, target] of pairs('as')) {
        const [animal, count] = source(target);
        if (byName.has(name)) throw Error('Already scored: ' + name);
        const info = [name, count, 0, groups, 0, animal];
        add(name, info);
        byName.set(name, info);
    }
    for (const [name, group] of pairs('groups')) {
        source(name);
        for (const rows of shards.values()) for (const { info } of rows) {
            if (info[0] === name && !info[3].includes(group)) info[3] += group;
        }
    }
    for (const [word, name] of pairs('aliases')) add(word, source(name));
    const display = new Map(pairs('shown'));
    for (const rows of shards.values()) for (const { info } of rows) {
        const name = display.get(info[0]);
        if (!name) continue;
        if (keyOf(info[0]) !== keyOf(name)) throw Error('Changed display key: ' + name);
        (info[6] ||= {}).shown = name;
    }
    for (const [id, word, name, , points] of pairs('previous')) {
        const rows = shards.get(filesFor(word).at(-1));
        const row = rows.find(r => r.info[0] === name && r.words.some(w => keyOf(w) === keyOf(word)));
        if (!row) throw Error('No corrected alias for ' + word);
        // An animal is shared across prefixes. Keep the old answer in this file alone.
        row.info = [...row.info];
        const previous = row.info[6] ||= {};
        (previous[id] ||= {})[word] = Number(points);
    }
    addBreeds(shards, byName, add);
}
