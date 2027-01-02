import '../styles/ja-key.css';
import { answerRows } from '../lib/ja-answers.mjs';
import { say } from '../lib/tongue.mjs';
import { escapeHtml as esc } from './site.js';
import { file, small } from './rare-card.js';
import { open } from './ja-records.js';

let best;
function row({ question, name, points, kind, animals }, locked) {
    const full = animals.length === 3 && animals.every(a => a.km === 100);
    const label = full ? say('Answers that drove {n} km', { n: 100 }) : say('Answers that drove the farthest');
    return `<li>
        <h3>${esc(question)}</h3>
        <p>${say('Your answer')} <b class="rs-${kind}">${name ? esc(name) : say('No answer')} ${points}${say('miles')}</b></p>
        ${locked ? '<ul class="ja-locked" aria-hidden="true"><li></li><li></li><li></li></ul>' : `<small>${label}</small>
        <ul>${animals.map(a => `<li class="rs-${a.kind}">
            <img src="${small(a.photo)}" width="48" height="48" alt="">
            <b>${esc(a.name)}</b><strong>${a.km}${say('miles')}</strong>
        </li>`).join('')}</ul>`}
    </li>`;
}

export function answerWindow(title, rows, footer, locked = false) {
    return open(title, `<ol class="ja-key">${rows.map((item, i) => row(item, locked && i > 0)).join('')}</ol>${footer}`);
}

export async function showKey(box, $, read) {
    const answers = await (best ||= file('ja/best').catch(error => { best = null; throw error; }));
    const { past, rules, ids, done } = read() || {};
    if (!past || !box.isConnected || box.dataset.phase !== 'start' || document.querySelector('dialog[open]')) return;
    const rows = answerRows(ids, past.save, rules, answers);
    const play = done ? '' : `<button type="button" class="btn btn-gold btn-lg" data-key-play>${say('Play today’s 7')}</button>`;
    const dialog = answerWindow(say(past.title), rows, play);
    dialog.addEventListener('close', () => $('key').focus({ preventScroll: true }), { once: true });
    dialog.querySelector('[data-key-play]')?.addEventListener('click', () => {
        dialog.close();
        // Return from an older friend's link and pick up any saved answers first.
        $('today').click();
        if (box.dataset.phase === 'start') $('play').click();
    });
    return true;
}
