// Keep all readings of a key together, with common names in the first file.
export function packNames(lines, count, code, fresh) {
    // a letter with many names: its best-known animals in one file, the others by their second letter (all animals with the same name stay together)
    const pack = (rows) => { const animals = [], names = [], at = new Map(); for (const [, text, entry] of rows) { if (!at.has(entry)) { at.set(entry, animals.length); animals.push(entry); } names.push(`${text}|${at.get(entry)}`); } return { animals, names }; };
    const files = new Map(), weigh = (rows) => { const { animals, names } = pack(rows); const text = JSON.stringify(animals) + JSON.stringify(names); return fresh ? Buffer.byteLength(text) : text.length; }; count.split = {};
    for (const [letter, rows] of lines) {
        if (weigh(rows) <= 190e3) { files.set(letter, pack(rows)); continue; }
        const same = new Map(); for (const row of rows) same.set(row[0], [...(same.get(row[0]) || []), row]);
        const best = (key) => Math.max(...same.get(key).map(([, , entry]) => entry[1] || 0)), top = new Set(); let size = 0;
        for (const key of [...same.keys()].map((key) => [key, best(key)]).sort((x, y) => y[1] - x[1]).map(([key]) => key)) { size += weigh(same.get(key)); if (size > 125e3) break; top.add(key); }
        files.set(letter, pack(rows.filter(([key]) => top.has(key))));
        const second = new Map(); for (const row of rows.filter(([key]) => !top.has(key)).sort((x, y) => (x[0][1] < y[0][1] ? -1 : x[0][1] > y[0][1] ? 1 : 0))) second.set(row[0][1], [...(second.get(row[0][1]) || []), row]);
        let part = [], cuts = '', at = 0; for (const [two, some] of second) { if (part.length && weigh([...part, ...some]) > 165e3) { files.set(`${letter}${at}`, pack(part)); at += 1; cuts += two; part = []; } part.push(...some); }
        files.set(`${letter}${at}`, pack(part)); count.split[letter] = cuts; if (at > 9) throw new Error(`${code} ${letter}: too many pieces`);
    }
    return files;
}
