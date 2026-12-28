import { blocked } from './check-field.js';
// Downloaded on a tap or at the extra-round limit, along with its styles and the selected language.
import '../styles/join-form.css';
import { guestLevel } from '../lib/guest-level.mjs';
import { guestScene } from './ground.js';
import { nameField } from './name-field.js';
import { authApi, keepAsking } from './site.js';
import { measure } from './analytics.js';
import { accountWords } from './account-words.js';
import { offerJoin } from './join.js';
import authReturn from '../../../lib/auth-return.js';

async function makeForm(button, joined, label, busy) {
    const code = button.closest('[lang]')?.lang || 'en';
    const say = ['tr', 'nl', 'sv', 'id'].includes(code)
        ? await import('../../../data/rare/join.json').then(({ default: words }) => (line) => words[code][line] || line)
        : await accountWords(code);
    const form = document.createElement('form');
    form.method = 'post';
    form.noValidate = true;
    form.className = 'join-form';
    form.innerHTML = `
        <label><span></span><input name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required minlength="3" maxlength="20"><small></small></label>
        <label><span></span><input type="password" name="password" autocomplete="new-password" required minlength="8" maxlength="200"><small></small></label>
        <button class="btn btn-gold" type="submit"></button>`;
    if (!label) form.insertAdjacentHTML('afterbegin', guestScene(Number(button.closest('[data-start-level]')?.dataset.startLevel) || guestLevel().level));
    const { username, password } = form.elements;
    const submit = form.querySelector('button');
    username.previousElementSibling.textContent = say('Username');
    username.nextElementSibling.textContent = say("3 to 20 letters, numbers or underscores. Everybody can see it, so don't use your real name.");
    password.previousElementSibling.textContent = say('Password');
    password.nextElementSibling.textContent = say('At least 8 characters.');
    submit.textContent = label || say('Keep it');
    const note = document.createElement('strong');
    note.setAttribute('role', 'alert');
    function wrong(field, message) {
        note.textContent = message;
        if (field) {
            field.before(note);
            field.setAttribute('aria-invalid', 'true');
            field.focus();
        } else submit.before(note);
        note.scrollIntoView({ block: 'nearest' });
    }
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submit.disabled || await blocked(username) || submit.disabled || !form.isConnected) return;
        note.remove();
        for (const field of [username, password]) field.removeAttribute('aria-invalid');
        if (!/^[A-Za-z0-9_]{3,20}$/.test(username.value)) return wrong(username, say('Usernames are 3 to 20 letters, numbers or underscores.'));
        if (password.value.length < 8) return wrong(password, say('Passwords need at least 8 characters.'));
        submit.disabled = true;
        if (busy) {
            form.setAttribute('aria-busy', 'true');
            submit.textContent = busy;
        }
        const result = await authApi('signup', { method: 'POST', body: { username: username.value, password: password.value } });
        if (!result.ok || !result.body.success) {
            submit.disabled = false;
            if (busy) {
                form.removeAttribute('aria-busy');
                submit.textContent = label;
            }
            const { error } = result.body;
            if (error === 'An account with this username already exists' || error === "That name isn't allowed here. Please choose another one.") return wrong(username, say(error));
            return wrong(null, say(result.status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : 'Something went wrong. Please try again.'));
        }
        keepAsking(true);
        measure('sign_up', { method: 'password' });
        if (joined) return joined();
        location.assign(authReturn.safeReturnPath(decodeURIComponent(button.dataset.back)));
    });
    return form;
}

export async function cardForm(panel, joined) {
    const form = await makeForm(panel, joined, 'Keep it');
    nameField(form.elements.username, undefined, false);
    return form;
}

export async function openLimit(card, wall, label, busy, joined) {
    const panel = card.querySelector('[data-limit-template]').content.firstElementChild.cloneNode(true);
    const form = await makeForm(card, () => {
        measure('limit_join');
        if (joined) return joined();
        // Changing only the hash would skip the game's saved-round handoff on startup.
        history.replaceState(null, '', wall.back);
        location.reload();
    }, label, busy);
    if (wall.closed) return;
    panel.querySelector('p').textContent = card.querySelector('[data-continue]').textContent;
    panel.querySelector('[data-join-login]').textContent = card.querySelector('[data-limit-login]').textContent;
    panel.querySelector('.limit-options').before(form);
    form.addEventListener('input', () => {
        measure('limit_typed');
    }, { once: true });
    offerJoin(panel, encodeURIComponent(wall.back));
    nameField(form.elements.username, undefined, false);
    panel.querySelector('p').after(card.querySelector('.limit-space'));
    card.querySelector('[data-limit-guest]').prepend(panel);
    wall.panel = panel;
}

export async function openJoin(button, joined) {
    const form = await makeForm(button, joined);
    const { username } = form.elements;
    // Swap choices in place. Late provider responses cannot move the form under a finger.
    button.parentElement.classList.add('joining');
    button.setAttribute('aria-expanded', 'true');
    if (joined) {
        form.querySelector('button').classList.remove('btn-gold');
        button.parentElement.after(form);
    } else button.after(form);
    nameField(username);
    username.focus({ preventScroll: true });
    form.scrollIntoView({ block: 'nearest' });
}
