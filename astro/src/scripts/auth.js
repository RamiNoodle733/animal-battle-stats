// Log in, sign up, forgot and reset password. The server sets the session
// cookie; this page only posts the form and sends the player back where they
// came from (?returnTo=, same-origin paths only).
import { keepAsking, toast } from './site.js';
import { sfx } from './sfx.js';
import { measure } from './analytics.js';
import authReturn from '../../../lib/auth-return.js';
import { dayNumber, savedGame, waits } from '../lib/extreme-diff-day.mjs';
import { count, say, speaks, tongue } from '../lib/tongue.mjs';
import { learn, translate, chooser } from './tongue.js';
import { insideApp } from '../lib/in-app.mjs';
import { oneTap } from './one-tap.js';
import { firstCard } from '../lib/first-card.mjs';
import { guestLevel } from '../lib/guest-level.mjs';

const root = document.querySelector('[data-auth]');
const mode = root.dataset.mode;
const form = root.querySelector('[data-form]');
const submit = root.querySelector('[data-submit]');
const note = root.querySelector('[data-note]');
const params = new URLSearchParams(location.search);

const returnTo = authReturn.safeReturnPath(params.get('returnTo'));

// The player's own language, when we have the words (data/tongues/account).
const learned = learn(import.meta.glob('../../../data/tongues/account/??.json'));
learned.then((reader) => { if (reader) translate(root); });
chooser(root, learned);

function show(message, error = false) {
    note.textContent = message;
    note.classList.toggle('error', error);
    note.hidden = !message;
}

// Carry ?returnTo across the log in / sign up tabs and into Roblox and Google sign-in.
if (returnTo !== '/') {
    root.querySelectorAll('[data-keep-return]').forEach((link) => { link.href = `${link.getAttribute('href')}?returnTo=${encodeURIComponent(returnTo)}`; });
}
// Someone who just finished Extreme Diff is here to keep it, so this page says so.
const today = dayNumber(Date.now());
const waiting = /^\/(extreme-diff|beat\/|rewards)/.test(returnTo) && waits(today);
if (['login', 'signup'].includes(mode) && waiting) {
    root.querySelector('#auth-title').textContent = 'Save your score';
    root.querySelector('.auth-sub').textContent = say(mode === 'signup' ? 'Your {n} is waiting. Make a free account and it pays out right away.' : 'Your {n} is waiting. Log in and it pays out right away.', { n: savedGame(today).score });
}
// Someone who picked a card on the cards page sees it here.
const card = mode === 'signup' && returnTo.startsWith('/collection') && [...root.querySelectorAll('[data-first]')].find((img) => img.dataset.first === firstCard());
if (card) {
    card.hidden = false;
    root.querySelector('#auth-title').textContent = say('Keep your card');
    root.querySelector('.auth-sub').textContent = say('Make a free account and it goes straight into your collection.');
}
// And whoever has played enough for a level or more sees what they keep, in their own language once it is here.
const pot = guestLevel();
function keepLevel() {
    root.querySelector('#auth-title').textContent = say('Keep level {n}', { n: pot.level });
    root.querySelector('.auth-sub').textContent = say('{bp} BattlePoints and {xp} XP are waiting. Make a free account and it pays out right away.', { bp: count(pot.coins), xp: count(pot.xp) });
}
if (mode === 'signup' && !card && pot.level > 1) {
    keepLevel();
    learned.then(keepLevel);
}
// What the server has set up: Google and Roblox sign-in, and whether email goes out.
const providers = fetch('/api/auth?action=providers', { headers: { Accept: 'application/json' } })
    .then((response) => (response.ok ? response.json() : null))
    .then((body) => body?.data || null)
    .catch(() => null);
const providerRow = root.querySelector('[data-providers-row]');
const guest = new Promise((known) => { if (window.ABS_AUTH === 'guest') known(); else document.addEventListener('abs:guest', known, { once: true }); });
if (providerRow) {
    const buttons = { google: root.querySelector('[data-google]'), roblox: root.querySelector('[data-roblox]'), github: root.querySelector('[data-github]') };
    Object.entries(buttons).forEach(([name, button]) => { button.href = `/api/auth?action=${name}-start&returnTo=${encodeURIComponent(returnTo)}`; });
    // Offer each provider only once the server confirms it is configured.
    learned.then(() => providers).then((data) => {
        // Inside TikTok, Instagram and the like Google turns its sign-in away: email comes first there, and a line says where it works.
        const refused = Boolean(data?.google) && insideApp(navigator.userAgent, navigator.standalone);
        Object.entries(buttons).forEach(([name, button]) => { button.hidden = !data?.[name] || (refused && name === 'google'); });
        if (refused) form.after(providerRow);
        providerRow.hidden = false;
        // Google's one tap only for a guest who hasn't begun to fill in the form.
        guest.then(() => { if (![...form.elements].some((field) => /^(text|email|password)$/.test(field.type) && field.value)) oneTap(data?.googleId, providerRow, encodeURIComponent(returnTo), mode === 'login' ? 'signin' : 'signup'); });
        const unavailable = Object.keys(buttons).filter((name) => !data?.[name]).map((name) => ({ google: 'Google', roblox: 'Roblox', github: 'GitHub' })[name]);
        const anyAvailable = Object.keys(buttons).some((name) => data?.[name]);
        const names = unavailable.join(', ');
        root.querySelector('[data-provider-status]').textContent = refused ? say('Google sign-in doesn’t work inside other apps. For Google, tap ⋯ or ⋮ and open this page in your browser.') + (waiting ? ` ${say('Your score is only saved here, so use email to keep it.')}` : '')
            : !data ? say('Other sign-in options could not load. Email and password are available.')
            : !unavailable.length ? ''
            : say(anyAvailable ? '{names} sign-in is not available yet. Choose another option above or use email and password.' : '{names} sign-in is not available yet. Use email and password.', { names });
        providerRow.querySelector('.or').hidden = refused || !['google', 'roblox', 'github'].some((name) => data?.[name]);
    });
}

// Until the site sends email, no reset link can arrive: say so rather than promise one.
let emailOn = true;
providers.then((data) => {
    if (data?.email !== false) return;
    emailOn = false;
    if (mode !== 'forgot') return;
    submit.disabled = true;
    const discord = Object.assign(document.createElement('a'), { className: 'link', href: root.dataset.discord || '/about', textContent: 'Discord', target: '_blank', rel: 'noopener' });
    note.replaceChildren('Reset emails are not switched on yet. Message us on ', discord, ' and we will get you back in.');
    note.classList.remove('error');
    note.hidden = false;
});

// What the page before this one has to say, once the language is known.
learned.then(() => {
    if (params.get('verified') === '1') show(say('Email verified. You can log in now.'));
    for (const [key, name] of [['google_error', 'Google'], ['roblox_error', 'Roblox'], ['github_error', 'GitHub']]) {
        const told = params.get('message');
        if (params.get(key)) show(told && (tongue() === 'en' || speaks(told)) ? say(told) : say('{name} sign-in failed. Please try again.', { name }), true);
    }
    if (mode === 'reset' && (!params.get('email') || !params.get('token'))) show(say('This reset link is incomplete. Request a new one from the forgot password page.'), true);
});
root.querySelector('[data-show-password]')?.addEventListener('change', (event) => {
    ['password', 'confirm'].forEach((name) => { if (form.elements[name]) form.elements[name].type = event.target.checked ? 'text' : 'password'; });
});
// The link's email and token are read above; keep them out of the address bar and history.
if (mode === 'reset' && location.search) history.replaceState(null, '', location.pathname);

// Already signed in: log in and sign up have nothing to do.
document.addEventListener('abs:user', () => {
    if (mode === 'login' || mode === 'signup') location.replace(returnTo === '/' ? '/profile' : returnTo);
});

async function post(action, body) {
    const response = await fetch(`/api/auth?action=${action}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body)
    }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    if (response?.status === 429) return { ok: false, error: say('Too many attempts. Wait a few minutes and try again.') };
    return { ok: Boolean(response?.ok && data?.success), mailed: data?.data?.mailed !== false, error: data?.error ? say(data.error) : response ? say('Something went wrong. Please try again.') : say('You appear to be offline.'), about: FIELD_OF[data?.error], data };
}

function fields() {
    return Object.fromEntries(new FormData(form).entries());
}

// What went wrong stands where the player is looking: above the field it is about, above the one they are typing in, or
// above the button. At the top of the page nobody on a phone saw it.
function wrong(message, name) {
    const field = form.elements[name];
    const input = field || (document.activeElement?.closest('.fld') ? document.activeElement : null);
    (input?.closest('.fld') || submit).before(note);
    show(message, true);
    if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', note.id);
        field.focus();
    }
    note.scrollIntoView({ block: 'nearest' });
    sfx.error();
}
function invalid(name, message) {
    wrong(message, name);
    return false;
}
// Which field an answer from the server is about.
const FIELD_OF = {
    'An account with this email already exists': 'email',
    'Please provide a valid email address': 'email',
    'An account with this username already exists': 'username',
    'That name isn\'t allowed here. Please choose another one.': 'username'
};

function validate(values) {
    form.querySelectorAll('[aria-invalid]').forEach((input) => { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); });
    if (mode === 'login') {
        if (!values.login?.trim()) return invalid('login', say('Enter your email or username.'));
        if (!values.password) return invalid('password', say('Enter your password.'));
    }
    if (mode === 'signup') {
        if (!/^[A-Za-z0-9_]{3,20}$/.test(values.username || '')) return invalid('username', say('Usernames are 3 to 20 letters, numbers or underscores.'));
        if (!/^\S+@\S+\.\S+$/.test(values.email || '')) return invalid('email', say('Enter a valid email address.'));
        if ((values.password || '').length < 8) return invalid('password', say('Passwords need at least 8 characters.'));
    }
    if (mode === 'forgot' && !/^\S+@\S+\.\S+$/.test(values.email || '')) return invalid('email', say('Enter a valid email address.'));
    if (mode === 'reset') {
        if ((values.password || '').length < 8) return invalid('password', say('Passwords need at least 8 characters.'));
        if (values.password !== values.confirm) return invalid('confirm', say('The two passwords do not match.'));
    }
    return true;
}

let submitting = false;
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || submit.disabled) return;
    const values = fields();
    if (!validate(values)) return;
    submitting = true; submit.disabled = true; form.setAttribute('aria-busy', 'true');
    show('');
    let result;
    if (mode === 'login') result = await post('login', { login: values.login.trim(), password: values.password });
    else if (mode === 'signup') result = await post('signup', { username: values.username.trim(), email: values.email.trim(), password: values.password, updates: values.updates === 'on' });
    else if (mode === 'forgot') result = await post('forgot-password', { email: values.email.trim() });
    else result = await post('reset-password', { email: params.get('email'), token: params.get('token'), password: values.password });
    submitting = false; submit.disabled = false; form.removeAttribute('aria-busy');

    if (!result.ok) {
        wrong(result.error, result.about);
        return;
    }
    submit.before(note);
    sfx.win();
    if (mode === 'login' || mode === 'signup') keepAsking(true); // the next page is a player's from its first moment
    if (mode === 'login') {
        toast(say('Welcome back!'));
        measure('login', { method: 'password' });
        location.href = returnTo;
    } else if (mode === 'signup') {
        measure('sign_up', { method: 'password' });
        toast(say(emailOn && result.mailed ? 'Account created. Check your email to verify it.' : 'Account created.'));
        setTimeout(() => { location.href = returnTo === '/' ? '/collection' : returnTo; }, 900);
    } else if (mode === 'forgot') {
        form.reset();
        show(say(result.data?.message || 'If an account matches that email, a password reset link has been sent.'));
    } else {
        form.reset();
        show(say('Password saved. Log in with your new password.'));
        setTimeout(() => { location.href = '/login'; }, 1400);
    }
});
submit.disabled = false; // from here on the button does something
