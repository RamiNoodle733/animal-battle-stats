// Score, payment, reminders and the next opponent share one on-demand entry.
// Returning players also use this to restore a score or reveal a saved guess.
export { afterRound } from './after-round.js';
export { placeReminder } from './extreme-diff-remind.js';
import { bonusFor } from './extreme-diff-pay.js';
export { makePay } from './extreme-diff-pay.js';
export { showRoundRecord } from './round-record.js';
export { makeNext } from './next-opponent.js';
export { drawThree } from './daily-three.js';
export { roundEnd } from './load-effects.js';

import { MAX_SCORE, NEVER_OURS, rankFor, squares, totalOf } from '../lib/extreme-diff.mjs';
import { keptRounds, onThisDevice } from '../lib/extreme-diff-day.mjs';
import { EXTRA } from '../../../lib/extreme-pay.mjs';
import { escapeHtml as esc } from './site.js';
import { say, tongue, until } from '../lib/tongue.mjs';
import { measure } from './analytics.js';
import { insideApp } from '../lib/in-app.mjs';
import { makeReminder as makeBell, SCORE_INVITES } from './extreme-diff-remind.js';

// On a phone your seven fights follow the box with points and level, on wide screens they stand beside it.
// They move in the page itself, so reading and tab order follow the eye.
export function arrangeScore($) {
    const phone = matchMedia('(max-width: 760px)');
    const recap = $('.xd-recap');
    function layout() {
        if (phone.matches) ($('[data-round-safe]') || $('[data-pay]')).after(recap);
        else $('.xd-over').append(recap);
    }
    layout();
    phone.addListener(layout);
}

// The reminder moves to other screens. Only replace a visible invitation under the daily score.
export function makeReminder({ home, ...options }) {
    if (!SCORE_INVITES || !home || insideApp(navigator.userAgent)) return makeBell(options);
    const { box, today } = options;
    const standalone = matchMedia('(display-mode: standalone)');
    if (standalone.matches) return makeBell(options);
    let no;
    try { no = JSON.parse(localStorage.getItem('abs:home'))?.no; } catch { /* storage is optional */ }
    if (Number.isInteger(no) && today - no < 30) return makeBell(options);

    const button = box.querySelector('[data-home-tap]');
    let declined = false, busy = false, added = false, visible = false;
    const eligible = () => !declined && !standalone.matches
        && box.matches('[data-phase="over"] .xd-result:not(.extra) > [data-remind], [data-wait] > [data-remind]');
    let seen = new IntersectionObserver(entries => {
        if (document.hidden || button.hidden) return seen?.disconnect();
        if (!seen || !entries.some(entry => entry.intersectionRatio >= .5)) return;
        seen.disconnect();
        seen = null;
        measure('home_seen');
    }, { threshold: .5 });

    function offer(available) {
        const here = available && eligible();
        button.hidden = !here || added || !(home.event || busy);
        if (!button.hidden) {
            button.querySelector('span').textContent = say('Put it on my home screen');
            // The score redraws when a background tab comes back into view.
            if (!document.hidden) seen?.observe(button);
        }
        return here && added ? say('Look for Extreme Diff on your home screen.') : !button.hidden;
    }
    const draw = makeBell({ ...options, offer });
    home.refresh = () => draw(visible);
    button.addEventListener('click', async () => {
        if (button.hidden || !home.event || busy || !eligible()) return;
        const event = home.event;
        home.event = null;
        busy = true;
        measure('home_tap');
        try {
            await event.prompt();
            const { outcome } = await event.userChoice;
            if (outcome === 'accepted') {
                added = true;
                measure('home_add');
            } else if (outcome === 'dismissed') {
                declined = true;
                measure('home_no');
                try { localStorage.setItem('abs:home', JSON.stringify({ no: today })); } catch { /* this visit only */ }
            }
        } catch { /* A failed prompt is not a refusal. */ }
        busy = false;
        home.refresh();
        box.querySelector(added ? '[data-remind-on]' : '.btn:not([hidden])')?.focus({ preventScroll: true });
    });
    return over => {
        visible = over;
        draw(over);
    };
}

// Only ordinary extras use the winner's choice. A late reply never changes a deal.
export function weeklyFight(today, land) {
    const pick = window.ABS_WEEK_FIGHT;
    if (!pick || window.ABS_USER?.allowance?.startedExtra || Date.now() >= pick.ends || !land.includes(pick.animal)) return null;
    const local = keptRounds().starts;
    return !window.ABS_USER && local?.day === today && local.starts.some(id => id.startsWith('extra-')) ? null : pick;
}

// Until the winner picks, the animal of their profile stands in. Then nobody "picked" it.
export function credit(label, { name, picked }) {
    if (!name && !picked) return;
    const line = document.createElement('small');
    line.className = 'week-credit';
    line.textContent = !name ? say('Last week’s winner picked this one')
        : say(picked ? 'Picked by {name}, last week’s winner' : 'The animal of {name}, last week’s winner', { name });
    label.append(line);
}

export function showRank($, results) {
    const rank = rankFor(results);
    $('[data-title]').textContent = say(rank.title);
    $('[data-strip]').innerHTML = results.map(({ grade }) => `<li class="g-${grade}"></li>`).join('');
    return rank.key;
}

export function showRecap($, game, score, animals, thumb, labelOf) {
    $('[data-unique-pick]')?.remove();
    $('[data-sum]').textContent = game.results.map(result => result.points).join(' + ') + ' = ' + score;
    const best = game.results.reduce((top, result, index) => (result.points > (game.results[top]?.points ?? 0) ? index : top), -1);
    $('[data-rows]').innerHTML = game.rounds.map((round, index) => {
        const result = game.results[index];
        const mine = animals.get(game.picks[index]);
        const them = animals.get(round.slug);
        const link = mine ? `/compare?${new URLSearchParams({ a: mine.s, b: them.s, arena: round.arena })}` : `/stats/${them.s}`;
        const how = result.end === 'win' ? say('{label}, {n} HP left', { label: labelOf(result.grade), n: result.hp }) : labelOf(result.grade);
        return `<li class="g-${result.grade}${index === best ? ' best' : ''}"><a href="${link}">${mine ? thumb(mine, 46, 38, 'you') : '<i class="xd-none">⏰</i>'}<span>${mine ? esc(mine.n) : say('Nobody')} vs ${esc(them.n)}<small>${how}</small></span><div class="xd-pair">${thumb(them, 46, 38, 'them')}<strong>${result.points}</strong></div></a></li>`;
    }).join('');
}

export function showCrowd($, game, animals, { rare, same }) {
    let pick;
    const rows = $('[data-rows]');
    game.results.forEach(({ grade, end, hp }, i) => {
        const n = rare[i];
        const pair = rows.children[i].querySelector('.xd-pair');
        const line = document.createElement('small');
        line.setAttribute('aria-hidden', 'true');
        line.textContent = say('{n}% got it', { n });
        if (grade === 'extreme' && n <= 25) line.className = 'xd-gold';
        const read = document.createElement('i');
        read.className = 'visually-hidden';
        read.textContent = say('{n}% of players got an extreme diff here', { n });
        pair.classList.add('xd-counted');
        pair.append(line, read);
        const slug = game.picks[i], others = same[i];
        if (end !== 'win' || !slug || NEVER_OURS.includes(slug) || ![0, 1, 2].includes(others)) return;
        if (!pick || others < pick.others || (others === pick.others && hp < pick.hp)) pick = { slug, others, hp };
    });
    if (!pick) return;
    const animal = animals.get(pick.slug).n;
    const line = document.createElement('strong');
    line.dataset.uniquePick = '';
    line.textContent = pick.others === 0 ? say('Only you sent the {animal} today.', { animal })
        : pick.others === 1 ? say('Only one other person sent the {animal} today.', { animal })
        : say('Only {n} other people sent the {animal} today.', { n: pick.others, animal });
    rows.previousElementSibling.before(line); // under the pinned comment, over "Tap one to compare the two animals."
}

export function extraLine(score, account) {
    const top = Math.max(keptRounds().top, account?.extra?.top || 0);
    return !top ? say('Extra round') : score > top ? say('Your best extra round yet') : say('Extra round. Your best: {n}', { n: top });
}

export function drawCountdown(node, newDay, days, run, today) {
    if (newDay) {
        if (!node.querySelector('a')) node.innerHTML = `<a class="btn btn-gold" href="${esc(location.pathname)}">${say('New fights are ready')}</a>`;
        return;
    }
    const soon = say('New fights in {time}', { time: until(Date.now()) }).replace(/\.$/, ''); // "0 Min." has one already
    if (!SCORE_INVITES) {
        node.textContent = soon;
        return;
    }
    if (node.parentElement.hasAttribute('data-remind-new')) {
        const line = node.parentElement.querySelector('[data-remind-streak]');
        // A qualifying finish can still be waiting for the account to catch up.
        const streak = run || onThisDevice(today).streak;
        const stop = tongue() === 'ja' ? '。' : '.';
        line.hidden = !streak;
        if (streak) line.textContent = say('{n} days in a row', { n: streak }) + stop + (tongue() === 'ja' ? '' : ' ') + say('Make it {n}.', { n: streak + 1 });
        node.textContent = soon + stop;
        return;
    }
    const bonus = days > 1 ? say('{n} days in a row adds {bp} BP', { n: days, bp: bonusFor(days) }) : say('{n} days in a row', { n: days });
    node.textContent = soon + (days ? `${tongue() === 'ja' ? '。' : '. '}${bonus}` : '');
}

export function drawAgain($, game, todays, extras, back, pay) {
    const label = extras.draw(todays, back);
    $('[data-share]').hidden = (game.themed || game.past) && !extras.blocked();
    $('.xd-result').classList.toggle('today-open', Boolean(todays));
    const reward = !todays && extras.position() < EXTRA.most && pay.more() > 0 ? '+' + EXTRA.coins + ' BP +' + EXTRA.xp + ' XP' : '';
    const detail = [reward, label].filter(Boolean).join(' · ');
    $('[data-again]').innerHTML = '<span>' + say(todays ? 'Play today’s 7' : 'Play 7 more fights') + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</span>';
}

// The seed and first animal travel together. A friend's round never spends a start.
function shareText(game, account, world) {
    if (game.practice) {
        if (game.themed || game.past) return { words: say('Challenge a friend') + ' · Extreme Diff', url: location.origin + '/extreme-diff' };
        const score = totalOf(game.results);
        const url = new URL('/score/' + score, location.origin);
        url.searchParams.set('s', game.day + (game.animal ? '-' + game.animal : ''));
        return { words: `EXTREME DIFF: ${score}/${MAX_SCORE}\n${squares(game.results)}\n${say('Same 7 fights for you. Can you beat it?')}`, url: url.href };
    }
    const { username, requiresUsernameChange } = window.ABS_USER || {};
    const named = username && !requiresUsernameChange && account?.game?.day === game.day;
    const url = new URL(named ? `/beat/${username}` : `/score/${totalOf(game.results)}`, location.origin);
    url.searchParams.set('d', game.day + 1);
    return { words: `${world.line()}${say('EXTREME DIFF day {n}: {score}/{max}', { n: game.day + 1, score: totalOf(game.results), max: MAX_SCORE })}\n${squares(game.results)}\n${say(rankFor(game.results).title)}`, url: url.href };
}
export function challenge(game, today, set, world, photo) {
    if (game.sent || game.past || game.warm || game.picks.length !== 7) return;
    const match = !game.practice ? { day: game.day } : game.themed ? { round: game.day, day: today, set }
        : { round: game.day, animal: game.animal };
    // Even signed-in dares use the anonymous score page. Sets also need the day they were dealt.
    const { words, url } = shareText({ ...game, themed: false }, null, world);
    const link = new URL(url);
    if (match.set) {
        link.searchParams.set('set', set);
        link.searchParams.set('d', today + 1);
    }
    return { match, link, words, photo, score: totalOf(game.results) };
}
export async function share(game, account, world, touch, $) {
    const { words, url } = shareText(game, account, world);
    if (navigator.share && touch.matches) {
        try {
            await navigator.share({ text: words, url });
            measure('share', { method: 'native', content_type: 'extreme_diff' });
            return;
        } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        await navigator.clipboard.writeText(`${words}\n${url}`);
        $('[data-status]').textContent = say('Copied. Paste it to a friend. Your picks stay secret.');
        measure('share', { method: 'copy', content_type: 'extreme_diff' });
    } catch {
        const field = $('[data-copy]');
        field.value = `${words}\n${url}`;
        field.hidden = false;
        field.select();
        $('[data-status]').textContent = say('Copy your score below.');
    }
}
