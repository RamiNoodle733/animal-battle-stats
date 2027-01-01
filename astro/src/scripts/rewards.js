import { paintBadge } from '../lib/prize.mjs';
// Rewards (pages/rewards.astro): today's Extreme Diff and streak, quests and the daily gift on one side, the shop
// on the other. Everything shown comes from /api/auth?action=hub, and claiming, buying and wearing go through the
// same API. The server decides what is paid (lib/rewards.js).
import { FINISH, STREAK } from '../../../lib/extreme-pay.mjs';
import { ROUNDS, dayNumber, onThisDevice, savedGame, untilNext, waits } from '../lib/extreme-diff-day.mjs';
import { measure } from './analytics.js';
import { goal, grounds, nextGround, photo } from './ground.js';
import { WIN_KEEP } from '../lib/win-keep.mjs';
import credits from '../../../data/ground-credits.json';
import { guestFrames, guestLevel, step } from '../lib/guest-level.mjs';
import { drawStage, drawXp, frameClass } from './player-stage.js';
import { artVars, authApi, escapeHtml as esc, loadAnimalIndex, showReward, toast, visitor } from './site.js';
import { sfx } from './sfx.js';

const root = document.querySelector('[data-rw]');
const $ = (selector) => root.querySelector(selector);
const $$ = (selector) => [...root.querySelectorAll(selector)];
const count = (value) => Number(value || 0).toLocaleString('en-US');
const plural = (value, word) => `${count(value)} ${word}${value === 1 ? '' : 's'}`;
const LOOKS = new Map(Object.entries(JSON.parse(document.getElementById('rw-looks').textContent)).map(([id, look]) => [id, { id, ...look }]));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Where each kind of quest is done.
const QUEST_AT = { matchup_call: '/compare?random', vote: '/vote#rank', talk: '/community#talk', tournament: '/tournament' };

let hub = null; // the player's economy, null for a guest
let me = null; // who is signed in
let animal = null; // the animal on the card
let picked = null; // the look being tried on: { kind, id }, id '' for no frame
const today = () => hub?.extreme.day ?? dayNumber(Date.now());

/* ---------------------------------------------------------------- the two halves */

function view(name, { sound = false } = {}) {
    root.dataset.view = name;
    if (picked) paintTry();
    if (name === 'levels') paintRoad();
    else $('[data-road]').replaceChildren();
    for (const button of $$('[data-view-to]')) button.setAttribute('aria-pressed', String(button.dataset.viewTo === name));
    if (sound) {
        sfx.select();
        history.replaceState(history.state, '', name === 'today' ? location.pathname : '#' + name);
        scrollTo(0, 0);
    }
}
for (const button of $$('[data-view-to]')) button.addEventListener('click', () => view(button.dataset.viewTo, { sound: true }));

// /rewards#shop opens the shop and /rewards#frame_gold tries that look on. Anything else is Today.
function follow() {
    const id = location.hash.slice(1);
    view(id === 'levels' ? 'levels' : id === 'shop' || LOOKS.has(id) ? 'shop' : 'today');
    if (LOOKS.has(id)) tryOn(LOOKS.get(id).kind, id);
}

/* ---------------------------------------------------------------- today */

const owns = (id) => hub?.items.find((item) => item.id === id)?.owned;
// The looks that days in a row unlock, nearest first.
const ROAD = [...LOOKS.values()].filter(({ earn }) => earn?.what === 'dayRun').sort((a, b) => a.earn.value - b.earn.value || a.kind.localeCompare(b.kind));

// The button under it: how far today's game is. done: it is on the account, or finished on this device.
function paintGo(fought, done) {
    const go = $('[data-x-go]');
    go.textContent = done ? 'See your score' : fought ? `Keep going: fight ${fought + 1} of ${ROUNDS}` : `Play today’s ${ROUNDS} fights`;
    go.classList.toggle('btn-gold', !done);
    go.classList.toggle('btn-steel', done);
}

function paintExtreme({ day, streak, saving, game, counted = Boolean(game) }) {
    const run = $('[data-x-run]');
    run.hidden = !streak;
    run.firstElementChild.textContent = streak;
    run.lastElementChild.textContent = streak === 1 ? 'day in a row' : 'days in a row';
    // A health bar that fills a piece a day, up to the next look. Which one that is depends on what they own.
    const next = hub && ROAD.find(({ id, earn }) => !owns(id) && earn.value > streak);
    $('[data-x-road]').hidden = !next;
    if (next) {
        const { value } = next.earn;
        const left = value - streak;
        $('[data-x-bar]').innerHTML = Array.from({ length: value }, (_, i) => `<i class="${i < streak ? 'is-on' : i === streak && !counted ? 'is-next' : ''}"></i>`).join('');
        $('[data-x-bar]').setAttribute('aria-label', `${streak} of ${value} days`);
        $('[data-x-goal]').className = `rw-goal${next.kind === 'frame' ? frameClass(next.id) : ''}`;
        $('[data-x-next]').innerHTML = `${left === 1 && !counted ? 'Play today and you unlock' : `${plural(left, streak ? 'more day' : 'day')} in a row ${left === 1 ? 'unlocks' : 'unlock'}`} the <b>${esc(next.name)}</b> ${next.kind}.`;
    }
    // A game that somebody else's account on this device already has is not this player's.
    const kept = savedGame(day);
    const fought = kept?.saved ? 0 : kept?.picks.length || 0;
    paintGo(fought, Boolean(game) || fought >= ROUNDS);
    if (game) {
        $('[data-x-say]').innerHTML = `You got <b>${game.score}</b> today and it paid <b>${count(game.coins)} BattlePoints</b>. New fights in ${untilNext(Date.now())}.`;
        return;
    }
    const extra = Math.min(STREAK.days, Math.max(0, streak - Number(counted))) * STREAK.coins;
    $('[data-x-say]').textContent = waits(day) ? 'You finished today. Your score is on its way to your account.'
        : fought >= ROUNDS ? 'You finished today, but a day only pays with 4 animals or more sent in.'
        : saving ? `You missed a day. Play now and your shield saves your ${streak}-day streak.`
        : `Finish for ${FINISH.coins} BattlePoints, plus your score${extra ? ` and ${extra} for the streak` : ''}.`;
}

function questRow({ kind, slot, text, coins, xp, progress, goal, done, claimed }) {
    const act = claimed ? '<img src="/images/ui/icons/check.svg" width="30" height="30" alt="Claimed" />'
        : done ? `<button class="btn btn-gold" type="button" data-claim="quest" data-slot="${slot}">Claim</button>`
            : `<a class="btn" href="${QUEST_AT[kind]}">Go</a>`;
    return `<li class="rw-row${claimed ? ' is-claimed' : done ? ' is-done' : ''}">
        <div><b>${esc(text)}</b><span class="pf-mini" role="img" aria-label="${progress} of ${goal}"><i style="--full:${(progress / goal).toFixed(3)}"></i></span><small><span class="rw-pay">${coins} BP and ${xp} XP</span>${progress} of ${goal}</small></div>
        ${act}
    </li>`;
}

function paintToday() {
    const { quests, chest, login, pass } = hub;
    paintExtreme(hub.extreme);
    $('[data-q-list]').innerHTML = quests.map(questRow).join('');
    $('[data-q-left]').textContent = `new ones in ${untilNext(Date.now())}`;
    $('[data-chest]').classList.toggle('is-claimed', chest.opened);
    $('[data-chest]').classList.toggle('is-done', chest.ready);
    $('[data-chest-say]').textContent = chest.opened ? 'Opened. A new one tomorrow.' : chest.ready ? 'All three claimed.' : 'Claim all three quests to open it.';
    $('[data-claim="chest"]').disabled = !chest.ready;
    $('[data-claim="chest"]').hidden = chest.opened;

    const claimed = login.claimable ? login.step - 1 : login.step;
    $$('.rw-week i').forEach((node, index) => { node.className = index < claimed ? 'is-on' : index === claimed && login.claimable ? 'is-next' : ''; });
    $('[data-gift]').classList.toggle('is-claimed', !login.claimable);
    $('[data-g-say]').textContent = login.claimable ? `Gift ${login.step} of 7` : `Gift ${login.step} of 7. Tomorrow pays ${login.rewards[login.step % 7].coins} BP`;
    const gift = $('[data-claim="daily"]');
    gift.disabled = !login.claimable;
    gift.hidden = !login.claimable;
    gift.textContent = `Claim ${login.reward.coins} BP`;

    const left = pass.tiers.filter((tier) => tier.reached && !tier.claimed);
    $('[data-season]').hidden = !left.length;
    if (left.length) {
        const things = left.map(({ item }) => LOOKS.get(item)).filter(Boolean).map(({ name, kind }) => `the ${name} ${kind}`);
        $('[data-s-say]').textContent = `You never picked up ${[`${count(left.reduce((sum, { coins }) => sum + coins, 0))} BP`, ...things].join(', ').replace(/, ([^,]*)$/, ' and $1')}.`;
    }
    $('[data-ready]').hidden = !hub.ready;
    $('[data-ready]').textContent = hub.ready;
}

/* ---------------------------------------------------------------- the shop */

const worn = (kind) => (kind === 'frame' ? hub?.frame || '' : hub?.title || '');

// Retired titles aren't in the public shop HTML. Restore the owner's Wear button
// from their inventory, and remove it again on sign-out or a change of account.
function syncRetiredTitle() {
    const kept = hub?.items.find(item => item.retired && item.owned);
    const previous = $('.rw-titles [data-retired]');
    if (previous) {
        const id = previous.dataset.look;
        if (id === kept?.id) return;
        LOOKS.delete(id);
        previous.closest('li').remove();
        if (picked?.id === id) picked = null;
    }
    if (!kept) return;
    LOOKS.set(kept.id, kept);
    $('.rw-titles').insertAdjacentHTML('beforeend', `<li><button class="pf-plate" type="button" data-retired data-kind="title" data-look="${esc(kept.id)}"><b>${esc(kept.name)}</b><small data-look-say></small></button></li>`);
    if (location.hash === '#' + kept.id) follow();
}

// Season 1 can't be earned any more, and Day One only in the game's first week.
const gone = ({ id, earn }) => (earn?.what === 'pass' || (earn?.what === 'extremeFirstWeek' && today() > 6)) && !owns(id);
const have = ({ earn }) => Math.min(earn.value, hub?.have[earn.what] || 0);
const UNIT = { dayRun: 'days', extremeTop: '', extremeFirstWeek: null, calls: 'calls', votes: 'votes', replyDays: 'days', watched: 'episodes', follows: 'accounts' };

// The few words under a look: what it costs, or how far along you are.
function short(look) {
    if (worn(look.kind) === look.id && hub) return 'Wearing it';
    if (owns(look.id)) return 'Yours';
    if (look.price) return `${count(look.price)} BP`;
    return look.kind === 'title' ? look.desc : hub && have(look) ? `${count(have(look))} of ${count(look.earn.value)}` : 'Earn it';
}

function paintLooks() {
    for (const button of $$('[data-look]')) {
        const { look: id, kind } = button.dataset;
        const look = LOOKS.get(id);
        const state = hub && worn(kind) === id ? 'worn' : !id ? (hub ? 'owned' : 'price') : owns(id) ? 'owned' : look.price ? (hub && hub.wallet >= look.price ? 'open' : 'price') : 'locked';
        button.dataset.is = state;
        button.setAttribute('aria-pressed', String(picked?.kind === kind && picked.id === id));
        button.querySelector('[data-look-say]').textContent = look ? short(look) : state === 'worn' ? 'Wearing it' : 'Plain';
        if (look) button.closest('li').hidden = gone(look);
    }
}

function paintTry() {
    const { kind, id } = picked;
    const look = LOOKS.get(id);
    const frame = kind === 'frame' ? id : worn('frame');
    const title = LOOKS.get(kind === 'title' ? id : worn('title'))?.name;
    drawStage($('[data-try]'), {
        set: me?.set,
        name: me ? me.displayName || me.username : 'You', title, frame, animal, place: root.dataset.view === 'shop' || (root.dataset.view === 'today' && matchMedia('(min-width: 1000px)').matches) ? hub?.place : null, level: me?.level || 1, prestige: me?.prestige,
        nobody: me ? '<a class="btn" href="/profile?tab=animal">Pick your animal</a>' : ''
    });
    $('[data-t-name]').textContent = look ? look.name : 'No frame';
    const bar = $('[data-t-bar]');
    const act = $('[data-t-act]');
    const full = (value) => { bar.hidden = false; bar.firstElementChild.style.setProperty('--full', Math.min(1, value).toFixed(3)); };
    bar.hidden = true;
    let say = look?.desc || (look ? 'A title under your name.' : 'Just you and your animal.');
    let button = '';
    if (!hub) {
        const back = encodeURIComponent(`/rewards${id ? `#${id}` : ''}`);
        say = look?.price ? `${count(look.price)} BP. ${look.desc || ''}` : say;
        button = root.dataset.state === 'guest' ? `<a class="btn btn-gold" href="/signup?returnTo=${back}">Sign up free</a>` : '';
    } else if (worn(kind) === id) {
        button = id ? '<a class="btn" href="/profile">See your profile</a>' : '';
        if (id) say = 'You’re wearing it.';
    } else if (!id || owns(id)) {
        button = `<button class="btn btn-gold" type="button" data-wear>${id ? 'Wear it' : 'Take it off'}</button>`;
    } else if (look.price && hub.wallet >= look.price) {
        button = `<button class="btn btn-gold" type="button" data-buy>Get it for ${count(look.price)} BP</button>`;
    } else if (look.price) {
        full(hub.wallet / look.price);
        say = `${count(look.price - hub.wallet)} BP to go. You have ${count(hub.wallet)} of ${count(look.price)}.`;
        button = hub.extreme.game ? '<button class="btn" type="button" data-view-go>See today’s quests</button>' : '<a class="btn btn-gold" href="/extreme-diff">Play for BattlePoints</a>';
    } else {
        const unit = UNIT[look.earn.what];
        if (unit !== null && look.earn.value > 1) {
            full(have(look) / look.earn.value);
            say = `${look.desc} ${look.earn.what === 'extremeTop' ? `Your best is ${count(have(look))}` : `You’re at ${count(have(look))}`}.`;
        }
        if (/^(dayRun|extreme)/.test(look.earn.what) && !hub.extreme.game) button = '<a class="btn btn-gold" href="/extreme-diff">Play today’s fights</a>';
        if (/^call/.test(look.earn.what)) button = '<a class="btn btn-gold" href="/compare?random">Call a fight</a>';
        if (/^(show:|watched|follows)/.test(look.earn.what)) button = '<a class="btn btn-gold" href="/shows">Open Shows</a>';
        if (look.earn.what === 'votes') button = '<a class="btn btn-gold" href="/vote#rank">Vote</a>';
        if (look.earn.what === 'replyDays') button = '<a class="btn btn-gold" href="/community#talk">Open the talk</a>';
    }
    $('[data-t-say]').textContent = say;
    act.innerHTML = button;
}

function tryOn(kind, id, { sound = false } = {}) {
    picked = { kind, id };
    paintLooks();
    paintTry();
    if (!sound) return;
    if (kind === 'frame' && id) {
        if (!still) {
            $('[data-p-frame]').animate([{ transform: 'scale(1.04)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
            sfx.knock();
        }
    } else sfx.select();
    // On a short screen the card scrolls away with the page: bring it back to show what changed.
    const card = $('[data-try]').getBoundingClientRect();
    if (card.top < 0) $('[data-try]').scrollIntoView({ block: 'start', behavior: still || kind === 'frame' ? 'auto' : 'smooth' });
}

$('.rw-shop').addEventListener('click', async (event) => {
    const look = event.target.closest('[data-look]');
    if (look) return tryOn(look.dataset.kind, look.dataset.look, { sound: true });
    if (event.target.closest('[data-view-go]')) return view('today', { sound: true });
    const buy = event.target.closest('[data-buy]');
    const wear = event.target.closest('[data-wear]');
    if (!buy && !wear) return;
    const { kind, id } = picked;
    const done = await act(buy || wear, buy ? 'buy' : 'equip', buy ? { item: id } : { kind, item: id || null });
    if (!done) return;
    if (buy) {
        measure('shop_buy', { look: id });
        sfx.win();
        toast(`${LOOKS.get(id).name} is yours, and you’re wearing it.`);
    } else sfx.select();
    if (!still) $('[data-p-frame]').animate([{ transform: 'scale(1.05)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
});

/* ---------------------------------------------------------------- the player */

function paintRoad() {
    if (root.dataset.view !== 'levels' || root.dataset.state === 'loading') return;
    const progress = hub?.progression || guestLevel();
    const { level } = progress;
    const next = progress.prestige ? null : nextGround(level);
    let xp = progress.xp;
    if (!hub) for (let n = 1; n < level; n++) xp -= step(n);
    $('[data-road-goal]').textContent = `Level ${level}. ${goal({ level, xp, prestige: progress.prestige })}`;
    $('[data-road]').innerHTML = grounds.map(item => {
        const { slug, name } = item;
        const state = item === next ? 'Next' : progress.prestige || item.level <= level ? 'Open' : 'Locked';
        return `<li class="road-${state.toLowerCase()}">
            <div style="background-image:linear-gradient(transparent,#000d),url('${photo(slug, item === next ? 800 : 96)}')">
                <b>${name}</b>Level ${item.level} · ${state}
            </div>
        </li>`;
    }).join('') + `<li class="road-prestige">Level 100<b>Prestige</b>
        <span>${[1, 2, 3, 4, 5].map(n => `<img src="/images/ui/prize/prestige-${n}-96.webp" alt="" loading="lazy" width="36" height="40">`).join('')}</span>
        Your badge changes color and your level starts again. You keep everything.
        ${progress.nextPrestige ? '<button class="btn btn-gold" type="button" data-prestige-btn>Prestige</button>' : ''}</li>`;
    const prestige = $('[data-prestige-btn]');
    if (prestige) prestige.onclick = async () => {
        prestige.disabled = true;
        try {
            const { openPrestige } = await import('./prestige.js');
            await openPrestige(progress, data => paint({ ...hub, progression: data, wallet: data.battlePoints }));
        } catch {
            toast('Couldn’t open prestige. Try again.');
        } finally {
            prestige.disabled = false;
        }
    };
    $('[data-credits]').innerHTML = grounds.map(({ slug, name }) => {
        const credit = credits[slug];
        const license = credit.licenseUrl ? `<a href="${esc(credit.licenseUrl)}">${esc(credit.license)}</a>` : esc(credit.license);
        return `<li>${esc(name)} · <a href="${esc(credit.sourcePage)}">${esc(credit.artist)}</a> · ${license}</li>`;
    }).join('');
}

function paintGold() {
    if (!WIN_KEEP) return;
    const row = $('[data-gold-place]');
    const button = row.querySelector('button');
    const open = Boolean(hub?.gold);
    row.querySelector('a').hidden = open;
    row.querySelector('small').textContent = open ? 'All five bears' : 'Win all five bears';
    button.hidden = !open;
    button.disabled = hub?.place === 'gold';
    button.textContent = button.disabled ? 'Wearing' : 'Wear';
    button.onclick = async () => {
        const { stand } = await import('./levels.js');
        if (!await stand(button, 'gold')) return;
        hub.place = 'gold';
        paintGold();
        paintTry();
        toast('Gold arena saved.');
    };
}

function paint(data) {
    hub = data;
    paintGold();
    syncRetiredTitle();
    root.dataset.state = 'user';
    const { level, xp, xpToNext } = data.progression;
    me = { ...me, level, prestige: data.progression.prestige };
    paintRoad();
    $('[data-w-bp]').textContent = count(data.wallet);
    paintBadge($('[data-w-level]'), level, me.prestige);
    drawXp($('[data-w-bar]'), $('[data-w-xp]'), xp, Number.isFinite(xpToNext) ? xpToNext : 0);
    paintToday();
    // Opens on the next look to play for: the cheapest one left, or what you wear once it is all yours.
    if (!picked) {
        const next = [...LOOKS.values()].filter(({ id, price }) => price && !owns(id)).sort((a, b) => a.price - b.price)[0];
        picked = next ? { kind: next.kind, id: next.id } : { kind: 'frame', id: worn('frame') };
    }
    paintLooks();
    paintTry();
}

let asked = 0;
async function refresh() {
    const turn = asked += 1;
    const result = await authApi('hub');
    if (turn !== asked) return; // asked again since, so this answer is old
    if (result.ok) return paint(result.body.data);
    if (result.status === 401) return guest();
    if (!hub) lost(); // otherwise what is on screen still stands
}
function lost() {
    $('[data-q-left]').textContent = '';
    $('[data-q-list]').innerHTML = '<li class="rw-row"><div><b>Your rewards didn’t load</b><small>The server may be busy.</small></div><button class="btn btn-gold" type="button" data-again>Try again</button></li>';
    if (!me) paintHere();
}

// Today as this device knows it: for a guest, and while nobody says who this is.
function paintHere() {
    const here = onThisDevice(today());
    paintExtreme({ day: today(), ...here, counted: here.played });
    const fought = savedGame(today())?.picks.length || 0;
    paintGo(fought, fought >= ROUNDS);
    if (fought >= ROUNDS) $('[data-x-say]').textContent = waits(today()) && !window.ABS_UNSURE ? 'Today’s score is saved on this device. Make an account and it pays.' : `You finished today. New fights in ${untilNext(Date.now())}.`;
}

function showThings() {
    const { coins } = guestLevel();
    const things = $('[data-things]');
    const options = guestFrames(LOOKS.values(), coins);
    for (const [index, { id, name, label }] of options.entries()) {
        const link = things.children[index];
        link.href = '#' + id;
        link.firstElementChild.className = 'rw-mini' + frameClass(id);
        link.querySelector('b').textContent = name;
        link.querySelector('small').textContent = label;
    }
    if (coins) {
        $('[data-waiting]').textContent = `${count(coins)} BattlePoints are waiting for you`;
        if (!('IntersectionObserver' in window)) return;
        const seen = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            if (!entry.isIntersecting) return;
            measure('today_waiting');
            seen.disconnect();
        });
        seen.observe(things);
    }
}

$('[data-things]').addEventListener('click', event => {
    const link = event.target.closest('[data-thing]');
    if (!link) return;
    measure('today_thing');
    const id = link.hash.slice(1);
    if (!LOOKS.has(id) || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState(history.state, '', link.hash);
    view('shop');
    scrollTo(0, 0);
    tryOn('frame', id, { sound: true });
});

function guest() {
    hub = null;
    syncRetiredTitle();
    root.dataset.state = 'guest';
    paintRoad();
    showThings();
    $('[data-guest]').hidden = false;
    $('[data-wallet]').hidden = true;
    for (const node of $$('[data-member]')) node.hidden = true;
    $('.rw-pays').open = matchMedia('(min-width: 1000px)').matches;
    paintHere();
    picked ||= { kind: 'frame', id: 'frame_gold' };
    paintLooks();
    paintTry();
}

// Claims, buys or wears, then shows what the player has now. True when it worked.
async function act(button, action, body) {
    button.disabled = true;
    const result = await authApi(action, { method: 'POST', body });
    if (!result.ok) {
        sfx.error();
        toast(result.body.error || 'That did not work. Try again.');
        button.disabled = false;
        return false;
    }
    showReward(result.body.data, button);
    await refresh();
    // The button that was pressed is gone, so a keyboard goes on from the next one.
    if (!button.offsetParent) (action === 'claim' ? nextClaim() : $('[data-t-act] > *'))?.focus({ preventScroll: true });
    return true;
}
const nextClaim = () => $$('.rw-today [data-claim]').find((node) => node.offsetParent && !node.disabled) || $('[data-x-go]');
$('.rw-today').addEventListener('click', async (event) => {
    const again = event.target.closest('[data-again]');
    if (again) {
        again.disabled = true;
        if (!me) return location.reload();
        await refresh();
        return (hub ? nextClaim() : $('[data-again]'))?.focus({ preventScroll: true });
    }
    const claim = event.target.closest('[data-claim]');
    if (!claim || claim.disabled) return;
    const { claim: what, slot } = claim.dataset;
    act(claim, 'claim', what === 'quest' ? { what, slot: Number(slot) } : { what });
});

follow();
window.addEventListener('hashchange', follow);
// The animal the player wears, or a tiger for a guest, on the card and in every frame.
visitor.then(async (user) => {
    me = user;
    // Who this is already says how today went, so that card doesn't wait for the rest.
    if (user?.economy?.extreme) paintExtreme(user.economy.extreme);
    const [index] = await Promise.all([loadAnimalIndex(), user ? refresh() : window.ABS_UNSURE ? lost() : guest()]);
    animal = index.find(({ n }) => n === (user ? user.profileAnimal : 'Bengal Tiger')) || null;
    const mini = animal ? `<img class="animal-art" src="${animal.m}" alt="" style="${artVars(animal)}" decoding="async" />` : '';
    for (const node of $$('[data-mini]')) { node.innerHTML = mini; node.classList.toggle('is-water', animal?.g === 'sea'); }
    if (picked) paintTry();
});
// Something earned in another tab.
document.addEventListener('visibilitychange', () => { if (!document.hidden && me) refresh(); });
// A game finished before signing in has just been saved (site.js).
document.addEventListener('abs:reward', ({ detail }) => { if (detail?.action === 'extreme_diff' && me) refresh(); });
