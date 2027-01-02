import '../styles/ja-join.css';
import '../styles/ja-records.css';
import japanese from '../../../data/rare/abroad/road/ja.json';
import arabic from '../../../data/rare/abroad/road/ar.json';
import { badgeAttrs, medal, PRIZE } from '../lib/prize.mjs';
import { escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { todayBoard } from './ja-board.js';
import { rankedName } from './player-link.js';

const lang = document.documentElement.lang;
const lines = lang === 'ar' ? arabic : japanese;
const words = (key, values) => lines[key].replace(/\{(\w+)\}/g, (_, field) => values[field]);
const km = n => lang === 'ar' ? '<bdi dir="rtl">' + n + ' ' + lines.miles + '</bdi>' : n + lines.miles;
const nameOf = user => user.displayName || user.username;
const label = (name, player) => rankedName(name && lang === 'ja' ? player : {}, `<bdi>${esc(name || lines.Player)}</bdi>`);

export function open(title, content) {
    const box = document.createElement('dialog');
    box.className = 'ja-join ja-records';
    box.setAttribute('aria-labelledby', 'ja-record-title');
    box.innerHTML = `<h2 id="ja-record-title">${title}</h2>${content}`;
    const close = document.querySelector('[data-join-here]').content.querySelector('[data-close]').cloneNode(true);
    box.querySelector('h2').after(close);
    close.addEventListener('click', () => box.close());
    box.addEventListener('click', event => {
        if (event.target !== box) return;
        const { left, top, right, bottom } = box.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) box.close();
    });
    box.addEventListener('close', () => box.remove(), { once: true });
    document.body.append(box);
    box.showModal();
    return box;
}

function table({ top, place }) {
    const user = window.ABS_USER;
    const row = (entry, n) => `<li${entry.mine ? ' aria-current="true"' : ''}>
        <span>${medal(n, words('Place {n}', { n }))}</span>${label(entry.name, entry.mine ? user : entry)}<b>${km(entry.points)}</b></li>`;
    const own = top.some(entry => entry.mine) ? '' : row({ name: nameOf(user), points: user.economy.rare.game.points, mine: true }, place);
    return `<ol class="ja-places">${top.map((entry, i) => row(entry, i + 1)).join('')}${own}</ol>`;
}

export async function ranking() {
    const board = await todayBoard();
    if (!board || document.querySelector('.ja-records[open]')) return;
    open(lines['Today’s ranking'], table(board));
    measure(lang + '_rank_open');
}

function stats(rare) {
    if (!rare?.played) return `<p>${lines['Finish today’s seven questions to see your records here.']}</p>`;
    const pair = (key, value) => `<div><dt>${lines[key]}</dt><dd>${value}</dd></div>`;
    return `<dl>
        ${pair('Streak', words('{n} days', { n: rare.streak }))}
        ${pair('Runs', words('{n} runs', { n: rare.played }))}
        ${pair('Personal best', km(rare.top))}
        ${pair('Average', km(rare.average))}
        ${rare.rarest ? pair('Rarest animal', esc(rare.rarest[0]) + ' ' + km(rare.rarest[1])) : ''}
    </dl>`;
}

export function records() {
    if (document.querySelector('.ja-records[open]')) return;
    const user = window.ABS_USER;
    const { level, prestige, xp, xpToNext, battlePoints, economy } = user;
    const full = xpToNext ? Math.min(100, xp / xpToNext * 100) : 100;
    const box = open(lines['My records'], `
        <div class="ja-level">
            <b ${badgeAttrs(level, prestige, words)}>${level}</b>
            <div><strong>${label(nameOf(user), user)}</strong>
                <div class="ja-xp"><i style="width:${full}%"></i></div>
                <small>${xp}${xpToNext ? ' / ' + xpToNext : ''} XP</small>
            </div>
        </div>
        <p class="ja-bp"><img src="${PRIZE.coin.small}" width="26" height="26" alt="">${lines.BattlePoints} <b>${battlePoints}</b></p>
        <h3>${lines['Never Heard Of It']}</h3>${stats(economy?.rare)}
        <a href="/profile">${lines['Profile (English)']}</a>`);
    measure(lang + '_me_open');
    todayBoard()?.then(board => {
        if (board && box.open) box.querySelector('a').insertAdjacentHTML('beforebegin', `<h3>${lines['Today’s ranking']}</h3>${table(board)}`);
    });
}
