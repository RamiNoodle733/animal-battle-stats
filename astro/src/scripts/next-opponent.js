import { calendarDay } from '../../../lib/game-day.mjs';
import { readGuess, keepGuess, forgetOld } from '../lib/next-guess.mjs';
import { LOOK, NEXT } from '../lib/next-pay.mjs';
import { say, until } from '../lib/tongue.mjs';
import { makePicker } from './extreme-diff-picker.js';
import { answerFor, reveal } from './next-reveal.js';
import { authApi, showReward, visitor } from './site.js';
import { measure } from './analytics.js';

function once(event, today) {
    const key = 'abs:' + event;
    try {
        if (localStorage.getItem(key) === String(today)) return;
        localStorage.setItem(key, String(today));
    } catch { /* once this visit */ }
    measure(event);
}

async function note(day) {
    try {
        const cache = await caches.open('abs-next');
        const title = say('Were you right?');
        const body = say('The hidden animal is out, and 7 new fights are waiting.');
        await cache.put('/next-words', new Response(JSON.stringify({ title, body })));
        await cache.put('/next-day', new Response(JSON.stringify({ day })));
    } catch { /* notifications are optional */ }
}

async function post(action, body) {
    for (const wait of [0, 1000, 3000, 6000, 15000, 30000]) {
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        const result = await authApi(action, { method: 'POST', body });
        if (result.ok) return result.body.data || result.body;
        if (result.status >= 400 && result.status < 500 && result.status !== 429) return result.body;
    }
    return null;
}

export function makeNext({ root, today, back, pay, remind, still, showIntro }) {
    const $ = (name) => root.querySelector(`[data-${name}]`);
    today = calendarDay(Date.now());
    const tomorrow = today + 1;
    const box = $('next-opponent');
    const photo = $('no-photo');
    const playToday = $('guess-play');
    const guessing = () => root.dataset.phase === 'guess';
    const bell = $('remind');
    const place = bell.nextElementSibling;
    const days = Array.from({ length: 8 }, (_, i) => today - i);
    let animals, user, account, sending, photoTimer;
    let attempted = false;
    let loaded = false;
    let failed = false;
    let daily = false;
    let seenToday = false;
    let askedLast = false;
    const current = () => calendarDay(Date.now()) === today;
    forgetOld(today);
    if (back) once('daily_back', today);

    const picker = makePicker(box, {
        prefix: 'no-', blocked: () => '', look: () => {}, hint: () => '',
        pick(guess) {
            if (!daily) return;
            if (!current()) return countdown();
            if (!readGuess(tomorrow)) {
                keepGuess(tomorrow, { guess });
                measure('next_locked');
                if (guessing()) measure('guess_locked');
                note(tomorrow);
            }
            draw();
            send();
        }
    });

    const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (!seenToday && loaded && daily && entry.intersectionRatio >= .5) {
            seenToday = true;
            once('next_seen', today);
            seen.disconnect();
        }
    }, { threshold: .5 }) : null;
    photo.onload = () => {
        clearTimeout(photoTimer);
        loaded = true;
        photo.classList.add('ready');
        if (guessing()) draw();
        if (daily && !seenToday) seen?.observe(box);
    };
    photo.onerror = () => { clearTimeout(photoTimer); failed = true; draw(); };

    function send() {
        const kept = readGuess(tomorrow);
        if (!kept || sending || !current() || account?.day === tomorrow || (!user && kept.receipt)) return;
        sending = post('next-guess', { day: tomorrow, animal: kept.guess }).then((result) => {
            if (result?.receipt) keepGuess(tomorrow, { receipt: result.receipt });
            if (result?.guess?.day === tomorrow) {
                account = result.guess;
                keepGuess(tomorrow, { guess: account.animal, receipt: null });
            }
            if (result?.began || result?.data?.began) failed = true;
            draw();
        }).finally(() => { sending = null; });
    }

    function countdown() {
        if (!daily) return;
        if (!current()) {
            if (guessing() && !readGuess(tomorrow)) return location.reload();
            return draw();
        }
        const time = until(Date.now()).replace(/\.$/, '');
        $('no-left').textContent = say('New fights in {time}', { time });
        $('no-wait').textContent = say('You’ll know in {time}.', { time });
    }

    function draw() {
        if (guessing() && failed) return showIntro();
        const guess = readGuess(tomorrow)?.guess;
        const out = Boolean(guess) && !current(); // the new day has begun while they were waiting here
        const visible = guessing() && !failed && (current() || out);
        const locked = visible && animals?.get(guess);
        box.hidden = !visible || !loaded;
        if (guessing()) {
            playToday.hidden = box.hidden || out;
            playToday.classList.remove('btn-gold');
            box.classList.toggle('guessed', Boolean(locked));
            if (!box.hidden) measure('guess_open');
        }
        if (locked) {
            $('no-name').textContent = say('Locked in: {animal}', { animal: locked.n });
        }
        if (locked && !out && !bell.closest('[data-limit]')) {
            if (!box.contains(bell)) $('no-remind').append(bell);
        } else if (box.contains(bell)) place.before(bell);
        const guest = locked && !box.hidden && !out && user === null && !window.ABS_UNSURE;
        $('no-guest').hidden = !guest;
        pay.moveJoin(guest ? $('no-guest') : null);
        $('no-locked').hidden = !locked;
        $('no-pick').hidden = Boolean(locked);
        $('no-out').hidden = !out;
        if (out) {
            $('no-left').textContent = '';
            $('no-wait').textContent = say('The hidden animal is out');
            Object.assign($('no-out'), { textContent: say('Look'), href: location.pathname + location.search });
        } else if (visible) {
            countdown();
            if (!photo.hasAttribute('src')) {
                photoTimer = setTimeout(photo.onerror, 10000);
                photo.src = `/api/next/${tomorrow}/${LOOK}.webp?clock=${new Date().getTimezoneOffset()}`;
            }
            if (!locked && !$('no-input').value) picker.open(say('Type your guess'), { focus: false });
        }
        if (daily) remind(current() && (!guessing() || Boolean(locked)));
    }

    $('no-out').addEventListener('click', (event) => {
        if (location.hash !== '#guess') return;
        event.preventDefault();
        location.reload();
    });

    // What the server paid for that day, false when it had nothing to pay, and undefined for guests or while it doesn't answer.
    async function claim(day) {
        if (user === undefined) await visitor;
        if (!user) return;
        const guesses = days.flatMap((day) => {
            const kept = readGuess(day);
            return kept?.receipt ? [{ day, animal: kept.guess, receipt: kept.receipt }] : [];
        });
        if (!guesses.length && !days.includes(account?.day)) return false;
        const reward = await post('next-open', { guesses });
        if (!Array.isArray(reward?.opened)) return;
        for (const entry of guesses) keepGuess(entry.day, { receipt: null });
        // The card says what it paid. Without one (they signed up after seeing the answer) the site's own coins do.
        if (reward.economy) showReward(reward, day === undefined ? null : $('no-value'), { quiet: day !== undefined });
        return reward.opened.find((item) => item.day === day) || false;
    }

    function waiting(roster) {
        return days.find((day) => {
            const kept = readGuess(day);
            return !kept?.opened && roster.has(account?.day === day ? account.animal : kept?.guess);
        });
    }

    // The guess page names the last animal for everybody. Whoever still has a guess about it gets the answer first.
    async function last() {
        if (askedLast || !animals || !guessing()) return;
        askedLast = true;
        const [answer] = await Promise.all([answerFor(today), visitor]);
        const animal = answer && animals.get(answer.animal);
        if (!animal || waiting(animals) !== undefined) return;
        $('last-photo').src = `/api/next/${today}/6.webp?clock=${new Date().getTimezoneOffset()}`;
        $('last-name').textContent = say('Last one: {animal}', { animal: animal.n });
        $('last').hidden = false;
    }

    // A receipt survives seeing the answer as a guest, until the account gets it.
    async function open() {
        if (attempted) return;
        const day = waiting(animals);
        if (day === undefined) {
            if (user === undefined) return;
            attempted = true;
            return claim();
        }
        if ((!daily && root.dataset.phase !== 'intro') || root.matches('.themed, .sent')) return;
        attempted = true;
        const play = $('play');
        const here = () => root.dataset.phase === 'intro' && current();
        play.disabled = true;
        root.dataset.coming = '';
        const answer = await answerFor(day);
        delete root.dataset.coming;
        if (!answer || !animals.has(answer.animal)) {
            play.disabled = false;
            return;
        }
        if (daily && current()) showIntro();
        if (!here()) return;
        const { guess, receipt } = readGuess(day);
        // Nothing is promised for a guess the server never heard of.
        const owed = () => Boolean(receipt) || account?.day === day;
        const right = await reveal({ root, answer, animals, guess, owed, today, still, payment: claim(day), here });
        if (right === undefined || readGuess(day).opened) return;
        keepGuess(day, { opened: true });
        $('guess-next').hidden = location.hash !== '#guess';
        measure('next_open');
        measure(right ? 'next_right' : 'next_wrong');
    }

    function sync() {
        if (!animals) return;
        if (account && (days.includes(account.day) || account.day === tomorrow) && animals.has(account.animal)) {
            keepGuess(account.day, { guess: account.animal, receipt: null });
            if (account.day === tomorrow) note(tomorrow);
        }
        if (daily) draw();
        open().then(() => { if (user !== undefined) send(); });
    }
    function arrived(player) {
        user = player;
        account = user?.economy?.nextGuess;
        if (user || window.ABS_UNSURE) $('no-sign').hidden = true;
        sync();
    }
    visitor.then(arrived);
    document.addEventListener('abs:ready', ({ detail }) => { if (user === null) arrived(detail); });
    window.addEventListener('online', send);
    window.addEventListener('storage', ({ key }) => {
        if (key === 'abs-next-' + tomorrow && daily) draw();
    });
    return {
        pending(roster) { return waiting(roster) !== undefined; },
        load(roster, search, bySlug) {
            animals = bySlug;
            picker.load(roster, search);
            if (daily) draw();
            photo.alt = say('A very close photo of an animal');
            $('no-prize').textContent = say('+{bp} BP and +{xp} XP if you’re right', { bp: NEXT.right.coins, xp: NEXT.right.xp });
            $('no-offer').textContent = say('With a free account it pays +{bp} BP if you’re right.', { bp: NEXT.right.coins });
            sync();
            last();
        },
        screen(over) {
            daily = over || guessing();
            document.body.classList.toggle('xd-ending', daily);
            if (root.dataset.phase !== 'intro') {
                document.body.classList.remove('xd-revealing');
                $('no-reveal').hidden = true;
                $('guess-next').hidden = true;
            }
            if (!daily) {
                $('no-paid').hidden = true;
                seen?.disconnect();
            } else if (loaded && !seenToday) seen?.observe(box);
            draw();
            last();
        },
        countdown
    };
}
