import { titles } from '../../../lib/game-record.mjs';
import { weight } from '../lib/extreme-diff.mjs';
import facing from '../../../data/art-facing.json';
import { mirrorPhoto } from '../../../lib/extreme-roster.mjs';
import { LADDER, LABELS } from '../lib/extreme-diff.mjs';
import { artVars, escapeHtml as esc } from './site.js';
import { canQuick } from '../lib/one-tap.mjs';
import { offerName } from './join.js';
import { measure } from './analytics.js';
import { OPEN } from '../lib/heard.mjs';

const format = new Intl.NumberFormat('en-US');
const count = n => `<span data-count="${Number(n)}">${format.format(n)}</span>`;
const tile = (n, label) => `<div><b>${count(n)}</b>${label}</div>`;
const roundsLabel = n => n === 1 ? 'Round' : 'Rounds';
const streakTile = n => tile(n, n === 1 ? 'Day in a row' : 'Days in a row');

function weekLine(week) {
    if (!week?.extreme) return '';
    const n = week.place;
    const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
    return `${count(week.extreme)} in daily fights this week${n ? `, ${n === 1 ? 'nobody has more' : format.format(n) + suffix + ' most of everybody'}` : ''}`;
}

function photo(animal, left) {
    const turn = left !== undefined && mirrorPhoto(animal, left, facing.left);
    const link = animal.f ? '' : ` href="/stats/${esc(animal.s)}"`;
    return `<a class="pf-box"${link}><img class="animal-art" alt="${esc(animal.n)}" src="${esc(animal.m)}" style="${artVars(animal)}${turn ? ';transform:scaleX(-1)' : ''}" decoding="async"></a>`;
}

function otherHtml(game, s, animals, guest) {
    const label = { ton: 'Runs', beat: 'Lists finished', bracket: 'Brackets', lion: 'Parties' };
    const parts = [];
    const cards = [];
    function number(value, name, suffix = '') {
        if (value != null) parts.push('<div><b>' + format.format(value) + suffix + '</b>' + name + '</div>');
    }
    function animal(item, heading, detail) {
        if (!item) return;
        const one = animals.get(item.name) || animals.get(item.name.toLowerCase());
        const image = one ? photo(one) : item.image && /^[a-z0-9_-]+$/i.test(item.image) ?
            '<img width="100" height="88" alt="" src="/images/rare/' + item.image + '.webp">' : '';
        cards.push('<div><h2>' + heading + '</h2>' + image + '<b>' + esc(one?.n || item.name) + '</b><p>' + detail + '</p></div>');
    }
    if (game === 'calls') {
        number(s.right, 'Right calls', ' of ' + format.format(s.rounds));
        number(s.rounds, 'Calls');
        number(s.best, 'Best streak');
        number(s.streak, 'Streak now');
    } else if (game === 'common') number(s.boards, 'Boards');
    else if (s.rounds) number(s.rounds, label[game] || roundsLabel(s.rounds));
    if (game === 'ton') {
        number(s.best, 'Best wins in a run');
        number(s.pounds, 'Pounds sent in');
        if (s.miss) animal({ name: s.miss.slug }, 'Nearest miss',
            esc(animals.get(s.miss.foe)?.n || s.miss.foe) + ' had ' + Number(s.miss.hp) + ' HP left');
        if (s.waste) animal({ name: s.waste.slug }, 'Biggest waste', format.format(s.waste.saved) + ' lb to spare');
    } else if (game === 'mystery' || game === 'zoom') {
        number(s.found, 'Found');
        number(s.first, game === 'zoom' ? 'On the first look' : 'On the first try');
        number(s.fewest, 'Fewest tries');
        number(s.average, game === 'zoom' ? 'Looks on average' : 'Tries on average');
        number(s.run, 'Most found in a row');
        if (game === 'zoom') number(s.best, 'Best points');
    } else if (game === 'rare') {
        number(s.best, OPEN ? 'Best score' : 'Best points');
        number(s.average, OPEN ? 'Average score' : 'Points on average');
        animal(s.rarest, 'Rarest named', s.rarest?.points + (OPEN ? '' : ' points'));
    } else if (game === 'common') {
        number(s.best, 'Best board', ' of 10');
        number(s.average, 'Found per board');
        number(s.setBest, 'Best of 30');
    } else if (game === 'size') {
        number(s.best, 'Best points');
        number(s.off, 'Average size error', '%');
        number(s.perfect, 'Most perfect in one round');
    } else if (game === 'beat') {
        number(s.yes, 'Animals taken on');
        animal(s.heaviest, 'Heaviest', weight(s.heaviest?.kg));
    } else if (game === 'bracket') {
        number(s.right, 'Calls right');
        number(s.percent, 'Share right', '%');
        number(s.champions, 'Champions right');
        number(s.best, 'Best of 15');
    } else if (game === 'lion') {
        number(s.won, 'Lasted longest');
        number(s.best, 'Best points');
    }
    number(s.deviceBest, 'Best from before');
    if (s.favorite) animal(s.favorite, game === 'ton' ? 'Used most' : game === 'mystery' ? 'Tried most' : 'Named most',
        format.format(s.favorite.times) + (s.favorite.times === 1 ? ' time' : ' times'));
    return (guest ? '<h2>Your stats on this device</h2>' + (game === 'calls' ? '' : keepHtml) : '') +
        '<div class="pr-tiles pr-numbers">' + parts.join('') + '</div>' +
        (cards.length ? '<div class="pr-pair pr-animals">' + cards.join('') + '</div>' : '');
}

const keepHtml = `<div class="pr-keep"><p>Without an account they’re gone when this browser is cleared.</p>
            <button class="btn" type="button" data-keep data-join-email data-back="%2Fprofile%23record" aria-expanded="false">Keep them with a name and a password</button></div>`;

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
        ${guest ? keepHtml : ''}
        <div class="pr-tiles">${tile(rounds, roundsLabel(rounds))}${tile(top.score, 'Best round')}${streakTile(streak)}</div>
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

export function showRecord(box, stats, animals, streak, yours, guest = false, games = {}, requested) {
    const all = { extreme: stats, ...games };
    const names = { extreme: 'Extreme Diff', ...titles };
    const order = Object.keys(names).filter(game => all[game]?.rounds || (game !== 'extreme' && all[game]))
        .sort((a, b) => all[b].rounds - all[a].rounds);
    if (!order.length && !yours) return;
    const bar = document.createElement('div');
    bar.className = 'pr-games';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Game records');
    function open(game) {
        for (const button of bar.children) button.setAttribute('aria-pressed', String(button.dataset.game === game));
        if (!bar.isConnected) box.replaceChildren(...(order.length ? [bar] : []));
        else while (bar.nextSibling) bar.nextSibling.remove();
        box.insertAdjacentHTML('beforeend', game && game !== 'extreme' ? otherHtml(game, games[game], animals, guest)
            : stats.rounds ? recordHtml(stats, animals, streak, yours, guest, Number(box.dataset.roster))
                : (streak ? '<div class="pr-tiles">' + streakTile(streak) + '</div>' : '') + '<p>Your stats start with your first round.</p>');
        bindKeep(box);
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && yours && game === 'extreme' && stats.rounds) {
            const spot = document.createElement('div');
            spot.hidden = true;
            box.querySelector('.pr-tiles').after(spot);
            import('./career-review.js').then(({ showCareer }) => {
                if (spot.isConnected) showCareer(spot, guest, animals, stats);
            }).catch(() => {}); // Basic records work offline too.
        }
    }
    for (const game of order) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.game = game;
        button.textContent = names[game];
        button.addEventListener('click', () => {
            open(game);
            button.focus({ preventScroll: true });
            button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
        bar.append(button);
    }
    open(order.includes(requested) ? requested : order[0]);
    box.hidden = false;
    const chosen = bar.querySelector('[aria-pressed=true]');
    if (chosen) bar.scrollLeft = chosen.getBoundingClientRect().left - bar.getBoundingClientRect().left;
    if (location.hash === '#record') box.scrollIntoView();
    const seen = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        seen.disconnect();
        measure('record_seen');
        if (box.querySelector('.pr-bars') && !matchMedia('(prefers-reduced-motion: reduce)').matches) animate(box);
    });
    seen.observe(box);
}

function bindKeep(box) {
    const keep = box.querySelector('[data-keep]');
    if (keep && canQuick()) {
        const panel = keep.parentElement;
        const login = document.createElement('a');
        login.dataset.joinLogin = '';
        login.href = '/login?returnTo=' + keep.dataset.back;
        login.textContent = 'Log in';
        const links = document.createElement('div');
        links.append(login);
        panel.append(links);
        panel.addEventListener('click', () => measure('record_keep'), { once: true });
        return offerName(panel, keep);
    }
    keep?.addEventListener('click', async () => {
        measure('record_keep');
        keep.disabled = true;
        try {
            const { openJoin } = await import('./join-form.js');
            await openJoin(keep);
        } catch {
            keep.disabled = false; // Back brings this page as it was
            location.assign('/signup?returnTo=' + keep.dataset.back);
        }
    });
}
