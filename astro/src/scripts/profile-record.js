import facing from '../../../data/art-facing.json';
import { LADDER, LABELS } from '../lib/extreme-diff.mjs';
import { artVars, escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';

const format = new Intl.NumberFormat('en-US');
const count = n => `<span data-count="${Number(n)}">${format.format(n)}</span>`;
const tile = (n, label) => `<div><b>${count(n)}</b>${label}</div>`;

function weekLine(week) {
    if (!week?.extreme) return '';
    const n = week.place;
    const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
    return `${count(week.extreme)} this week${n ? `, ${format.format(n)}${suffix} most of everybody` : ''}`;
}

function photo(animal, left) {
    const turn = left !== undefined && facing.left.includes(animal.s) === left;
    return `<a class="pf-box" href="/stats/${esc(animal.s)}"><img class="animal-art" alt="${esc(animal.n)}" src="${esc(animal.m)}" style="${artVars(animal)}${turn ? ';transform:scaleX(-1)' : ''}" decoding="async"></a>`;
}

function recordHtml(stats, animals, streak, yours, guest, roster) {
    const { grades, top, rounds, closest, early } = stats;
    const ends = [...LADDER.map(step => step.grade), 'loss'];
    if (grades.draw) ends.push('draw');
    const max = Math.max(1, ...ends.map(key => grades[key]));
    const bars = ends.map(key => `<li class="g-${key}"><span>${key === 'loss' ? 'Lost' : LABELS[key]}</span>
        <i style="width:${100 * grades[key] / max}%"></i><b>${count(grades[key])}</b></li>`).join('');
    const winner = animals.get(closest?.you);
    const foe = animals.get(closest?.them);
    const [slug, , wins] = stats.animals[0] || [];
    const main = animals.get(slug);
    const line = grades.extreme ? weekLine(stats.week) : `Win with ${LADDER[0].most} HP or less and it counts here.`;
    const older = early ? `<p class="pr-early">${early.rounds === 1 ? '1 extra round is' : `${format.format(early.rounds)} extra rounds are`} older than these stats. ${early.extreme
        ? `Their ${early.extreme === 1 ? 'extreme diff counts' : `${early.extreme} extreme diffs count`}, the other fights weren’t saved.` : 'Their fights weren’t saved yet.'}</p>` : '';
    const nearest = early ? 'closest win on record' : 'closest win ever';
    return `${guest ? '<h2>Your stats on this device</h2>' : ''}
        <div class="pr-gold"><b>${count(grades.extreme)}</b><div>extreme diff${grades.extreme === 1 ? '' : 's'}
            ${line ? `<p>${line}</p>` : ''}</div></div>
        ${guest ? `<div class="pr-keep"><p>Without an account they’re gone when this browser is cleared.</p>
            <button class="btn" type="button" data-keep data-join-email data-back="%2Fprofile%23record" aria-expanded="false">Keep them with a name and a password</button></div>` : ''}
        <div class="pr-tiles">${tile(rounds, 'Rounds')}${tile(top.score, 'Best round')}${tile(streak, 'Days in a row')}</div>
        ${older}
        <div><h2>${yours ? 'How your fights ended' : 'How the fights ended'}</h2><ol class="pr-bars">${bars}</ol></div>
        ${winner && foe ? `<div><h2>${yours ? `Your ${nearest}` : `C${nearest.slice(1)}`}</h2>
            <div class="pr-fight">${photo(winner, true)}<p>${esc(winner.n)} beat ${esc(foe.n)} with <strong>${Number(closest.hp)} HP</strong> left</p>${photo(foe, false)}</div></div>` : ''}
        <div class="pr-pair"><div><h2>${yours ? 'Your main' : 'Main'}</h2>
            ${main ? `${photo(main)}<b>${esc(main.n)}</b><p>${count(wins)} win${wins === 1 ? '' : 's'}</p>` : '<p>No animal known yet</p>'}</div>
            <div><h2>${yours ? 'Animals you’ve used' : 'Animals used'}</h2><p><b>${count(stats.animals.length)}</b> of ${roster}</p></div></div>`;
}

function animate(box) {
    const numbers = [...box.querySelectorAll('[data-count]')].map(node => [node, Number(node.dataset.count)]);
    const start = performance.now();
    function draw(now) {
        const progress = Math.min(1, Math.max(0, (now - start) / 600));
        for (const [node, n] of numbers) node.textContent = format.format(Math.round(n * progress));
        box.style.setProperty('--progress', progress);
        if (progress < 1) requestAnimationFrame(draw);
    }
    draw(start);
}

export function showRecord(box, stats, animals, streak, yours, guest = false) {
    if (!stats.rounds && !yours) return;
    box.innerHTML = stats.rounds ? recordHtml(stats, animals, streak, yours, guest, Number(box.dataset.roster))
        : `${streak ? `<div class="pr-tiles">${tile(streak, 'Days in a row')}</div>` : ''}<p>Your stats start with your first round.</p>`;
    const keep = box.querySelector('[data-keep]');
    keep?.addEventListener('click', async () => {
        measure('record_keep');
        keep.disabled = true;
        try {
            const { openJoin } = await import('./join-form.js');
            await openJoin(keep);
        } catch { location.assign('/signup?returnTo=' + keep.dataset.back); }
    });
    box.hidden = false;
    if (location.hash === '#record') box.scrollIntoView();
    const seen = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        seen.disconnect();
        measure('record_seen');
        if (stats.rounds && !matchMedia('(prefers-reduced-motion: reduce)').matches) animate(box);
    });
    seen.observe(box);
}
