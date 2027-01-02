// /collection: fills the binder with a player's cards (lib/collection.js via
// /api/auth?action=collection), and runs the starter pick, the card of the day
// and the shop. ?u=<name> shows someone else's collection, read-only. A linked
// Roblox player's game animals are brought over by the server on load; the
// binder shows each one's level in the game.
import { authApi, escapeHtml, scoreVisitor, showReward, toast, waitingSaved } from './site.js';
import { WIN_KEEP } from '../lib/win-keep.mjs';
import { paintSets, wonCards } from './win-sets.js';
import { playerLink } from './player-link.js';
import { sfx } from './sfx.js';
import { ago } from './roblox-trainer.js';
import { measure } from './analytics.js';
import { firstCard, keepFirst } from '../lib/first-card.mjs';
import { joinLinks, signIns } from './join.js';

const root = document.querySelector('[data-col]');
const $ = (selector) => root.querySelector(selector);
const slots = new Map([...root.querySelectorAll('[data-slug]')].map((slot) => [slot.dataset.slug, slot]));
const params = new URLSearchParams(location.search);
const other = params.get('u');
const focusSlug = slots.has(params.get('animal')) ? params.get('animal') : '';
const view = { show: 'all', tiers: new Set(), group: '', q: '', game: false, slug: focusSlug };
let robloxAvailable = null;
let game = { linked: false, levels: {} };
let owned = new Set();
let mine = false;
let wallet = 0;

const thumbOf = (slug) => slots.get(slug)?.querySelector('img')?.getAttribute('src') || '';
const nameOf = (slug) => slots.get(slug)?.querySelector('.slot-meta b')?.textContent || slug;

// Keep the animal a reader chose when they sign up or log in. This is a view
// filter only; ownership and purchases remain authoritative on the server.
if (focusSlug) {
    root.dataset.focus = 'true';
    const note = $('[data-col-focus]');
    note.hidden = false;
    const all = WIN_KEEP && other ? '/collection?u=' + encodeURIComponent(other) : '/collection';
    note.append(`The ${nameOf(focusSlug)} card. `, Object.assign(document.createElement('a'), { href: all, textContent: 'Browse every card' }));
    root.querySelectorAll('[data-col-first] a[href]').forEach((link) => {
        const url = new URL(link.href);
        url.searchParams.set('returnTo', location.pathname + location.search);
        link.href = url.href;
    });
}
// Keep the real signup links for new tabs, early taps and failed downloads.
const panel = $('[data-col-first]');
const keep = $('.first-keep');
const space = $('.first-form');
const photo = $('.first-photo');
let pickedLink;
let selection = 0;
let landing;
let pending;
const loadForm = () => pending ||= import('./join-form.js').catch(() => null);
function showPick(link) {
    selection++;
    pickedLink = link;
    $('.first-say').hidden = $('.first-cards').hidden = Boolean(link);
    keep.hidden = !link;
    panel.setAttribute('aria-labelledby', link ? 'keep-title' : 'first-title');
}
$('.first-again').addEventListener('click', () => {
    if (space.querySelector('button[type=submit]:disabled')) return;
    const link = pickedLink;
    landing?.cancel();
    keepFirst();
    space.replaceChildren();
    showPick(null);
    link.focus({ preventScroll: true });
});
for (const link of panel.querySelectorAll('[data-first]')) {
    link.addEventListener('pointerdown', loadForm, { once: true });
    link.addEventListener('click', async event => {
        if (event.defaultPrevented || event.button !== 0 || root.dataset.visitor !== 'guest') return;
        if (!window.ABS_AUTH && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
            event.preventDefault();
            if (await scoreVisitor) return;
        }
        keepFirst(link.dataset.first);
        measure('first_card_pick', { animal_slug: link.dataset.first });
        measure('card_pick');
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const request = loadForm();
        const img = link.querySelector('img');
        const from = img.getBoundingClientRect();
        photo.querySelector('img').src = img.src;
        const title = $('#keep-title');
        title.textContent = 'Keep the ' + nameOf(link.dataset.first);
        showPick(link);
        const turn = selection;
        title.focus({ preventScroll: true });
        joinLinks(keep, encodeURIComponent(location.pathname + location.search));
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const to = photo.getBoundingClientRect();
            landing = photo.animate([
                { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` },
                { transform: 'scale(1.04)', offset: .8 },
                { transform: 'none' }
            ], { duration: 380, easing: 'ease-out' });
            landing.onfinish = () => sfx.prizeHit();
        }
        try {
            const forms = await request;
            if (turn !== selection) return;
            if (!forms) return location.assign(link.href);
            const form = await forms.cardForm(keep, () => location.reload());
            if (turn === selection) space.replaceChildren(form);
        } catch {
            if (turn === selection) location.assign(link.href);
        }
    });
}
if (root.dataset.visitor === 'guest' && window.matchMedia('(min-width: 901px)').matches) $('.col-how').open = true; // there is room
// Nobody sees a card flip in behind the window that asks for a name.
const ready = new Promise((resolve) => {
    if (window.ABS_USER && !window.ABS_USER.needsPublicName) resolve();
    document.addEventListener('abs:ready', resolve, { once: true });
});

// ---------------------------------------------------------------- painting

function paintCounts() {
    $('[data-col-count]').textContent = owned.size.toLocaleString('en-US');
    $('[data-col-bar]').style.width = `${(owned.size / slots.size) * 100}%`;
    const byTier = {};
    for (const slug of owned) {
        const tier = slots.get(slug)?.dataset.tier;
        if (tier) byTier[tier] = (byTier[tier] || 0) + 1;
    }
    for (const node of root.querySelectorAll('[data-col-tier]')) node.textContent = String(byTier[node.dataset.colTier] || 0);
}

function paintSlots(cards) {
    for (const [slug, slot] of slots) {
        const have = owned.has(slug);
        slot.classList.toggle('owned', have);
        const get = slot.querySelector('[data-get]');
        get.hidden = !mine || have;
        get.classList.toggle('short', Number(slot.dataset.price) > wallet);
        get.title = Number(slot.dataset.price) > wallet ? `You need ${Number(slot.dataset.price) - wallet} more BattlePoints` : `Buy the ${nameOf(slug)} card`;
        // a card not collected opens its page, not the 3D card
        const link = slot.querySelector('.slot-card');
        link.href = `/stats/${slug}${have ? '#card' : ''}`;
        if (WIN_KEEP && (cards[slug]?.rim || link.dataset.winRim)) {
            const win = cards[slug];
            slot.querySelector('.win-hp')?.remove();
            if (win?.rim) {
                const line = document.createElement('small');
                line.className = 'win-hp';
                line.textContent = `won with ${win.hp} HP left`;
                link.dataset.winRim = win.rim;
                link.setAttribute('aria-label', `${nameOf(slug)} card, ${win.rim} rim, ${line.textContent}`);
                slot.querySelector('.slot-meta').append(line);
            } else {
                delete link.dataset.winRim;
                link.setAttribute('aria-label', nameOf(slug) + ' card');
            }
        }
    }
    filter();
}

function paintWallet() {
    $('[data-col-wallet]').hidden = !mine;
    $('[data-col-bp]').textContent = wallet.toLocaleString('en-US');
}

function paintDaily(daily) {
    const box = $('[data-col-daily]');
    box.hidden = !daily;
    if (!daily) return;
    $('[data-col-daily-img]').src = thumbOf(daily.slug);
    $('[data-col-daily-img]').alt = `${daily.name} card`;
    $('[data-col-daily-name]').textContent = daily.name;
    const button = $('[data-col-daily-claim]');
    button.hidden = daily.claimed;
    $('[data-col-daily-note]').textContent = daily.claimed
        ? 'Claimed. A new card comes at midnight, your time.'
        : daily.owned ? 'You have it: claim it for BattlePoints instead.' : `${daily.tier} tier, free today.`;
}

function paintStarter(starters) {
    const box = $('[data-col-starter]');
    box.hidden = !starters?.length;
    if (!starters?.length) return;
    $('[data-col-starters]').innerHTML = starters.map((card) => `<div class="starter">
        <img src="${escapeHtml(thumbOf(card.slug))}" width="360" height="504" alt="${escapeHtml(card.name)} card" />
        <button class="btn btn-gold btn-sm" type="button" data-starter="${escapeHtml(card.slug)}">${escapeHtml(card.name)}</button>
    </div>`).join('');
}

// The Roblox game: each game animal's level there, and the Roblox panel.
function paintGame() {
    for (const [slug, slot] of slots) {
        const label = slot.querySelector('[data-slot-game]');
        if (!label) continue;
        const level = game.levels?.[slug];
        label.textContent = level ? `Lv ${level[0]}` : '';
        slot.querySelector('.slot-rbx').title = level ? `Level ${level[0]}, ${level[1]} star${level[1] === 1 ? '' : 's'} in the Roblox game` : 'In the Roblox game';
    }
    const box = $('[data-col-roblox]');
    const text = $('[data-col-rbx-text]');
    const link = $('[data-col-rbx-link]');
    const play = root.querySelector('[data-col-rbx-play]');
    const sync = $('[data-col-rbx-sync]');
    if (mine && game.linked) {
        const error = game.error ? ' Roblox didn\'t answer just now; this is the last sync.' : '';
        text.innerHTML = game.at
            ? `<b>${game.count}</b> of ${game.total} game animals collected in Roblox${game.playing ? ', and you\'re playing now' : ''}. Every one is in this binder. <small>Synced ${escapeHtml(ago(game.at))}.${error}</small>`
            : `Your Roblox account is connected. Play the game and every animal you collect there joins this binder.${error}`;
        link.hidden = true;
        sync.hidden = false;
    } else if (mine) {
        text.textContent = robloxAvailable === null ? 'Checking Roblox connection…' : robloxAvailable
            ? 'Collecting animals in the Roblox game? Connect your Roblox account here to see your game collection when syncing is available.'
            : 'Roblox connections are currently unavailable. You can still collect cards here and explore the game.';
        link.href = '/api/auth?action=link-roblox&returnTo=%2Fcollection';
        link.removeAttribute('aria-disabled');
        link.hidden = !robloxAvailable;
        sync.hidden = true;
    } else if (game.linked && game.count) {
        text.innerHTML = `<b>${game.count}</b> of ${game.total} game animals collected in the Roblox game${game.playing ? ', playing now' : ''}.`;
        link.hidden = true;
        sync.hidden = true;
    }
    box.hidden = !(mine || (game.linked && game.count));
    if (play) play.hidden = box.hidden;
}

let kept = {};
function sets() {
    paintSets($('[data-win-sets]'), kept, { other, device: root.dataset.visitor === 'device' });
}
if (WIN_KEEP) window.addEventListener('hashchange', () => {
    if (root.dataset.state === 'ready') sets();
});

function apply(data) {
    const openCard = WIN_KEEP && root.dataset.state === 'loading' && focusSlug && location.hash === '#cards';
    const cards = data.cards || {};
    owned = new Set(Object.keys(cards).filter(slug => slots.has(slug)));
    if (WIN_KEEP) {
        kept = Object.fromEntries([...owned].filter(slug => cards[slug].rim).map(slug => [slug, [cards[slug].hp]]));
        sets();
    }
    if (typeof data.wallet === 'number') wallet = data.wallet;
    if (data.roblox) game = data.roblox;
    paintCounts();
    paintWallet();
    paintSlots(cards);
    paintGame();
    if (mine) {
        paintDaily(data.daily);
        paintStarter(data.starters);
    }
    root.dataset.state = 'ready';
    if (openCard) slots.get(focusSlug).querySelector('.slot-card').focus();
}

// A card just added: flip it in and say so.
// Brings a new card to the middle of the screen. The cards on the way only get their real height when they come
// near, so the first try can miss: look again once it stands still, unless the player moves the page.
function bring(slot) {
    const away = () => {
        const { top, bottom } = slot.getBoundingClientRect();
        const middle = (top + bottom) / 2 / window.innerHeight;
        return middle < 0.25 || middle > 0.75;
    };
    if (!away()) return;
    const player = new AbortController();
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        window.addEventListener(type, () => player.abort(), { signal: player.signal, passive: true });
    }
    let tries = 6;
    let last;
    const go = () => {
        tries -= 1;
        slot.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
        setTimeout(settled, 150);
    };
    const settled = () => {
        if (player.signal.aborted) return;
        const { top } = slot.getBoundingClientRect();
        if (top !== last) {
            last = top;
            setTimeout(settled, 120);
        } else if (tries && away()) go();
        else player.abort();
    };
    go();
}

function celebrate(card, from) {
    const slot = slots.get(card.slug);
    if (slot) {
        slot.classList.remove('is-new');
        void slot.offsetWidth;
        slot.classList.add('is-new');
        bring(slot);
    }
    sfx.win();
    toast(`${card.name} card added to your collection${from === 'shop' ? '' : '!'}`);
}

// ---------------------------------------------------------------- filters

// No longer only the one animal somebody came for.
function showAll() {
    view.slug = '';
    delete root.dataset.focus;
    $('[data-col-focus]').hidden = true;
}

function filter() {
    let shown = 0;
    for (const [slug, slot] of slots) {
        const have = owned.has(slug);
        const visible = (view.show === 'all' || (view.show === 'have' ? have : !have))
            && (!view.slug || slug === view.slug)
            && (!view.tiers.size || view.tiers.has(slot.dataset.tier))
            && (!view.group || slot.dataset.group === view.group)
            && (!view.q || slot.dataset.name.includes(view.q))
            && (!view.game || slot.dataset.game);
        slot.hidden = !visible;
        if (visible) shown += 1;
    }
    $('[data-col-empty]').hidden = shown > 0;
}
$('[data-col-more]')?.addEventListener('click', ({ currentTarget }) => {
    currentTarget.setAttribute('aria-expanded', String(currentTarget.getAttribute('aria-expanded') !== 'true'));
});
root.querySelectorAll('[data-show]').forEach((button) => button.addEventListener('click', () => {
    view.show = button.dataset.show;
    root.querySelectorAll('[data-show]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    sfx.tab();
    filter();
}));
root.querySelectorAll('[data-tier-filter]').forEach((button) => button.addEventListener('click', () => {
    const tier = button.dataset.tierFilter;
    if (view.tiers.has(tier)) view.tiers.delete(tier);
    else view.tiers.add(tier);
    button.setAttribute('aria-pressed', String(view.tiers.has(tier)));
    sfx.tab();
    filter();
}));
$('[data-game-filter]').addEventListener('click', (event) => {
    view.game = !view.game;
    event.currentTarget.setAttribute('aria-pressed', String(view.game));
    sfx.tab();
    filter();
});
$('[data-group-filter]').addEventListener('change', (event) => { view.group = event.target.value; filter(); });
$('[data-search]').addEventListener('input', (event) => {
    view.q = event.target.value.trim().toLowerCase();
    showAll();
    filter();
});

// ---------------------------------------------------------------- collecting

// One after the other: an older answer arriving late would hide the newer card again.
let before = Promise.resolve();
function collect(body, button) {
    if (button) button.disabled = true;
    const mine = before.then(() => collectOne(body, button));
    before = mine.catch(() => {});
    return mine;
}

async function collectOne(body, button) {
    const result = await authApi('collect', { method: 'POST', body });
    if (button) button.disabled = false;
    if (!result.ok) {
        sfx.error();
        toast(result.body.error || 'Could not do that right now.');
        return null;
    }
    const data = result.body.data;
    showReward(data);
    apply({ ...data.collection, wallet: data.wallet });
    if (data.added) {
        celebrate(data.card, data.from);
        measure('card_collect', { collection_source: body.op, animal_slug: data.card.slug });
    }
    if (body.op === 'daily') measure('daily_card_claim', { new_card: Boolean(data.added) });
    return data;
}

root.addEventListener('click', async (event) => {
    const link = event.target.closest('[data-win-card]');
    if (link && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.button) {
        const slot = slots.get(link.dataset.winCard);
        if (!slot) return;
        event.preventDefault();
        if (slot.hidden) {
            showAll();
            view.tiers.clear();
            view.q = view.group = $('[data-search]').value = $('[data-group-filter]').value = '';
            view.show = 'all';
            view.game = false;
            root.querySelectorAll('[data-show], [data-tier-filter], [data-game-filter]').forEach(button =>
                button.setAttribute('aria-pressed', String(button.dataset.show === 'all')));
            filter();
        }
        slot.querySelector('.slot-card').focus({ preventScroll: true });
        bring(slot);
        return;
    }
    const starter = event.target.closest('[data-starter]');
    if (starter) {
        await collect({ op: 'starter', slug: starter.dataset.starter }, starter);
        return;
    }
    const get = event.target.closest('[data-get]');
    if (get) {
        const slot = get.closest('[data-slug]');
        const price = Number(slot.dataset.price);
        const name = nameOf(slot.dataset.slug);
        if (price > wallet) {
            toast(`You need ${price - wallet} more BattlePoints for the ${name} card. Call fights and claim your daily reward to earn them.`);
            return;
        }
        if (!window.confirm(`Get the ${name} card for ${price} BattlePoints?`)) return;
        await collect({ op: 'buy', slug: slot.dataset.slug }, get);
    }
});
$('[data-col-daily-claim]').addEventListener('click', (event) => collect({ op: 'daily' }, event.currentTarget));

// ---------------------------------------------------------------- loading

async function loadOther(name) {
    const result = await authApi(`collection&username=${encodeURIComponent(name)}`);
    if (!result.ok) {
        showLoadError(result.status === 404 ? 'This player could not be found. Check the collection link.' : 'This collection could not load. Please try again.');
        return;
    }
    $('[data-col-error]').hidden = true;
    const data = result.body.data;
    $('[data-col-owner]').innerHTML = `${playerLink(data.username ? `/profile/${encodeURIComponent(data.username)}` : null, data.player)}'s collection`;
    document.title = `${data.player}'s card collection | Animal Battle Stats`;
    $('[data-col-mine]').hidden = false;
    apply(data);
}

// Without this file the binder still shows every card the account has.
const record = () => WIN_KEEP ? import('./extreme-record.js').catch(() => null) : null;
const NOT_LOADED = 'Your collection could not load. Your cards have not been changed. Please try again.';
async function guest() {
    // The server didn't say who this is. Whoever was signed in here before is most likely still a player.
    if (window.ABS_UNSURE && root.dataset.visitor === 'player') {
        showLoadError(NOT_LOADED);
        return;
    }
    mine = false;
    const cards = wonCards((await record())?.deviceRecord().kept);
    if (mine) return;
    root.dataset.visitor = Object.keys(cards).some(slug => slots.has(slug)) ? 'device' : 'guest';
    apply({ cards });
}

async function loadMine() {
    root.dataset.visitor = 'player';
    if (WIN_KEEP) {
        await waitingSaved;
        await (await record())?.recordSaved();
    }
    const result = await authApi('collection');
    if (!result.ok) {
        if (result.status === 401) guest();
        else showLoadError(NOT_LOADED);
        return;
    }
    $('[data-col-error]').hidden = true;
    mine = true;
    apply(result.body.data);
    if (!game.linked && robloxAvailable === null) {
        signIns().then(providers => { robloxAvailable = Boolean(providers.roblox); paintGame(); })
            .catch(() => { robloxAvailable = false; paintGame(); });
    }
    const picked = firstCard();
    const { starters = [] } = result.body.data;
    if (picked) ready.then(async () => {
        keepFirst();
        // An account that has its first card already keeps that one.
        if (!starters.some(({ slug }) => slug === picked)) return;
        showAll();
        paintStarter([]);
        // Counted here, so an account made with Google or Roblox counts like one made with a password.
        if (await collect({ op: 'starter', slug: picked })) measure('card_join');
        else paintStarter(starters);
    });
    // Cards the game just brought over flip in.
    const added = (result.body.data.roblox?.added || []).filter((slug) => slots.has(slug));
    if (added.length) {
        added.slice(0, 24).forEach((slug, index) => setTimeout(() => {
            const slot = slots.get(slug);
            slot.classList.remove('is-new');
            void slot.offsetWidth;
            slot.classList.add('is-new');
        }, 300 + index * 120));
        sfx.win();
        toast(`${added.length} card${added.length === 1 ? '' : 's'} from the Roblox game joined your binder!`);
    }
}

function showLoadError(message) {
    root.dataset.state = 'error';
    $('[data-col-error]').hidden = false;
    $('[data-col-error-message]').textContent = message;
}
$('[data-col-retry]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    await (other ? loadOther(other) : loadMine());
    button.disabled = false;
});

$('[data-col-rbx-sync]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    await authApi('roblox-player&sync=1');
    await loadMine();
    button.disabled = false;
});

if (other) {
    loadOther(other);
} else if (window.ABS_AUTH === 'user') {
    loadMine();
} else if (window.ABS_AUTH === 'guest') {
    guest();
} else {
    document.addEventListener('abs:user', loadMine, { once: true });
    document.addEventListener('abs:guest', guest, { once: true });
}
