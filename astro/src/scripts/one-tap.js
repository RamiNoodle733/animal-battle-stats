// Google's one-tap sign-in: Chrome and Edge show whoever is signed in to Google in a small box of their own, and one tap makes an
// account here, or opens theirs, without leaving the page. It comes with an offer (scripts/join.js) and on the sign-in pages, once a
// visit, goes away with what it came with, and stays away for a while from whoever closed it. Safari and Firefox don't know the account:
// Google would put a bar over the score there that does no more than our own button. https://developers.google.com/identity/gsi/web
import { insideApp } from '../lib/in-app.mjs';
import { measure } from './analytics.js';
import { authApi } from './site.js';

// Once a player starts their own form, even a late Google script must stay out of the way.
export function stopOneTap(panel) {
    panel.dataset.typing = '';
    panel.dispatchEvent(new Event('abs:stop-one-tap'));
}

const SEEN = 'abs:one-tap';
let seen = false;
function first() {
    try { seen ||= Boolean(sessionStorage.getItem(SEEN)); sessionStorage.setItem(SEEN, '1'); } catch { /* storage is blocked: once a page then */ }
    return !seen && (seen = true);
}

// `panel`: what it comes with. `back`: the page to come back to, ready for an address, as in the links beside it.
export async function oneTap(clientId, panel, back, context = 'signup') {
    const there = () => !('typing' in panel.dataset) && window.ABS_AUTH !== 'user' && panel.getClientRects().length > 0;
    if (!clientId || !('IdentityCredential' in window) || insideApp(navigator.userAgent, navigator.standalone) || !there() || !first()) return;
    const loaded = await new Promise((done) => {
        document.head.append(Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', onload: () => done(true), onerror: () => done(false) }));
    });
    const id = loaded && window.google?.accounts?.id;
    if (!id || !there()) return;
    id.initialize({
        client_id: clientId,
        context,
        cancel_on_tap_outside: false,
        use_fedcm_for_prompt: true,
        async callback({ credential }) {
            if (!there()) return;
            measure('one_tap');
            for (const way of panel.querySelectorAll('[href*="google-start"]')) way.classList.add('is-waiting');
            const { body } = await authApi('google-tap', { method: 'POST', body: { credential, returnTo: decodeURIComponent(back) } });
            // Whatever went wrong here, the usual way to Google and back still works.
            location.assign(body?.data?.to || `/api/auth?action=google-start&returnTo=${back}`);
        }
    });
    id.prompt();
    // Somebody plays on: the box doesn't stand over the next fight.
    const watch = new ResizeObserver(() => { if (!there()) cancel(); });
    function cancel() {
        watch.disconnect();
        panel.removeEventListener('abs:stop-one-tap', cancel);
        id.cancel();
    }
    panel.addEventListener('abs:stop-one-tap', cancel);
    watch.observe(panel);
}
