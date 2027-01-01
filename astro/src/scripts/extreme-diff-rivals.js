import { latestDay } from '../../../lib/game-day.mjs';
import { DARE } from '../../../lib/allowance.mjs';
// Who you're up against in Extreme Diff (components/ExtremeDiff.astro): the friend whose link was opened, and the
// rivals on the player's account, on the start screen and the score screen.
import { person } from './person.js';
import { rankedName } from './player-link.js';
import { measure } from './analytics.js';
import { deal, guestDay, guestExtra, guestScore, MAX_SCORE, secretOn } from '../lib/extreme-diff.mjs';
import { say } from '../lib/tongue.mjs';
import { addedHtml, askRivals, formHtml, listen, ranked, rowHtml, setRival, waiting } from './rivals.js';
import { authApi, escapeHtml as esc, visitor } from './site.js';

// Rows on the score screen. The rest are on the player's profile.
const ROWS = 6;
// The rivals last seen here, so a returning player's start screen is right from the first moment.
const KNOWN = 'abs-rivals';
// Who a guest was playing against when they went to make an account.
const JOINED = 'abs-rival-joined';

// animalNamed(name): an animal's row in the roster.
export async function makeRivals({ root, today, animalNamed, land }) {
    const $ = (selector) => root.querySelector(selector);
    const params = new URLSearchParams(location.search);
    const whole = (name, max) => (/^\d{1,5}$/.test(params.get(name) || '') && Number(params.get(name)) <= max ? Number(params.get(name)) : null);
    // Old guest links still carry both numbers in the query.
    const sender = /^\/beat\/([A-Za-z0-9_]{3,20})$/.exec(location.pathname)?.[1];
    const score = location.pathname.startsWith('/score/') ? guestScore(location.pathname.slice(7)) : null;
    const seed = score !== null && guestExtra(params.get('s'), land);
    const day = score === null ? whole(sender ? 'd' : 'day', 99999) : guestDay(params.get('d'), latestDay(Date.now()));
    const enabled = import.meta.env.PUBLIC_ABS_VIP === 'on' && DARE && score !== null;
    const code = enabled && !params.has('same') && params.get('f');
    const referred = code && /^[a-zA-Z0-9]{10}$/.test(code);
    const dated = day && day - 1 <= today;
    const same = enabled && !params.has('f') && params.get('same');
    let receipt, match;
    if (seed) {
        if (referred || (same === 'set' && dated && params.has('set') && !seed.animal))
            match = { round: seed.seed, animal: seed.animal, ...(dated && params.has('set') && { day: day - 1, set: params.get('set') }) };
    } else if (enabled && dated && !params.has('s') && !params.has('set')
        && ['d', 'f', 'same'].every(k => params.getAll(k).length <= 1)) {
        if (day - 1 === today && referred) match = { day: today };
        else if (day - 1 < today && (referred || (same && /^[\w-]{43}$/.test(same)))) {
            const body = { replay: true, day: day - 1, ...(referred ? { code } : { receipt: same }) };
            const reply = await authApi('dare', { method: 'POST', body }).catch(() => null);
            receipt = reply?.ok && reply.body?.data?.receipt;
            if (typeof receipt === 'string' && /^[\w-]{43}$/.test(receipt)) match = { day: day - 1 };
        }
    }
    // A dare with today's own seven is today's round here too: played once, for real. As practice it would show its answers first.
    const extra = seed || (match && match.day < today && { seed: match.day });
    let told = false;
    const sentDay = extra ? today : (day || today + 1) - 1;
    const sentScore = sender ? null : score ?? whole('beat', MAX_SCORE);
    const invited = sender || sentScore !== null;
    if (invited) measure('friend_open');

    let friend = null; // the player behind the link, as the server knows them: a name in an address proves nothing
    let dare = sentScore === null ? null : { score: sentScore, day: sentDay }; // the score to beat
    let account; // the signed-in player, null for a guest, undefined until it is known
    let list = null; // the account's rivals, as the server sends them
    let mine = null; // today's finished game: { score, grades }
    let compared = null; // the score from the same seven fights as the link
    let playing = 0; // how many fights of today's are done

    /* ---------------------------------------------------------------- the friend whose link this is */

    const face = () => { const animal = friend && animalNamed(friend.profileAnimal); return person(friend, 'friend', animal?.i || ''); };
    // Before playing: whose score it is, and the score. The place for it is kept while the server is asked.
    let asking = Boolean(sender);
    function drawDare() {
        const node = $('[data-friend]');
        // A shared total says nothing about the seven picks or their HP.
        const rule = $('[data-score-rule]');
        rule.hidden = score === null || !dare;
        if (!rule.hidden) rule.textContent = say('7 fights. Wins earn 100 − HP left (1 HP = 100). Otherwise 0.');
        node.hidden = !friend && !dare && !asking;
        if (node.hidden) return;
        if (asking) {
            node.innerHTML = `<span><b>${say('Your friend')}</b>${say('Getting their score…')}</span>`;
            return;
        }
        const what = extra ? say('Beat this score, same 7 fights')
            : !dare ? say('Hasn’t played today. Go first.') : dare.day === today ? say('Beat this score today') : say('Beat this score from day {n}', { n: dare.day + 1 });
        node.innerHTML = `${face()}<span><b>${rankedName(friend || {}, esc(friend?.displayName || say('Your friend')))}</b>${what}</span>${dare ? `<strong>${dare.score}</strong>` : ''}`;
    }
    // After playing: how it went.
    function drawOutcome() {
        const node = $('[data-friend-result]');
        node.hidden = compared == null || (!friend && !dare);
        if (node.hidden) return;
        const name = friend?.displayName;
        const gap = dare && compared - dare.score;
        const score = dare?.score;
        const day = dare && dare.day + 1;
        const words = !dare ? say('{name} hasn’t played today. Send your score over.', { name })
            : dare.day === today ? (!gap ? (name ? say('You tied with {name}', { name }) : say('You tied with your friend'))
                : gap > 0 ? (name ? say('You beat {name} by {n}', { name, n: gap }) : say('You beat your friend by {n}', { n: gap }))
                : name ? say('{name} is ahead by {n}', { name, n: -gap }) : say('Your friend is ahead by {n}', { n: -gap }))
            : !gap ? (name ? say('You tied with {name}’s score from day {n}', { name, n: day }) : say('You tied with your friend’s score from day {n}', { n: day }))
            : gap > 0 ? (name ? say('You beat {name}’s {score} from day {n}', { name, score, n: day }) : say('You beat your friend’s {score} from day {n}', { score, n: day }))
            : name ? say('You got {n} less than {name}’s {score} from day {day}', { n: -gap, name, score, day }) : say('You got {n} less than your friend’s {score} from day {day}', { n: -gap, score, day });
        node.innerHTML = `${face()}<span>${rankedName(friend || {}, esc(words))}</span>`;
    }

    async function meet() {
        const result = await authApi(`user&username=${sender}`);
        const found = result.ok && result.body.data.user;
        asking = false;
        if (found && !found.hidden && found.username !== window.ABS_USER?.username) {
            friend = found;
            const played = (day) => found.extreme.days.find(([each]) => each === day);
            const game = played(sentDay) || played(today);
            dare = game ? { score: game[1], day: game[0] } : null;
        }
        draw();
    }
    if (sender) meet();

    // The friend's row, until they are one of the rivals.
    function friendRow() {
        if (!friend || list?.rivals.some(({ username }) => username === friend.username)) return null;
        const [, score, grades] = friend.extreme.days.find(([day]) => day === today) || [];
        return { ...friend.you, wonLastWeek: friend.wonLastWeek, place: friend.place, username: friend.username, displayName: friend.displayName, animal: friend.profileAnimal, streak: friend.extreme.streak, today: grades ? { score, grades } : null };
    }

    /* ---------------------------------------------------------------- the two screens */

    const row = (person, options) => rowHtml(person, animalNamed(person.me ? account?.profileAnimal : person.animal), options);

    // A player with rivals has seen the worked example. In its place, and as tall, stand today's scores to beat.
    function drawIntro() {
        drawDare();
        const example = $('[data-example]');
        const lobby = $('[data-lobby]');
        const rivals = list ? list.rivals : account === null ? [] : known();
        if (rivals.length && lobby.hidden) lobby.style.minHeight = `${example.offsetHeight}px`;
        example.hidden = rivals.length > 0;
        lobby.hidden = !rivals.length;
        if (!rivals.length) return;
        // As many as fit above the Play button.
        const room = Math.max(1, (innerHeight < 600 ? 1 : innerHeight < 720 ? 2 : 3) - (friend || dare ? 1 : 0));
        $('[data-lobby-rows]').innerHTML = rivals.slice(0, room).map((person) => row(person, { wait: list ? say('Not yet') : '…' })).join('')
            + row({ me: true }, playing ? { wait: say('Fight {n}', { n: playing + 1 }) } : {});
    }

    function drawOver() {
        drawOutcome();
        const box = $('[data-rivals]');
        const guest = friendRow();
        const rivals = list?.rivals || [];
        const others = guest ? [...rivals, guest] : rivals;
        // Somebody with nobody to beat yet is offered a league instead (scripts/extreme-diff-league.js).
        box.hidden = !mine || (!others.length && !waiting(list?.added || []).length);
        if (box.hidden) return;
        const everyone = ranked([{ me: true, today: mine }, ...others]);
        const shown = everyone.slice(0, ROWS);
        if (!shown.some(({ me }) => me)) shown.splice(-1, 1, everyone.find(({ me }) => me));
        const left = everyone.length - shown.length;
        $('[data-rivals-title]').textContent = rivals.length ? say('Your rivals today') : guest ? say('You and {name}', { name: guest.displayName }) : say('Got a rival?');
        $('[data-rivals-why]').hidden = others.length > 0;
        $('[data-rivals-rows]').innerHTML = (others.length ? shown.map((person) => row(person)).join('') : '')
            + waiting(list?.added || []).map((person) => addedHtml(person, animalNamed(person.animal))).join('');
        // One way to add somebody at a time: the friend who sent the link, or anyone by name.
        $('[data-rivals-more]').innerHTML = !list ? ''
            : guest ? `<button class="btn" type="button" data-rival-add="${esc(guest.username)}">${say('Add {name} as a rival', { name: esc(guest.displayName) })}</button>`
            : rivals.length ? `<button class="xd-link" type="button" data-rival-open>${say('Add a rival')}</button>${left > 0 ? `<a class="xd-link" href="/profile#rivals">${say('See {n} more', { n: left })}</a>` : ''}`
            : formHtml();
    }

    const draw = () => (root.dataset.phase === 'intro' ? drawIntro() : root.dataset.phase === 'over' && drawOver());

    drawIntro();

    /* ---------------------------------------------------------------- the account's list */

    function known() {
        try { return (JSON.parse(localStorage.getItem(KNOWN)) || []).filter(row => !/^trainer_/i.test(row.username) && !/^trainer_/i.test(row.displayName)); }
        catch { return []; }
    }
    function remember() {
        try {
            if (list?.rivals.length) localStorage.setItem(KNOWN, JSON.stringify(list.rivals.slice(0, 3).map(({ username, displayName, animal }) => ({ username, displayName, animal }))));
            else localStorage.removeItem(KNOWN);
        } catch { /* storage is blocked */ }
    }
    async function load() {
        const got = await askRivals();
        if (!got) return;
        list = got;
        remember();
        draw();
    }
    visitor.then((user) => {
        if (window.ABS_UNSURE) return; // nobody answered, so it still isn't known
        account = user;
        // Your own link shows you the game as it always is.
        if (user && friend?.username === user.username) friend = dare = null;
        if (user) return load().then(keepFriend);
        remember();
        draw();
    });

    // A guest who makes an account to take on the friend behind the link gets them as a rival.
    root.addEventListener('click', (event) => {
        if (!friend || !event.target.closest('[data-pay-part="join"] a, [data-join-email]')) return;
        try { sessionStorage.setItem(JOINED, friend.username); } catch { /* storage is blocked */ }
    });
    async function keepFriend() {
        let name = null;
        try { name = sessionStorage.getItem(JOINED); } catch { /* storage is blocked */ }
        // Remembered until it worked: a list that didn't load is asked for again on the next visit.
        if (!name || !list) return;
        const already = list.rivals.some(({ username }) => username === name);
        const { list: now } = already ? {} : await setRival(name, true, 'sign_up');
        if (!already && !now) return;
        try { sessionStorage.removeItem(JOINED); } catch { /* storage is blocked */ }
        if (now) changed(now);
    }
    // A finished day has just been saved: today's scores and who leads are new.
    document.addEventListener('abs:reward', ({ detail }) => {
        if (detail?.action !== 'extreme_diff') return;
        load();
        if (friend) meet();
    });

    const changed = (now) => { list = now; remember(); draw(); };
    listen($('[data-rivals]'), changed);
    $('[data-rivals]').addEventListener('click', (event) => {
        if (!event.target.closest('[data-rival-open]')) return;
        $('[data-rivals-more]').innerHTML = formHtml();
        $('[data-rival-form] input').focus();
    });

    return {
        extra,
        match,
        // The seven behind the link, when they aren't an ordinary extra round.
        dealSent(game, pools, sets, made) {
            if (match.set && made) {
                game.rounds = sets.dealSet(made, game.day, { secret: secretOn(match.day, pools), ordinary: game.rounds });
                game.sentDeal = { day: match.day, set: made.theme };
            } else if (match.round === undefined && receipt) {
                game.rounds = deal(match.day, pools);
                game.sentDeal = { day: match.day, receipt };
            }
        },
        // day: today's own round, which also counts when it was finished before the link was opened. Nothing for a round played from the link.
        finishDare(picks, day) {
            if (told || !referred || !match || (day !== undefined && (match.round !== undefined || match.day !== day)) || picks.filter(Boolean).length < 5) return;
            told = true;
            authApi('dare', { method: 'POST', body: { code, ...match, picks } });
            import('./dare.js').then(({ countDare }) => countDare('dare_finish', today)).catch(() => {});
        },
        // done: how many of today's fights are over.
        intro(done, sent) {
            if (extra && !sent) dare = null;
            playing = done;
            drawIntro();
        },
        // game: today's score and grades, or null after an extra round, which counts for nothing.
        over(game, replay, sent) {
            compared = extra ? sent : game?.score;
            if (invited && compared != null && !replay) measure('friend_finish');
            mine = game;
            drawOver();
        },
        // The next score above `total`, while playing: the friend's from the link, a rival's from today, or one of `more`.
        chase(total, more = []) {
            const scores = [...more, dare?.score, ...(list?.rivals || []).map((rival) => rival.today?.score)].filter(Number.isFinite);
            const above = scores.filter((score) => score >= total);
            return !scores.length ? null : above.length ? say('to beat {n}', { n: Math.min(...above) }) : say('in the lead');
        },
        dared: () => Boolean(friend || dare),
        friendName: () => friend?.displayName || null
    };
}
