import { blocked } from './check-field.js';
// Log in, sign up, forgot and reset password. The server sets the session
// cookie; this page only posts the form and sends the player back where they
// came from (?returnTo=, same-origin paths only).
import { canQuick } from '../lib/one-tap.mjs';
import { authApi, keepAsking, toast } from './site.js';
import { sfx } from './sfx.js';
import { measure } from './analytics.js';
import authReturn from '../../../lib/auth-return.js';
import { dayNumber, savedGame, waits } from '../lib/extreme-diff-day.mjs';
import { spotOf } from '../lib/extreme-world.mjs';
import { count, say, speaks, tongue } from '../lib/tongue.mjs';
import { learn, translate, chooser } from './tongue.js';
import { insideApp } from '../lib/in-app.mjs';
import { firstCard } from '../lib/first-card.mjs';
import { guestScene } from './ground.js';
import { guestLevel } from '../lib/guest-level.mjs';
import { watchSignup } from './signup-seen.js';
import { readTap } from '../lib/vip-tap.mjs';
import { offerLine } from './vip-price.js';
import { playerName } from './player-link.js';

const SERVICES = { google: 'Google', github: 'GitHub', roblox: 'Roblox' };
const root = document.querySelector('[data-auth]');
const mode = root.dataset.mode;
const form = root.querySelector('[data-form]');
const submit = root.querySelector('[data-submit]');
const note = root.querySelector('[data-note]');
const params = new URLSearchParams(location.search);

const connect = mode === 'login' && ['google', 'github', 'roblox'].includes(params.get('connect')) ? params.get('connect') : null;
const returnTo = authReturn.safeReturnPath(params.get('returnTo'));
const afterSignup = returnTo === '/' ? '/collection' : returnTo;

function purchase() {
    const panel = root.querySelector('.auth-offer');
    const tap = panel && readTap(returnTo);
    if (!tap || tap.language) return;
    const title = root.querySelector('#auth-title');
    title.lang = 'en';
    title.textContent = mode === 'signup' ? 'Your VIP name' : 'Log in for VIP';
    root.querySelector('.auth-why').hidden = true;
    panel.querySelector('[data-plan]').textContent = offerLine(tap);
    panel.hidden = false;
    const plate = panel.querySelector('[data-preview]');
    return {
        words: ['Continue as {name}', 'Continue'],
        hint: 'Next: payment. This also makes your free account, no password needed.',
        preview(name) {
            if (plate) plate.replaceChildren(playerName(name || 'Your name', { vip: true, vipNumber: tap.number }));
        }
    };
}
const order = import.meta.env.PUBLIC_ABS_VIP === 'on' ? purchase() : undefined;

// The player's own language, when we have the words (data/tongues/account).
const learned = learn(import.meta.glob('../../../data/tongues/account/??.json'));
learned.then((reader) => {
    if (!reader) return;
    translate(root);
    const allowance = root.querySelector('.auth-benefits span');
    if (allowance) {
        const { days, rounds } = allowance.dataset;
        allowance.textContent = days ? say('No limit for {days} days, then {rounds} extra rounds a day.', { days, rounds })
            : say('Extra rounds without a limit.');
    }
});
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
const waiting = /^\/(extreme-diff|(beat|score)\/|rewards)/.test(returnTo) && waits(today);
const spot = mode === 'signup' && waiting ? spotOf(today, savedGame(today).score) : ''; // "3rd place is yours"
if (['login', 'signup'].includes(mode) && waiting) {
    root.querySelector('.auth-why').hidden = false;
    root.querySelector('#auth-title').textContent = spot || 'Save your score';
    root.querySelector('.auth-sub').textContent = say(mode === 'signup' ? 'Your {n} is waiting. Make a free account and it pays out right away.' : 'Your {n} is waiting. Log in and it pays out right away.', { n: savedGame(today).score });
}
// Whoever comes from the end of the day's free rounds reads the words of the button they tapped.
const going = mode === 'signup' && /^\/(extreme-diff#(continue|take)-|one-ton#)/.test(returnTo);
if (going) root.querySelector('#auth-title').textContent = 'Make a free account, keep going';
// Someone who picked a card on the cards page sees it here.
const card = mode === 'signup' && returnTo.startsWith('/collection') && [...root.querySelectorAll('[data-first]')].find((img) => img.dataset.first === firstCard());
if (card) {
    card.hidden = false;
    root.querySelector('#auth-title').textContent = say('Keep your card');
    root.querySelector('.auth-sub').textContent = say('Make a free account and it goes straight into your collection.');
}
// And whoever has played enough for a level or more sees what they keep, in their own language once it is here.
const pot = guestLevel();
if (mode === 'signup' && !order && (waiting || going || card || pot.level > 1)) {
    root.querySelector('.auth-benefits').remove();
    root.querySelector('.auth-sub').hidden = false;
}
function keepLevel() {
    if (!spot && !going) root.querySelector('#auth-title').textContent = say('Keep level {n}', { n: pot.level });
    root.querySelector('.auth-sub').textContent = say('{bp} BattlePoints and {xp} XP are waiting. Make a free account and it pays out right away.', { bp: count(pot.coins), xp: count(pot.xp) });
}
if (mode === 'signup' && !order && !card && pot.level > 1) {
    keepLevel();
    learned.then(keepLevel);
    root.querySelector('.auth-why').insertAdjacentHTML('afterend', guestScene(pot.level));
}
// Keep the password form independent of the optional one-tap download.
async function signupChoices() {
    const quick = root.querySelector('[data-quick]');
    const button = quick.querySelector('button');
    const choice = root.querySelector('[data-password-choice]');
    const divider = root.querySelector('.or');
    function password(focus) {
        quick.remove();
        choice.remove();
        divider.hidden = true;
        form.hidden = false;
        const input = form.elements.username;
        if (focus) input.focus();
        Promise.all([import('./name-field.js'), learned]).then(([{ nameField }]) => {
            if (input.isConnected) nameField(input, order?.preview, true, say);
        }).catch(() => { /* The password form also works without name suggestions. */ });
    }

    if (!canQuick()) return password(false);
    const idea = authApi('name&name=');
    // The name comes later, so its place stays open in the line.
    const open = { name: '{name}' };
    button.dataset.back = encodeURIComponent(afterSignup);
    const make = await Promise.all([import('./join-form.js'), learned])
        .then(([{ quickOffer }]) => {
            if (!button.isConnected || !canQuick()) return;
            // "Keep it" only where something is waiting to be kept.
            const words = order?.words || (!waiting && !card && pot.level < 2 && [say('Play as {name}', open), say('Sign up')]);
            return quickOffer(button, quick, idea, words, undefined, order);
        })
        .catch(() => null);
    if (!quick.isConnected) return;
    if (!make) return password(false);
    button.onclick = async () => {
        if (button.disabled) return;
        button.disabled = choice.disabled = true;
        try { measure('signup_quick'); } catch { /* A blocked counter cannot stop signup. */ }
        await make();
        choice.disabled = button.disabled;
    };
    choice.onclick = () => {
        if (!quick.querySelector('[type=submit]:disabled')) password(true);
    };
    divider.hidden = quick.hidden = choice.hidden = false;
}

// The server lists the sign-ins it offers and whether email goes out.
let ways;
const providers = () => ways ||= authApi('providers')
    .then(({ ok, body }) => ok && body?.data || null)
    .catch(() => null);
const providerRow = root.querySelector('[data-providers-row]');
const guest = new Promise((known) => { if (window.ABS_AUTH === 'guest') known(); else document.addEventListener('abs:guest', known, { once: true }); });
if (mode === 'signup') {
    signupChoices();
    watchSignup(() => guest.then(() => measure('signup_seen')));
    form.addEventListener('input', ({ target }) => {
        if (target.value && target.type !== 'checkbox') measure('signup_begun');
    });
    for (const by of ['google', 'roblox']) root.querySelector(`[data-${by}]`).addEventListener('click', () => measure(`signup_${by}`));
}
if (connect) {
    root.querySelector('.auth-why').hidden = false;
    learned.then(() => {
        root.querySelector('.auth-sub').textContent = say('Log in to your old account once. After that, {name} opens it, too.', { name: SERVICES[connect] });
    });
} else if (providerRow) {
    const buttons = { google: root.querySelector('[data-google]'), roblox: root.querySelector('[data-roblox]'), github: root.querySelector('[data-github]') };
    if (!buttons.github) delete buttons.github;
    Object.entries(buttons).forEach(([name, button]) => { button.href = `/api/auth?action=${name}-start&returnTo=${encodeURIComponent(returnTo)}`; });
    // Offer each provider only once the server confirms it is configured.
    learned.then(providers).then((data) => {
        // Inside TikTok, Instagram and the like Google turns its sign-in away: the form comes first there, and a line says where it works.
        const refused = insideApp(navigator.userAgent, navigator.standalone);
        Object.entries(buttons).forEach(([name, button]) => { button.hidden = !data?.[name] || (refused && name === 'google'); });
        const available = Object.values(buttons).some(button => !button.hidden);
        const inside = refused && data?.google;
        if (inside && (mode === 'login' || !form.hidden)) form.after(providerRow);
        providerRow.querySelector('.provider-choices').hidden = !available;
        if (mode === 'login') root.querySelector('[data-provider-help]').hidden = !available;
        const status = root.querySelector('[data-provider-status]');
        status.textContent = inside ? say('Google sign-in doesn’t work inside other apps. For Google, tap ⋯ or ⋮ and open this page in your browser.') + (waiting ? ` ${say('Use a name and password here to keep your score.')}` : '')
            : !data ? say('Other sign-ins could not load. Use a name and password.') : '';
        providerRow.hidden = !available && !status.textContent;
    });
}

// A player with an address already on file can ask for a reset by username alone.
if (mode === 'login') form.querySelector('a[href^="/forgot-password"]').addEventListener('click', async event => {
    const username = form.elements.login.value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return;
    event.preventDefault();
    if ((await providers())?.email === false) return location.assign(form.querySelector('a[href^="/forgot-password"]').href);
    const result = await post('forgot-password', { username });
    show(result.ok ? say('If your account has an email, we sent a reset link.') : result.error, !result.ok);
});
if (mode === 'forgot') learned.then(async () => {
    const { askFirst } = await import('../lib/visit.mjs');
    // A name is enough when the account already has an email, and nobody has to type an address for that.
    askFirst(form, say, () => { form.hidden = false; }, () => form.before(Object.assign(document.createElement('p'), {
        textContent: say('Type your username on the login page and tap "Forgot password?" there. A parent can help, too.')
    })));
});
if (mode === 'forgot') providers().then((data) => {
    if (data?.email !== false) return;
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
    if (mode === 'reset' && !params.get('token')) show(say('This reset link is incomplete. Request a new one from the forgot password page.'), true);
});
root.querySelector('[data-show-password]')?.addEventListener('click', ({ currentTarget }) => {
    const reveal = currentTarget.getAttribute('aria-pressed') !== 'true';
    currentTarget.setAttribute('aria-pressed', String(reveal));
    currentTarget.textContent = say(reveal ? 'Hide' : 'Show');
    for (const name of ['password', 'confirm']) if (form.elements[name]) form.elements[name].type = reveal ? 'text' : 'password';
});
// The link's token is read above; keep it out of the address bar and history.
if (mode === 'reset' && location.search) history.replaceState(null, '', location.pathname);

// Already signed in: log in and sign up have nothing to do.
document.addEventListener('abs:user', () => {
    if (!connect && (mode === 'login' || mode === 'signup')) location.replace(returnTo === '/' ? '/profile' : returnTo);
});

async function post(action, body) {
    const response = await fetch(`/api/auth?action=${action}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Clock': String(new Date().getTimezoneOffset()), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body)
    }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    if (response?.status === 429) return { ok: false, error: say('Too many attempts. Wait a few minutes and try again.') };
    return { ok: Boolean(response?.ok && data?.success), error: data?.error ? say(data.error) : response ? say('Something went wrong. Please try again.') : say('You appear to be offline.'), about: FIELD_OF[data?.error], data };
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

const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !/[@.]no-email\.invalid\.*$/i.test(email);

function validate(values) {
    form.querySelectorAll('[aria-invalid]').forEach((input) => { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); });
    if (mode === 'login') {
        if (!values.login?.trim()) return invalid('login', say('Enter your email or username.'));
        if (!values.password) return invalid('password', say('Enter your password.'));
    }
    if (mode === 'signup') {
        if (!/^[A-Za-z0-9_]{3,20}$/.test(values.username || '')) return invalid('username', say('Usernames are 3 to 20 letters, numbers or underscores.'));
        if ((values.password || '').length < 8) return invalid('password', say('Passwords need at least 8 characters.'));
    }
    if (mode === 'forgot' && !validEmail(values.email)) return invalid('email', say('Enter a valid email address.'));
    if (mode === 'reset') {
        if ((values.password || '').length < 8) return invalid('password', say('Passwords need at least 8 characters.'));
        if (values.password !== values.confirm) return invalid('confirm', say('The two passwords do not match.'));
    }
    return true;
}

let submitting = false;
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || submit.disabled || form.hidden) return;
    if (mode === 'signup' && (await blocked(form.elements.username) || submitting)) return;
    const values = fields();
    if (!validate(values)) return;
    submitting = true; submit.disabled = true; form.setAttribute('aria-busy', 'true');
    show('');
    let result;
    if (mode === 'login') result = await post('login', { login: values.login.trim(), password: values.password, ...(connect && { connect }) });
    else if (mode === 'signup') result = await post('signup', { username: values.username.trim(), password: values.password });
    else if (mode === 'forgot') result = await post('forgot-password', { email: values.email.trim() });
    else result = await post('reset-password', { token: params.get('token'), password: values.password });
    submitting = false;
    submit.disabled = result.ok && ['login', 'signup'].includes(mode);
    form.removeAttribute('aria-busy');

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
        location.href = connect ? `/api/auth?action=link-${connect}&connect=1` : returnTo;
    } else if (mode === 'signup') {
        measure('sign_up', { method: 'password' });
        toast(say('Account created.'));
        setTimeout(() => { location.href = afterSignup; }, 900);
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
