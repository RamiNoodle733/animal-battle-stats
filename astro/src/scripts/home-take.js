// The tile on the home page with an animal to win a name on: one the player has lost, one nobody holds, or somebody else's.
// It opens /extreme-diff#take-<slug> (take-it.js). scripts/watch-take.js says who gets one.
import { dayNumber } from '../../../lib/game-day.mjs';
import { guestLevel } from '../lib/guest-level.mjs';
import { countHeld, held } from './held.js';

const KEPT = 'abs:home-take';
const FRESH = 60000;
const WAIT = 6000;

// The well-known animals, begun at a different place every day. "honey-badger.13.14" can't be won on days 13 and 14 (lib/barely.js).
export function inTurn(list, day) {
    const all = list.split(' ');
    const first = day * 7 % all.length;
    return [...all.slice(first), ...all.slice(0, first)].map((item) => item.split('.'))
        .filter(([, ...shut]) => !shut.includes(String(day))).map(([slug]) => slug);
}

// { slug, from, took } lost, { slug } free, { slug, from, hp } somebody else's, or null when there is nothing to offer.
// Undefined without the server's list: then nothing is called free.
async function ask(slugs, user, signal) {
    const get = (params) => held(params, signal).catch(() => null);
    const list = get({});
    const lost = user && (await get({ lost: '1' }))?.lost;
    if (lost?.from) return lost;
    const taken = (await list)?.taken;
    if (!Array.isArray(taken)) return;
    const free = slugs.find((slug) => !taken.includes(slug));
    if (free) return { slug: free };
    const targets = (await get({ targets: '' }))?.targets;
    if (!targets) return;
    const slug = slugs.find((one) => targets[one] > 0); // 0 is their own
    if (!slug) return null;
    const answer = await get({ animal: slug });
    if (answer?.holder === null) return { slug };
    const { username, hp, you } = answer?.holder || {};
    return username && !you ? { slug, from: username, hp } : undefined;
}

// The tab keeps an answer for a minute, apart for each account, score and day.
async function offerOf(slot, user, again) {
    const now = Date.now();
    const day = dayNumber(now);
    const key = JSON.stringify([day, user?.id, user ? user.lifetimeXp : guestLevel(now).xp]);
    try {
        const saved = !again && JSON.parse(sessionStorage.getItem(KEPT));
        if (saved?.key === key && now >= saved.at && now - saved.at < FRESH) return saved.offer;
    } catch { /* Storage is optional. */ }
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), WAIT);
    const offer = await ask(inTurn(slot.dataset.homeTake, day), user, stop.signal);
    clearTimeout(timer);
    if (stop.signal.aborted) return;
    if (offer !== undefined) try { sessionStorage.setItem(KEPT, JSON.stringify({ key, at: now, offer })); } catch { /* optional */ }
    return offer;
}

function tile({ slug, from, took, hp }, animal, user) {
    const make = (tag, ...parts) => {
        const node = document.createElement(tag);
        node.append(...parts);
        return node;
    };
    const link = make('a');
    link.href = '/extreme-diff#take-' + slug;
    const img = make('img');
    img.src = animal.i;
    img.alt = '';
    const lost = took !== undefined;
    const title = lost ? (took ? ` took your ${animal.n}` : ` holds your ${animal.n} now`) : from ? ` holds the ${animal.n}` : `Nobody holds the ${animal.n} yet`;
    // A guest's win waits until they have an account, and an account without a public name can't hold one (take-it.js).
    const named = user && !user.requiresUsernameChange;
    const how = lost ? 'Win just as close and it’s yours again' : from ? `Win with ${hp} HP or less and take it`
        : `Win with it at 15 HP or less and it ${named ? 'carries' : 'can carry'} your name`;
    const go = make('span', lost ? 'Take it back' : 'Take it');
    go.className = 'btn btn-gold btn-sm';
    // The name is a piece of its own, so a long one is cut short.
    link.append(img, make('span', make('b', ...(from ? [make('bdi', from)] : []), title), ' ', make('small', how)), ' ', go);
    link.addEventListener('click', () => countHeld('home_take_tap'));
    return link;
}

function countView(slot) {
    if (!window.IntersectionObserver) return;
    let inSight = false;
    const look = () => {
        if (!inSight || document.hidden) return;
        observer.disconnect();
        document.removeEventListener('visibilitychange', look);
        countHeld('home_take_seen');
    };
    const observer = new IntersectionObserver((entries) => {
        inSight = entries.at(-1).intersectionRatio >= 0.5;
        look();
    }, { threshold: 0.5 });
    document.addEventListener('visibilitychange', look);
    observer.observe(slot);
}

export async function offerTake(slot, user, loadAnimals) {
    let asked, turn = 0;
    async function draw(again) {
        const mine = ++turn;
        asked = Date.now();
        const late = new Promise((resolve) => setTimeout(resolve, WAIT, []));
        const [offer, animals] = await Promise.all([offerOf(slot, user, again), Promise.race([loadAnimals(), late])]);
        if (mine !== turn) return;
        const animal = offer && animals.find(({ s }) => s === offer.slug);
        if (animal) slot.replaceChildren(tile(offer, animal, user));
        else if (offer === null || !slot.firstElementChild) slot.hidden = true; // an answer that stands already stays without a newer one
    }
    await draw(false);
    if (slot.hidden) return;
    countView(slot);
    // Back from the round, or to a tab left open: it may be theirs or somebody else's by now.
    const look = (again) => { if (!slot.hidden && !document.hidden && (again || Date.now() - asked >= FRESH)) return draw(true); };
    window.addEventListener('pageshow', ({ persisted }) => look(persisted));
    document.addEventListener('visibilitychange', () => look(false));
}
