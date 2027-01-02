// 初耳アニマル: a name that isn't in the book, looked up by its sound. Loaded at the first such name.
import { judgeSound, soundBox, soundOf } from '../lib/ja-sound.mjs';
import { namesIn } from './rare-card.js';

const boxes = namesIn('ja/sound');
// What rules.judge() gives, or null. names: how the page reads the book's files.
export async function hear(typed, id, rules, names) {
    const box = soundBox(typed);
    const found = box && soundOf(typed, await boxes(box));
    if (!found) return null;
    const rows = found.name && rules.bookOf(...await Promise.all(rules.filesFor(found.name, id).map(names))).get(rules.clean(found.name));
    return judgeSound(id, typed, rules, found, rows);
}
