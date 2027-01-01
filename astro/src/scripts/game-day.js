import { afterRound } from './after-round.js';
import '../styles/game-day.css';
import { answersFor, dayAt, opponent, play } from '../lib/game-day.mjs';
import { LABELS, SECONDS, dayNumber, rankFor, squares, untilNext } from '../lib/extreme-diff.mjs';
import { guideStats } from '../lib/field-guide.mjs';
import { fullHealth, shown } from '../lib/game-fight.mjs';
import { DAILY, dailyPay } from '../../../lib/daily-run.mjs';
import { onThisDevice } from '../lib/extreme-diff-day.mjs';
import { authApi, paintStreak, scoreVisitor, showReward } from './site.js';
import { sfx } from './sfx.js';
import { preparePrizes, burst } from './load-effects.js';
import { offerJoin } from './join.js';
import { shareGame } from './share-game.js';
import { blow } from './blow.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const question = foe => 'Who barely beats ' + (foe.count === 1 ? 'the ' : '') + foe.name + '?';
const many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const health = full => '<div class="gf-health"><i></i><span>' + shown(full) + '</span></div>';
function photo(animal, size, right = false) {
    const img = animal.image.cloneNode();
    img.sizes = size + 'px';
    img.loading = 'eager';
    img.alt = '';
    if (animal.left !== right) img.style.transform = 'scaleX(-1)';
    return img;
}
function group(node, foe, right = true) {
    node.style.setProperty('--n', foe.count);
    for (let i = 0; i < foe.count; i++) node.append(photo(foe.animal, 160, right));
}

function animateFight(box, battle, full, finish) {
    if (reduced.matches) { finish(); return; }
    const cards = box.querySelectorAll('.gf-card');
    const hits = [0, 0];
    const began = performance.now();
    let frame;
    function tick(now) {
        const elapsed = now - began;
        if (reduced.matches) return finish();
        battle.sides.forEach((side, i) => {
            let hit, last;
            const before = side.hits[hits[i] - 1]?.left ?? full[1 - i];
            while ((hit = side.hits[hits[i]]) && elapsed >= 100 + (battle.time ? hit.at / battle.time * 1300 : 0)) {
                last = hit;
                hits[i]++;
            }
            if (!last) return;
            const target = cards[1 - i];
            target.querySelector('.gf-health i').style.transform = 'scaleX(' + last.left / full[1 - i] + ')';
            target.querySelector('.gf-health span').textContent = shown(last.left);
            blow(target, before - last.left);
            if (!i && last.left) {
                const members = target.querySelectorAll('img');
                const alive = Math.ceil(last.left * members.length / full[1]);
                members.forEach((img, index) => { img.hidden = index >= alive; });
            }
            cards[i].querySelector('.gf-art').animate?.([{ transform: 'none' },
                { transform: 'translateX(' + (i ? -14 : 14) + '%) scale(1.07)', offset: .3 },
                { transform: 'none' }], { duration: 180, easing: 'ease-out' });
            sfx.hit();
        });
        if (elapsed >= 1600) finish();
        else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
}

export function startDay({ box, letters, code, title, day, plan, animals, read, write, back, count, refresh, newDay, joined }) {
    const $ = selector => box.querySelector(selector);
    const stats = foe => letters ? guideStats(foe.animal, letters, shown(foe.full), foe.count) : health(foe.full);
    const { fights, best } = dayAt(plan, day);
    const foes = fights.map(key => opponent(key, animals));
    // Three long words don't fit under a small picture. The button still says the whole name to a screen reader.
    const label = animal => animal.name.replace(/^Alligator (?=Snapping)/, '');
    const ordered = [...animals.values()].sort((a, b) => label(a).localeCompare(label(b), 'en'));
    let save = read(day);
    if (!save || !play(fights, save.picks, animals)) save = { picks: [], startedAt: null, saved: false };
    let round = play(fights, save.picks, animals);
    let closed = false, timer, stop, payment, resize;
    const reveal = () => {
        box.focus({ preventScroll: true });
        box.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    function line(i) {
        return `<div class="gd-line"><b>Fight ${i + 1} of 7</b><strong>${SECONDS}</strong><b>${round.points} points</b></div>`;
    }
    function ask() {
        const i = save.picks.length;
        const foe = foes[i];
        const { damage, bites, plates } = foe.animal;
        const tip = i === 0 ? 'Win with as little health left as you can.'
            : foes.findIndex(one => one.count > 1) === i ? `They all ${bites ? 'bite' : 'hit'} at once. Yours fights them one by one.` : '';
        const rate = bites ? ', ' + bites + (bites === 1 ? ' bite' : ' bites') + ' a second' : ' per hit';
        const card = letters
            ? `<div class="fg-foe"><div class="gd-foe gf-art"></div><div><b>${foe.name}</b>${stats(foe)}</div></div>`
            : `<div class="gf-stage gd-solo">${health(foe.full)}<div class="gd-foe${tip ? ' gd-low' : ''}"></div></div>
                <div class="gd-rate">${damage} damage${rate}${plates ? ', ' + plates + ' armor' : ''}${foe.count > 1 ? ' each' : ''}</div>`;
        box.innerHTML = line(i) + `<h2>${question(foe)}</h2>${card}
            ${tip ? '<div class="gd-rate gd-tip">' + tip + '</div>' : ''}<div class="gd-grid"></div>`;
        group($('.gd-foe'), foe);
        const grid = $('.gd-grid');
        let chosen = false;
        for (const animal of ordered) {
            const button = document.createElement('button');
            button.dataset.pick = animal.slug;
            button.setAttribute('aria-label', animal.name);
            button.disabled = save.picks.includes(animal.slug) || animal === foe.animal;
            const name = document.createElement('span');
            name.textContent = label(animal);
            button.append(photo(animal, 64), name);
            button.onclick = () => {
                choose(save.startedAt && Date.now() >= save.startedAt + SECONDS * 1000 ? null : animal.slug);
            };
            grid.append(button);
        }
        reveal();
        // Shrink only labels that need it, without clipping a word or a third line.
        function fit() {
            const labels = [...grid.querySelectorAll('span')];
            for (let size = 13, remaining = labels; size >= 6 && remaining.length; size -= .5) {
                remaining.forEach(label => { label.style.fontSize = size + 'px'; });
                remaining = remaining.filter(label => label.scrollWidth > label.clientWidth || label.scrollHeight > 25);
            }
        }
        fit();
        if (window.ResizeObserver) {
            resize = new ResizeObserver(fit);
            resize.observe(grid);
        }
        document.fonts?.ready.then(fit);
        const clock = $('.gd-line strong');
        function tick() {
            const ms = save.startedAt + SECONDS * 1000 - Date.now();
            if (ms <= 0) return choose(null);
            const seconds = Math.ceil(ms / 1000);
            clock.textContent = seconds;
            clock.classList.toggle('gd-red', seconds < 6);
            timer = setTimeout(tick, ms - (seconds - 1) * 1000);
        }
        function choose(slug) {
            if (chosen || closed) return;
            chosen = true;
            resize?.disconnect();
            clearTimeout(timer);
            const picks = [...save.picks, slug];
            round = play(fights, picks, animals);
            save = { picks, startedAt: null, saved: false, score: round.points,
                extremes: round.grades.filter(g => g === 'extreme').length };
            write(day, save);
            if (i === 6) { count('finish'); payment = settle(); }
            refresh();
            verdict(i, slug);
        }
        if (i === 6) preparePrizes();
        Promise.all([...box.querySelectorAll('img')].map(img => img.decode ? img.decode().catch(() => {}) :
            img.complete ? null : new Promise(resolve => { img.onload = img.onerror = resolve; })))
            .then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
                if (closed || !grid.isConnected) return;
                if (!Number.isFinite(save.startedAt)) { save.startedAt = Date.now(); write(day, save); }
                grid.dataset.ready = '';
                tick();
            })));
    }

    function verdict(i, slug) {
        const foe = foes[i];
        const row = round.results[i];
        const mine = animals.get(slug);
        const pair = mine ? [{ animal: mine, count: 1, name: mine.name, full: fullHealth(mine) }, foe] : [];
        const cards = pair.map(a => `<div class="gf-card"><div class="gf-art"></div><b>${a.name}</b>${stats(a)}</div>`);
        const heading = letters ? '<h2 class="visually-hidden">' + question(foe) + '</h2>' : '';
        box.innerHTML = line(i) + heading + `<div class="gf-pair${letters ? '' : ' gf-stage'}">` + cards.join('<strong>VS</strong>') + '</div><div class="gd-verdict" role="status"></div>';
        $('.gd-line strong').textContent = '';
        const nodes = [...box.querySelectorAll('.gf-card')];
        nodes.forEach((node, j) => group(node.querySelector('.gf-art'), pair[j], !!j));
        reveal();
        if (foes[i + 1]) photo(foes[i + 1].animal, 160);
        function finish() {
            nodes.forEach((node, j) => {
                const left = row.battle.sides[j].left;
                node.querySelector('.gf-health i').style.transform = 'scaleX(' + left / pair[j].full + ')';
                node.querySelector('.gf-health span').textContent = shown(left);
                node.classList.toggle('lost', !left);
            });
            const detail = !mine ? 'Time ran out.' : row.hp ? mine.name + ' wins with ' + row.hp + '% health left'
                : row.left ? (foe.count === 1 ? 'The ' + foe.name + ' still has ' : foe.name + ' still have ') + row.left + '% left' : '';
            $('[role=status]').innerHTML = `<h3 class="g-${row.grade}">${LABELS[row.grade]}</h3>
                <p>${detail}</p><strong class="gd-points">+${row.points}</strong>
                <button class="btn btn-gold" data-advance>${i === 6 ? 'See my score' : 'Next fight'}</button>`;
            const next = $('[data-advance]');
            next.onclick = () => i === 6 ? end(true) : ask();
            next.focus({ preventScroll: true });
        }
        if (mine) stop = animateFight(box, row.battle, pair.map(a => a.full), finish);
        else finish();
    }

    async function settle() {
        const user = await scoreVisitor;
        if (!user || save.saved || !DAILY[code].finished(save)) return;
        const kept = user.economy?.[code]?.game;
        if (kept?.day === day) return kept;
        const result = await authApi('daily-games', { method: 'POST', body: { [code]: [{ day, picks: save.picks }] } }).catch(() => null);
        const paid = result?.ok && result.body.data;
        if (!paid?.economy) return;
        const receipt = paid.days?.find(row => row.name === code && row.day === day) || paid.economy[code]?.game;
        if (receipt?.day === day && (!receipt.picks || receipt.picks.join() === save.picks.join())) {
            save.saved = true;
            write(day, save);
        }
        showReward(paid, null, { quiet: true, fly: false });
        return receipt?.day === day ? receipt : null;
    }

    function deviceStats() {
        let played = 0, total = 0, top = 0, extremes = 0;
        for (let d = plan.first; d <= day; d++) {
            const row = d === day ? save : read(d);
            if (!row || !DAILY[code].finished(row)) continue;
            played++;
            total += row.score;
            top = Math.max(top, row.score);
            extremes += row.extremes || 0;
        }
        return { played, top, average: played ? Math.round(total / played) : 0, extremes };
    }

    async function end(fresh) {
        const { results, points } = round;
        const blocks = squares(results);
        const rows = results.map(({ hp, points }, i) => `<tr><td>${foes[i].name}</td><td>${animals.get(save.picks[i])?.name || 'AFK'}</td><td>${hp}%</td><td>${points}</td></tr>`);
        box.innerHTML = `<h2 class="gd-total">${points} / 700</h2><h3>${rankFor(results).title}</h3><p>${blocks}</p>
            <p>Best possible today: ${best}</p><button class="btn btn-gold" data-share>Send it</button><p data-copy role="status"></p>
            <p data-earned role="status"></p><div data-offer></div><div class="gd-stats" data-stats-day></div><p data-until></p>
            <table><thead><tr><th>Opponent</th><th>Your animal</th><th>Left</th><th>Points</th></tr></thead><tbody>${rows.join('')}</tbody></table>
            <button data-duel>Back to 1v1</button>`;
        $('[data-duel]').onclick = back;
        $('[data-share]').onclick = () => {
            count('send');
            const when = dayNumber(Date.now()) === day ? 'today’s 7 ' : '7 ';
            const words = points + ' of 700 in ' + when + title + ' fights ' + blocks + ' ' + question(foes[0]);
            const path = box.closest('[data-game-animal]')?.dataset.list || location.pathname;
            shareGame(words, location.origin + path + '#beat-' + points + '-' + day, code + '_day', $('[data-copy]'));
        };
        if (day > plan.first) {
            const last = dayAt(plan, day - 1).fights.map(key => {
                const { slug, hp } = answersFor(key, animals)[0];
                return `<tr><td>${opponent(key, animals).name}</td><td>${animals.get(slug).name}</td><td>${hp}%</td></tr>`;
            });
            $('[data-duel]').insertAdjacentHTML('beforebegin', '<details><summary>Last round’s closest answers</summary><table><tbody>' + last.join('') + '</tbody></table></details>');
        }
        reveal();
        const receipt = await (payment ||= settle());
        const user = await scoreVisitor;
        if (closed) return;
        const account = user?.economy?.[code];
        const stats = account || deviceStats();
        const here = onThisDevice(dayNumber(Date.now()));
        const streak = account?.streak ?? here.streak;
        if (!user) paintStreak(here, fresh);
        $('[data-stats-day]').innerHTML = [[stats.played, stats.played === 1 ? 'day played' : 'days played'], [stats.top, 'your best'], [stats.average, 'average'],
            [stats.extremes, stats.extremes === 1 ? 'extreme diff' : 'extreme diffs']].map(([n, word]) => '<div><b>' + Number(n) + '</b> ' + word + '</div>').join('');
        function clock() {
            const now = Date.now();
            const today = dayNumber(now);
            $('[data-until]').textContent = (today === day ? 'New fights in ' + untilNext(now) : 'New fights are ready') +
                '. ' + many(streak, 'day') + ' in a row';
            if (today !== day) {
                const again = document.createElement('button');
                again.className = 'btn btn-gold';
                again.textContent = 'Play today’s 7 fights';
                again.onclick = newDay;
                $('[data-until]').after(again);
                return;
            }
            timer = setTimeout(clock, 60000 - now % 60000);
        }
        clock();
        const pay = $('[data-earned]');
        afterRound(pay);
        const paid = receipt || (account?.game?.day === day && account.game);
        const amount = ({ coins, xp }) => coins + ' BattlePoints and ' + xp + ' XP';
        if (paid) pay.textContent = paid.picks && paid.picks.join() !== save.picks.join() ? 'Your earlier round counts today.' : amount(paid);
        else if (!DAILY[code].finished(save)) pay.textContent = 'Send at least four animals to earn BattlePoints.';
        else if (save.saved) pay.textContent = 'Already saved to an account.';
        else if (user) pay.textContent = 'Not saved yet. Reopen to retry.';
        else {
            pay.textContent = 'Join to keep ' + amount(dailyPay(points, streak, 'points'));
            const panel = document.querySelector('#gd-join').content.firstElementChild.cloneNode(true);
            $('[data-offer]').append(panel);
            offerJoin(panel, encodeURIComponent(location.pathname));
            panel.addEventListener('click', e => {
                if (!e.target.closest('[data-join-email],[data-join-with],[data-join-login],.join-other')) return;
                // A hash-only navigation after signup would skip the guest import.
                if (location.hash && e.target.closest('[data-join-email],.join-other')) history.replaceState(history.state, '', location.pathname);
                count('join');
                try { sessionStorage.setItem('abs-day-joined', code); } catch { /* then the page opens as usual */ }
            });
        }
        if (fresh && (paid?.coins || (!user && !save.saved && DAILY[code].finished(save)))) burst($('.gd-total'), pay);
    }

    if (save.picks.length === 7) end(joined);
    else ask();
    return () => { closed = true; clearTimeout(timer); resize?.disconnect(); stop?.(); box.replaceChildren(); };
}
