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
    // Our own limit says so in words. Without any, the day's share at Cloudflare is used up, and a new one begins at midnight UTC.
    if (status === 429 && !error) {
        const again = new Date();
        again.setUTCHours(24, 0, 0, 0);
        return say('So many people are here today that signing up is paused until {time}. What you’ve played stays on this device.').replace('{time}', again.toLocaleTimeString(document.documentElement.lang || undefined, { ...(document.documentElement.lang === 'ar' && { numberingSystem: 'latn' }), hour: 'numeric', minute: '2-digit' }));
    }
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

export async function quickOffer(button, panel, idea, words, joined, order) {
    const say = await joinWords(button);
    if ((joined && !current(button)) || (order && !button.isConnected)) return;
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
            line.textContent = order?.hint || say('Free account, no password needed.');
            if (order) {
                button.lang = line.lang = 'en';
                line.id = 'payment-next';
                button.setAttribute('aria-describedby', line.id);
            }
            button.after(line);
        }
    }
    const note = document.createElement('strong');
    note.className = 'join-free';
    note.setAttribute('role', 'alert');
    another.onclick = async () => {
        if (button.disabled || (joined && !current(button))) return;
        another.disabled = button.disabled = true;
        if (joined) measure(button.closest('[data-table-place]') ? 'table_take' : 'week_take');
        note.remove();
        try {
            await openJoin(button, joined, order);
        } catch {
            if (!current(button)) return;
            another.disabled = button.disabled = false;
            note.textContent = say('Something went wrong. Please try again.');
            button.after(note);
            return;
        }
        another.remove();
        line.remove();
    };
    const [named, plain] = words || [say('Keep it as {name}'), say('Keep it')];
    let username;
    function show(value) {
        username = value;
        if (joined && (button.disabled || !current(button))) return;
        if (order && (button.hidden || !button.isConnected)) return;
        order?.preview(value);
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

async function makeForm(button, joined, label, busy, { door, order } = {}) {
    const say = await joinWords(order ? button.parentElement : button);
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
    if (document.documentElement?.lang === 'ar') username.dir = 'ltr';
    const submit = form.querySelector('button');
    username.previousElementSibling.textContent = say('Username');
    username.nextElementSibling.textContent = say("3 to 20 letters, numbers or underscores. Everybody can see it, so don't use your real name.");
    if (password) {
        password.previousElementSibling.textContent = say('Password');
        password.nextElementSibling.textContent = say('At least 8 characters.');
    } else {
        const line = document.createElement('small');
        line.textContent = order?.hint || say('Free account, no password needed.');
        if (order) line.lang = submit.lang = 'en';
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
    function working(value) {
        username.readOnly = submit.disabled = value;
        if (busy) {
            if (value) form.setAttribute('aria-busy', 'true');
            else form.removeAttribute('aria-busy');
            submit.textContent = value ? busy : label;
        }
        door?.working(value);
    }
    if (door) {
        door.reset = () => working(false);
        if (door.initial) username.value = username.defaultValue = door.initial;
    }
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submit.disabled || await blocked(username) || submit.disabled || creating || !form.isConnected) return;
        note.remove();
        for (const field of [username, password]) field?.removeAttribute('aria-invalid');
        if (!/^[A-Za-z0-9_]{3,20}$/.test(username.value)) return wrong(username, say('Usernames are 3 to 20 letters, numbers or underscores.'));
        if (password && password.value.length < 8) return wrong(password, say('Passwords need at least 8 characters.'));
        working(true);
        const body = quick ? { username: username.value, quick: true } : { username: username.value, password: password.value };
        const retry = quick && (suggested() || (door?.initial && username.value === door.initial)) && (value => {
            username.value = value;
            preview(value);
        });
        await create(body, retry, say, joined || (() => goBack(button)), (atName, message) => {
            working(false);
            wrong(atName ? username : null, message);
        });
    });
    function preview(value) {
        if (!order) return;
        order.preview(value);
        submit.textContent = value ? order.words[0].replace('{name}', value) : order.words[1];
    }
    const suggested = nameField(username, preview, !label, line => {
        if (line === 'Use 3 to 20 letters, numbers or underscores.') return say('Usernames are 3 to 20 letters, numbers or underscores.');
        if (line === 'Too many checks. Try again in a minute.') return say('Too many attempts. Wait a few minutes and try again.');
        return say(line);
    }, door?.sure);
    return form;
}

// One field with a name in it already, for a window of its own (ja-join.js).
export const nameForm = (panel, joined, label, busy, initial) => makeForm(panel, joined, label, busy, { door: { initial, sure: Boolean(initial), working() {} } });

export async function cardForm(panel, joined) {
    const form = await makeForm(panel, joined, 'Keep it');
    if (!form.elements.password) panel.querySelector('.first-intro p').textContent = 'It goes straight into your collection.';
    return form;
}

export async function openLimit(card, wall, label, busy, joined, door) {
    const panel = card.querySelector('[data-limit-template]').content.firstElementChild.cloneNode(true);
    const options = panel.querySelector('.limit-options');
    const login = panel.querySelector('[data-join-login]');
    const line = panel.querySelector('p');
    function enter() {
        measure('limit_join');
        if (joined) return joined();
        // Changing only the hash would skip the game's saved-round handoff on startup.
        history.replaceState(null, '', wall.back);
        location.reload();
    }
    function typed() {
        if (door) door.initial = '';
        measure('limit_typed');
    }
    login.textContent = card.querySelector('[data-limit-login]').textContent;
    if (import.meta.env.PUBLIC_ABS_VIP === 'on' && door) {
        const say = await joinWords(card);
        if (wall.closed) return;
        options.append(login);
        limitDoor(card, wall, door, line, say, label, busy, enter, typed);
    } else {
        const form = await makeForm(card, enter, label, busy);
        if (wall.closed) return;
        line.textContent = card.querySelector('[data-continue]').textContent;
        options.before(form);
        form.addEventListener('input', typed, { once: true });
    }
    offerJoin(panel, encodeURIComponent(wall.back));
    if (door) line.before(card.querySelector('.limit-space'));
    else line.after(card.querySelector('.limit-space'));
    card.querySelector('[data-limit-guest]').prepend(panel);
    wall.panel = panel;
}

// The same control submits the suggested name, or the form once the player has opened it.
function limitDoor(card, wall, door, line, say, label, busy, enter, typed) {
    const { button } = door;
    const caption = button.querySelector('.btn');
    const quick = canQuick();
    const another = document.createElement('button');
    const note = document.createElement('strong');
    const name = document.createElement('b');
    const words = document.createElement('span');
    const [before, after] = door.name.split('{name}');
    let form, suggestion, editing = false, turn = 0;
    line.hidden = !quick;
    another.type = 'button';
    another.className = 'xd-link';
    another.textContent = say('Another name');
    note.setAttribute('role', 'alert');
    note.className = 'join-free';
    door.working = value => {
        button.disabled = another.disabled = value;
        caption.textContent = value ? busy : label;
        button.setAttribute('aria-busy', String(value));
    };
    function restore(event) {
        if (!event.persisted) return;
        turn++;
        if (door.reset) door.reset();
        else door.working(false);
    }
    door.working(false);
    async function signedIn(event) {
        if (event.key !== 'abs:in' || !event.newValue) return;
        const result = await authApi('me', { token: null });
        if (button.onclick && !wall.closed && result.ok && result.body.data?.user) {
            history.replaceState(null, '', wall.back);
            location.reload();
        }
    }
    window.addEventListener('storage', signedIn);
    window.addEventListener('pageshow', restore);
    wall.detach = () => {
        turn++;
        window.removeEventListener('storage', signedIn);
        window.removeEventListener('pageshow', restore);
        button.onclick = null;
    };
    function show(value) {
        door.initial = value;
        name.textContent = value;
        words.hidden = false;
    }
    if (quick) {
        words.append(before, name, after + ' ' + door.password);
        words.hidden = true;
        line.append(words, ' ', another);
        suggestion = suggestedName().then(result => {
            const value = result.ok && result.body.ideas?.[0];
            if (value && !editing) show(value);
            return result;
        });
    }
    async function edit() {
        if (editing || button.disabled) return;
        editing = true;
        note.remove();
        form = await makeForm(card, enter, label, busy, { door });
        if (wall.closed || !button.onclick) return;
        form.addEventListener('input', typed, { once: true });
        line.replaceWith(form);
        form.elements.username.focus({ preventScroll: true });
        form.elements.username.select();
        form.scrollIntoView({ block: 'nearest' });
    }
    another.onclick = edit;
    button.onclick = async () => {
        if (button.disabled) return;
        if (editing) return form?.querySelector('[type=submit]').click();
        if (!quick) return edit();
        const request = ++turn;
        door.working(true);
        note.remove();
        function wrong(field, message) {
            if (turn !== request) return;
            door.working(false);
            note.textContent = message;
            line.after(note);
            note.scrollIntoView({ block: 'nearest' });
        }
        const result = await suggestion;
        if (turn !== request || wall.closed) return;
        if (!door.initial && result) {
            suggestion = null;
            return wrong(false, failure(result, say));
        }
        return create({ username: door.initial, quick: true }, show, say, enter, wrong);
    };
}

export async function openJoin(button, joined, order) {
    const form = await makeForm(button, joined, undefined, undefined, { order });
    if ((joined || order) && !current(button)) return;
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
