// /fight: a small chat to try !fight in, and the lines to copy. The answers come from the same code as the ones the
// Worker gives a chat bot (lib/chat-fight.mjs).
import engineModule from '../../../js/battle-engine.js';
import facing from '../../../data/art-facing.json';
import { makeChatFight } from '../lib/chat-fight.mjs';
import { measure } from './analytics.js';
import { loadAnimalIndex } from './site.js';

const page = document.querySelector('[data-chat-fight]');
const $ = (what) => page.querySelector(what);
const engine = engineModule || globalThis.ABSBattleEngine;
const lines = $('[data-lines]');
const sides = [...page.querySelectorAll('[data-side]')];
let answer = null;
let pictures = new Map();
let used = false;

const ready = Promise.all([fetch('/data/chat-fight.json').then((got) => got.json()), loadAnimalIndex()]).then(([data, animals]) => {
    pictures = new Map(animals.map((animal) => [animal.s, animal.m]));
    answer = makeChatFight(data, engine);
    for (const line of page.querySelectorAll('[data-example]')) line.textContent = answer({ text: line.dataset.example }).line;
});
ready.catch(() => { for (const line of page.querySelectorAll('[data-example]')) line.textContent = 'The arena didn’t load. Check your connection and open this page again.'; });

function add(who, text, bot = false) {
    const line = document.createElement('p');
    const name = document.createElement('b');
    name.textContent = who;
    line.append(name, text);
    line.classList.toggle('cf-bot', bot);
    lines.append(line);
    while (lines.childElementCount > 8) lines.firstElementChild.remove();
}
function show(slugs, won) {
    for (const [index, side] of sides.entries()) {
        const picture = pictures.get(slugs[index]) || (slugs[index] === 'human' ? '/images/human/human.svg' : '');
        side.replaceChildren();
        side.classList.remove('in', 'lost');
        if (!picture) continue;
        const image = Object.assign(new Image(), { src: picture, alt: '' });
        side.append(image);
        void side.offsetWidth;
        side.classList.add('in');
        side.classList.toggle('mirror', facing.left.includes(slugs[index]) === !index); // they look at each other
        side.classList.toggle('lost', won !== null && won !== index);
    }
}

$('[data-say]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const field = $('[data-text]');
    const typed = field.value.trim();
    if (!typed) return;
    await ready.catch(() => {});
    if (!answer) return;
    add('you', typed);
    field.value = '!fight ';
    const [, words] = /^!fight(?:\s+(.*))?$/i.exec(typed) || [null, typed];
    const said = answer({ text: words || '', user: 'you', channel: 'streamer' });
    add('your bot', said.line, true);
    show(said.animals, said.won);
    if (!used) measure('chat_fight_try');
    used = true;
});
page.addEventListener('click', async ({ target }) => {
    const words = target.closest('[data-try]')?.dataset.try;
    if (words) {
        $('[data-text]').value = words;
        $('[data-say]').requestSubmit();
        return;
    }
    const button = target.closest('[data-copy]');
    if (!button) return;
    const line = button.parentElement.querySelector('[data-line]');
    try {
        await navigator.clipboard.writeText(line.textContent);
        button.textContent = 'Copied';
    } catch {
        getSelection().selectAllChildren(line);
        button.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 2500);
    measure('chat_fight_copy', { bot: button.dataset.copy });
});
