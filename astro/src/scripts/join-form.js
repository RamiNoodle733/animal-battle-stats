import { blocked } from './check-field.js';
// Downloaded on a tap or at the extra-round limit, along with its styles and the selected language.
import '../styles/join-form.css';
import { guestLevel } from '../lib/guest-level.mjs';
import { guestScene } from './ground.js';
import { nameField } from './name-field.js';
import { authApi, keepAsking } from './site.js';
import { measure } from './analytics.js';
import { joinWords } from './account-words.js';
import { canQuick } from '../lib/one-tap.mjs';
import { quickStep } from '../lib/counted.mjs';
import { offerJoin, suggestedName } from './join.js';
import authReturn from '../../../lib/auth-return.js';

const TAKEN = 'An account with this username already exists';
let creating = false;

function failure({ body, status }, say) {
    const error = body.error;
    if (error === TAKEN || error === "That name isn't allowed here. Please choose another one.") return say(error);
    return say(status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : 'Something went wrong. Please try again.');
}

function goBack(button) {
    const path = authReturn.safeReturnPath(decodeURIComponent(button.dataset.back));
    if (path.split('#')[0] === location.pathname + location.search) {
        history.replaceState(null, '', path);
        location.reload();
    } else location.assign(path);
}

// A tap before the suggestion arrives joins the same request. Only untouched suggestions may change.
async function create(body, retry, say, joined, wrong) {
    if (creating) return wrong(false, say('Something went wrong. Please try again.'));
    creating = true;
    try {
        if (body.quick && !canQuick()) return location.reload();
        for (let attempt = 0; ; attempt++) {
            if (!body.username) {
                const ideas = await authApi('name&name=');
                body.username = ideas.ok && ideas.body.ideas?.[0];
                if (!body.username) return wrong(false, failure(ideas, say));
                retry(body.username);
            }
            const result = await authApi('signup', { method: 'POST', body });
            if (result.ok && result.body.success) {
                keepAsking(true);
                if (body.quick) quickStep(result.body.data?.user, 'made', measure);
                measure('sign_up', { method: body.quick ? 'quick' : 'password' });
                return joined();
            }
            const { error } = result.body;
            if (retry && attempt < 2 && error === TAKEN) { body.username = ''; continue; }
            return wrong(error === TAKEN || error === "That name isn't allowed here. Please choose another one.", failure(result, say));
        }
    } finally { creating = false; }
}

export function takePlace(button, joined) {
    if (!current(button)) return;
    const label = button.textContent;
    return quickOffer(button, button.parentElement, suggestedName(), [label + '\n{name}', label], joined);
}

function current(button) {
    return button.isConnected && !button.closest('[hidden]');
}

export async function quickOffer(button, panel, idea, words, joined) {
    const say = await joinWords(button);
    if (joined && !current(button)) return;
    const login = panel.querySelector('[data-join-login]');
    const another = document.createElement('button');
    another.type = 'button';
    another.className = 'join-other';
    another.textContent = say('Another name');
    const line = document.createElement('small');
    line.className = 'join-free';
    if (joined) {
        line.append(say('Free account, no password needed.'), ' ', another);
        panel.after(line);
    } else {
        if (login) login.before(another, ' ');
        else button.after(another);
        if (!panel.querySelector('[data-join-why], [data-pay-why]') && !/free account/i.test(panel.textContent)) {
            line.textContent = say('Free account, no password needed.');
            button.after(line);
        }
    }
    const note = document.createElement('strong');
    note.className = 'join-free';
    note.setAttribute('role', 'alert');
    another.onclick = async () => {
        if (button.disabled || (joined && !current(button))) return;
        another.disabled = button.disabled = true;
        if (joined) measure('week_take');
        note.remove();
        await openJoin(button, joined);
        another.remove();
        line.remove();
    };
    const [named, plain] = words || [say('Keep it as {name}'), say('Keep it')];
    let username;
    function show(value) {
        username = value;
        if (joined && (button.disabled || !current(button))) return;
        button.textContent = value ? named.replace('{name}', value) : plain;
    }
    show();
    const ready = idea.then(result => {
        if (result.ok) show(result.body.ideas?.[0]);
        return result;
    });
    return async () => {
        another.disabled = true;
        note.remove();
        function wrong(field, message) {
            if (joined && !current(button)) return;
            note.textContent = message;
            (joined ? line : button).after(note);
            another.disabled = button.disabled = false;
            if (joined) show(username);
        }
        const result = await ready;
        if (joined && !current(button)) return;
        if (!username && joined) throw new Error('Missing weekly name');
        if (!username && idea) {
            idea = null;
            return wrong(false, failure(result, say));
        }
        return create({ username, quick: true }, show, say, joined || (() => goBack(button)), wrong);
    };
}

async function makeForm(button, joined, label, busy) {
    const say = await joinWords(button);
    const quick = canQuick();
    const form = document.createElement('form');
    form.method = 'post';
    form.noValidate = true;
    form.className = 'join-form';
    form.innerHTML = `
        <label><span></span><input name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required minlength="3" maxlength="20"><small></small></label>
        <label><span></span><input type="password" name="password" autocomplete="new-password" required minlength="8" maxlength="200"><small></small></label>
        <button class="btn btn-gold" type="submit"></button>`;
    if (!label && !quick) form.insertAdjacentHTML('afterbegin', guestScene(Number(button.closest('[data-start-level]')?.dataset.startLevel) || guestLevel().level));
    if (quick) form.elements.password.closest('label').remove();
    const { username, password } = form.elements;
    const submit = form.querySelector('button');
    username.previousElementSibling.textContent = say('Username');
    username.nextElementSibling.textContent = say("3 to 20 letters, numbers or underscores. Everybody can see it, so don't use your real name.");
    if (password) {
        password.previousElementSibling.textContent = say('Password');
        password.nextElementSibling.textContent = say('At least 8 characters.');
    } else {
        const line = document.createElement('small');
        line.textContent = say('Free account, no password needed.');
        submit.after(line);
    }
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
        if (submit.disabled || await blocked(username) || submit.disabled || creating || !form.isConnected) return;
        note.remove();
        for (const field of [username, password]) field?.removeAttribute('aria-invalid');
        if (!/^[A-Za-z0-9_]{3,20}$/.test(username.value)) return wrong(username, say('Usernames are 3 to 20 letters, numbers or underscores.'));
        if (password && password.value.length < 8) return wrong(password, say('Passwords need at least 8 characters.'));
        submit.disabled = true;
        if (busy) {
            form.setAttribute('aria-busy', 'true');
            submit.textContent = busy;
        }
        username.readOnly = true;
        const body = quick ? { username: username.value, quick: true } : { username: username.value, password: password.value };
        const retry = quick && suggested() && (value => { username.value = value; });
        await create(body, retry, say, joined || (() => goBack(button)), (atName, message) => {
            username.readOnly = submit.disabled = false;
            if (busy) {
                form.removeAttribute('aria-busy');
                submit.textContent = label;
            }
            wrong(atName ? username : null, message);
        });
    });
    const suggested = nameField(username, undefined, !label, line => {
        if (line === 'Use 3 to 20 letters, numbers or underscores.') return say('Usernames are 3 to 20 letters, numbers or underscores.');
        if (line === 'Too many checks. Try again in a minute.') return say('Too many attempts. Wait a few minutes and try again.');
        return say(line);
    });
    return form;
}

export async function cardForm(panel, joined) {
    const form = await makeForm(panel, joined, 'Keep it');
    if (!form.elements.password) panel.querySelector('.first-intro p').textContent = 'It goes straight into your collection.';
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
    panel.querySelector('p').after(card.querySelector('.limit-space'));
    card.querySelector('[data-limit-guest]').prepend(panel);
    wall.panel = panel;
}

export async function openJoin(button, joined) {
    const form = await makeForm(button, joined);
    if (joined && !current(button)) return;
    const { username } = form.elements;
    // Swap choices in place. Late provider responses cannot move the form under a finger.
    if (form.elements.password) button.parentElement.classList.add('joining');
    else button.hidden = true;
    button.setAttribute('aria-expanded', 'true');
    if (joined) {
        if (form.elements.password) form.querySelector('button').classList.remove('btn-gold');
        button.parentElement.after(form);
    } else button.after(form);
    username.focus({ preventScroll: true });
    form.scrollIntoView({ block: 'nearest' });
}
