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
import styles from '../styles/review.css?inline';

// Only whoever opens a review needs its looks, so they come with it and not with every page.
const sheet = document.createElement('style');
sheet.textContent = styles;
document.head.append(sheet);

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

function options(item, animals, big = false) {
    if (!item.options.length || (!big && item.grade === 'extreme')) return '';
    return `<ul class="${big ? 'rv-cards' : 'rv-choices'}">${item.options.map(({ slug, hp }) =>
        `<li>${image(animals, slug, true)}<span>${animalName(animals, slug)}${big ? '<b>' + hp + ' HP</b>' : ''}</span></li>`
    ).join('')}</ul>`;
}

export function fightLine(item, animals, index, showOptions = false) {
    const award = honours(item);
    return `<li class="rv-fight">
        <span class="rv-num">${index + 1}</span>
        <span class="rv-mini">${image(animals, item.pick, true)}${image(animals, item.foe, false)}</span>
        <span class="rv-vs">${animalName(animals, item.pick)} vs ${animalName(animals, item.foe)}
            <small>${esc(resultLabel(item))}${award.length ? ' · <b>' + esc(award.join(' · ')) + '</b>' : ''}</small>
        </span>
        <span class="rv-value">${item.points}<small>${esc(say('Best available'))} ${item.bestPoints}</small></span>
        ${showOptions ? options(item, animals) : ''}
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

function connectOffer(body, preview) {
    const link = body.querySelector('[data-get]');
    offerLink(link, 'review_offer', preview);
    body.closest('dialog').addEventListener('close', whenSeen(link, 'review_offer_seen'), { once: true });
}
const offer = () => `<a class="btn btn-gold" data-get>${esc(say('See every round with VIP'))}</a>`;

function display(body, row, reviewer, animals, sample = false, freeReview = false) {
    const fights = reviewer.inspect(row);
    if (!fights) {
        body.textContent = say('Review unavailable for this round.');
        return;
    }
    const { featured, all } = reviewFocus(fights, say);
    const swap = all ? null : reviewer.exchange(row);
    const cards = all ? '' : options(featured, animals, true);
    const detail = all ? reason(featured) : say('{points} points were possible here.', { points: featured.bestPoints });
    const actual = fights.filter(f => f.grade === 'extreme').length;
    body.innerHTML = `
        <div class="rv-theatre">
            <div class="rv-score" aria-live="polite"></div>
            <p class="rv-setup">${esc(all ? say('Your closest win') : say('Your worst pick'))}</p>
            ${duel(featured, fights.indexOf(featured), animals)}
            ${detail ? '<p class="rv-found">' + esc(detail) + '</p>' : ''}
        </div>
        ${cards ? '<p class="rv-caption">' + esc(say('These barely win:')) + '</p>' + cards : ''}
        ${swap?.gain >= 20 ? `<div class="rv-theatre rv-swap">
            <p class="rv-setup">${esc(say('Switch fights {a} and {b}', { a: swap.i + 1, b: swap.j + 1 }))}</p>
            <div class="rv-pairs"></div>
            <button type="button" class="btn btn-gold" data-switch-picks aria-pressed="false"></button>
            <small>${esc(say('Your score stays the same.'))}</small>
        </div>` : ''}
        <h3>${esc(say('Your seven fights'))}</h3>
        <ol class="rv-lines">${fights.map((item, i) => fightLine(item, animals, i, !all)).join('')}</ol>
        ${freeReview ? `<div class="rv-offer">${esc(say('That was your free review.'))}${offer()}</div>` : ''}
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
        if (!toggle) return;
        const indexes = [swap.i, swap.j];
        const old = pairs.querySelectorAll('.rv-side:first-child');
        const offset = old.length === 2 ? old[1].getBoundingClientRect().top - old[0].getBoundingClientRect().top : 0;
        pairs.innerHTML = indexes.map(i => duel(shown[i], i, animals)).join('');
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
    if (freeReview) connectOffer(body, previewFor(row, fights, swap));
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
    function gate() {
        const fights = reviewer.inspect(row);
        if (!fights) return fail(false);
        const { featured, line } = reviewFocus(fights, say);
        body.innerHTML = `<div class="rv-theatre">
            <p class="rv-setup">${esc(line)}</p>
            ${duel(featured, fights.indexOf(featured), animals)}
            <p>${esc(say('You’ve used your free review.'))}</p>
            ${offer()}
            </div><button class="rv-keep" data-dismiss>${esc(say('Keep playing'))}</button>`;
        body.querySelector('[data-dismiss]').onclick = () => panel.close();
        connectOffer(body, previewFor(row, fights, reviewer.exchange(row)));
    }
    const open = () => panel.isConnected && panel.hasAttribute('open');
    function showFree(signed) {
        if (!display(body, row, reviewer, animals, false, true)) return;
        // Give the full result a paint before committing. A closed or background dialog spends nothing.
        function afterPaint() {
            if (!open()) return;
            if (document.hidden) {
                document.addEventListener('visibilitychange', afterPaint, { once: true });
                return;
            }
            requestAnimationFrame(() => requestAnimationFrame(claim));
        }
        async function claim() {
            if (!open() || !body.getClientRects().length) return;
            if (document.hidden) return afterPaint();
            if (signed) {
                const result = await authApi('extreme-review', { method: 'POST', body: { key } });
                if (!result.ok && open()) {
                    if (result.status === 409) return gate();
                    return fail(result.status === 404);
                }
                if (!result.ok || !result.body?.claimed) return;
            } else {
                const used = guestKey();
                if (used) return used === key ? undefined : gate();
                keep(key);
            }
            try { measure('review_free'); } catch { /* The choice is already saved. */ }
        }
        afterPaint();
    }
    async function check(useFree = false) {
        waiting();
        try {
            const user = window.ABS_USER || await visitor;
            if (!open()) return;
            if (window.ABS_UNSURE) return fail(false);
            if (!user) {
                const used = guestKey();
                if (!used) return showFree(false);
                return used === key ? display(body, row, reviewer, animals, false, true) : gate();
            }
            if (pendingKeys().has(key)) await recordSaved();
            if (!open()) return;
            const response = useFree ? await authApi('extreme-review', { method: 'POST', body: { key, check: row.p } }) :
                await authApi('extreme-review&key=' + encodeURIComponent(key));
            if (!open()) return;
            if (useFree && response.ok && response.body?.ready === true) return showFree(true);
            const data = response.body?.data;
            if (!response.ok || !Array.isArray(data?.rows)) {
                if (useFree && [403, 409].includes(response.status)) return gate();
                return fail(response.status === 404 || pendingKeys().has(key));
            }
            const saved = data.rows.find(item => rowKey(item) === key);
            if (saved) {
                if (JSON.stringify(saved.p) !== JSON.stringify(row.p)) return fail(false);
                return display(body, saved, reviewer, animals, false, data.access === 'free' && data.freeKey === key);
            }
            if (data.access !== 'free' || data.freeKey === key) return fail(true);
            if (data.freeKey) return gate();
            return useFree ? fail(true) : check(true);
        } catch { fail(false); }
    }
    if (sample) panel.querySelector('h2').textContent = 'Sample round';
    if (verified || sample) display(body, row, reviewer, animals, sample);
    else check();
}
