// 初耳アニマル: a name we don't know gets the nearest animal we do know, one tap away. Loaded at the first name that isn't in the book.
import { offersFor } from '../lib/ja-offer.mjs';
import { hear } from './ja-sound.js';

let list;
function lists() {
    list ||= fetch('/data/rare/ja/tails.json').then((answer) => { if (!answer.ok) throw new Error(answer.status); return answer.json(); })
        .then(({ never, names }) => ({ never: new RegExp(never), names }));
    list.catch(() => { list = null; });
    return list;
}
let tails;

// says: the line under the box. fresh(): is that line still about this name? used: what somebody had in this round already.
// take(name) sends the name like a typed one.
export async function offer({ typed, id, rules, book, names, says, fresh, used, take, seen }) {
    const all = await lists();
    tails ||= new Map(all.names.map((name) => [rules.keyOf(name), name]));
    const offers = offersFor(typed, rules, book, tails, all.never);
    // Only the first half may be an animal, and that by its sound.
    const [front, ...rest] = typed.normalize('NFKC').trim().split(/[・\s]+/);
    if (rest.length) offers.push([front, false, true]);
    for (const [name, slip, sound] of offers) {
        const got = sound ? await hear(name, id, rules, names) : rules.judge(id, name, rules.bookOf(...await Promise.all(rules.filesFor(name, id).map(names))), true);
        if (!fresh()) return;
        if (got?.is !== 'yes' || used(got)) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn rs-offer';
        button.lang = 'ja';
        button.textContent = slip ? `もしかして「${name}」？` : `「${name}」なら走れる`;
        // the keyboard stays where it is, and the tap lands on the button
        for (const press of ['pointerdown', 'mousedown']) button.addEventListener(press, (event) => event.preventDefault());
        button.addEventListener('click', () => take(name));
        button.style.setProperty('--long', button.textContent.length + 2);
        const line = document.createElement('span');
        line.textContent = says.textContent;
        says.replaceChildren(line, button);
        seen();
        return;
    }
}
