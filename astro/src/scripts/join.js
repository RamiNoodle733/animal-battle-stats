// The ways to an account under something worth keeping: Google, Roblox, email or a log-in, and then back to this page. It also
// counts how often people are asked and what they do then: offer_view, offer_click and offer_close (the page says where).
import { insideApp } from '../lib/in-app.mjs';
import { measure } from './analytics.js';
import { oneTap } from './one-tap.js';
import { authApi } from './site.js';

const ASKED = 'abs:asked';
let ways = null;
// Which sign-ins are set up. A page that may ask soon calls it early, so the buttons are there at once.
export const signIns = () => (ways ||= authApi('providers').then((result) => result.body?.data || {}));

// Has this visit been asked already?
export function asked() {
    try { return Boolean(sessionStorage.getItem(ASKED)); } catch { return false; }
}

// Points the links in `panel` at the sign-ins that work here: [data-join-with="google|roblox"], [data-join-email], [data-join-login].
// `back`: the page to come back to, ready for an address.
export function offerJoin(panel, back) {
    const email = panel.querySelector('[data-join-email]');
    email.href = `/signup?returnTo=${back}`;
    panel.querySelector('[data-join-login]').href = `/login?returnTo=${back}`;
    // Inside TikTok, Instagram and the like Google turns its sign-in away: the button for email stands there instead.
    const inside = insideApp(navigator.userAgent, navigator.standalone);
    if (inside) {
        email.className = 'btn btn-white';
        panel.querySelector('[data-join-with="google"]').before(email);
    }
    for (const link of panel.querySelectorAll('[data-join-with]')) {
        const by = link.dataset.joinWith;
        link.href = `/api/auth?action=${by}-start&returnTo=${back}`;
        signIns().then((offered) => { link.hidden = !offered[by] || (inside && by === 'google'); });
    }
    if ('asked' in panel.dataset) return;
    panel.dataset.asked = '';
    try { sessionStorage.setItem(ASKED, '1'); } catch { /* storage is blocked */ }
    measure('offer_view');
    // Google's one tap comes a moment later: the first look belongs to what there is to keep.
    signIns().then(({ googleId }) => setTimeout(oneTap, 1800, googleId, panel, back));
    panel.addEventListener('click', ({ target }) => {
        if (target.closest('[data-join-with], [data-join-email], [data-join-login]')) measure('offer_click');
    });
}
