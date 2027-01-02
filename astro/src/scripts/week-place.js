import { badgeAttrs, medal } from '../lib/prize.mjs';
import { EXTRA, FINISH } from '../../../lib/extreme-pay.mjs';
import { THREE } from '../lib/daily-three.mjs';
import { dayNumber, keptRounds } from '../lib/extreme-diff-day.mjs';
import { guestLevel, levelOf } from '../lib/guest-level.mjs';
import { canQuick } from '../lib/one-tap.mjs';
import { count, say, tongue, TONGUES } from '../lib/tongue.mjs';
import { behind, heading, passLine, position } from '../lib/week-standing.mjs';
import { began } from '../lib/week.mjs';
import { measure } from './analytics.js';
import { doneToday } from './daily-three.js';
import { answerEarly } from './early-tap.js';
import { person } from './person.js';
import { rankedName, weekPlace } from './player-link.js';
import { label as sundayLabel } from '../lib/sunday-mail.mjs';
import { authApi, escapeHtml as esc, joinedHere, loadAnimalIndex, waitingSaved } from './site.js';
import { TITLE } from '../lib/heard.mjs';

function hint(place) {
    if (place.next) return passLine(place.missing, place.next.username);
    const row = behind(place);
    return row ? say('{name} is {n} XP behind you.', { name: row.username, n: count(place.xp - row.rankedXp) })
        : say('Nobody else has XP yet this week.');
}

function play(user, again) {
    const code = tongue();
    const diff = '/extreme-diff' + (code !== 'en' && TONGUES[code] ? '?lang=' + code : '');
    const done = doneToday(dayNumber(Date.now()), user);
    // The other two games want the animals' English names, so the Arabic page offers only its own.
    if (code === 'ar') return done.includes('rare-spawn') ? null : { label: say('Play Rare Spawn'), href: '/ar/rare-spawn' };
    if (!again && !done.includes('extreme-diff')) {
        return { label: say('Play Extreme Diff'), pay: say('+{n} XP and more', { n: FINISH.xp }), href: diff };
    }
    const left = (user ? user.economy.extreme?.extra?.left ?? EXTRA.most : EXTRA.most) - keptRounds().wait.length;
    const starts = keptRounds().starts;
    const available = user ? user.allowance?.left !== 0 : starts?.day !== dayNumber(Date.now());
    if (available && left > 0 && (user?.allowance?.used || 0) < EXTRA.most) return { label: say('One more round'), pay: '+' + EXTRA.xp + ' XP', href: diff + '#more', more: true };
    const game = THREE.find((one) => one !== 'extreme-diff' && !done.includes(one));
    if (game === 'rare-spawn') return { label: code === 'en' ? 'Play ' + TITLE : say('Play Rare Spawn'), href: (code === 'en' ? '' : '/' + code) + '/rare-spawn' };
    if (game) return { label: say('Play Mystery Fighter'), href: '/mystery-fighter' };
    return null;
}

// door: the page's own ways to an account (Google, Roblox, a log-in). A guest finds them right under the place, below one button that takes
// it, so there is one offer and not two. What it shows is up to its page. When the place goes, the door is back where it was,
// and returned() says so: the box it stands in may have been empty and hidden meanwhile.
export function makeWeek(root, signedIn, door, returned) {
    const box = root.querySelector('[data-week-place]');
    const back = () => root.dataset.resume || location.pathname + location.search;
    const again = root.matches('[data-extreme]') && root.querySelector('[data-again]');
    const table = root.matches('[data-table-place]'); // the leaderboard counts apart from the end of a round
    const home = document.createComment('');
    let request, timer, seen, sent, ending, slot;
    function open() {
        if (!door || slot || door.closest('.xd-guess')) return;
        slot = document.createElement('div');
        slot.className = 'wp-door';
        slot.innerHTML = '<p class="wp-waits"></p><button class="btn btn-gold" type="button" data-week-join data-early aria-expanded="false" disabled></button>';
        door.replaceWith(home);
        slot.append(door);
        box.querySelector('ol').after(slot);
    }
    function close() {
        if (!slot) return;
        home.replaceWith(door);
        while (slot.nextElementSibling !== box.lastElementChild) slot.nextElementSibling.remove(); // what a tap has added
        slot.remove();
        slot = null;
        returned?.();
    }
    function hide() {
        clearTimeout(timer);
        request?.abort();
        seen?.disconnect();
        box?.querySelector('[data-sunday-offer]')?.remove();
        if (box) box.hidden = true;
        close();
    }
    function wait(round) {
        ending = round;
        hide();
        if (!box || !began(Date.now())) return;
        request = new AbortController();
        sent = false;
        box.classList.toggle('wp-quick', canQuick());
        const next = window.ABS_AUTH ? play(window.ABS_USER, again) : { more: true };
        box.classList.toggle('wp-short', Boolean(again && (!next || next.more))); // no button of its own in the gold row
        box.setAttribute('aria-busy', 'true');
        box.querySelector('h3').textContent = '';
        box.querySelector('ol').innerHTML = '<li aria-hidden="true"></li>'.repeat(3);
        box.lastElementChild.textContent = say('Win the week and everybody fights the animal you pick.');
        if (canQuick()) open(); // surely a guest, so nothing moves later
        box.hidden = false;
        timer = setTimeout(hide, 6000);
    }

    async function joined() {
        measure(table ? 'table_join' : 'week_join');
        if (door) door.hidden = true; // there is an account now
        wait();
        if (root.dataset.resume) return location.assign(back());
        const user = await joinedHere().catch(() => null);
        if (!user) return location.reload();
        signedIn(user);
    }

    function join(button) {
        const live = () => button.isConnected && !button.closest('[hidden]');
        const quick = box.classList.contains('wp-quick');
        if (quick) button.removeAttribute('aria-expanded');
        const ready = quick && import('./join-form.js').then(({ takePlace }) => takePlace(button, joined)).catch(() => null);
        button.onclick = async () => {
            if (button.disabled || !live()) return;
            button.disabled = true;
            measure(table ? 'table_take' : 'week_take');
            try {
                const submit = quick ? await ready : (await import('./join-form.js')).openJoin;
                if (live() && submit) return await submit(button, joined);
            } catch { /* The signup page still works if a download failed. */ }
            if (!live()) return;
            button.disabled = false; // Back brings this page as it was
            location.assign('/signup?returnTo=' + encodeURIComponent(back()));
        };
    }

    async function offerSunday(list, signal) {
        const save = body => authApi('notification-preferences', { method: 'PUT', body });
        const reply = await save({ sundayPrompt: 'show' });
        if (!reply.ok || !reply.body.data?.show || signal.aborted) return;
        const line = document.createElement('div');
        line.className = 'small';
        line.dataset.sundayOffer = '';
        line.innerHTML = '<label><input type="checkbox" name="sundayPlace"> ' + sundayLabel +
            '</label> <button type="button" aria-label="Do not ask again">×</button><span role="status"></span>';
        list.after(line);
        const check = line.querySelector('input');
        const close = line.querySelector('button');
        async function decide(body) {
            check.disabled = close.disabled = true;
            const result = await save(body);
            if (result.ok) return line.remove();
            check.checked = check.disabled = close.disabled = false;
            line.querySelector('span').textContent = 'Could not save. Try again.';
        }
        check.addEventListener('change', () => decide({ sundayPlace: true }));
        close.addEventListener('click', () => decide({ sundayPrompt: 'dismiss' }));
    }

    function render(place, user) {
        const n = position(place.place);
        const next = play(user, again);
        const take = user || slot ? '' : `<button type="button" data-week-join data-early aria-expanded="false">${esc(say('Take {n} place', { n }))}</button>`;
        // Extreme Diff has its own big button for one more round.
        const button = next && !(again && next.more) ? `<button type="button" data-week-play data-early>${esc(next.label)}${next.pay ? `<small>${esc(next.pay)}</small>` : ''}</button>` : '';
        box.classList.toggle('wp-short', Boolean(again) && !button);
        const list = box.querySelector('ol');
        box.querySelector('h3').textContent = heading(place.place, user);
        list.innerHTML = place.rows.map((row) => {
            const drawn = person(row, 'week', '');
            const name = row.you ? `<b>${esc(say('You'))}</b>` : drawn.name;
            const level = row.you && !user ? levelOf(place.xp) : Number(row.level) || 1;
            return `<li${row.you ? ' class="is-me"' : ''}><div class="wp-line"><b>${medal(row.rank, count(row.rank))}</b>${drawn.avatar}${rankedName(row, name)}<i ${badgeAttrs(level, row.you && !user ? 0 : row.prestige, say)}>${level}</i><strong>${count(row.rankedXp)} XP</strong></div>` +
                (row.you ? `<div class="wp-hint">${esc(hint(place))}</div><div class="wp-actions">${take}${button}</div>` : '') + '</li>';
        }).join('');
        if (user?.sundayOffer && user.emailVerified && !user.emailNotifications?.sundayPlace && !user.emailNotifications?.unsubscribedAt) {
            offerSunday(list, request.signal).catch(() => {});
        }
        const slots = list.querySelectorAll('.wp-line > span:first-of-type');
        loadAnimalIndex().then((animals) => place.rows.forEach((row, index) => {
            const { profileAnimal } = row;
            const animal = profileAnimal && animals.find(({ n }) => n.toLowerCase() === profileAnimal.toLowerCase());
            if (animal) slots[index].outerHTML = person(row, 'week', animal.i).avatar;
        })).catch(() => {});
        const guest = box.querySelector('[data-week-join]');
        if (guest && slot) {
            guest.textContent = say('Take {n} place', { n });
            guest.disabled = false;
        }
        if (guest) join(guest);
        box.querySelector('[data-week-play]')?.addEventListener('click', () => {
            if (table) measure('table_play');
            else if (next.more) measure('week_more');
            location.assign(next.href);
        });
        box.setAttribute('aria-busy', 'false');
        ending?.rows(list);
        answerEarly(box);
        if ('IntersectionObserver' in window) {
            seen = new IntersectionObserver((entries, observer) => {
                const entry = entries[entries.length - 1];
                if (!entry.isIntersecting) return;
                observer.disconnect();
                measure(table ? 'table_seen' : 'week_seen');
            });
            seen.observe(list.querySelector('.is-me'));
        }
    }

    async function show(user, other) {
        if (!user) root.dataset.startLevel = guestLevel(Date.now(), other).level;
        if (!request || request.signal.aborted || box.hidden || sent) return;
        if (user) close();
        else open();
        sent = true;
        const { signal } = request;
        try {
            if (user || !canQuick()) box.classList.remove('wp-quick');
            if (user) await waitingSaved;
            if (signal.aborted) return;
            const xp = user ? 0 : guestLevel(Date.now(), other).xp;
            if (!user && other) document.dispatchEvent(new CustomEvent('abs:waiting', { detail: other }));
            if (!user && !xp) return hide();
            const place = await weekPlace(xp, signal);
            if (signal.aborted) return;
            if (!place) return hide();
            clearTimeout(timer);
            render(place, user);
            return place;
        } catch {
            if (!signal.aborted) hide();
        }
    }
    // What a guest has earned and not kept yet, as the reason above the button.
    const waits = (words) => { if (slot) slot.firstElementChild.textContent = words.replace('BattlePoints', 'BP'); };
    return { wait, show, hide, waits };
}
