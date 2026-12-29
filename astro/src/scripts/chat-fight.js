// /fight: a small chat to try !fight in, and the lines to copy. The answers come from the same code as the ones the
// Worker gives a chat bot (lib/chat-fight.mjs). In another language the page, the bot and the lines to copy all speak it.
import engineModule from '../../../js/battle-engine.js';
import facing from '../../../data/art-facing.json';
import { makeChatFight } from '../lib/chat-fight.mjs';
import { measure } from './analytics.js';
import { loadAnimalIndex } from './site.js';
import { say, tongue } from '../lib/tongue.mjs';
import { learn, translate, chooser } from './tongue.js';

const page = document.querySelector('[data-chat-fight]');
const $ = (what) => page.querySelector(what);
const engine = engineModule || globalThis.ABSBattleEngine;
const lines = $('[data-lines]');
const sides = [...page.querySelectorAll('[data-side]')];
let answer = null;
let pictures = new Map();
let used = false;

const words = (typed) => (/^!fight(?:\s+(.*))?$/i.exec(typed) || [null, typed])[1] || '';
const examples = () => [...page.querySelectorAll('[data-example]')];
const steps = {
    de: ['Bot-Zeile kopieren', 'Einmal in den Chat senden', '!fight eingeben', 'Ganze Zeile anzeigen'],
    es: ['Copia la línea del bot', 'Envíala una vez al chat', 'Escribe !fight', 'Ver toda la línea'],
    fr: ['Copie la ligne du bot', 'Envoie-la une fois dans le chat', 'Tape !fight', 'Afficher toute la ligne'],
    it: ['Copia la riga del bot', 'Inviala una volta in chat', 'Scrivi !fight', 'Mostra tutta la riga'],
    ja: ['ボットの行をコピー', 'チャットに一度だけ送信', '!fight と入力', '行全体を表示'],
    pl: ['Skopiuj wiersz bota', 'Wyślij go raz na czacie', 'Wpisz !fight', 'Pokaż cały wiersz'],
    pt: ['Copie a linha do bot', 'Envie uma vez no chat', 'Digite !fight', 'Mostrar a linha inteira'],
    ru: ['Скопируйте строку бота', 'Отправьте её в чат один раз', 'Введите !fight', 'Показать всю строку']
};
const learned = learn();
const ready = learned.then((reader) => {
    if (reader) {
        translate(page);
        const labels = steps[tongue()];
        if (labels) {
            page.querySelectorAll('[data-step]').forEach((node, i) => { node.textContent = labels[i]; });
            for (const summary of page.querySelectorAll('.cf-bots summary')) summary.textContent = labels[3];
        }
        for (const row of page.querySelectorAll('.cf-bots')) {
            row.querySelector('[data-preview]').setAttribute('aria-label', `${say('Copy')} ${row.querySelector('h3').textContent}`);
        }
        // The bot is told once which language its chat types: in the line that puts the command there.
        for (const line of page.querySelectorAll('[data-line], [data-preview] code')) line.textContent = line.textContent.replace('/api/fight?', `/api/fight?lang=${tongue()}&`);
    }
    return Promise.all([fetch(`/data/chat-fight${reader ? `-${tongue()}` : ''}.json`).then((got) => got.json()), loadAnimalIndex()]);
}).then(([data, animals]) => {
    pictures = new Map(animals.map((animal) => [animal.s, animal.m]));
    answer = makeChatFight(data, engine);
    for (const line of examples()) line.textContent = answer({ text: words(line.closest('p').previousElementSibling.lastChild.textContent) }).line;
});
ready.catch(() => { for (const line of examples()) line.textContent = say('The arena didn’t load. Check your connection and open this page again.'); });
chooser(page, learned);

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
    add(say('you'), typed);
    field.value = '!fight ';
    const said = answer({ text: words(typed), user: say('you'), channel: 'streamer' });
    add(say('your bot'), said.line, true);
    show(said.animals, said.won);
    if (!used) measure('chat_fight_try');
    used = true;
});
const resets = new WeakMap();
page.addEventListener('click', async ({ target }) => {
    const wanted = target.closest('[data-try]');
    if (wanted) {
        $('[data-text]').value = wanted.textContent;
        $('[data-say]').requestSubmit();
        return;
    }
    const trigger = target.closest('[data-copy], [data-preview]');
    if (!trigger) return;
    await learned;
    const row = trigger.closest('.cf-bots');
    const button = row.querySelector('[data-copy]');
    const label = button.querySelector('span');
    const line = row.querySelector('[data-line]');
    try {
        await navigator.clipboard.writeText(line.textContent);
        button.classList.add('copied');
        label.textContent = say('Copied');
    } catch {
        row.querySelector('details').open = true;
        getSelection().selectAllChildren(line);
        button.classList.remove('copied');
        label.textContent = say('Press Ctrl+C');
    }
    clearTimeout(resets.get(button));
    resets.set(button, setTimeout(() => {
        button.classList.remove('copied');
        label.textContent = say('Copy');
    }, 2000));
    measure('chat_fight_copy', { bot: button.dataset.copy, lang: tongue() });
});
