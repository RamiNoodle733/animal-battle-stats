import { ASKS, bookOf, filesFor, judge } from '../../astro/src/lib/rare.mjs';
import { linesOf, load } from './files.mjs';

const books = new Map();
export function ask(id, text) {
    const files = filesFor(text);
    const key = files.join();
    if (!books.has(key)) books.set(key, bookOf(...files.map(load)));
    return judge(id, text, books.get(key));
}

export function answers() {
    const right = {}, wrong = {}, refused = [], taken = [], spelling = [];
    const no = new Set(linesOf('wrong'));
    for (const line of new Set([...linesOf('typed'), ...no])) {
        const [id, text] = line.split(': ');
        if (!ASKS[id] || !text) throw Error('Invalid answer ' + line);
        const result = ask(id, text);
        if (no.has(line)) {
            if (result.is === 'yes') taken.push(line + ' -> ' + result.name);
            (wrong[id] ||= []).push(text);
        } else if (result.is !== 'yes') refused.push(line);
        else {
            (right[id] ||= []).push(text);
            if (result.slip) spelling.push(line + ' -> ' + result.name);
        }
    }
    return { right, wrong, refused, taken, spelling };
}
