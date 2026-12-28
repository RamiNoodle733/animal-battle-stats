import { authApi, visitor, loadAnimalIndex } from './site.js';
import { measure } from './analytics.js';
import { playerName } from './player-link.js';

const root = document.querySelector('[data-membership]');
const $ = (selector) => root.querySelector(selector);
const note = (words) => { $('[data-note]').textContent = words; };
const params = new URLSearchParams(location.search);
const parent = /^\/vip\/for\/([^/]+)\/?$/.exec(location.pathname);
const invite = /^#take-([a-f0-9]{48})$/.exec(location.hash);
const labels = { month: '30 days', forever: 'Forever', friends: 'Forever for you and 3 friends' };
const form = $('form');
let target = parent?.[1] || params.get('gift') || '';
let sharing = false;
let showing = 0;
let me;
const ask = (query = '') => authApi('vip&' + query);
// Back here after signing up, with the plan they tapped in front.
function join(plan) {
    if (plan) params.set('plan', plan);
    const query = params.toString();
    location.assign('/signup?returnTo=' + encodeURIComponent(location.pathname + (query && '?' + query) + location.hash));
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
        for (const part of root.querySelectorAll('[data-now]')) part.hidden = false;
        face($('div[data-now]'), me.displayName || me.username, me.profileAnimal, number);
        import('./vip-profile.js').then(({ seats }) => seats($('[data-seats]')));
    }
    let back;
    try { back = sessionStorage.getItem('abs-next-round'); sessionStorage.removeItem('abs-next-round'); } catch { /* unavailable */ }
    if (mine && (back === '/one-ton#more' || /^\/extreme-diff#(?:continue-\d{1,5}(?:-[\w-]+)?|past\d*)$/.test(back))) $('[data-keep]').href = back;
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

let nextAction;
async function secure(then, anchor) {
    nextAction = then;
    const { safeName } = await import('./safe-name.js');
    if (!me.needsPassword) return;
    let slot = $('[data-safe-slot]');
    if (!slot) {
        slot = document.createElement('div');
        slot.dataset.safeSlot = '';
    }
    anchor.before(slot);
    await safeName(slot, { saved: () => nextAction() });
    slot.scrollIntoView({ block: 'nearest' });
}

const mine = name => me && (!name || name.toLowerCase() === me.username.toLowerCase());
const friend = name => note(name + ' has to add a password first. It’s on top of their profile.');

async function share(username) {
    if (mine(username) && me.needsPassword) return secure(() => share(username), $('[data-parent]'));
    if (!mine(username)) {
        const result = await ask('parent=1&name=' + encodeURIComponent(username));
        if (result.body.code === 'password_first') return friend(username);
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

async function pay(offer, name) {
    if (mine(name) && me.needsPassword) return secure(() => pay(offer, name), $('[data-offers]'));
    measure('vip_tap_' + offer.plan);
    if (!me && !name) return join(offer.plan);
    if (name && name !== me?.username) measure('vip_gift');
    const query = new URLSearchParams({ plan: offer.plan, first: offer.left ? '1' : '0' });
    if (name) query.set('name', name);
    const buttons = root.querySelectorAll('button');
    for (const button of buttons) button.disabled = true;
    const result = await ask(query);
    if (!result.ok) {
        for (const button of buttons) button.disabled = false;
        if (result.body.code === 'password_first') {
            if (!mine(name)) return friend(name);
            me.needsPassword = true;
            return secure(() => pay(offer, name), $('[data-offers]'));
        }
        if (!name && result.status === 401) return join(offer.plan);
        await show(name);
        return note(result.body.error || 'Could not open payment. Try again.');
    }
    try { sessionStorage.setItem('abs-next-round', params.get('back') || ''); } catch { /* unavailable */ }
    location.assign(result.body.data.link);
}

function buttonFor(offer, name, gold) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn offer' + (gold ? ' btn-gold' : '');
    const title = document.createElement('strong');
    title.textContent = labels[offer.plan];
    const price = document.createElement('b');
    price.textContent = offer.price;
    const detail = document.createElement('small');
    const line = offer.plan === 'month' ? "Doesn't renew by itself." : offer.plan === 'friends' ? offer.each + ' per person' : '';
    detail.textContent = [line, offer.left && offer.left + ' left at this price'].filter(Boolean).join(' · ') || 'One payment';
    title.append(detail);
    button.append(title, price);
    button.onclick = () => pay(offer, name);
    return button;
}

async function show(name) {
    $('[data-safe-slot]')?.remove();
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
    const picked = offers.find((offer) => offer.plan === params.get('plan'));
    target = name;
    const mine = !player || player.username === me?.username;
    const card = $('[data-recipient]');
    card.hidden = false;
    await face(card, player?.name || 'Your name', player?.animal, number, mine ? '' : 'For ');
    if (showing !== attempt) return;
    note(forever ? 'This player already has VIP forever.' : picked && me ? 'You picked ' + labels[picked.plan] + '. Tap it to pay.' : '');
    $('[data-look]').textContent = 'How everybody sees ' + (mine ? 'you.' : 'them.');
    $('[data-buy]').hidden = false;
    $('[data-share-tools]').hidden = Boolean(parent);
    const first = picked || offers.find((offer) => offer.plan === 'forever');
    const buttons = (picked ? [picked, ...offers.filter((offer) => offer !== picked)] : offers).map((offer) => buttonFor(offer, name, offer === first));
    $('[data-offers]').replaceChildren(...(forever ? [] : buttons));
    form.hidden = true;
    const places = $('[data-places]');
    places.hidden = !mine || !me?.vip;
    if (!places.hidden && !places.childElementCount) import('./vip-profile.js').then(({ seats }) => seats(places));
    if (picked && me && !forever) {
        buttons[0].scrollIntoView({ block: 'center' });
        buttons[0].focus({ preventScroll: true });
    }
    if (sharing && player) {
        sharing = false;
        note('Check the player, then tap “Send this to a parent”.');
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
    if (me.needsPassword) return secure(() => $('[data-take]').click(), $('[data-take]'));
    const response = await authApi('vip&take=1', { method: 'POST', body: { code: invite[1] } });
    if (response.ok) return finish(response.body.data.number);
    if (response.body.code === 'password_first') {
        me.needsPassword = true;
        return secure(() => $('[data-take]').click(), $('[data-take]'));
    }
    note(response.body.error || 'Could not take this place. Try again.');
};

// Back from the payment page the browser shows this one as it was left, with every button still off.
addEventListener('pageshow', ({ persisted }) => {
    if (persisted) for (const button of root.querySelectorAll('button')) button.disabled = false;
});

visitor.then((user) => {
    me = user;
    measure('vip_open');
    if (params.get('paid')) return paid(params.get('paid'));
    if (invite) {
        note('');
        $('[data-claim]').hidden = false;
        return;
    }
    return show(target);
});
