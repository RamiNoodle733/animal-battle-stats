import { authApi, visitor, loadAnimalIndex } from './site.js';
import { planName, planDetail, priceLabel, priceSign } from './vip-price.js';
import { readTap, rememberTap, canResume } from '../lib/vip-tap.mjs';
import '../styles/vip-price.css';
import { measure } from './analytics.js';
import { playerName } from './player-link.js';

let pending = readTap(location.pathname + location.search + location.hash, true);
const root = document.querySelector('[data-membership]');
const $ = (selector) => root.querySelector(selector);
const note = (words) => { $('[data-note]').textContent = words; };
const params = new URLSearchParams(location.search);
const parent = /^\/vip\/for\/([^/]+)\/?$/.exec(location.pathname);
const invite = /^#take-([a-f0-9]{48})$/.exec(location.hash);
const form = $('form');
let target = parent?.[1] || params.get('gift') || '';
let selected = params.get('plan') || 'forever';
let paying = false;
let visit = 0;
let sharing = false;
let showing = 0;
let me;
const ask = (query = '') => authApi('vip&' + query);
// A blocked counter must never interrupt signup, checkout or a return from payment.
function record(name) {
    try { measure(name); } catch { /* best effort */ }
}

// Keep the chosen plan and return address across signup.
function join(offer, number) {
    const plan = offer?.plan;
    if (plan) params.set('plan', plan);
    const query = params.toString();
    const path = location.pathname + (query && '?' + query) + location.hash;
    if (offer) rememberTap(path, offer, number);
    location.assign('/signup?returnTo=' + encodeURIComponent(path));
    if (plan) record((me ? 'vip_reauth_' : 'vip_join_') + plan);
}

// The player as everybody will see them: their animal, their name in gold and their number.
async function face(card, name, slug, number, before = '') {
    card.querySelector('strong').replaceChildren(before, playerName(name, { vip: true, vipNumber: number }));
    const img = card.querySelector('img');
    img.hidden = true;
    if (!slug) return;
    const turn = showing;
    const animal = (await loadAnimalIndex()).find((a) => a.s === slug || a.n.toLowerCase() === slug.toLowerCase());
    if (animal && turn === showing) Object.assign(img, { src: animal.m, alt: animal.n, hidden: false });
}

function finish(number, mine = true) {
    note('');
    $('[data-claim]').hidden = true;
    $('[data-success]').hidden = false;
    $('[data-result]').textContent = (mine ? "You're VIP #" : 'You gave VIP #') + number + '.';
    if (mine && me) {
        // The receipt can arrive after the account lookup on this page.
        Object.assign(me, { vip: true, vipNumber: number });
        protect($('[data-result]'));
        for (const part of root.querySelectorAll('[data-now]')) part.hidden = false;
        face($('div[data-now]'), me.displayName || me.username, me.profileAnimal, number);
        showSeats($('[data-seats]'));
    }
    let back;
    try { back = sessionStorage.getItem('abs-next-round'); sessionStorage.removeItem('abs-next-round'); } catch { /* unavailable */ }
    if (mine && (back === '/one-ton#more' || /^\/extreme-diff#(?:continue-\d{1,5}(?:-[\w-]+)?|past\d*|take-[a-z0-9-]+(?:\.f)?)$/.test(back))) $('[data-keep]').href = back;
    if (mine && back === 'career') {
        $('[data-keep]').href = '/profile?game=extreme&review=1#record';
        $('[data-keep]').textContent = 'Review my rounds';
    }
    history.replaceState(null, '', '/vip');
}

async function paid(id) {
    note('Waiting for Stripe to confirm your payment. Your account will keep it even if you close this page.');
    for (let i = 0; i < 15; i++) {
        const data = (await ask('paid=' + encodeURIComponent(id))).body?.data;
        if (data?.number) return finish(data.number, data.mine);
        await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    note('Payment is still being checked. Refresh to check again.');
}

function showSeats(panel) {
    import('./vip-profile.js').then(({ seats }) => panel.isConnected && seats(panel)).catch(() => {});
}

function protect(anchor) {
    if (!me.needsPassword) return;
    const slot = $('[data-safe-slot]') || document.createElement('div');
    slot.dataset.safeSlot = '';
    anchor.after(slot);
    import('./safe-name.js').then(({ safeName }) => slot.isConnected && safeName(slot, { vip: true })).catch(() => {});
}

const mine = name => me && (!name || name.toLowerCase() === me.username.toLowerCase());

async function share(username) {
    if (!mine(username)) {
        const result = await ask('parent=1&name=' + encodeURIComponent(username));
        if (!result.ok) return note('Could not check the name. Try again.');
    }
    const url = location.origin + '/vip/for/' + encodeURIComponent(username);
    try {
        if (navigator.share) await navigator.share({ title: 'VIP on animalbattlestats.com', url });
        else { await navigator.clipboard.writeText(url); note('Link copied.'); }
        measure('vip_parent');
    } catch (error) {
        if (error.name === 'AbortError') return;
        const input = $('[data-copy]');
        input.hidden = false;
        input.value = url;
        input.select();
        note('Copy this link.');
    }
}

function busy(value) {
    paying = value;
    for (const control of root.querySelectorAll('button, [type=radio]')) control.disabled = value;
    const buy = $('[data-checkout]');
    if (buy) buy.textContent = value ? 'One moment...' : buy.dataset.checkout;
}

async function pay(offer, name, number, automatic = false) {
    if (paying) return;
    if (!automatic) record('vip_tap_' + offer.plan);
    if (!me && !name) return join(offer, number);
    if (name && !mine(name)) record('vip_gift');
    const query = new URLSearchParams({ plan: offer.plan, first: offer.left ? '1' : '0' });
    if (name) query.set('name', name);
    const started = visit;
    busy(true);
    const result = await ask(query);
    if (started !== visit) return;
    if (!result.ok) {
        busy(false);
        if (!automatic && !name && result.status === 401) return join(offer, number);
        record('vip_failed_' + offer.plan);
        await show(name);
        return note(result.body.error || 'Could not open payment. Try again.');
    }
    // Stripe's payment page or an address of our own opens, whatever follows it: a counter must never cost a sale.
    // What is counted is the way there, never a visit or a sale.
    const link = result.body.data?.link;
    if (typeof link === 'string' && (/^(https:\/\/buy\.stripe\.com\/|#)/.test(link) || link.startsWith(location.origin + '/'))) {
        try { sessionStorage.setItem('abs-next-round', params.get('back') || ''); } catch { /* unavailable */ }
        try {
            location.assign(link);
            return record('vip_handoff_' + offer.plan);
        } catch { /* allow another attempt below */ }
    }
    busy(false);
    record('vip_failed_' + offer.plan);
    note('Could not open payment. Try again.');
}

function choices(offers, name, number) {
    const plans = document.createElement('div');
    plans.className = 'plans';
    const buy = document.createElement('button');
    buy.type = 'button';
    buy.className = 'btn btn-gold buy';
    const initial = offers.find(o => o.plan === selected) || offers.find(o => o.plan === 'forever') || offers[0];
    function choose(offer) {
        selected = offer.plan;
        for (const radio of plans.querySelectorAll('input')) {
            radio.parentElement.classList.toggle('is-on', radio.checked);
        }
        buy.textContent = buy.dataset.checkout = 'Get it for ' + offer.price;
        buy.onclick = () => pay(offer, name, number);
    }
    for (const offer of offers) {
        const card = document.createElement('label');
        card.className = 'plan plan-' + offer.plan;
        card.innerHTML = '<input type="radio" name="plan"><span class="keys" aria-hidden="true">' +
            '<img src="/images/ui/vip-sign-small.webp" width="68" height="60" alt="">'.repeat(offer.plan === 'friends' ? 4 : 1) +
            '</span><span class="dot" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
        const radio = card.querySelector('input');
        radio.value = offer.plan;
        radio.checked = offer === initial;
        radio.onchange = () => { if (radio.checked) choose(offer); };
        const title = document.createElement('strong');
        title.textContent = planName(offer.plan);
        const detail = document.createElement('small');
        detail.textContent = planDetail(offer);
        title.append(detail);
        card.append(title, priceLabel(offer.price));
        const sign = priceSign(offer);
        if (sign) {
            const tag = document.createElement('span');
            tag.className = 'tag';
            tag.textContent = sign;
            card.append(tag);
        }
        plans.append(card);
    }
    choose(initial);
    $('[data-offers]').replaceChildren(plans, buy);
    return initial;
}

async function show(name) {
    const attempt = ++showing;
    $('[data-offers]').replaceChildren();
    const result = await ask(name ? 'name=' + encodeURIComponent(name) : '');
    if (showing !== attempt) return;
    if (!result.ok) {
        if (name && !parent) {
            $('[data-buy]').hidden = false;
            $('[data-offers]').replaceChildren();
            $('[data-recipient]').hidden = true;
            choose(sharing);
        }
        return note(result.body.error || 'Could not find offers. Try again.');
    }
    const { player, forever, offers, number } = result.body.data;
    target = name;
    const mine = !player || player.username === me?.username;
    const card = $('[data-recipient]');
    card.hidden = false;
    await face(card, player?.name || 'Your name', player?.animal, number, mine ? '' : 'For ');
    if (showing !== attempt) return;
    note(!forever ? '' : mine ? 'You have VIP forever.' : 'This player already has VIP forever.');
    $('[data-look]').textContent = mine ? '' : 'How everybody sees them.';
    $('[data-review-preview]').hidden = Boolean(parent || !mine || forever);
    if (mine && !parent && !forever) {
        const demo = $('[data-review-example]');
        demo.onclick = async () => {
            if (demo.hasAttribute('aria-busy')) return;
            demo.setAttribute('aria-busy', 'true');
            try {
                const { sample } = await import('./review-sample.js');
                await sample(demo);
            } catch { demo.textContent = 'Try the sample again'; }
            finally { demo.removeAttribute('aria-busy'); }
        };
        if (params.get('back') === 'career') {
            import('./review-preview.js').then(({ personalize }) => {
                if (attempt === showing) personalize($('[data-review-preview]'), me);
            }).catch(() => {});
        }
    }
    $('[data-buy]').hidden = false;
    $('[data-share-tools]').hidden = Boolean(parent);
    // Whoever has it forever needs no parent to buy it, but something to do with it.
    $('[data-parent]').hidden = forever && mine;
    $('[data-past]').hidden = !(forever && mine);
    const offer = !forever && offers.length && choices(offers, name, number);
    form.hidden = true;
    const places = $('[data-places]');
    places.hidden = !mine || !me?.vip;
    if (!places.hidden && !places.childElementCount) showSeats(places);
    const picked = $('[data-offers] input:checked');
    if (picked && me && params.get('plan') === picked.value) {
        picked.parentElement.scrollIntoView({ block: 'center' });
        picked.focus({ preventScroll: true });
    }
    if (sharing && player) {
        sharing = false;
        note('Check the player, then tap “Send this to a parent”.');
    }
    if (attempt === 1 && mine && !name && canResume(pending, me, offer)) {
        pending = null;
        return pay(offer, name, number, true);
    }
}

function choose(forParent) {
    sharing = forParent;
    form.hidden = false;
    $('#recipient').focus();
}

$('[data-parent]').onclick = () => target || me ? share(target || me.username) : choose(true);
$('[data-gift]').onclick = () => choose(false);
form.onsubmit = (event) => {
    event.preventDefault();
    const name = $('#recipient').value.trim();
    if (name) show(name);
};

$('[data-take]').onclick = async () => {
    if (!me) return join();
    const response = await authApi('vip&take=1', { method: 'POST', body: { code: invite[1] } });
    if (response.ok) return finish(response.body.data.number);
    note(response.body.error || 'Could not take this place. Try again.');
};

// Back from the payment page the browser shows this one as it was left, with every button still off.
addEventListener('pagehide', () => {
    pending = null;
    visit++;
});
addEventListener('pageshow', ({ persisted }) => {
    if (!persisted) return;
    readTap('', true);
    busy(false);
    if (me?.vip) protect($('[data-success]').hidden ? $('h1') : $('[data-result]'));
});

visitor.then((user) => {
    me = user;
    record('vip_open');
    if (me?.vip) protect($('h1'));
    if (params.get('paid')) return paid(params.get('paid'));
    if (invite) {
        note('');
        $('[data-claim]').hidden = false;
        return;
    }
    return show(target);
});
