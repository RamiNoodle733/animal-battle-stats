// The box where an animal is typed: up to six suggestions, the arrow keys, and a shake for one that can't enter.
// For You vs. your chat (extreme-chat.js) and a viewer's phone (join-room.js). components/ExtremePick.astro is its page.
import { tongue, heavy } from '../lib/tongue.mjs';
import { animalPicker } from './animal-picker.js';
import { notAnAnimal } from '../lib/extreme-diff-comments.mjs';
import { notHere } from './real-animal.js';
import { escapeHtml as esc } from './site.js';
import { sfx } from './sfx.js';

export function makePicker(root, options) {
    return animalPicker(root, options, {
        label: (animal, why) => `<img src="${animal.i}" width="46" height="40" alt=""><span>${esc(animal.n)}<small>${esc(why || (options.weight || heavy)(animal.w))}</small></span>`,
        jokeFor: (query) => tongue() === 'en' ? notAnAnimal(query) : null,
        notHere,
        error: () => sfx.error()
    });
}
