// Loaded at the first pick. The API settles account calls, the actual fight settles guest calls.
import { callWords, recordCall } from '../lib/call-streak.mjs';
import { makeKeep } from './keep-picks.js';
import { callFight, keptPicks } from './votes.js';
import { showReward, toast, waitingSaved } from './site.js';
import { burst } from './load-effects.js';
import { measure } from './analytics.js';
import { sfx } from './sfx.js';

export function makeCalls({ box, onOffer, note, sign }) {
    let offer;
    const keep = () => offer ||= makeKeep({ box, onOffer });
    // What it brought, over the button it was made with. The picked animal's card always comes along (lib/collection.js).
    function paid({ reward, card, added }, spot) {
        if (reward) showReward(reward, spot);
        if (card) setTimeout(() => { sfx.win(); toast(`You got the ${card.name} card! See it in your collection.`); }, 1400);
        if (added && keep().line()) keep().pill(spot);
    }
    return {
        paid,
        arrived: sum => keep().arrived(sum),
        guest(a, b, votedFor, winner) {
            const correct = votedFor === winner;
            const run = recordCall(a, b, correct);
            const added = !run?.duplicate && keep().add(a, b, votedFor, run);
            return { call: { votedFor, winner, correct }, run, added };
        },
        async send(a, b, votedFor) {
            // The picks from before the account go first, so the run ends up right. They never hold up a call for long.
            if (keptPicks().length) await Promise.race([waitingSaved, new Promise(done => setTimeout(done, 4000))]);
            return callFight(a, b, votedFor);
        },
        finish(body, fan, side, spot) {
            const { call, reward, run = reward?.call } = body;
            const words = callWords(call, run, fan, side);
            const lead = document.createElement('b');
            lead.textContent = call.correct ? 'You called it!' : call.winner;
            note.replaceChildren(lead, words.slice(lead.textContent.length));
            paid(body, spot);
            if (!window.ABS_USER) {
                const line = keep().line();
                if (line) note.insertAdjacentHTML('beforeend', `<span>${line}</span>`);
                keep().offer();
            }
            if (!run?.streak || !call.correct) return;
            if ([3, 5, 10].includes(run.streak)) measure('call_streak_' + run.streak);
            sfx.knock();
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            sign.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)', offset: .35 },
                { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
            // A paid call already flies coins to the wallet.
            if (run.newBest && run.streak >= 3 && !reward?.coins) burst(spot, sign);
        }
    };
}
