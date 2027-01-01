// /extreme-diff#take-ostrich: the round that wins you a name. extreme-diff.js runs the page and loads this for such a link,
// or once an account has lost an animal. lib/take-it.mjs finds the round.
import '../styles/take-it.css';
import { firstExtra, NEVER_OURS } from '../lib/extreme-diff.mjs';
import { earned } from '../lib/kept-fights.mjs';
import { roundFor } from '../lib/take-it.mjs';
import { say } from '../lib/tongue.mjs';
import { aimWords, countHeld, held, takeFrom } from './held.js';
import { sfx } from './sfx.js';

const FRESH = 60000; // somebody else can win closer while the start screen stands open
const PROMISE = 'abs:take-now';
const KEPT = 30 * 60000; // long enough to make an account

// page: what extreme-diff.js lends its later parts.
export function makeTake(page) {
    const { root, today, engine, models, pools, animals } = page;
    const $ = selector => root.querySelector(selector);

    function picture(animal, big) {
        const img = document.createElement('img');
        img.src = big ? animal.m : animal.i;
        img.alt = '';
        return img;
    }
    if (/\.f$/.test(location.hash)) countHeld('take_dare_open'); // a friend's dare led here
    const words = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

    async function holderOf(slug) {
        const stop = new AbortController();
        const timer = setTimeout(() => stop.abort(), 4000);
        try { return await held({ animal: slug }, stop.signal); } catch { return null; } finally { clearTimeout(timer); }
    }

    // `open`: a round that can win the name, and nobody has won it in there yet. `mine`: it carries their name already.
    // `offline`: nobody knows who holds it. Without `open` nothing is promised.
    async function find(slug) {
        const take = { slug, animal: animals.get(slug), asked: Date.now() };
        const answer = NEVER_OURS.includes(slug) ? null : await holderOf(slug);
        if (!answer || answer.holder === undefined) return { ...take, offline: true };
        const { holder } = answer;
        if (holder?.you) return { ...take, mine: true };
        const most = holder ? holder.hp : 15;
        const round = most >= 1 && most <= 15 && roundFor({ engine, models, pools, slug, most, today });
        return round ? { ...take, ...round, most, from: holder?.username, open: true } : take;
    }

    // The same round when its number still stands, or the new one to show first.
    const old = take => take.open && Date.now() - take.asked > FRESH;
    async function renew(take) {
        const now = await find(take.slug);
        if (now.offline || (now.open && now.most === take.most)) {
            Object.assign(take, { asked: now.asked, from: now.open ? now.from : take.from });
            return take;
        }
        return now;
    }

    function intro(take, done) {
        const { animal, most, open, mine, from } = take;
        $('[data-take]')?.remove();
        root.classList.toggle('taking', Boolean(open || mine));
        const button = $('[data-play]');
        if (open || mine) {
            const box = document.createElement('div');
            box.className = 'xd-take';
            box.dataset.take = '';
            const text = document.createElement('p');
            const title = words('b', from ? '' : open ? say(`One of these 7 is the {animal}'s fight.`, { animal: animal.n }) : say('You already hold the {animal}.', { animal: animal.n }));
            if (from) {
                title.append(...takeFrom(animal.n, from));
                box.className += ' held';
            }
            text.append(title);
            // A guest's win waits until they have an account, and an account without a public name can't hold one.
            const named = window.ABS_USER && !window.ABS_USER.requiresUsernameChange;
            if (from) text.append(' ', words('span', named ? say('One of these 7 is its fight. Find it, win with {n} HP or less, and it carries your name.', { n: most })
                : say('One of these 7 is its fight. Find it, win with {n} HP or less, and it can carry your name.', { n: most })));
            else if (open) text.append(' ', words('span', named ? say('Find it and win with {n} HP or less, and it carries your name.', { n: most })
                : say('Find it and win with {n} HP or less, and it can carry your name.', { n: most })));
            box.append(picture(animal, true), text);
            button.before(box);
        }
        $('[data-play-text]').textContent = open ? say('Find its fight') : mine && !done ? say('Play today’s 7') : say('Play 7 more fights');
        countHeld('take_open');
    }

    function clear() {
        $('[data-take-chip]')?.remove();
    }
    function start({ take }) {
        if (take.first) firstExtra(today, pools, take.first); // its turn in the deck is used
        const chip = document.createElement('p');
        chip.className = 'xd-hunt';
        chip.dataset.takeChip = '';
        const name = words('span', take.animal.n + ': ');
        name.className = 'visually-hidden';
        chip.append(picture(take.animal), name, words('span', say('{n} HP or less', { n: take.most })));
        $('[data-pit]').append(chip);
        countHeld('take_start');
    }

    // Only says which fight it was once that fight is over.
    function verdict(game, line) {
        const { take } = game;
        const at = game.results.length - 1;
        if (at !== take.at) return;
        if (game.picks[at] === take.slug && earned(game, at) && game.results[at].hp <= take.most) {
            take.open = false;
            countHeld('take_found');
        } else line.append(' · ', words('b', say(`That was the {animal}'s fight.`, { animal: take.animal.n })));
    }

    function over(game, redraw) {
        const { take } = game;
        if (!take.open) return;
        $('[data-kind]').replaceChildren(words('b', say('Its fight was number {n}, the {animal}.', { n: take.at + 1, animal: animals.get(take.foe).n })));
        countHeld('take_missed');
        // Without a round left the limit under the score waits for this and names the animal.
        $('[data-limit]').wanted = find(take.slug).then(next => {
            if (!next.open) return;
            if (page.extras.blocked()) promise(next);
            game.again = next;
            redraw();
            return next;
        }).catch(() => { /* the ordinary button stays */ });
    }

    // Below the button for the next round: today's seven and the round itself come first.
    function lost({ slug, from, took }, completed) {
        if (!animals.has(slug) || page.game !== completed || root.dataset.phase !== 'over' || page.extras.blocked()
            || (completed.take?.slug === slug && !page.offerToday())) return; // "Look for the Ostrich again" already says it
        const animal = animals.get(slug).n;
        const box = document.createElement('div');
        box.className = 'xd-lost';
        box.dataset.takeBack = '';
        const button = words('button', say('Take it back'));
        button.type = 'button';
        button.className = 'btn';
        button.onclick = () => {
            button.disabled = true;
            countHeld('take_back');
            open(slug);
        };
        box.append(words('p', took ? say('{name} took your {animal}.', { name: from, animal }) : say('{name} holds your {animal} now.', { name: from, animal })), button);
        $('[data-share]').before(box);
    }

    // "Play now" at the limit promises this round. Once they have one left, it starts by itself, unless the number has changed.
    function promise({ slug, most }) {
        try { sessionStorage.setItem(PROMISE, JSON.stringify({ slug, most, at: Date.now() })); } catch { /* the start screen then */ }
    }
    function promised(take) {
        if (!take.open || page.extras.blocked()) return false;
        try {
            const { slug, most, at } = JSON.parse(sessionStorage.getItem(PROMISE));
            sessionStorage.removeItem(PROMISE);
            return slug === take.slug && most === take.most && Date.now() - at < KEPT;
        } catch { return false; }
    }
    function stopped(take) {
        promise(take);
        $('[data-limit]').wanted = take;
        page.blockedRound(take.seed);
        $('[data-limit-title]').replaceChildren(...aimWords(take));
    }

    function show(take) {
        const soon = promised(take);
        // A dialog can still ask a new account for its name. The clock doesn't run behind it.
        const asking = soon && document.querySelector('dialog[open]');
        if (soon && !asking) return go(take);
        if (asking) document.addEventListener('abs:ready', () => { if (page.game.take === take && root.dataset.phase === 'intro') go(take); }, { once: true });
        // Not today's game: no daily picks or running clock here.
        page.open({ practice: true, sent: true, picks: [], take });
        intro(take, page.finishedOn(today));
    }
    async function open(slug) {
        history.replaceState(null, '', location.pathname + location.search + '#take-' + slug);
        if (page.newDay()) return location.reload();
        const before = page.game;
        const found = await find(slug);
        if (page.game !== before || root.dataset.phase !== 'over') return; // another round has begun meanwhile
        show(found);
        $('[data-play]').focus({ preventScroll: true });
        page.toTop();
    }
    async function go(take) {
        if (page.newDay()) return location.reload();
        if (old(take)) {
            const { phase } = root.dataset;
            const now = await renew(take);
            if (root.dataset.phase !== phase) return;
            if (now !== take) return show(now);
        }
        if (take.open && page.extras.blocked()) return stopped(take);
        history.replaceState(null, '', location.pathname + location.search);
        if (!take.open) return take.mine && !page.finishedOn(today) ? page.goOn() : page.extra();
        sfx.go();
        page.begin(take.seed, true, false, false, take.first);
        page.game.take = take;
        start(page.game);
        page.startRound();
    }
    function again(take) {
        countHeld('take_again');
        return go(take);
    }
    return { again, find, old, renew, intro, show, go, clear, verdict, over, lost };
}
