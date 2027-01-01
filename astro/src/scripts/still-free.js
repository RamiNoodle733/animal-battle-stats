// "Still free" on the Held tab (pages/community.astro): the well-known animals are written into the page when it is built, and the
// first six that nobody holds are shown. The round behind each link counts itself (scripts/take-it.js).
import { say } from '../lib/tongue.mjs';

// taken: the held animals, as the server lists them. Without that list no animal is called free.
export function stillFree(template, taken, free) {
    if (!template || !(free > 0)) return '';
    const box = template.content.firstElementChild.cloneNode(true);
    box.querySelector('h3').textContent = free === 1 ? say('1 animal is still free') : say('{n} animals are still free', { n: free });
    const open = [...box.querySelectorAll('[data-free]')].filter(item => taken && !taken.includes(item.dataset.free)).slice(0, 6);
    for (const item of open) item.querySelector('.btn').textContent = say('Take it');
    if (open.length) box.querySelector('ul').replaceChildren(...open);
    else box.querySelector('ul').remove();
    return box;
}
