import { latestDay } from '../../../lib/game-day.mjs';
import { afterRound } from './after-round.js';
import { burst, preparePrizes } from './load-effects.js';
import { medal } from '../lib/prize.mjs';
import facing from '../../../data/art-facing.json';
import { counts, startId } from '../../../lib/allowance.mjs';
import { onThisDevice } from '../lib/extreme-diff-day.mjs';
import { extraRounds } from './extra-rounds.js';
import { makeReminder } from './extreme-diff-remind.js';
import { newCode } from '../lib/again.mjs';
import { canFight, dayNumber, untilNext } from '../lib/extreme-diff.mjs';
import { COUNTED } from '../lib/counted.mjs';
import { EXTRA, addRecord, allowedName, called, challenge, cost, ending, isCode, payFor, pounds, rules, wasteOf } from '../lib/one-ton.mjs';
import { measure } from './analytics.js';
import { makePicker } from './extreme-diff-picker.js';
import { toModel } from './fighter.js';
import { readTon, syncTon, writeTon } from './one-ton-save.js';
import { ordinal } from '../lib/week-standing.mjs';
import { rankedName } from './player-link.js';
import { authApi, escapeHtml as esc, joinedHere, loadAnimalIndex, showReward, visitor } from './site.js';
import { sfx } from './sfx.js';

for (const step of ['start', 'finish', 'more', 'extra_start', 'extra_finish', 'friend_start', 'join']) COUNTED.add('ton_' + step);
const root = document.querySelector('[data-ton]');
const $ = selector => root.querySelector(selector);
const still = matchMedia('(prefers-reduced-motion: reduce)');
const nowDay = () => dayNumber(Date.now());
const today = nowDay();
let link = challenge(location.hash, latestDay(Date.now()));
const extraKey = location.hash.slice(5);
const extra = location.hash.startsWith('#run-') && isCode(extraKey) && readTon().runs?.['extra-' + extraKey];
let key = link?.key ?? (extra ? extraKey : today);
let daily = key === today;
let id = (daily ? 'day-' : link ? 'friend-' : 'extra-') + key;
const previous = () => readTon().runs?.[id];
const auth = visitor.catch(() => null);
let user, game, run, animals, land, picker, skip, request, timer, attempt;
const remind = makeReminder({ box: $('[data-remind]'), today, run: () => user?.economy?.extreme?.streak ?? onThisDevice(today).streak });
const extras = extraRounds(root, today, drawMore, remind, () => run.n > 2, continueHere);
const back = '/one-ton#more';
async function continueHere() {
    user = await joinedHere().catch(() => null);
    if (!user) {
        history.replaceState(null, '', back);
        return location.reload();
    }
    // A reload would lose the run on browsers that only let us keep it in memory.
    await sync();
    if (!run?.over) extras.draw(false, back, true);
    if (extras.blocked()) return;
    $('[data-screen="limit"]').hidden = true;
    more();
}
function drawMore() {
    if (!run?.over) return;
    const label = $('[data-more] small');
    const allowance = extras.draw(false, back);
    $('[data-until]').hidden = extras.atDoors();
    const reward = extras.position() < EXTRA.most && !extras.blocked() ? '+' + EXTRA.coins + ' BP +' + EXTRA.xp + ' XP' : '';
    label.textContent = [reward, allowance].filter(Boolean).join(' · ');
    label.hidden = !label.textContent;
}
function showLimit() {
    picker.close();
    $('[data-playing]').hidden = true;
    $('[data-screen="limit"]').hidden = false;
    extras.draw(false, back, true);
    if (!extras.atDoors()) timer = setInterval(() => { if (today !== nowDay()) location.reload(); }, 30000);
}
const name = slug => called(land, slug);
const photo = slug => '<img src="' + esc(animals.get(slug).i) + '" alt="">';
const sync = () => syncTon(authApi, nowDay(), data => showReward(data, null, { quiet: true, fly: false }));

function save() {
    const book = readTon();
    book.runs ||= {};
    const finished = Boolean(run.over);
    if (finished && !book.runs[id]?.finished) {
        book.stats = addRecord(book.stats, run, wasteOf(run, game, land));
        measure(daily ? 'ton_finish' : 'ton_extra_finish');
    }
    book.runs[id] = { key, attempt, n: run.n, picks: run.picks, stopped: run.over === 'stop', finished,
        pending: finished, archive: !daily && typeof key === 'number' };
    writeTon(book);
}

function face(which, slug) {
    const box = $('[data-' + which + ']');
    const img = box.querySelector('img');
    img.src = animals.get(slug).m;
    img.style.transform = facing.left.includes(slug) === (which === 'mine') ? 'scaleX(-1)' : '';
    box.hidden = false;
}

function resultLine({ slug, foe, end }) {
    if (end === 'draw') return 'Double KO. Your ' + name(slug) + ' tied the ' + name(foe) + '.';
    return end === 'win' ? 'Your ' + name(slug) + ' beat the ' + name(foe) + '.'
        : 'The ' + name(foe) + ' beat your ' + name(slug) + '.';
}

function draw(fresh = false) {
    const fight = run.fights.at(-1);
    $('[data-loading]').hidden = true;
    $('[data-playing]').hidden = Boolean(run.over);
    $('[data-end]').hidden = !run.over;
    $('[data-left]').textContent = pounds(run.left);
    picker.toTop();
    if (run.over) return finish(fight, fresh);
    $('[data-stage]').textContent = 'Fight ' + (run.n + 1);
    const lives = $('[data-lives]');
    lives.setAttribute('aria-label', run.lives + (run.lives === 1 ? ' life left' : ' lives left'));
    [...lives.children].forEach((shield, i) => shield.classList.toggle('gone', i >= run.lives));
    $('[data-mine]').hidden = true;
    face('foe', run.foe);
    $('[data-foe]').classList.toggle('arrive', Boolean(fresh && fight.end === 'win'));
    $('[data-name]').textContent = animals.get(run.foe).n;
    $('[data-verdict]').textContent = !fight ? '' : resultLine(fight) +
        (fight.end === 'win' ? '' : ' The ' + name(fight.foe) + ' is still standing.');
    $('[data-used]').innerHTML = run.fights.slice().reverse().map(({ slug, lb }) =>
        '<li aria-label="' + esc(name(slug)) + ', ' + pounds(lb) + '">' + photo(slug) + pounds(lb) + '</li>').join('');
    $('.ton-rule').hidden = Boolean(fight);
    $('.ton-used').hidden = !run.fights.length;
    $('[data-stop]').hidden = !fight;
    $('[data-pick]').hidden = false;
    picker.open('Type an animal', { focus: fresh && !picker.touch() });
}

// Persist before the first frame. A tap or a key can always finish the sequence.
async function send(slug) {
    if (!run.picks.length && attempt) {
        $('[data-pick]').hidden = true;
        const result = await extras.start(attempt, slug);
        if (result?.stale) return location.reload();
        if (!result) {
            draw();
            $('[data-verdict]').textContent = 'Could not save this answer. Try again.';
            return;
        }
        if (!result.accepted) return showLimit();
    }
    $('.ton-rule').hidden = true;
    const before = run.left;
    run = game.send(run, slug);
    if (run.picks.length === 1) measure(daily ? 'ton_start' : 'ton_extra_start');
    save();
    if (still.matches) return draw(true);
    if (run.over) preparePrizes();
    const { end } = run.fights.at(-1);
    $('[data-stop]').hidden = true;
    $('[data-pick]').hidden = true;
    $('[data-verdict]').textContent = 'Tap to skip';
    face('mine', slug);
    $('[data-foe]').classList.remove('arrive');
    const start = performance.now();
    let frame, blows = 0;
    const mine = $('[data-mine]'), foe = $('[data-foe]');
    skip = () => {
        skip = null;
        cancelAnimationFrame(frame);
        for (const side of [mine, foe]) side.style.cssText = '';
        draw(true);
    };
    function animate(now) {
        const t = Math.min(1, (now - start) / 1280);
        if (t >= 1) return skip();
        const hit = Math.max(0, 1 - Math.abs(t - .33) * 10, 1 - Math.abs(t - .61) * 10);
        if ((blows === 0 && t >= .33) || (blows === 1 && t >= .61)) { sfx.hit(); blows++; }
        const fall = Math.max(0, (t - .66) / .34);
        for (const side of [mine, foe]) {
            const down = (side === mine ? end !== 'win' : end !== 'loss') ? fall : 0;
            const x = side === mine ? Math.min(0, (t - .2) * 500) + 21 * hit : -16 * hit;
            side.style.transform = 'translate(' + x + '%, ' + down * down * 80 + '%) rotate(' + down * 25 + 'deg)';
            side.style.opacity = 1 - down;
        }
        $('[data-left]').textContent = pounds(Math.round(before + (run.left - before) * t));
        frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
}
root.addEventListener('click', event => {
    if (skip) { event.preventDefault(); event.stopPropagation(); skip(); }
}, true);
document.addEventListener('keydown', event => {
    if (skip && ['Escape', 'Enter', ' '].includes(event.key)) { event.preventDefault(); skip(); }
});
$('[data-stop]').onclick = () => {
    if (confirm('Stop here and finish this run?')) {
        picker.close();
        run.over = 'stop';
        save();
        draw(true);
    }
};

function finish(fight, fresh) {
    const end = $('[data-end]');
    afterRound($('[data-pay]'));
    $('[data-total]').textContent = run.n;
    $('[data-last]').innerHTML = photo(fight.slug) + '<span>' + esc(resultLine(fight)) + '</span>' + photo(fight.foe);
    $('[data-insight]').textContent = ending(land, run) + game.insight(run).text;
    drawMore();
    end.querySelector('h2').focus({ preventScroll: true });
    const tick = () => {
        if (extras.atDoors()) return;
        if (today !== nowDay() && extras.back()) return location.reload();
        const next = $('[data-until]');
        if (today !== nowDay() || !daily) next.innerHTML = '<a href="/one-ton">Today’s run</a> · Next run in ' + untilNext(Date.now());
        else next.textContent = 'Next run in ' + untilNext(Date.now());
    };
    tick();
    timer = setInterval(tick, 30000);
    if (daily) {
        $('[data-pay]').textContent = 'Checking your run…';
        auth.then(() => { if (daily) standings(fresh); else if (user) sync(); });
    } else {
        $('[data-table]').hidden = true;
        const savedId = id;
        const line = $('[data-pay]');
        line.textContent = 'Checking your run…';
        auth.then(async () => {
            const paid = user && await sync();
            if (id !== savedId) return;
            const row = previous();
            const pays = user ? row?.paid : attempt && run.picks.length >= 3 && extras.position() <= EXTRA.most;
            line.toggleAttribute('data-guest-pay', !user && Boolean(pays));
            line.textContent = user && !row?.saved ? 'Run not saved. Reopen to retry.'
                : pays ? (user ? '+' : 'Join to keep ') + EXTRA.coins + ' BP +' + EXTRA.xp + ' XP'
                    : 'Extra run. No payout.';
            if (fresh && pays && (!user || paid?.has(id))) burst($('[data-total]'), !user && extras.back() ? $('[data-limit-points]') : line);
        });
    }
}

async function standings(fresh = false) {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    const box = $('[data-table]');
    box.textContent = 'Finding your place…';
    const pay = $('[data-pay]');
    let paid;
    if (user) {
        pay.textContent = 'Saving your run…';
        paid = await sync();
    }
    if (signal.aborted || !daily) return;
    const row = previous();
    const account = user?.economy?.ton?.game;
    const other = account?.day === today && account.picks.join() !== run.picks.join();
    const saved = row?.saved || account?.day === today;
    const { coins, xp } = account?.day === today && account.coins != null ? account : payFor(run);
    const amount = coins ? coins + ' BattlePoints and ' + xp + ' XP' : 'Send at least three animals to earn points.';
    pay.toggleAttribute('data-guest-pay', !user && Boolean(coins));
    pay.textContent = other ? 'Your earlier run counts today.' : user && !saved ? 'Run not saved. Reopen to retry.'
        : !user && coins ? 'Join to keep ' + amount : amount;
    if (today !== nowDay()) { box.textContent = 'Today’s new run is open.'; return; }
    if (fresh === true && coins && !other && (!user || paid?.has(id))) burst($('[data-total]'), pay);
    const timeout = setTimeout(() => { if (signal === request.signal) request.abort(); }, 7000);
    try {
        const headers = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
        if (window.ABS_TOKEN) headers.Authorization = 'Bearer ' + window.ABS_TOKEN;
        const response = await fetch('/api/community?action=ton&n=' + run.n + '&left=' + run.left,
            { signal, cache: 'no-store', headers });
        const table = response.ok && (await response.json()).data;
        if (!table?.rows?.some(one => one.you) || signal.aborted) throw new Error();
        const place = ordinal(Number(table.place));
        box.innerHTML = '<strong>' + (table.players === 1 ? "Nobody has run today yet. You’re first." :
            place + ' of ' + Number(table.players) + ' today') + '</strong><ol>' +
            table.rows.map(one => '<li' + (one.you ? ' class="is-me"' : '') + '>' + medal(Number(one.rank)) + '<b>' +
                rankedName(one.you && user || one, one.you ? 'You' : esc(one.username)) + '</b>' + Number(one.n) + (one.n === 1 ? ' win · ' : ' wins · ') +
                pounds(Number(one.left)) + '</li>').join('') + '</ol>';
        if (!user) {
            box.insertAdjacentHTML('beforeend', '<div><button type="button" data-join aria-expanded="false">Take ' + place + ' place</button></div>');
            $('[data-join]').onclick = async e => {
                const button = e.currentTarget;
                button.disabled = true;
                try {
                    const { openJoin } = await import('./join-form.js');
                    await openJoin(button, async () => {
                        measure('ton_join');
                        user = await joinedHere();
                        if (!user) return location.reload();
                        await standings();
                    });
                } catch {
                    button.disabled = false; // Back brings this page as it was
                    location.assign('/signup?returnTo=%2Fone-ton');
                }
            };
        }
    } catch {
        if (signal === request.signal) {
            box.innerHTML = 'Table unavailable. <button class="btn" type="button">Try again</button>';
            box.querySelector('button').onclick = standings;
        }
    } finally { clearTimeout(timeout); }
}

$('[data-more]').onclick = () => {
    measure('ton_more');
    more();
};
function more() {
    if (today !== nowDay()) return location.assign(back);
    if (extras.blocked()) return drawMore();
    const book = readTon();
    let code = newCode();
    while (code === key || /\d/.test(code) || book.runs?.['extra-' + code] || book.runs?.['friend-' + code]) code = newCode();
    history.replaceState(null, '', '#run-' + code);
    clearInterval(timer);
    request?.abort();
    key = code;
    daily = false;
    link = null;
    id = 'extra-' + code;
    $('[data-goal]').textContent = '';
    $('[data-copy]').textContent = '';
    begin();
    if (!picker.touch()) $('[data-input]').focus({ preventScroll: true });
}

$('[data-share]').onclick = async () => {
    const text = 'One Ton: I got to ' + run.n + ' with 2,000 lb of animals. How far do you get?';
    const url = location.origin + '/one-ton#beat-' + run.n + '-' + key;
    try {
        if (navigator.share) return await navigator.share({ text, url });
        await navigator.clipboard.writeText(text + ' ' + url);
        $('[data-copy]').textContent = 'Link copied.';
    } catch (error) {
        if (error.name !== 'AbortError') $('[data-copy]').textContent = text + ' ' + url;
    }
};

function begin() {
    const row = previous();
    const kind = daily ? 'daily' : link ? 'sent' : 'extra';
    // An unopened attempt may be resumed after midnight, even after a lost reply.
    attempt = undefined;
    if (counts(kind)) attempt = row?.picks?.length || row?.attempt?.startsWith('ton-' + today + '-') ? row.attempt : startId('ton', today);
    const own = daily && user?.economy?.ton?.game;
    const kept = own?.day === today ? own : row;
    try { run = game.replay(key, kept?.picks || [], kept?.stopped); }
    catch { $('[data-loading]').textContent = 'This saved run could not be read.'; return; }
    $('[data-extra]').hidden = daily;
    if (link) { $('[data-goal]').textContent = 'Beat ' + link.goal; measure('ton_friend_start'); }
    if (!kept || (!run.picks.length && row?.attempt !== attempt)) save();
    draw();
}
auth.then(who => {
    user = who;
    // The roster can arrive before the account. Never hold up the first fight for a slow sign-in.
    const own = user?.economy?.ton?.game;
    if (run && daily && !run.over && own?.day === today) {
        skip?.();
        picker.close();
        begin();
    }
});
addEventListener('pageshow', event => {
    if (!event.persisted || (extras.atDoors() && today !== nowDay())) return;
    if (today !== nowDay() || previous()?.picks?.length > run?.picks.length) return location.reload();
    if (run?.over || extras.atDoors()) extras.refresh();
});
addEventListener('hashchange', () => location.reload());
addEventListener('storage', event => {
    if (event.key === 'abs-extreme-rounds') drawMore();
    if (event.key !== 'abs-one-ton' || !run || run.over) return;
    const row = previous();
    if (row?.finished || row?.picks?.length > run.picks.length) location.reload();
});
document.addEventListener('visibilitychange', () => {
    if (document.hidden || (extras.atDoors() && today !== nowDay())) return;
    if (today !== nowDay() && (!run?.picks.length || run.over)) return location.reload();
    if (run?.over || extras.atDoors()) extras.refresh();
});
loadAnimalIndex().then(all => {
    if (!all.length) {
        $('[data-loading]').innerHTML = 'Could not load the animals. <a href="">Try again</a>';
        return;
    }
    animals = new Map(all.map(a => [a.s, a]));
    land = new Map(all.filter(a => canFight(a, 'land')).map(a => [a.s, toModel(a)]));
    game = rules(land);
    picker = makePicker(root, {
        pick: send, look: () => {}, hint: () => '',
        weight: kg => pounds(cost(kg)),
        include: (a, query) => allowedName(a.s) || a.n.toLowerCase() === query.toLowerCase(),
        blocked: s => land.has(s) ? game.blocked(run, s) : animals.get(s).n + " can’t fight on land"
    });
    picker.load(all);
    if (location.hash === '#more') {
        auth.then(() => {
            if (extras.blocked()) {
                $('[data-loading]').hidden = true;
                showLimit();
            } else more();
        });
    } else begin();
});
