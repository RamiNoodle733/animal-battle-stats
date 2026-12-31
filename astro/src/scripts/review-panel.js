// Opened only after the player asks. Never re-enter the game, change the result or spend a play.
import facing from '../../../data/art-facing.json';
import { rowKey } from '../../../lib/extreme-record.mjs';
import { say } from '../lib/tongue.mjs';
import { authApi, visitor, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { honours, reason } from './fight-review.js';
import { whenSeen } from './review-seen.js';
import { reviewFocus } from '../lib/fight-review.mjs';
import { NEVER_OURS } from '../lib/extreme-diff.mjs';
import { pendingKeys, recordSaved } from './extreme-record.js';
import '../styles/review.css';

const free = 'abs-review-free';
let inMemory = null;
export function guestKey() {
    try { return localStorage.getItem(free) || inMemory; } catch { return inMemory; }
}
function keep(key) {
    inMemory = key;
    try { localStorage.setItem(free, key); } catch { /* Keep this browser session working. */ }
}
export function image(animals, slug, left, big = false) {
    if (NEVER_OURS.includes(slug)) return '';
    const animal = animals.get(slug);
    if (!animal) return '';
    const turn = facing.left.includes(slug) === left;
    return `<img class="rv-photo${turn ? ' rv-turn' : ''}" alt="" src="${esc((big && animal.m) || animal.i)}" decoding="async">`;
}
const resultLabel = item => item.points ? item.hp + ' HP' : item.pick ? (item.grade === 'draw' ? say('Draw') : say('Lost')) : say('No pick');
const animalName = (animals, slug) => esc(NEVER_OURS.includes(slug) ? say('Your animal') : animals.get(slug)?.n || say('No pick'));

export function fightLine(item, animals, index) {
    const award = honours(item);
    return `<li class="rv-fight">
        <span class="rv-num">${index + 1}</span>
        <span class="rv-mini">${image(animals, item.pick, true)}${image(animals, item.foe, false)}</span>
        <span class="rv-vs">${animalName(animals, item.pick)} vs ${animalName(animals, item.foe)}
            <small>${esc(resultLabel(item))}${award.length ? ' · <b>' + esc(award.join(' · ')) + '</b>' : ''}</small>
        </span>
        <span class="rv-value">${item.points}<small>${esc(say('Best available'))} ${item.bestPoints}</small></span>
    </li>`;
}

// Session-only, aggregate numbers for the return from this result. No identities or answer keys in the URL.
export function offerLink(link, event, preview) {
    link.href = '/vip?back=career';
    link.addEventListener('click', () => {
        measure(event);
        try {
            const who = window.ABS_USER?.id;
            if (preview && !NEVER_OURS.includes(preview.pick) && (who || !window.ABS_USER)) {
                sessionStorage.setItem('abs-review-preview', JSON.stringify({ ...preview, who: who || null, fromReview: event === 'review_offer' }));
            } else sessionStorage.removeItem('abs-review-preview');
        } catch { /* An optional preview, no effect on the checkout. */ }
    });
}
export function previewFor(row, fights, swap) {
    const pick = fights.find(f => f.only) || fights.find(f => f.perfect) || fights.find(f => f.best) ||
        fights.filter(f => f.pick).reduce((a, b) => a.points >= b.points ? a : b);
    return { score: row.s, gain: swap?.gain || 0, pick: pick.pick, foe: pick.foe, hp: pick.hp,
        won: pick.points > 0, only: pick.only, choices: pick.choices };
}

function duel(item, i, animals) {
    const side = (slug, left) => `<span class="rv-side">${image(animals, slug, left, true)}${animalName(animals, slug)}</span>`;
    return `<div class="rv-duel">
        ${side(item.pick, true)}
        <span class="rv-hit" data-win="${item.points > 0}"><small>#${i + 1}</small><b>+${item.points}</b>${esc(resultLabel(item))}</span>
        ${side(item.foe, false)}
    </div>`;
}

function display(body, row, reviewer, animals, sample = false) {
    const fights = reviewer.inspect(row);
    if (!fights) {
        body.textContent = say('Review unavailable for this round.');
        return;
    }
    const { swap, miss, line } = reviewFocus(fights, reviewer.exchange(row), say);
    const featured = miss || fights.find(f => f.only) || fights.find(f => f.perfect) || fights.find(f => f.best) ||
        fights.filter(f => f.pick).reduce((a, b) => a.points >= b.points ? a : b);
    const setup = swap ? say('Switch fights {a} and {b}', { a: swap.i + 1, b: swap.j + 1 })
        : miss ? say('Your biggest miss') : line;
    const detail = miss ? say('{points} points were possible here.', { points: miss.bestPoints })
        : featured.perfect && !featured.only ? say('Perfect') : reason(featured);
    const actual = fights.filter(f => f.grade === 'extreme').length;
    body.innerHTML = `
        <div class="rv-theatre">
            <div class="rv-score" aria-live="polite"></div>
            <p class="rv-setup">${esc(setup)}</p>
            <div class="rv-pairs"></div>
            ${swap ? '<button type="button" class="btn btn-gold" data-switch-picks aria-pressed="false"></button>' : detail ? '<p class="rv-found">' + esc(detail) + '</p>' : ''}
            ${swap ? '<small>' + esc(say('Your score stays the same.')) + '</small>' : ''}
        </div>
        <h3>${esc(say('Your seven fights'))}</h3>
        <ol class="rv-lines">${fights.map((item, i) => fightLine(item, animals, i)).join('')}</ol>
        <div class="rv-links"><a href="/profile?game=extreme&review=1#record">${esc(say('Your career'))}</a>
        <button class="btn" data-dismiss>${esc(say('Keep playing'))}</button></div>`;
    const score = body.querySelector('.rv-score');
    const pairs = body.querySelector('.rv-pairs');
    const toggle = body.querySelector('[data-switch-picks]');
    const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
    let changed = false;
    function present(animate) {
        // The duel rows use real player and opponent cutouts, always facing each other.
        const shown = changed ? swap.after : fights;
        score.innerHTML = `<span>${esc(changed ? say('With one swap') : say('Your score'))}<b>${changed ? swap.score : row.s}<small>/700</small></b></span>
            <span>${esc(say('Extreme Diffs'))}<b>${changed ? swap.extremes : actual}<small>/7</small></b></span>`;
        const indexes = swap ? [swap.i, swap.j] : [fights.indexOf(featured)];
        const old = pairs.querySelectorAll('.rv-side:first-child');
        const offset = old.length === 2 ? old[1].getBoundingClientRect().top - old[0].getBoundingClientRect().top : 0;
        pairs.innerHTML = indexes.map(i => duel(shown[i], i, animals)).join('');
        if (!toggle) return;
        toggle.textContent = changed ? say('Show my picks') : say('See the swap') + '  (+' + swap.gain + ')';
        toggle.setAttribute('aria-pressed', String(changed));
        if (animate && !reduced && offset && pairs.animate) {
            pairs.querySelectorAll('.rv-side:first-child').forEach((node, i) => {
                node.animate([{ transform: 'translateY(' + (i ? -offset : offset) + 'px)' }, { transform: 'translateY(0)' }],
                    { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
            });
            for (const hit of pairs.querySelectorAll('.rv-hit b')) hit.animate(
                [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'scale(1)' }],
                { duration: 180, delay: 240, fill: 'backwards' });
        }
    }
    present(false);
    toggle?.addEventListener('click', () => {
        changed = !changed;
        if (changed) measure(sample ? 'review_demo_swap' : 'review_swap');
        present(true);
    });
    body.querySelector('[data-dismiss]').onclick = () => body.closest('dialog').close();
    if (sample) {
        measure('review_demo');
        body.querySelector('.rv-links').innerHTML = '<a href="/extreme-diff">Play Extreme Diff</a>';
    } else {
        try { measure('review_full'); } catch { /* The review is already on screen. */ }
    }
    return true;
}

export function openReview({ row, reviewer, animals, opener, verified = false, sample = false }) {
    const key = rowKey(row);
    const panel = document.createElement('dialog');
    panel.className = 'rv-dialog';
    panel.setAttribute('aria-labelledby', 'rv-heading');
    panel.innerHTML = `<header><h2 id="rv-heading">${esc(say('Round review'))}</h2>
        <button aria-label="${esc(say('Close review'))}" type="button" class="rv-close" autofocus>×</button></header>
        <div class="rv-body"></div>`;
    const body = panel.querySelector('.rv-body');
    const waiting = () => { body.innerHTML = '<p role="status">' + esc(say('Checking your round…')) + '</p>'; };
    const fail = saving => {
        const msg = saving ? say('Your round is still saving. Try again in a moment.') : say('Couldn’t load the review. Try again.');
        body.innerHTML = '<p role="status">' + esc(msg) + '</p><button class="btn" data-retry>' + esc(say('Review my round')) + '</button>';
        body.querySelector('[data-retry]').onclick = () => check();
    };
    const leave = () => {
        panel.remove();
        if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
    panel.querySelector('.rv-close').onclick = () => panel.close();
    panel.addEventListener('close', leave, { once: true });
    panel.addEventListener('click', event => {
        if (event.target === panel) {
            const { left, top, right, bottom } = panel.getBoundingClientRect();
            if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) panel.close();
        }
    });
    document.body.append(panel);
    if (typeof panel.showModal === 'function') panel.showModal();
    else {
        panel.setAttribute('open', '');
        panel.close = leave;
    }
    function gate(available, signed) {
        const fights = reviewer.inspect(row);
        if (!fights) return fail(false);
        const swap = reviewer.exchange(row);
        const preview = previewFor(row, fights, swap);
        const index = fights.findIndex(f => f.pick === preview.pick);
        const rowDisplay = duel(fights[index], index, animals);
        body.innerHTML = `<div class="rv-theatre">${rowDisplay}
            <p class="rv-setup">${esc(available ? say('Your first review is free.') : say('You’ve used your free review.'))}</p>
            ${available ? '<button class="btn btn-gold" data-free>' + esc(say('Use my free review')) + '</button>' :
                '<a class="btn btn-gold" data-get>' + esc(say('See every round with VIP')) + '</a>'}
            </div><button class="rv-keep" data-dismiss>${esc(say('Keep playing'))}</button>`;
        body.querySelector('[data-dismiss]').onclick = () => panel.close();
        const link = body.querySelector('[data-get]');
        if (link) {
            offerLink(link, 'review_offer', preview);
            panel.addEventListener('close', whenSeen(link, 'review_offer_seen'), { once: true });
        }
        else body.querySelector('[data-free]').onclick = () => {
            if (signed) return check(true);
            if (guestKey() && guestKey() !== key) return gate(false, false);
            showFree(false);
        };
    }
    const open = () => panel.isConnected && panel.hasAttribute('open');
    function showFree(signed) {
        if (!display(body, row, reviewer, animals)) return;
        // Give the full result a paint before committing. A closed or background dialog spends nothing.
        requestAnimationFrame(() => requestAnimationFrame(async () => {
            if (!open() || document.hidden || !body.getClientRects().length) return;
            if (signed) {
                const result = await authApi('extreme-review', { method: 'POST', body: { key } });
                if (!result.ok && open()) {
                    if (result.status === 409) return gate(false, true);
                    return fail(result.status === 404);
                }
                if (!result.ok || !result.body?.claimed) return;
            } else {
                const used = guestKey();
                if (used) return used === key ? undefined : gate(false, false);
                keep(key);
            }
            try { measure('review_free'); } catch { /* The choice is already saved. */ }
        }));
    }
    async function check(useFree = false) {
        waiting();
        try {
            const user = window.ABS_USER || await visitor;
            if (!open()) return;
            if (window.ABS_UNSURE) return fail(false);
            if (!user) return guestKey() === key ? display(body, row, reviewer, animals) : gate(!guestKey(), false);
            if (pendingKeys().has(key)) await recordSaved();
            if (!open()) return;
            const response = useFree ? await authApi('extreme-review', { method: 'POST', body: { key, check: row.p } }) :
                await authApi('extreme-review&key=' + encodeURIComponent(key));
            if (!open()) return;
            if (useFree && response.ok && response.body?.ready === true) return showFree(true);
            const data = response.body?.data;
            if (!response.ok || !Array.isArray(data?.rows)) {
                if (useFree && [403, 409].includes(response.status)) return gate(false, true);
                return fail(response.status === 404 || pendingKeys().has(key));
            }
            const saved = data.rows.find(item => rowKey(item) === key);
            if (saved) {
                if (JSON.stringify(saved.p) !== JSON.stringify(row.p)) return fail(false);
                return display(body, saved, reviewer, animals);
            }
            if (data.access !== 'free' || data.freeKey === key) return fail(true);
            gate(!data.freeKey, true);
        } catch { fail(false); }
    }
    if (sample) panel.querySelector('h2').textContent = 'Sample round';
    if (verified || sample) display(body, row, reviewer, animals, sample);
    else check();
}
