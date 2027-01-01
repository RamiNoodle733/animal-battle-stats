// "Remind me every day" next to the time of the next fights (lib/reminder.mjs), and whether it brings anybody back. First
// the player answers a question, then the browser asks, and from then on a short notification comes every day at this time, unless they have played (edge/remind.mjs).
// A browser that has no notifications, or was told no, puts an entry into a calendar instead.
import { FILE, firstReminder, nextTime, reminderLink, reminderTime } from '../lib/reminder.mjs';
import { insideApp } from '../lib/in-app.mjs';
import { say, tongue } from '../lib/tongue.mjs';
import { measure } from './analytics.js';

// { day: when they last put it in a calendar, used: that entry has opened the game since, at: '19:30' while notifications are
// on, told: the last finished day that was passed on, with its streak }
const KEY = 'abs:remind';
// Extreme Diff asks nobody any more, neither under a score, nor at the next opponent, nor where the free rounds end.
// This switch brings all of it back. Whoever has the reminder on still reads so, and One Ton still asks at its limit.
export const SCORE_INVITES = false;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (value) => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* storage is blocked */ } };
const notifies = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission !== 'denied';
const canCalendar = () => !navigator.standalone && !insideApp(navigator.userAgent);

// Only entering or leaving a score moves the bell. Account, reward and timer updates never do.
export function placeReminder($, game, extras) {
    const box = $('[data-remind]');
    const first = SCORE_INVITES && game && !game.sent && !game.themed && !game.past && !extras.blocked()
        && firstReminder(read(), notifies() || canCalendar());
    if (!first && !box.hasAttribute('data-remind-new')) return;
    box.toggleAttribute('data-remind-new', Boolean(first));
    $('[data-again]').classList.toggle('btn-gold', !first);
    if (first) $('.xd-actions').before(box);
    else {
        $('[data-remind-streak]').hidden = true;
        $('[data-league-card]').before(box);
    }
}

const bytes = (key) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));
async function ask(body) {
    const response = await fetch('/api/remind', body && { method: 'POST', headers: { 'X-Clock': String(new Date().getTimezoneOffset()), 'X-Zone': Intl.DateTimeFormat().resolvedOptions().timeZone, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`remind ${response.status}`);
    return response.json();
}
// This browser's own address for notifications, or null. `make`: it gets one when it has none.
async function address(make) {
    const worker = make ? await navigator.serviceWorker.register('/sw.js') : await navigator.serviceWorker.getRegistration('/');
    const there = await worker?.pushManager.getSubscription();
    if (there || !make) return there || null;
    const { key } = await ask();
    await navigator.serviceWorker.ready;
    return worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
}

// A different daily game also silences today's reminder. Never prompt for a new subscription here.
export async function countedToday(today, streak) {
    const { at, told = '' } = read();
    const [day, days] = told.split('.').map(Number);
    if (!at || !streak || (day === today && days >= streak)) return;
    const mine = await address(false);
    if (!mine || read().at !== at) return;
    await ask({ subscription: mine, at: nextTime(at, Date.now()), lang: tongue(), day: today, streak });
    write({ ...read(), told: `${today}.${streak}` });
}

// box: the button, the calendar's link and the line that says it's on. back: this device finished yesterday's fights, and here
// it is again. run(): how many days in a row. Gives back draw(over): today's are finished.
export function makeReminder({ box, today, back, run, offer }) {
    const [tap, calendar, on] = ['tap', 'calendar', 'on'].map((name) => box.querySelector(`[data-remind-${name}]`));
    const first = () => box.hasAttribute('data-remind-new');
    const source = () => first() ? { entry_point: 'new_score' } : undefined;
    // The same two controls can move to the guess or limit screen and back.
    const seen = new IntersectionObserver(entries => {
        if (document.hidden || !entries.some(({ target, intersectionRatio }) => intersectionRatio >= .5 && !target.hidden && target.offsetWidth)) return;
        seen.disconnect();
        document.removeEventListener('visibilitychange', watch);
        measure('remind_seen', source());
    }, { threshold: .5 });
    function watch() {
        seen.disconnect();
        if (document.hidden) return;
        seen.observe(tap);
        seen.observe(calendar);
    }
    let watching;
    const before = read();
    const here = new URL(location.href);
    const from = here.searchParams.get('from');
    const fromHome = from === 'home' && location.pathname === '/extreme-diff';
    if (from === 'calendar' || from === 'reminder' || fromHome) {
        here.searchParams.delete('from'); // a copied link shouldn't say so
        history.replaceState(history.state, '', here);
        if (from === 'calendar') write({ day: today, ...before, used: true });
        measure(fromHome ? 'home_open' : 'reminder_open');
    }
    if (back) measure(fromHome ? 'puzzle_return_home' : before.at || before.day < today ? 'puzzle_return_reminder' : 'puzzle_return');

    let failed = false; // the question went nowhere, so the calendar is offered
    const passed = new Set();
    // A calendar can't be reached from inside TikTok and the like, nor from the site on an iPhone's home screen.
    const calendars = canCalendar();
    const mark = () => `${today}.${run()}`;
    async function tell(mine, at, played = true) {
        const told = played ? mark() : '';
        await ask({ subscription: mine, at: nextTime(at, Date.now()), lang: tongue(), day: played ? today : null, streak: run() });
        write({ ...read(), at, told });
    }
    function forget() {
        const kept = read();
        delete kept.at;
        delete kept.told;
        write(kept);
    }

    let question;
    let calendarOnly = false;
    tap.addEventListener('click', async () => {
        if (read().at || question) return;
        const from = source();
        measure('remind_tap', from);
        tap.hidden = true;
        if (offer) question = true; // Keep a late install event out while the form loads.
        const [{ askFirst }, { accountWords }] = await Promise.all([import('../lib/visit.mjs'), import('./account-words.js')]);
        const words = await accountWords(tongue()).catch(() => line => line);
        question = askFirst(tap, words, () => subscribe(from), () => {
            calendarOnly = true;
            draw(true);
        });
        if (!question.hidden) question.querySelector('input').focus();
    });
    async function subscribe(from) {
        const next = box.closest('[data-next-opponent]');
        const played = !box.closest('.xd-guess');
        tap.disabled = true;
        // Some browsers put the question behind a small icon. The calendar is offered while it waits there.
        const waiting = setTimeout(() => { failed = true; draw(true); }, 8000);
        try {
            const answer = await Notification.requestPermission();
            if (answer === 'granted') {
                await tell(await address(true), reminderTime(Date.now()), played);
                measure('reminder_on', from);
                if (next) measure('next_remind');
            } else if (answer === 'denied') measure('reminder_no', from);
            failed = false;
        } catch {
            failed = true;
        }
        clearTimeout(waiting);
        question = null;
        tap.disabled = false;
        draw(true);
        (on.querySelector('button') || (calendar.hidden ? tap : calendar)).focus({ preventScroll: true });
    }
    on.addEventListener('click', async (event) => {
        if (!event.target.closest('button')) return;
        forget();
        draw(true);
        tap.focus({ preventScroll: true });
        const mine = await address(false).catch(() => null);
        if (mine) await Promise.allSettled([ask({ off: mine.endpoint }), mine.unsubscribe()]);
        measure('reminder_off');
    });
    calendar.addEventListener('click', () => {
        calendar.href = reminderLink(navigator.userAgent, Date.now(), tongue());
        write({ ...read(), day: today });
        if (calendarOnly) return;
        measure('remind_tap', source());
        measure('reminder_add', source());
        if (box.closest('[data-next-opponent]')) measure('next_remind');
    });

    // Every finished day is passed on: none comes on a day that is played, and the time follows summer and winter.
    // A player's own streak is known a moment after the page, so the longer one counts.
    async function passOn({ at, told = '' }) {
        const [day, streak] = told.split('.').map(Number);
        if ((day === today && streak >= run()) || passed.has(mark())) return;
        passed.add(mark());
        const mine = await address(false).catch(() => null);
        if (mine) return void tell(mine, at).catch(() => { /* the next finished day tries again */ });
        forget(); // switched off in the browser's own settings
        draw(true);
    }
    function draw(over) {
        const promoted = first();
        if (watching !== promoted) {
            watching = promoted;
            document.addEventListener('visibilitychange', watch);
            watch();
        }
        if (promoted) over = true;
        const kept = read();
        const running = Boolean(kept.at) && notifies();
        const invite = over && (SCORE_INVITES || !box.closest('[data-extreme]'));
        tap.hidden = !invite || running || !notifies() || failed || calendarOnly || Boolean(question);
        // Whoever has the calendar's entry isn't asked again. After a tap that never led back here it returns in a week.
        const has = kept.used || (kept.day < today && today - kept.day < 7);
        calendar.hidden = !invite || running || !tap.hidden || (!calendarOnly && (has || !calendars || (question && !failed)));
        // The daily score can replace the invitation with its install button or the confirmation text.
        const home = offer?.(!promoted && !question && !failed && (!tap.hidden || !calendar.hidden));
        box.toggleAttribute('data-line-only', !home && !(over && running) && tap.hidden && calendar.hidden && !question);
        if (over && running && !box.closest('.xd-guess')) passOn(kept);
        if (over && running) {
            const time = new Date(nextTime(kept.at, Date.now())).toLocaleTimeString(tongue() === 'en' ? 'en-US' : tongue(), { hour: 'numeric', minute: '2-digit' });
            const words = say('We’ll remind you every day at {time}.', { time });
            if (on.dataset.says !== words) on.innerHTML = `<span>${words}</span> <button class="xd-link" type="button">${say('Turn it off')}</button>`;
            on.dataset.says = words;
        } else if (typeof home === 'string') {
            on.tabIndex = -1;
            if (on.textContent !== home) on.textContent = home;
        } else {
            on.textContent = '';
            on.dataset.says = '';
        }
        if (home) {
            const focused = document.activeElement === tap || document.activeElement === calendar;
            tap.hidden = calendar.hidden = true;
            if (focused) box.querySelector('[data-home-tap]').focus({ preventScroll: true });
            return;
        }
        const next = box.closest('[data-next-opponent]');
        for (const button of [tap, calendar]) button.classList.toggle('btn-gold', promoted || Boolean(next));
        const label = box.closest('[data-wait]') ? say('Remind me') : say(next ? 'Tell me if I was right' : 'Remind me every day');
        tap.querySelector('span').textContent = label;
        if (next) next.closest('[data-screen]').querySelector('[data-share], [data-guess-play]').classList.toggle('btn-gold', tap.hidden && calendar.hidden);
        if (calendar.hidden) return;
        calendar.querySelector('span').textContent = calendarOnly || failed || globalThis.Notification?.permission === 'denied' ? say('Put it in my calendar') : label;
        calendar.href = reminderLink(navigator.userAgent, Date.now(), tongue());
        calendar.target = calendar.getAttribute('href').startsWith(FILE) ? '' : '_blank';
    }
    return draw;
}
