import { allowance, answer, TRIAL_DAYS } from '../../../lib/allowance.mjs';
import { dayNumber, dayStart, keptRounds, keepStarts } from '../lib/extreme-diff-day.mjs';
import { authApi, scoreVisitor } from './site.js';
import { count, say } from '../lib/tongue.mjs';
import { guestLevel } from '../lib/guest-level.mjs';
import { measure } from './analytics.js';

export function extraRounds(root, today, redraw, remind, wentWell, joined) {
    const $ = (selector) => root.querySelector(selector);
    const bell = $('[data-remind]');
    const home = bell.nextElementSibling;
    const card = $('[data-limit]');
    const again = $('[data-again]');
    let player, remaining, last, waiting, wall, position = 0;
    let notice, muted, received, doors;
    function update(value) {
        remaining = value;
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && value.ends) received = performance.now();
    }
    function points(event) {
        if (!wall) return;
        const line = $('[data-limit-points]');
        const { coins, xp } = guestLevel(Date.now(), event?.detail || undefined);
        line.hidden = !coins && !xp;
        line.textContent = line.hidden ? '' : say('Your {bp} BattlePoints and {xp} XP come with you.', { bp: count(coins), xp: count(xp) });
    }
    document.addEventListener('abs:waiting', points);
    const guest = () => {
        const save = keptRounds().starts;
        return allowance(null, save?.day === dayNumber(Date.now()) ? save.starts.length : 0);
    };
    const current = () => player ? remaining : guest();
    function arrived(user) {
        player = user;
        update(user?.allowance || { left: null });
        position = remaining.used || 0;
        if (import.meta.env.PUBLIC_ABS_VIP !== 'on') remaining = { left: null };
        redraw();
    }
    const ready = scoreVisitor.then(arrived);
    document.addEventListener('abs:ready', ({ detail }) => {
        if (player === null) arrived(detail);
    });

    function draw(daily, back, force = false) {
        const { left, days } = current();
        const stopped = !daily && left === 0 && player !== undefined;
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && notice) {
            // Score and reward updates can draw the same controls several times.
            if (!daily && !force && !muted && !player.vip && notice.value === remaining && notice.back === back && notice.position === position) return '';
            notice.close?.();
            notice = null;
        }
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && doors) {
            if (stopped && player && doors.back === back && doors.force === force) return '';
            doors.closed = true;
            doors.close?.();
            doors = null;
        }
        again.hidden = stopped;
        card.hidden = !stopped;
        if (wall && (!stopped || player || wall.back !== back)) {
            wall.closed = true;
            if (wall.panel) wall.panel.before($('.limit-space'));
            wall.panel?.remove();
            wall = null;
        }
        if (stopped) {
            waiting = back;
            root.dataset.resume = back;
            if (force) $('[data-screen="limit"]').append(card);
            else if (card.parentElement !== again.parentElement) again.parentElement.insertBefore(card, again.nextSibling);
            const link = $('[data-continue]');
            // Praise only a round that earned it.
            const praise = !force && wentWell() ? 'You were cooking.' : 'Don’t stop now.';
            const message = $('[data-limit-text]');
            const future = encodeURIComponent(back);
            if (player) {
                if (import.meta.env.PUBLIC_ABS_VIP === 'on') {
                    const here = doors = { back, force };
                    link.href = '/vip?back=' + future;
                    link.textContent = say('Play now');
                    link.hidden = true;
                    import('./round-wall.js').then(({ showDoors }) =>
                        showDoors(here, card, bell, today, praise, remaining.ends, remind)
                    ).catch(() => {
                        if (doors === here) link.hidden = false;
                    });
                }
            } else {
                $('[data-limit-title]').textContent = say(praise);
                message.textContent = say('That was your free extra round today.');
                link.textContent = say('Make a free account, keep going');
                link.href = '/signup?returnTo=' + future;
                $('[data-limit-login]').href = '/login?returnTo=' + future;
                if (import.meta.env.PUBLIC_ABS_VIP === 'on') $('[data-trial]').textContent = say('No limit for your first {n} days.', { n: TRIAL_DAYS });
                // A refresh must keep a half-typed form. A late download must never replace a newer wall.
                if (!wall) {
                    const here = { back };
                    wall = here;
                    import('./join-form.js').then(({ openLimit }) => {
                        if (!here.closed) return openLimit(card, here, say('Keep going'), say('Creating account…'), joined);
                    }).catch(() => { /* The signup link still works. */ });
                }
                points();
                const time = new Date(dayStart(today + 1)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
                $('[data-reset]').textContent = say('New round for everybody at {time}', { time });
            }
            $('[data-limit-guest]').hidden = Boolean(player);
            if (!card.contains(bell)) card.append(bell);
            remind(true);
            const event = import.meta.env.PUBLIC_ABS_VIP === 'on' && player ? 'account_limit' : 'guest_limit';
            if (last !== event) measure(event);
            last = event;
        } else {
            waiting = null;
            delete root.dataset.resume;
            if (home && card.contains(bell)) home.before(bell);
        }
        if (daily || stopped || player === undefined) return '';
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && !force && player && !player.vip && remaining.ends && !muted) {
            const here = notice = { value: remaining, back, position };
            const dismiss = () => {
                if (here !== notice) return;
                muted = true;
                redraw();
            };
            import('./trial-end.js').then(({ showTrial }) => {
                if (here !== notice) return;
                here.close = showTrial(again, player.id, remaining, received, back, dismiss, () => refresh(dismiss));
            }).catch(dismiss);
            return '';
        }
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && days) return days === 1 ? say('No limit today') : say(days === 2 ? 'No limit for {n} more day' : 'No limit for {n} more days', { n: days - 1 });
        return left === null ? '' : say('{n} left today', { n: left });
    }

    // Without a limit nobody waits for the server before a first fight. It only has to hear of the round before it pays,
    // and it may have been away when an older one that still waits here began.
    const known = new Set();
    const untold = new Map();
    let telling = null;
    async function tell() {
        for (const [round, first] of untold) {
            const { ok, status } = await authApi('allowance', { method: 'POST', body: { round, day: today, first } });
            if (!ok && status !== 400) return;
            untold.delete(round);
            known.add(round);
        }
    }
    function told(rounds = []) {
        for (const { start, picks } of rounds) if (start && !known.has(start)) untold.set(start, picks.find(Boolean));
        return (telling ||= tell().finally(() => { telling = null; }));
    }

    async function start(id, first) {
        await ready;
        if (dayNumber(Date.now()) !== today) return { stale: true };
        if (player && remaining.left === null) {
            untold.set(id, first);
            told();
            position += 1;
            player.allowance = { ...player.allowance, used: position };
            return { accepted: true, position };
        }
        if (player) {
            const result = await authApi('allowance', { method: 'POST', body: { round: id, day: today, first } });
            if (!result.ok) return null;
            if (result.body.data.stale) return result.body.data;
            update(result.body.data);
            if (remaining.accepted) position = remaining.position;
            player.allowance = remaining;
            return remaining;
        }
        const result = answer(null, keptRounds().starts, id, Date.now(), false, false, first);
        if (result.accepted) { position = result.position; keepStarts(result.save); }
        return result;
    }
    async function refresh(onFailure) {
        await ready;
        if (doors && dayNumber(Date.now()) !== today) return;
        if (player) {
            const result = await authApi('allowance');
            if (result.ok) {
                if (doors && dayNumber(Date.now()) !== today) return;
                if (doors?.force && result.body.data.left !== 0) {
                    history.replaceState(null, '', doors.back);
                    return location.reload();
                }
                arrived(Object.assign(player, { allowance: result.body.data }));
                return;
            }
        }
        if (typeof onFailure === 'function') onFailure();
        else redraw();
    }
    return { draw, start, told, refresh, ready, atDoors: () => Boolean(doors), position: () => position, blocked: () => player !== undefined && current().left === 0, back: () => waiting };
}
