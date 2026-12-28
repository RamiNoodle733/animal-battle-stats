// Rivals: the players someone wants to beat in Extreme Diff (lib/rivals.js). The same rows show on the game's
// start and score screens (extreme-diff-rivals.js) and on a profile (profile.js). Looks: styles/rivals.css.
import { rankedName } from './player-link.js';
import { person as drawPerson } from './person.js';
import { unpackGrades } from '../../../lib/extreme-pay.mjs';
import { say as inWords, tongue } from '../lib/tongue.mjs';
import { measure } from './analytics.js';
import { authApi, escapeHtml as esc, toast } from './site.js';
import { sfx } from './sfx.js';

export const askRivals = async () => {
    const result = await authApi('rivals');
    return result.ok ? result.body.data : null;
};

// Who has scored more on the days they both finished.
export function record({ won = 0, lost = 0 }) {
    if (!won && !lost) return '';
    return won === lost ? inWords('Even, {won}–{lost}', { won, lost }) : won > lost ? inWords('You lead {won}–{lost}', { won, lost }) : inWords('They lead {lost}–{won}', { won, lost });
}

const strip = (grades) => `<i class="rv-strip" aria-hidden="true">${unpackGrades(grades).map((grade) => `<i class="g-${grade}"></i>`).join('')}</i>`;
const picture = (row, animal) => drawPerson(row.me ? { ...row, place: window.ABS_USER?.economy?.place } : row, 'rival', animal?.i || '');

// person: a rival as the server sends one, or the player as { me: true, today }. wait: what to show without a score.
export function rowHtml(person, animal, { wait = inWords(person.me ? 'Your turn' : 'Not yet') } = {}) {
    const { me, username, displayName, today, streak } = person;
    const about = me ? '' : record(person) || (streak ? inWords(tongue() === 'en' ? '{n} days in a row' : '{n}-day streak', { n: streak }) : '');
    const under = `${today ? strip(today.grades) : ''}${about}`;
    const inside = `${picture(person, animal)}<span class="rv-who"><b>${rankedName(me ? window.ABS_USER || person : person, me ? inWords('You') : esc(displayName))}</b>${under ? `<small>${under}</small>` : ''}</span>${today ? `<strong>${today.score}</strong>` : `<em>${wait}</em>`}`;
    return `<li class="${me ? 'is-me' : ''}">${me ? `<span class="rv-row">${inside}</span>` : `<a class="rv-row" href="/profile/${encodeURIComponent(username)}">${inside}</a>`}</li>`;
}

// Today's best on top. Someone who hasn't played goes under everyone who has.
export const ranked = (people) => [...people].sort((a, b) => (b.today?.score ?? -1) - (a.today?.score ?? -1));

/* ---- somebody added you: add them back, or put it away on this device */

const HIDDEN = 'abs-rivals-hidden';
const putAway = () => { try { return JSON.parse(localStorage.getItem(HIDDEN)) || []; } catch { return []; } };
export const waiting = (added) => added.filter(({ username }) => !putAway().includes(username));
export const addedHtml = (person, animal) => `<li class="rv-row rv-new">
        ${picture(person, animal)}
        <span class="rv-who"><b><a href="/profile/${encodeURIComponent(person.username)}">${rankedName(person, esc(person.displayName))}</a></b><small>${inWords('Added you as a rival')}</small></span>
        <button class="btn btn-sm" type="button" data-rival-add="${esc(person.username)}">${inWords('Add back')}</button>
        <button class="rv-away" type="button" data-rival-away="${esc(person.username)}" aria-label="${inWords('Not now')}" title="${inWords('Not now')}">×</button>
    </li>`;

export const formHtml = () => `<form class="rv-add" data-rival-form>
        <input name="name" aria-label="${inWords('Your friend’s username')}" placeholder="${inWords('Friend’s username')}" maxlength="40" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" required />
        <button class="btn btn-sm" type="submit">${inWords('Add rival')}</button>
        <p role="status" data-rival-say></p>
    </form>`;

// Puts somebody on the list or takes them off. { list } is the new one, { error } says what is wrong.
// method: which way of adding was used, for counting them. Never who.
export async function setRival(name, on = true, method = 'button') {
    const result = await authApi('rivals', { method: 'POST', body: { name, on } });
    if (!result.ok) return { error: result.body.error || inWords('That did not work. Try again.') };
    if (on) measure('rival_add', { method });
    sfx.select();
    toast(on ? inWords('{name} is your rival now.', { name: result.body.data.name }) : `${result.body.data.name} is off your list.`);
    return { list: result.body.data };
}

// Everything a tap in `node` can do. onChange(list): the new list, after somebody went on or came off.
export function listen(node, onChange) {
    node.tabIndex = -1;
    async function change(name, on, button, say) {
        button.disabled = true;
        const { list, error } = await setRival(name, on, say ? 'name' : 'button');
        button.disabled = false;
        if (list) {
            onChange(list);
            // The button that was pressed is gone, so a keyboard goes on from the rows.
            if (!button.isConnected) node.focus({ preventScroll: true });
            return;
        }
        sfx.error();
        if (say) say.textContent = error; else toast(error);
    }
    node.addEventListener('submit', (event) => {
        const form = event.target.closest('[data-rival-form]');
        if (!form) return;
        event.preventDefault();
        change(form.elements.name.value, true, form.querySelector('button'), form.querySelector('[data-rival-say]'));
    });
    node.addEventListener('click', (event) => {
        const add = event.target.closest('[data-rival-add]');
        const drop = event.target.closest('[data-rival-drop]');
        const away = event.target.closest('[data-rival-away]');
        if (add) change(add.dataset.rivalAdd, true, add);
        if (drop) change(drop.dataset.rivalDrop, false, drop);
        if (away) {
            try { localStorage.setItem(HIDDEN, JSON.stringify([...putAway(), away.dataset.rivalAway].slice(-50))); } catch { /* storage is blocked */ }
            away.closest('li').remove();
        }
    });
}
