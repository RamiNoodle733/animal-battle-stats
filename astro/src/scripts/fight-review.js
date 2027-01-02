// The game and a saved round use the same definition of a great pick.
import { createReview, reviewFocus } from '../lib/fight-review.mjs';
import { makeRow } from '../../../lib/extreme-record.mjs';
import { say } from '../lib/tongue.mjs';
import { escapeHtml as esc } from './site.js';
import { measure } from './analytics.js';
import { whenSeen } from './review-seen.js';

export function honours(fight) {
    return [fight.only && say('Only One'), fight.perfect && say('Perfect'), fight.best && say('Best Possible')].filter(Boolean);
}
export function reason(fight) {
    if (fight.only) return say('Only 1 of {n} animals could win with 15 HP or less.', { n: fight.choices });
    if (fight.perfect) return say('1 HP left. All 100 points.');
    return fight.best ? say('No other pick could score more.') : '';
}

export function forGame(engine, models) {
    const reviewer = createReview(engine, models);
    let stopWatching;
    return {
        verdict(line, pick, foe, arena, used) {
            const hit = reviewer.inspectFight(pick, foe, arena, used);
            if (!hit?.best || (hit.perfect && !hit.only)) return;
            const note = document.createElement('span');
            note.className = 'xd-feat';
            note.innerHTML = `<b>${esc(hit.only ? reason(hit) : say('Best Possible'))}</b>`;
            line.append(note);
            return true;
        },
        finish(box, game, today, animals, thumb) {
            if (import.meta.env.PUBLIC_ABS_VIP !== 'on') return;
            const row = makeRow(game.d ?? (game.practice ? today : game.day), game.practice ? game.day : null, game.picks, game.rounds, game.results, game.z);
            if (!row) return;
            if (game.animal) row.animal = game.animal;
            const fights = reviewer.inspect(row);
            if (!fights) return;
            const { featured, line, all } = reviewFocus(fights, say);
            const pick = animals.get(featured.pick);
            const hint = all ? say('See the closest one') : pick ? say('Worst pick: {animal}', { animal: pick.n })
                : say('Worst pick: nobody');
            const open = document.createElement('button');
            open.type = 'button';
            open.className = 'btn xd-open-review';
            open.setAttribute('aria-haspopup', 'dialog');
            open.innerHTML = `<span class="xd-review-pair">${pick ? thumb(pick, 44, 44, 'you') : ''}${thumb(animals.get(featured.foe), 44, 44, 'them')}</span>
                <span><strong>${esc(line)}</strong><small>${esc(hint)}</small></span>
                <span aria-hidden="true">›</span>`;
            const status = document.createElement('span');
            status.setAttribute('role', 'status');
            box.replaceChildren(open, status);
            box.hidden = false;
            stopWatching?.();
            stopWatching = whenSeen(open, 'review_seen');
            open.addEventListener('click', async () => {
                if (open.hasAttribute('aria-busy')) return;
                open.setAttribute('aria-busy', 'true');
                status.textContent = '';
                measure('review_open');
                try {
                    const { openReview } = await import('./review-panel.js');
                    if (open.isConnected && open.closest('[data-screen]')?.hidden === false)
                        openReview({ row, reviewer, animals, opener: open });
                } catch { status.textContent = say('Couldn’t load the review. Try again.'); }
                finally { open.removeAttribute('aria-busy'); }
            });
        }
    };
}
