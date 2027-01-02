import { afterRound } from './after-round.js';
import { tongue, say, speaks } from '../lib/tongue.mjs';
import { dayNumber } from '../lib/extreme-diff-day.mjs';
import { deviceGames, pending, prepareGames, rarePicks, remember, syncGames, syncLater } from './game-record.mjs';
import { authApi, loadAnimalIndex, scoresSettled, visitor } from './site.js';
import '../styles/game-finish.css';
import { smallRoad } from '../lib/rare-editions.mjs';
import { OPEN } from '../lib/heard.mjs';

const total = list => list.reduce((a, b) => a + b, 0);
const SEE = 'See your stats';
function sentence(game, s, v) {
    const n = s.rounds;
    const best = Math.max(s.deviceBest || 0, s.best || 0);
    if (game === 'rare') {
        const rare = s.rarest;
        if (rare && rare.name.length < 17 && v?.picks?.some(p => p[0] === rare.name && p[1] === rare.points)) {
            return 'Rarest so far: ' + rare.name + ', ' + rare.points + '.';
        }
    }
    // After the first round every total would only repeat the result right above it.
    if (n === 1) return SEE;
    if (game === 'rare') return best ? 'Your best is ' + best + (OPEN ? '.' : ' points.') : SEE;
    if (game === 'mystery') {
        if (v?.found && v.tries.length === 1 && s.first > 1) return 'First try ' + s.first + ' times.';
        return 'You found ' + s.found + ' of ' + n + ' so far.';
    }
    if (game === 'zoom') return 'You found ' + s.found + ' of ' + n * 5 + ' so far.';
    if (game === 'common') return 'Your best board: ' + s.best + ' of 10.';
    if (game === 'size') return v && total(v.scores) === best ? 'Your best: ' + best + ' of 500.' : 'Your best so far is ' + best + '.';
    if (game === 'beat' && s.yes != null) return 'You’d take on ' + s.yes + ' so far.';
    if (game === 'bracket' && s.calls) return 'You got ' + s.right + ' of ' + s.calls + ' right so far.';
    if (game === 'lion') return 'You lasted longest ' + s.won + ' of ' + n + ' times.';
    return '';
}

const active = new WeakMap();
export async function finish(anchor, answer, value, fresh = true) {
    const game = answer?.game;
    const slot = anchor.parentElement;
    slot.querySelector('[data-game-record]')?.remove();
    active.set(anchor, answer);
    if (!game) return;
    const user = window.ABS_USER || await visitor;
    const owner = user?.id;
    const hasPay = ['rare', 'mystery', 'beat', 'bracket'].includes(game);
    if (hasPay) afterRound(anchor.closest('[data-phase]')?.querySelector('[data-pay]'));
    await prepareGames(loadAnimalIndex);
    const input = { d: dayNumber(Date.now()), ...answer };
    let v = value;
    if (fresh) {
        if (game === 'rare') v = { picks: rarePicks(value), ...(input.untimed && { untimed: true }) };
        if (game === 'beat') {
            const [{ listResult }, list] = await Promise.all([import('../../../lib/game-replay.mjs'), loadAnimalIndex()]);
            v = listResult(input, new Map(list.map(a => [a.s, { weight_kg: a.w }])));
        }
        if (!remember(input, v, owner)) return;
        // Offer only a result that is already in the queue for the next sign-in.
        const panel = slot.querySelector('[data-score-offer]');
        if (panel && !user && !window.ABS_UNSURE) {
            import('./score-offer.js').then(({ offer }) => {
                if (active.get(anchor) === answer && !slot.hidden) offer(panel, game, input.d);
            }).catch(() => { /* Replay and the saved result work offline. */ });
        }
        if (user?.vip && !hasPay) afterRound(anchor);
    }
    const lang = answer.tongue || tongue();
    let stats;
    if (user) {
        // Let the daily or bracket payment write its checked result in the reward transaction first.
        await scoresSettled();
        // Each road edition already shows the best round.
        if (smallRoad(lang)) return syncLater(user, authApi, loadAnimalIndex);
        await syncGames(user, authApi, loadAnimalIndex);
        if (pending(game, owner).length) return;
        const result = await authApi('game-record');
        if (result.ok) stats = result.body.data?.[game];
    } else if (!window.ABS_UNSURE) stats = deviceGames()[game];
    if (!stats?.rounds || active.get(anchor) !== answer) return;
    const english = lang === 'en';
    const words = english ? sentence(game, stats, v) :
        game === 'rare' && speaks('Your best: {best}') ? say('Your best: {best}', { best: Math.max(stats.deviceBest || 0, stats.best) }) : '';
    if (!words) return;
    const link = document.createElement('a');
    link.dataset.gameRecord = game;
    link.href = '/profile?game=' + game + '#record';
    link.textContent = words;
    anchor.after(link);
    if (english && link.clientWidth && link.scrollWidth > link.clientWidth) link.textContent = SEE;
    if (english && link.textContent !== SEE) link.setAttribute('aria-label', link.textContent + ' ' + SEE);
}
