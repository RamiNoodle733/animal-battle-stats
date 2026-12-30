import engineModule from '../../../js/battle-engine.js';
import { authApi, escapeHtml as esc } from './site.js';
import { canFight } from '../lib/extreme-diff.mjs';
import { createReview } from '../lib/fight-review.mjs';
import { careerFrom } from '../lib/career-review.mjs';
import { NEVER_OURS } from '../lib/extreme-diff.mjs';
import { toModel } from './fighter.js';
import { deviceReview } from './extreme-record.js';
import { guestKey, image, fightLine, openReview, offerLink, previewFor } from './review-panel.js';
import { rowKey } from '../../../lib/extreme-record.mjs';

const entries = [
    ['only', 'Only One', 'You found the only available animal that could win with 15 HP or less.'],
    ['perfect', 'Perfect', 'You won with exactly 1 HP left and scored 100 points.'],
    ['best', 'Best Possible', 'You earned as many points as any of your available animals could. Ties count.'],
    ['extreme', 'Extreme Diffs', 'All wins with 15 HP or less in your reviewed rounds.'],
    ['land', 'On land', 'Extreme Diffs out of your picks on land. Timeouts don’t count.'],
    ['water', 'Underwater', 'Extreme Diffs out of your picks underwater. Timeouts don’t count.']
];
const fmt = n => n.toLocaleString('en-US');
const turn = () => new Promise(resolve => setTimeout(resolve, 0));
const label = row => row.r == null ? 'Day ' + (row.d + 1) : 'Extra · Day ' + (row.d + 1);
const pct = (n, total) => total ? Math.round(n * 100 / total) + '%' : '–';
const button = (node, text, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.className = 'ar-more';
    b.onclick = () => fn(b);
    node.append(b);
};
export function forProfile(animals) {
    const models = { land: new Map(), water: new Map() };
    for (const [slug, animal] of animals) {
        if (slug !== animal.s) continue; // The profile also indexes the names.
        for (const arena of ['land', 'water']) if (canFight(animal, arena)) models[arena].set(slug, toModel(animal));
    }
    return createReview(engineModule || globalThis.ABSBattleEngine, models);
}

function limited(box, guest, row, reviewer, animals) {
    const fights = row && reviewer.inspect(row);
    const used = guest ? Boolean(guestKey()) : Boolean(row);
    const cta = guest ? 'Save my fights' : 'See VIP';
    box.innerHTML = `<p>${guest ? 'A free account keeps your games across devices.' : 'VIP includes your best picks, land and water records, and every saved round review.'}</p>
        <div class="ar-actions"></div>`;
    const actions = box.querySelector('.ar-actions');
    if (fights) button(actions, used ? 'Open my free review' : 'Review my round', opener => openReview({ row, reviewer, animals, opener }));
    else if (!used) actions.innerHTML = '<a href="/extreme-diff">Play for a free review</a>';
    const link = document.createElement('a');
    link.textContent = cta;
    if (guest) link.href = '/signup?returnTo=%2Fprofile%3Fgame%3Dextreme%26review%3D1%23record';
    else offerLink(link, 'career_offer', fights && previewFor(row, fights, reviewer.exchange(row)));
    actions.append(link);
}

function render(box, summary, skipped, reviewer, animals, freeTrial, earlier) {
    const { marks, history, routes, strongest, nemesis, most, trend } = summary;
    const name = slug => esc(animals.get(slug)?.n || '');
    const open = (game, opener) => openReview({ row: game.row, reviewer, animals, opener, verified: true });
    const buttonFor = ([key, heading]) => {
        const number = marks[key].length;
        const value = key in routes ? pct(number, routes[key]) : fmt(number);
        return `<button type="button" data-mark="${key}" aria-pressed="false"><strong>${value}</strong>${heading}</button>`;
    };
    const first = ['only', 'perfect', 'best', 'extreme'].find(key => marks[key].length);
    const feat = first && marks[first][0].fight;
    const animal = strongest && !NEVER_OURS.includes(strongest.slug) && strongest;
    const rival = nemesis && !NEVER_OURS.includes(nemesis.slug) && nemesis;
    box.innerHTML = `
        <p class="ar-scope">${fmt(history.length)} saved ${history.length === 1 ? 'round' : 'rounds'} reviewed${freeTrial ? ' · Free trial' : ''}</p>
        ${skipped || earlier ? '<p class="ar-note">Older or incomplete fights still count in your original stats. Only rounds we could verify are below.</p>' : ''}
        ${feat ? `<button type="button" class="ar-hero" data-feature>${image(animals, feat.pick, true, true)}
             <span><b>${entries.find(entry => entry[0] === first)[1]}</b>${name(feat.pick)} beat ${name(feat.foe)} with ${feat.hp} HP left</span>
             ${image(animals, feat.foe, false, true)}</button>` : ''}
        <div class="ar-stats">${entries.map(buttonFor).join('')}</div>
        <div data-filtered hidden></div>
        ${most ? `<button type="button" class="ar-pb" data-most><span>Most Extreme Diffs in one round</span><b>${most.extremes} / 7 ›</b></button>` : ''}
        ${trend ? `<p>Average score in your last five rounds <b>${trend[0]}</b> · Previous five <b>${trend[1]}</b></p>` : ''}
        ${animal ? `<p>Best average with at least two picks <b>${name(animal.slug)}</b> · ${Math.round(animal.points / animal.n)} points over ${fmt(animal.n)} picks</p>` : ''}
        ${rival ? `<p>Still unbeaten against you <b>${name(rival.slug)}</b> · ${fmt(rival.n)} fights</p>` : ''}
        <h3>Round reviews</h3>
        <input type="search" placeholder="Find a fight by animal" aria-label="Find a fight by animal" maxlength="60">
        <div class="ar-rounds"></div>`;
    if (feat) box.querySelector('[data-feature]').onclick = e => open(marks[first][0].game, e.currentTarget);
    if (most) box.querySelector('[data-most]').onclick = e => open(most, e.currentTarget);
    const panel = box.querySelector('[data-filtered]');
    for (const b of box.querySelectorAll('[data-mark]')) b.onclick = () => {
        const key = b.dataset.mark;
        const wasOn = b.getAttribute('aria-pressed') === 'true';
        for (const item of box.querySelectorAll('[data-mark]')) item.setAttribute('aria-pressed', String(item === b && !wasOn));
        panel.hidden = wasOn;
        if (wasOn) return;
        const matches = marks[key];
        const tally = key in routes ? matches.length + ' of ' + routes[key] + ' · ' : '';
        panel.innerHTML = `<p>${tally}${entries.find(item => item[0] === key)[2]}</p><ol class="rv-lines"></ol>`;
        let n = 0;
        function page(more) {
            more?.remove();
            const list = panel.querySelector('ol');
            const end = Math.min(matches.length, n + 7);
            for (; n < end; n++) {
                const { fight, game, i } = matches[n];
                list.insertAdjacentHTML('beforeend', fightLine(fight, animals, i));
                const li = list.lastElementChild;
                const hit = document.createElement('button');
                hit.type = 'button';
                hit.className = 'ar-detail';
                hit.setAttribute('aria-label', 'Review ' + label(game.row) + ', fight ' + (i + 1) + ', ' + animals.get(fight.pick).n + ' vs ' + animals.get(fight.foe).n);
                hit.onclick = () => open(game, hit);
                li.append(hit);
            }
            if (n < matches.length) button(panel, 'More fights', page);
        }
        page();
    };
    const list = box.querySelector('.ar-rounds');
    const search = box.querySelector('input');
    function filter() {
        const q = search.value.trim().toLowerCase();
        const matches = history.filter(game => !q || [...game.row.p, ...game.row.o].some(slug => animals.get(slug)?.n.toLowerCase().includes(q)));
        list.textContent = matches.length ? '' : 'No saved round with that animal.';
        let n = 0;
        function page(more) {
            more?.remove();
            const end = Math.min(matches.length, n + 5);
            for (; n < end; n++) {
                const game = matches[n];
                const hit = game.fights.reduce((a, b) => a.points >= b.points ? a : b);
                const target = document.createElement('button');
                target.type = 'button';
                target.className = 'ar-round';
                target.innerHTML = `<span class="rv-mini">${image(animals, hit.pick, true)}${image(animals, hit.foe, false)}</span>
                    <span>${label(game.row)}<small>${game.extremes} Extreme Diff${game.extremes === 1 ? '' : 's'}</small></span><b>${game.row.s} ›</b>`;
                target.onclick = () => open(game, target);
                list.append(target);
            }
            if (n < matches.length) button(list, 'Earlier rounds', page);
        }
        page();
    }
    search.oninput = filter;
    filter();
}

export async function historyOf(box, guest, animals, stats) {
    const reviewer = forProfile(animals);
    if (guest) return limited(box, true, deviceReview(guestKey()), reviewer, animals);
    const rounds = [];
    const seen = new Set();
    let cursor, skipped = 0, trial;
    do {
        const result = await authApi('extreme-review' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
        if (!box.isConnected) return;
        const data = result.body?.data;
        if (!result.ok || !Array.isArray(data?.rows)) throw new Error('No review data');
        if (data.access === 'free') return limited(box, false, data.rows.find(r => rowKey(r) === data.freeKey), reviewer, animals);
        if (!['trial', 'vip'].includes(data.access)) throw new Error('Unknown review access');
        trial = data.access === 'trial';
        for (const row of data.rows) {
            const fights = reviewer.inspect(row);
            if (fights) rounds.push({ row, fights });
            else skipped++;
            if ((rounds.length + skipped) % 20 === 0) {
                await turn();
                if (!box.isConnected) return;
            }
        }
        cursor = data.next;
        if (cursor && seen.has(cursor)) throw new Error('Repeated cursor');
        seen.add(cursor);
        if (cursor) box.textContent = 'Reviewed ' + fmt(rounds.length) + ' saved rounds…';
    } while (cursor);
    if (!rounds.length) {
        box.textContent = 'No complete saved rounds to review yet. Your original stats are safe.';
        return;
    }
    render(box, careerFrom(rounds), skipped, reviewer, animals, trial, Boolean(stats.early?.rounds));
}
