// Score, payment, reminders and the next opponent share one on-demand entry.
// Returning players also use this to restore a score or reveal a saved guess.
export { afterRound } from './after-round.js';
export { placeReminder } from './extreme-diff-remind.js';
import { bonusFor } from './extreme-diff-pay.js';
export { makePay } from './extreme-diff-pay.js';
import { showRoundRecord } from './round-record.js';
export { makeNext } from './next-opponent.js';
import { drawThree } from './daily-three.js';
import { roundEnd } from './load-effects.js';

import { MAX_SCORE, NEVER_OURS, LABELS, ROUNDS, answers, deal, rankFor, squares, totalOf } from '../lib/extreme-diff.mjs';
import { collecting, earned } from '../lib/kept-fights.mjs';
import { HELD, TAKE } from '../lib/held.mjs';
import { dare, held, countHeld } from './held.js';
import { deviceReview, pendingKeys } from './extreme-record.js';
import { SETS, complete, rimOf, wonOf } from '../lib/win-keep.mjs';
import { firstGoal, lastChance, roundKeeps } from '../lib/kept-score.mjs';
import { keptRounds, onThisDevice, savedGame } from '../lib/extreme-diff-day.mjs';
import { EXTRA } from '../../../lib/extreme-pay.mjs';
import { escapeHtml as esc, scoreVisitor } from './site.js';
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

// Yesterday's seven, with the animal that came closest in each. Today's are never shown.
export function yesterday({ $, today, engine, answersOn, animals, pools, thumb, resultFor, labelOf }) {
    const was = ({ end, hp, grade }, animal) => (end === 'win' ? say('You: {animal}, {n} HP', { animal, n: hp }) : say('You: {animal}, {label}', { animal, label: tongue() === 'en' ? LABELS[grade].toLowerCase() : labelOf(grade) }));
    const day = today - 1;
    const models = answersOn(day);
    const rounds = deal(day, pools);
    const picks = savedGame(day)?.picks || [];
    $('[data-answers]').innerHTML = answers(engine, models, rounds).map(({ opponent, arena, slug, hp }, index) => {
        const [them, best, mine] = [animals.get(opponent), animals.get(slug), animals.get(picks[index])];
        const yours = mine && models[arena].has(mine.s) ? resultFor(mine.s, rounds[index], models) : null;
        return `<li>${thumb(best, 46, 38, 'you')}<span>${say('{animal} beats {them}', { animal: esc(best.n), them: esc(them.n) })}<small>${say('{n} HP left', { n: hp })}${yours ? `<i class="g-${yours.grade}">${was(yours, esc(mine.n))}</i>` : ''}</small></span>${thumb(them, 46, 38, 'them')}</li>`;
    }).join('');
    $('[data-answers-title]').textContent = say('Day {n} answers', { n: day + 1 });
    $('[data-sheet]').showModal();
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
    const rows = $('[data-rows]');
    rows.previousElementSibling.hidden = game.picks.some(slug => animals.get(slug)?.f);
    rows.innerHTML = game.rounds.map((round, index) => {
        const result = game.results[index];
        const mine = animals.get(game.picks[index]);
        const them = animals.get(round.slug);
        const link = mine ? `/compare?${new URLSearchParams({ a: mine.s, b: them.s, arena: round.arena })}` : `/stats/${them.s}`;
        const href = mine?.f || them.f ? '' : ` href="${link}"`;
        const how = result.end === 'win' ? say('{label}, {n} HP left', { label: labelOf(result.grade), n: result.hp }) : labelOf(result.grade);
        return `<li class="g-${result.grade}${index === best ? ' best' : ''}"><a${href}>${mine ? thumb(mine, 46, 38, 'you') : '<i class="xd-none">⏰</i>'}<span>${mine ? esc(mine.n) : say('Nobody')} vs ${esc(them.n)}<small>${how}</small></span><div class="xd-pair">${thumb(them, 46, 38, 'them')}<strong>${result.points}</strong></div></a></li>`;
    }).join('');
}

function medal(rim) {
    const label = say(rim === 'gold' ? 'Gold' : rim === 'silver' ? 'Silver' : 'Bronze');
    return tongue() === 'de' ? label : label.toLowerCase();
}

// The newest animal somebody took from this account, while somebody else still holds it.
export async function recentLoss(game) {
    if (!TAKE || !(window.ABS_USER || await scoreVisitor)) return null;
    const lost = (await held({ lost: '1' }))?.lost;
    // Won in the round that has just ended: its save may still be on the way.
    return lost && !(game.practice && game.picks.some((slug, i) => slug === lost.slug && earned(game, i))) ? lost : null;
}

// Right after a round won a name, the button dares a friend to take it, and the ordinary challenge is the link below it.
function offerTaking($, game, won) {
    if (!TAKE) return;
    game.dare = won;
    const button = $('[data-share]');
    button.lastElementChild.textContent = say(won ? 'Dare a friend to take it' : 'Challenge a friend');
    $('.xd-own').hidden = Boolean(won);
    $('[data-same]')?.remove();
    if (!won) return;
    const same = document.createElement('button');
    same.type = 'button';
    same.className = 'xd-link xd-same';
    same.dataset.same = '';
    same.textContent = say('Or send them the same 7 fights');
    // An extra round's words need neither the account nor the world's list.
    same.onclick = () => share(game, null, null, matchMedia('(pointer: coarse)'), $, true);
    button.after(same);
}

let heldRequest;
// `was`: the line a guest has been reading, until their account has the round.
async function showHeld($, game, animals, rims, today, line, signal, was) {
    const live = () => !signal.aborted && line.isConnected && line.closest('[data-phase="over"]');
    const player = window.ABS_USER || await scoreVisitor;
    if (!live() || (!player && window.ABS_UNSURE)) return;
    // The animal they came to take goes first, then the closest win.
    const came = ({ slug }) => slug === game.take?.slug;
    const wins = game.picks.flatMap((slug, i) => rims[i] ? [{ slug, hp: game.results[i].hp }] : [])
        .sort((a, b) => came(b) - came(a) || a.hp - b.hp);
    const animal = slug => animals.get(slug).n;
    const day = game.d ?? today;
    const key = game.practice ? 'E' + day + '-' + game.day : 'D' + game.day;
    const again = shown => showHeld($, game, animals, rims, today, line, signal, shown).catch(() => {});
    const onceSaved = shown => {
        const saved = event => {
            if (!event.detail.includes(key)) return;
            document.removeEventListener('abs:record', saved);
            if (live()) again(shown);
        };
        document.addEventListener('abs:record', saved);
        signal.addEventListener('abort', () => document.removeEventListener('abs:record', saved), { once: true });
    };
    let text;
    if (player && game.practice) {
        // The saved row, not the local prediction, says who took it from whom.
        // The payment and the score can finish in either order.
        if (pendingKeys().has(key)) return onceSaved(was);
        const answer = await held({ extra: game.day, day }, signal);
        const taken = answer?.taken.filter(item => wins.some(win => win.slug === item.slug));
        if (!live()) return;
        if (!taken?.length) return was?.remove();
        const { slug, from } = taken[0];
        const least = wins.find(win => taken.some(item => item.slug === win.slug));
        offerTaking($, game, { slug: least.slug, animal: animal(least.slug), hp: least.hp });
        text = taken.length > 1 ? say('{n} animals carry your name now.', { n: taken.length })
            : from ? say('You took the {animal} from {name}.', { animal: animal(slug), name: from })
                : say('The {animal} carries your name now.', { animal: animal(slug) });
    } else {
        const answer = await held({ targets: game.practice ? 'now' : game.day }, signal);
        if (!live()) return;
        if (!player && window.ABS_USER) return again(was); // an account since the question went out
        const win = answer?.targets && wins.find(({ slug, hp }) => hp <= (answer.targets[slug] ?? Infinity));
        if (!win) return was?.remove();
        text = player ? say('If nobody else gets this close today, the {animal} carries your name tomorrow.', { animal: animal(win.slug) })
            : say('The {animal} can carry your name.', { animal: animal(win.slug) });
    }
    const missing = say('A bear is still missing.');
    const short = matchMedia('(max-height: 599px)').matches && line.textContent.includes(missing);
    const message = was || (short ? document.createElement('span') : line.cloneNode(false));
    message.removeAttribute('data-kept-line');
    message.setAttribute('data-held-result', '');
    message.setAttribute('role', 'status');
    message.hidden = false;
    message.style.overflowWrap = 'anywhere';
    if (was) { /* it stands there already */ } else if (short) {
        line.lastChild.textContent = line.lastChild.textContent.replace(missing, '');
        line.append(message);
    } else line.before(message);
    message.textContent = text;
    if (!player) {
        const join = document.createElement('a');
        join.href = '/signup?returnTo=' + encodeURIComponent(location.pathname);
        join.textContent = say('Make a free account');
        // 44 px to tap, without pushing the lines of the sentence apart.
        Object.assign(join.style, { display: 'inline-block', padding: '14px 0', margin: '-14px 0', color: 'var(--gold)' });
        join.onclick = event => {
            const quick = [$('.join-quick'), $('.wp-quick [data-week-join]')].find(button => button?.getClientRects().length);
            if (!quick) return;
            event.preventDefault();
            if (!quick.disabled) quick.click();
        };
        message.append(' ', join);
        onceSaved(message);
        countHeld('held_guest');
    } else if (game.practice) countHeld('held_took');
}

export function showKeeps($, game, animals, keeps, today) {
    const eligible = collecting(game);
    const tiles = $('[data-kept]');
    const line = $('[data-kept-line]');
    if (line.isConnected && HELD) {
        heldRequest?.abort();
        $('[data-held-result]')?.remove();
    }
    $('[data-strip]').hidden = $('[data-sum]').hidden = eligible;
    tiles.hidden = !eligible;
    line.hidden = $('[data-gold]').hidden = true;
    if (!eligible) return;
    const before = keeps.before(game);
    const result = roundKeeps(game, before, today);
    const { rims, gold, after } = result;
    const fresh = result.fresh.filter(slug => !animals.get(slug)?.f);
    const miss = !animals.get(result.miss?.slug)?.f && result.miss;
    const better = !animals.get(result.better?.slug)?.f && result.better;
    tiles.innerHTML = game.results.map(({ grade, points }, i) => {
        const slug = game.picks[i];
        const animal = !NEVER_OURS.includes(slug) && animals.get(slug);
        const name = animal ? animal.n : say('Nobody');
        const label = say(rims[i] && !animal?.f ? '{animal}, {n} points, yours' : '{animal}, {n} points', { animal: name, n: points });
        const body = animal && !animal.f ? `<a href="/stats/${slug}" aria-label="${esc(label)}"><span><img src="${animal.i}" alt=""></span>${points}</a>`
            : `<div role="img" aria-label="${esc(label)}"><span>${animal ? `<img src="${animal.i}" alt="">` : ''}</span>${points}</div>`;
        return `<li class="g-${grade} ${!animal?.f && rims[i] || 'gray'}">${body}</li>`;
    }).join('');
    const name = slug => esc(animals.get(slug).n);
    const [bears] = SETS;
    const bear = fresh.some(slug => bears.animals.includes(slug));
    let message = '';
    if (gold) message = say('<b>All five bears are yours.</b> Your arena is gold now.');
    else if (fresh.length > 1) {
        message = '<b>' + say('{n} new animals are yours.', { n: fresh.length }) + '</b>';
        if (!complete(bears, after)) message += ' ' + (bear ? say('Bears {n} of 5.', { n: wonOf(bears, after) }) : say('A bear is still missing.'));
    } else if (fresh.length) {
        const [slug] = fresh;
        message = say('New: {animal}, {rim}', { animal: name(slug), rim: medal(rimOf(after[slug][0])) });
        if (bear && !complete(bears, after)) message += '. ' + say('Bears {n} of 5.', { n: wonOf(bears, after) });
    } else if (better) {
        const { slug, hp } = better;
        message = say(rimOf(before[slug][0]) === rimOf(hp) ? '{animal}, {rim} with {n} HP.' : '{animal} is {rim} now.',
            { animal: name(slug), rim: medal(rimOf(hp)), n: hp });
    } else if (miss) {
        message = say(`{animal}, {hp} HP left. {n} less and it's yours.`, { animal: name(miss.slug), hp: miss.hp, n: miss.hp - 15 });
        measure('near_miss_seen');
    }
    // The round was over before this visit: first what the old rounds brought.
    const old = !game.before && keeps.already();
    if (old) message = '<a href="/collection">' + say('<b>{n} animals are already yours.</b> See them', { n: old }) + '</a>';
    line.innerHTML = message;
    line.hidden = !message;
    game.gold = gold;
    // Keep this visit current even when private browsing prevents a write.
    keeps.include(after);
    if (line.isConnected && HELD && rims.some(Boolean)) {
        heldRequest = new AbortController();
        showHeld($, game, animals, rims, today, line, heldRequest.signal).catch(() => {});
    }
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

// Everything on the score screen that comes before the league, the rivals and the pay. page: extreme-diff.js.
export function showScore(page, score, replay) {
    const { $, root, game, today, made, animals, talk, review, thumb, labelOf } = page;
    root.dataset.arena = 'land';
    $('[data-dare-won]')?.remove();
    $('[data-take-back]')?.remove();
    offerTaking($, game, null);
    const rank = showRank($, game.results);
    $('[data-kind]').textContent = review && game.past ? say('Day {n}, practice', { n: game.day + 1 }) : game.themed && made.line ? `${made.line}. ${say('Not counted')}` : game.practice ? extraLine(score, page.account) : say('Day {n}', { n: game.day + 1 });
    showRoundRecord($('[data-round-record]'), game, today);
    if (review) {
        const box = $('[data-round-review]');
        box.hidden = true;
        box.replaceChildren();
        if (!game.sent && !game.warm && !game.past && !game.themed) {
            review().then(found => {
                if (page.game === game && root.dataset.phase === 'over') found?.finish(box, game, today, animals, thumb);
            }).catch(() => {});
        }
    }
    $('[data-pinned]').style.setProperty('--said', `"${say('Pinned')}"`);
    $('[data-pinned]').innerHTML = page.commentRow(talk.pinned(rank, game.results));
    showRecap($, game, score, animals, thumb, labelOf);
    if (page.keeps) showKeeps($, game, animals, page.keeps, today);
    drawThree();
    $('[data-status]').textContent = '';
    $('[data-copy]').hidden = true;
    $('.xd-result').classList.toggle('extra', game.practice);
    $('[data-yesterday]').hidden = today < 1;
    return roundEnd(root, score, replay || page.still);
}

// Right after the day's own seven, and not for somebody who came for another round.
function afterDaily({ root, game, keeps, plain, finishedOn, today }) {
    return keeps && root.dataset.phase === 'over' && !game.themed && !game.start && plain() && game.picks.length === ROUNDS
        && location.pathname === '/extreme-diff' && (!location.hash || location.hash === '#play')
        && !new URLSearchParams(location.search).has('beat')
        && !game.nextGoal && finishedOn(today);
}
// A round this device and this account haven't begun.
function unplayed({ extras, today }, seed) {
    const ids = extras.begun();
    if (!ids || extras.resumed(seed) || deviceReview('E' + today + '-' + seed)) return false;
    const { starts, wait } = keptRounds();
    const prefix = 'extra-' + seed + '-';
    return !wait.some(row => row?.round === seed) && ![...ids, ...(starts?.starts || [])].some(id => String(id).startsWith(prefix));
}
// The button for the next round, and what its first or a later fight can win.
export function offerNext(page, seed, back) {
    const { $, game, keeps, newDay, extras, engine, models, today, pools } = page;
    game.nextGoal = keeps && !game.practice && !newDay() && !extras.blocked() && firstGoal(engine, models.land, today, pools, keeps.current());
    game.chance = afterDaily(page) && !weeklyFight(today, pools.land)
        ? lastChance(engine, models, today, pools, keeps.current(), seed, one => unplayed(page, one), game.chance) : null;
    drawAgain($, game, page.offerToday(), extras, back, page.pay);
    if (keeps) $('[data-gold]').hidden = !game.gold || newDay() || $('[data-again]').hidden;
}
// The round for the last missing animal in place of the one that was up, while all of that still holds.
export function laterWin(page, day, animal) {
    const chance = page.game?.chance;
    return chance?.round != null && day === chance.seed && afterDaily(page) && unplayed(page, day) && unplayed(page, chance.round)
        && chance.accepts(animal, page.keeps.current()) ? chance.round : day;
}

export function drawAgain($, game, todays, extras, back, pay) {
    const label = extras.draw(todays, back);
    $('[data-share]').hidden = (game.themed || game.past) && !extras.blocked();
    if (tongue() === 'ja') import('./post-on-x.js').then(({ offerPost }) => offerPost($('[data-share]'), game)).catch(() => { /* the other button sends it too */ });
    $('.xd-result').classList.toggle('today-open', Boolean(todays));
    const reward = !todays && extras.position() < EXTRA.most && pay.more() > 0 ? '+' + EXTRA.coins + ' BP +' + EXTRA.xp + ' XP' : '';
    const goal = game.nextGoal;
    const clue = goal && say(goal.set.id === 'bears' ? 'A bear can win the first one' : 'A big cat can win the first one');
    const detail = [clue || reward, goal && extras.unlimited() ? '' : label].filter(Boolean).join(' · ');
    $('[data-again]').classList.toggle('goal', Boolean(goal));
    if (goal) measure('chase_seen');
    const look = !todays && game.again?.animal.n;
    $('[data-again]').classList.toggle('look', Boolean(look));
    $('[data-again]').innerHTML = '<span>' + (look ? say('Look for the {animal} again', { animal: esc(look) }) : say(todays ? 'Play today’s 7' : 'Play 7 more fights')) + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</span>';
}

// The seed and first animal travel together. A friend's round never spends a start.
function shareText(game, account, world) {
    if (game.practice) {
        if (game.themed || game.past) return { words: say('Challenge a friend') + ' · Extreme Diff', url: location.origin + '/extreme-diff' };
        const score = totalOf(game.results);
        const url = new URL('/score/' + score, location.origin);
        // A daily number is not an extra seed. Forward only the original deal.
        const sent = game.sent && game.sentDeal;
        if (!sent || sent.set) url.searchParams.set('s', game.day + (game.animal ? '-' + game.animal : ''));
        if (sent) {
            url.searchParams.set('d', sent.day + 1);
            if (sent.set) url.searchParams.set('set', sent.set);
            url.searchParams.set('same', sent.set ? 'set' : sent.receipt);
        }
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
export async function share(game, account, world, touch, $, same) {
    if (game.dare && !same) {
        const { how, words } = await dare(game.dare);
        if (how === 'copy') $('[data-status]').textContent = say('Copied. Paste it to a friend.');
        else if (!how) copyByHand($, words, say('Copy it below.'));
        return;
    }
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
        copyByHand($, `${words}\n${url}`, say('Copy your score below.'));
    }
}
function copyByHand($, words, said) {
    const field = $('[data-copy]');
    field.value = words;
    field.hidden = false;
    field.select();
    $('[data-status]').textContent = said;
}
