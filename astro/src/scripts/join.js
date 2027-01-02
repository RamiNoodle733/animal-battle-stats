// The ways to an account under something worth keeping: Google, Roblox, a name or a log-in, and then back to this page. It also
// counts how often people are asked and what they do then: offer_view, offer_click and offer_close (the page says where).
import { insideApp } from '../lib/in-app.mjs';
import { measure } from './analytics.js';
import { canQuick } from '../lib/one-tap.mjs';
import { authApi } from './site.js';

const ASKED = 'abs:asked';
let ways = null;
let suggestion;
// The weekly place and the offer below it promise the same name.
export const suggestedName = () => (suggestion ||= authApi('name&name='));
// All the offers on a page share the first lookup.
const watching = new WeakSet();
export const signIns = () => (ways ||= authApi('providers').then((result) => result.body?.data || {}));

// Has this visit been asked already?
export function asked() {
    try { return Boolean(sessionStorage.getItem(ASKED)); } catch { return false; }
}

// Points the links in `panel` at the sign-ins that work here: [data-join-with="google|roblox"], [data-join-email], [data-join-login].
// `back`: the page to come back to, ready for an address.
export function joinLinks(panel, back) {
    const login = panel.querySelector('[data-join-login]');
    login.href = `/login?returnTo=${back}`;
    const inside = insideApp(navigator.userAgent, navigator.standalone);
    const links = [...panel.querySelectorAll('[data-join-with]')];
    for (const link of links) {
        const by = link.dataset.joinWith;
        link.href = `/api/auth?action=${by}-start&returnTo=${back}`;
        const words = link.querySelector('span');
        words.dataset.short = by === 'google' ? 'Google' : 'Roblox'; // on a phone (abs.css)
        link.setAttribute('aria-label', words.textContent);
    }
    // The panel may be detached, far below the result or display: contents. Its login link has a real box.
    // It asks one screen ahead, also where the page scrolls inside a box: whoever gets there finds the buttons in their place.
    const choices = links.filter(link => !inside || link.dataset.joinWith !== 'google');
    if (!choices.length || watching.has(login)) return inside;
    const show = () => signIns().then(offered => {
        for (const link of choices) link.hidden = !offered[link.dataset.joinWith];
    });
    if (ways || typeof IntersectionObserver === 'undefined') show();
    else {
        watching.add(login);
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            watching.delete(login);
            show();
        }, { rootMargin: '100%', scrollMargin: '100%' });
        observer.observe(login);
    }
    return inside;
}

export function offerJoin(panel, back) {
    const inside = joinLinks(panel, back);
    const fallback = panel.querySelector('[data-join-email]');
    if (fallback) fallback.dataset.back = back;
    if ('asked' in panel.dataset) return;
    panel.dataset.asked = '';
    if (fallback) offerName(panel, fallback, inside);
    try { sessionStorage.setItem(ASKED, '1'); } catch { /* storage is blocked */ }
    measure('offer_view');
    measure('offer_seen');
    panel.addEventListener('click', ({ target }) => {
        const choice = target.closest('[data-join-with], [data-join-email], [data-join-login]');
        if (!choice) return;
        measure('offer_click');
        if (choice.dataset.joinWith) measure(`offer_${choice.dataset.joinWith}`);
        if ('joinLogin' in choice.dataset) measure('offer_login');
    });
}

export function offerName(panel, fallback, inside = false) {
    // Keep the static link until we can handle a tap. Preserve the game's scoped styles.
    const name = document.createElement('button');
    for (const { name: key, value } of fallback.attributes) if (key !== 'href') name.setAttribute(key, value);
    name.type = 'button';
    name.textContent = fallback.textContent;
    name.setAttribute('aria-expanded', 'false');
    fallback.replaceWith(name);
    // One tap comes first. In an app that shows our page itself Google doesn’t work, so there the name does too.
    if (inside || canQuick()) panel.querySelector('[data-join-with="google"]')?.before(name);
    if (canQuick()) {
        name.removeAttribute('aria-expanded');
        name.textContent = 'Keep it';
        name.classList.add('btn-gold', 'join-quick');
        // Reserve two lines even for the shortest suggestion. Neither row changes size.
        Object.assign(name.style, { width: '100%', flex: '1 0 100%', minWidth: '0', height: '52px', padding: '1px 4px',
            font: '700 14px/15px var(--font-body)', letterSpacing: 'normal', textTransform: 'none', whiteSpace: 'normal', overflowWrap: 'anywhere' });
        const idea = suggestedName();
        const ready = import('./join-form.js').then(({ quickOffer }) => quickOffer(name, panel, idea)).catch(() => null);
        name.onclick = async () => {
            if (name.disabled) return;
            name.disabled = true;
            measure('offer_name');
            const submit = await ready;
            if (submit) return submit();
            name.disabled = false; // Back brings this page as it was
            location.assign('/signup?returnTo=' + name.dataset.back);
        };
        return;
    }
    name.addEventListener('click', async () => {
        if (name.disabled) return;
        name.disabled = true;
        try {
            const { openJoin } = await import('./join-form.js');
            await openJoin(name);
            measure('offer_name');
        } catch {
            location.assign(`/signup?returnTo=${name.dataset.back}`);
        } finally {
            name.disabled = false;
        }
    });
}
