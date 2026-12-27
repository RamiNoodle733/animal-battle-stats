import { clean, flat, judgeBy, keyOf } from './rare.mjs';

// Everyday words one letter away from an animal: a house is no horse here.
const THINGS = new Set(('anchor banana because blueberry brake bread brick camping castle chair cookie cooking couch desert driver flute house magnet mario melon microwave mixer month mountain papaya pasta peach pepper pirate plane potato prince printer radio ruler screw shelf shirt spinach spoon storm story strawberry sunday today truck water window').split(' '));

// With no question to narrow the answer: a name in the book, a slip of the finger ("numbatt") or a kind at the end ("pelican bird").
// The start of a name alone can suggest a different animal, like "table" for table coral.
export function anyAnimal(typed, book) {
    const got = judgeBy({ word: () => true }, typed, book);
    const said = flat(clean(typed));
    if (got.is !== 'yes' || book.has(keyOf(said))) return got;
    const kind = said.includes(' ') && book.has(keyOf(said.replace(/ \S+$/, '')));
    return (got.slip && !THINGS.has(said)) || kind ? got : { is: 'unknown' };
}

export function comparison(looks, { counts, all, some, none }) {
    const n = counts.filter((other) => other > looks).length;
    // A tie for the highest count beats zero, but not every other answer is rarer.
    const line = n === counts.length ? all : n || counts.includes(looks) ? some : none;
    return line.replace('{n}', n).replace('{count}', counts.length);
}
