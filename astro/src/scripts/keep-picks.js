import { PRIZE } from '../lib/prize.mjs';
import { keepReason, readCalls } from '../lib/call-streak.mjs';
// What a guest's picks on Versus and in a tournament are worth (components/KeepOffer.astro). They wait on this device (votes.js) and go to the account the
// player makes (savePicks in site.js), where each one pays like any other, right or wrong. Once a visit, when a few have added up, the
// offer to make that account stands in the place of the next question. Loaded with the first pick.
import { measure } from './analytics.js';
import { asked, offerJoin, signIns } from './join.js';
import { loginHere, rewardPill, wayIn } from './site.js';
import { keptPicks, rememberVote, samePair } from './votes.js';

const ENOUGH = 2; // picks that are worth an offer
const COIN = `<img src="${PRIZE.coin.small}" alt="" width="16" height="16">`;
const cards = (count) => (count === 1 ? 'a card' : `${count} cards`);

// `box`: the offer (KeepOffer.astro), which knows what a pick pays. `onOffer(open)`: it comes up or goes away.
export function makeKeep({ box, onOffer }) {
    const $ = (selector) => box.querySelector(selector);
    const pay = JSON.parse(box.dataset.pay); // { coins, xp, cap }
    let news = false; // the last pick was worth something

    function worth() {
        const picks = keptPicks();
        const paid = Math.min(picks.length, pay.cap);
        return { picks: picks.length, coins: paid * pay.coins, xp: paid * pay.xp, cards: new Set(picks.map(({ pick }) => pick)).size };
    }
    function show(part, sum) {
        for (const node of box.querySelectorAll('[data-keep-part]')) node.hidden = node.dataset.keepPart !== part;
        $('[data-keep-coins]').textContent = sum.coins.toLocaleString('en-US');
        $('[data-keep-xp]').textContent = sum.xp.toLocaleString('en-US');
        $('[data-keep-cards]').textContent = sum.cards;
        $('[data-keep-card]').textContent = sum.cards === 1 ? 'card' : 'cards';
        $('[data-keep-some]').hidden = !sum.cards;
        onOffer(true);
    }
    function close() {
        if (!$('[data-keep-part="join"]').hidden) measure('offer_close');
        onOffer(false);
    }
    $('[data-keep-close]').addEventListener('click', close);
    $('[data-keep-next]')?.addEventListener('click', close);
    signIns();

    return {
        // BattlePoints that wait on this device.
        coins: () => (window.ABS_UNSURE ? 0 : worth().coins),
        // What a pick brought, over the place it was made at.
        pill: (from) => rewardPill(from, `<b class="c"><img src="${PRIZE.coin.small}" alt="" width="18" height="18">+${pay.coins}</b><b class="x">+${pay.xp} XP</b>`),
        // A guest's pick, the moment it is made. The same two animals again don't pay twice.
        add(a, b, pick, run) {
            const before = keptPicks();
            news = !before.some((vote) => samePair(vote, a, b)) && before.length < pay.cap;
            rememberVote({ kind: 'fight', a, b, pick, ...(run && { number: run.number, correct: run.correct }) });
            measure('guest_pick');
            return news && keptPicks().length > 0;
        },
        // The line under a finished fight. Without an answer from the server, or with storage blocked, nothing is promised.
        line() {
            const sum = worth();
            if (window.ABS_UNSURE || !sum.picks) return '';
            return `${COIN}${sum.coins} BP, ${sum.xp} XP and ${cards(sum.cards)} are waiting. <a href="${loginHere(location.pathname + location.search)}">${wayIn()}</a>`;
        },
        // Once a visit: is it time to ask?
        offer() {
            const sum = worth();
            if (window.ABS_UNSURE || sum.picks < ENOUGH || asked()) return false;
            $('[data-keep-why]').textContent = keepReason(wayIn() === 'Sign up', readCalls(), keptPicks());
            offerJoin(box, encodeURIComponent(location.pathname + location.search));
            show('join', sum);
            return true;
        },
        // The picks from before the account have just been paid.
        arrived: (sum) => show('in', sum)
    };
}
