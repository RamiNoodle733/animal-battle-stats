import words from '../../../data/rare-animals.json';
import { LETTERS, animalOf, bestOf, letterPage, listPage, listsOf, pathOf } from './letters.js';
import { GROUPS } from './rare.mjs';
import { LISTS, boxOf, examples, shortName } from './rare-lists.mjs';

// Keep the short questions in the order of the animal's own lists.
function hints(name, groups) {
    const lists = listsOf(name);
    const labels = lists.slice(0, 3).map((list) => boxOf(list)
        .replace(/^./, (first) => first.toLowerCase())
        .replace(/^an? (animal )?/, '').replace(/^(with (a )?|native to |lives in the )/, '')
        .replace(/ animal$| or antlers$/, '').replace(/ or an? /, ' or ').replace(/^can run /, ''));
    for (const kind of ['marsupial', 'shark', 'primate', 'rodent', 'bird']) {
        if (labels.length >= 2) break;
        const member = kind === 'primate' ? lists.some(({ id }) => id === kind) : groups.includes(GROUPS[kind]);
        if (member && !labels.includes(kind)) labels.push(kind);
    }
    return labels.join(', ').replace(/^./, (first) => first.toUpperCase());
}

export const animals = words.animals.map(({ name, says }) => {
    const animal = animalOf(name);
    return { ...animal, says, hints: hints(name, animal.groups) };
}).sort((a, b) => a.looks - b.looks);
export const left = words.left.rows.map((row) => ({ ...animalOf(row.name), ...row }));
export const compare = { ...words.try, counts: animals.map(({ looks }) => looks) };

const five = (page) => {
    const best = bestOf(page);
    return (best.length >= 5 ? best : [...page.rows[2], ...page.rows[1].slice().reverse()]).slice(0, 5);
};
export const letters = LETTERS.map((letter) => ({
    id: `letter-${letter}`, label: letter.toUpperCase(), href: pathOf(letter), names: five(letterPage(letter))
}));
export const questions = words.questions.ids.map((id) => {
    const list = LISTS.find((one) => one.id === id);
    return { label: shortName(list), href: list.path, names: five(examples(id, listPage(list))) };
});
