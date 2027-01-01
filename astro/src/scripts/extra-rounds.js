import { allowance, answer } from '../../../lib/allowance.mjs';
import { dayNumber, dayStart, keptRounds, keepStarts } from '../lib/extreme-diff-day.mjs';
import { authApi, scoreVisitor } from './site.js';
import { count, say } from '../lib/tongue.mjs';
import { guestLevel } from '../lib/guest-level.mjs';
import { measure } from './analytics.js';

export function extraRounds(root, today, redraw, remind, wentWell, joined, challenge) {
    const $ = (selector) => root.querySelector(selector);
    const bell = $('[data-remind]');
    const home = bell.nextElementSibling;
    const card = $('[data-limit]');
    const again = $('[data-again]');
    let player, remaining, last, waiting, wall, position = 0;
    let revision = 0;
    let notice, muted, received;
    const atDoors = () => Boolean(wall?.doors);
    function update(value) {
        revision++;
        remaining = value;
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && value.ends) received = performance.now();
    }
    function points(event) {
        if (!wall?.guest) return;
        const line = $('[data-limit-points]');
        if (event) wall.other = event.detail;
        const { coins, xp, level } = guestLevel(Date.now(), wall.other || undefined);
        if (wall.doors) $('[data-free-round] b').textContent = level;
        line.hidden = !coins && !xp;
        line.textContent = line.hidden ? '' : say('Your {bp} BattlePoints and {xp} XP come with you.', { bp: count(coins), xp: count(xp) });
    }
    document.addEventListener('abs:waiting', points);
    const guest = () => {
        const save = keptRounds().starts;
        return allowance(null, save?.day >= dayNumber(Date.now()) ? save.starts.length : 0);
    };
    const current = () => player ? remaining : guest();
    function arrived(user) {
        if (wall?.won && user?.allowance?.left > 0 && user.allowance.dare?.friends > wall.friends) {
            wall.won(user.allowance.dare);
            muted = true;
        }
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
        const asking = bell.hasAttribute('data-remind-new');
        if (import.meta.env.PUBLIC_ABS_VIP === 'on' && notice) {
            // Score and reward updates can draw the same controls several times.
            if (!asking && !daily && !force && !muted && !player.vip && notice.value === remaining && notice.back === back && notice.position === position) return '';
            notice.close?.();
            notice = null;
        }
        if (wall) {
            if (stopped && wall.guest === !player && wall.back === back && wall.force === force && wall.friends === (remaining?.dare?.friends || 0)) {
                points();
                return '';
            }
            wall.closed = true;
            wall.close?.();
            if (wall.panel) wall.panel.before($('.limit-space'));
            wall.panel?.remove();
            wall = null;
        }
        again.hidden = stopped;
        card.hidden = !stopped;
        if (stopped) {
            waiting = back;
            root.dataset.resume = back;
            if (force) $('[data-screen="limit"]').append(card);
            else if (card.parentElement !== again.parentElement) again.parentElement.insertBefore(card, again.nextSibling);
            const link = $('[data-continue]');
            // Praise only a round that earned it.
            const praise = !force && wentWell() ? 'You were cooking.' : 'Don’t stop now.';
            const future = encodeURIComponent(back);
            const here = wall = { back, force, guest: !player, doors: import.meta.env.PUBLIC_ABS_VIP === 'on',
                friends: remaining?.dare?.friends || 0, challenge: !force && player && !player.vip && challenge, refresh };
            $('[data-limit-guest]').hidden = Boolean(player);
            if (!player) {
                $('[data-limit-title]').textContent = say(praise);
                $('[data-limit-text]').textContent = say('That was your free extra round today.');
                link.textContent = say('Make a free account, keep going');
                link.href = '/signup?returnTo=' + future;
                $('[data-limit-login]').href = '/login?returnTo=' + future;
                points();
            }
            if (import.meta.env.PUBLIC_ABS_VIP === 'on') {
                if (player) {
                    link.href = '/vip?back=' + future;
                    link.textContent = say('Play now');
                    link.hidden = true;
                }
                import('./round-wall.js').then(({ showDoors }) =>
                    showDoors(here, card, bell, today, praise, remaining.ends, remind, joined, points)
                ).catch(() => {
                    if (wall === here) link.hidden = false;
                });
            } else {
                import('./join-form.js').then(({ openLimit }) => {
                    if (!here.closed) return openLimit(card, here, say('Keep going'), say('Creating account…'), joined);
                }).catch(() => { /* The signup link still works. */ });
                const time = new Date(dayStart(today + 1)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
                $('[data-reset]').textContent = say('New round at {time}', { time });
            }
            if (!card.contains(bell)) card.append(bell);
            remind(true);
            const event = import.meta.env.PUBLIC_ABS_VIP === 'on' && player ? 'account_limit' : 'guest_limit';
            if (last !== event) measure(event);
            last = event;
        } else {
            waiting = null;
            delete root.dataset.resume;
            if (home && card.contains(bell)) {
                home.before(bell);
                remind(true); // What it offers depends on where it stands.
            }
        }
        if (daily || stopped || player === undefined || (asking && (days || remaining?.ends))) return '';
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
        for (const [round, { first, animal }] of untold) {
            const { ok, status } = await authApi('allowance', { method: 'POST', body: { round, day: today, first, animal } });
            if (!ok && status !== 400) return;
            untold.delete(round);
            known.add(round);
        }
    }
    function told(rounds = []) {
        for (const { start, picks, animal } of rounds) if (start && !known.has(start)) untold.set(start, { first: picks.find(Boolean), animal });
        return (telling ||= tell().finally(() => { telling = null; }));
    }

    async function start(id, first, animal) {
        await ready;
        if (dayNumber(Date.now()) !== today) return { stale: true };
        if (player && remaining.left === null) {
            untold.set(id, { first, animal });
            told();
            position += 1;
            player.allowance = { ...player.allowance, used: position };
            return { accepted: true, position };
        }
        if (player) {
            const result = await authApi('allowance', { method: 'POST', body: { round: id, day: today, first, animal } });
            if (!result.ok) return null;
            if (result.body.data.stale) return result.body.data;
            update(result.body.data);
            if (import.meta.env.PUBLIC_ABS_VIP === 'on' && remaining.newSlot) measure('extra_slot_' + remaining.newSlot);
            if (remaining.accepted) position = remaining.position;
            player.allowance = remaining;
            return remaining;
        }
        const result = answer(null, keptRounds().starts, id, Date.now(), false, false, first, today, animal);
        if (result.accepted) { position = result.position; keepStarts(result.save); }
        return result;
    }
    async function refresh(onFailure) {
        await ready;
        if (atDoors() && dayNumber(Date.now()) !== today) return;
        if (player) {
            const before = ++revision;
            const result = await authApi('allowance');
            // A visibility refresh or a new start may already have replaced this reply.
            if (before !== revision) return;
            if (result.ok) {
                if (atDoors() && dayNumber(Date.now()) !== today) return;
                if (wall?.force && result.body.data.left !== 0) {
                    history.replaceState(null, '', wall.back);
                    return location.reload();
                }
                arrived(Object.assign(player, { allowance: result.body.data }));
                return;
            }
        }
        if (typeof onFailure === 'function') onFailure();
        else redraw();
    }
    const resumed = seed => Object.entries(remaining?.animals || {}).find(([id]) => id.startsWith('extra-' + seed + '-'));
    function fresh(seed) {
        const left = current().left;
        if (player === undefined || !(left === null || left > 0) || resumed(seed)) return false;
        const { starts, wait } = keptRounds();
        const prefix = 'extra-' + seed + '-';
        return !wait.some(row => row?.round === seed) && ![...known, ...untold.keys(), ...(starts?.starts || [])].some(id => String(id).startsWith(prefix));
    }
    return { draw, start, told, refresh, resumed, fresh, ready, atDoors, position: () => position, unlimited: () => current().left === null, blocked: () => player !== undefined && current().left === 0, back: () => waiting };
}
