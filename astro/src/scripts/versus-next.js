// After a fight on the Versus screen (components/VsScreen.astro), the next thing to do is a fight of your own. Somebody new
// is asked who barely beats an animal they have just watched, the winner first: three to tap, and that fight plays at once
// as a warm-up. Whoever knows the daily game reads who is up in today's: the first opponent, or the one they stopped at.
// Loaded once a fight starts.
import engineModule from '../../../js/battle-engine.js';
import pools from '../../../data/extreme-diff-fighters.json';
import names from '../../../data/known-animals.json';
import facing from '../../../data/art-facing.json';
import { arenaOf, askAbout, bandFor, three } from '../lib/barely.mjs';
import { ROUNDS, canFight, dayNumber, deal, warmUp } from '../lib/extreme-diff.mjs';
import { finished, knowsIt, savedGame } from '../lib/extreme-diff-day.mjs';
import { toModel } from './fighter.js';
import { artVars, escapeHtml as esc } from './site.js';

const engine = engineModule || globalThis.ABSBattleEngine;
const known = new Set(names);
let models = null;

export const matchupBand = (a, b) => bandFor([a, b], pools, dayNumber(Date.now()));

// { slug, arena, picks } for the first of them that can be asked about today, or null.
function question(animals, watched, today) {
    models ||= Object.fromEntries(['land', 'water'].map((arena) => [arena, new Map([...animals.values()].filter((animal) => !animal.h && canFight(animal, arena)).map((animal) => [animal.s, toModel(animal)]))]));
    for (const slug of watched) {
        const foe = warmUp(slug, today, pools, arenaOf(engine, models, slug, pools));
        const picks = foe && three(engine, models, slug, foe.arena, known);
        if (picks) return { ...foe, picks: picks.map((pick) => animals.get(pick)) };
    }
    return null;
}

// The next one to call: two animals people know, and neither is sure to win. Null if there is none.
export function nextPair(animals, seen) {
    const list = [...animals.values()].filter((animal) => !animal.h && known.has(animal.s) && !seen.includes(animal.s));
    const any = () => list[Math.floor(Math.random() * list.length)];
    for (let tries = 0; tries < 80 && list.length > 1; tries += 1) {
        const [a, b] = [any(), any()];
        if (a === b || (a.g === 'sea' ? b.g !== 'sea' : !canFight(a, 'land') || !canFight(b, 'land'))) continue;
        const chance = engine.compare(toModel(a), toModel(b)).probability;
        if (chance > 0.25 && chance < 0.75 && engine.outcome(chance) !== 'draw') return [a, b];
    }
    return null;
}

// A friend's challenge has a row more. On a short phone that leaves no room for three.
const tight = matchMedia('(max-width: 760px) and (max-height: 600px)');

export function paintNext(link, box, animals, watched = []) {
    const today = dayNumber(Date.now());
    const asked = knowsIt(today) || (tight.matches && box.closest('.friend-round')) ? null : question(animals, watched, today);
    box.hidden = !asked;
    box.parentElement.classList.toggle('has-three', Boolean(asked));
    if (asked) {
        // the same card as components/WhoBarely.astro
        const ask = esc(askAbout(animals.get(asked.slug).n, asked.arena));
        box.innerHTML = `<div class="wb-ask"><p class="wb-q">${ask}</p><div class="wb-three" role="group" aria-label="${ask}">${asked.picks.map((animal) => `<a href="/extreme-diff#${asked.slug}/${animal.s}" data-sfx><span class="wb-art"><img class="animal-art" src="${animal.i}" srcset="${animal.i} 128w, ${animal.m} 512w" sizes="88px" style="${artVars(animal)}" alt="" /></span><b>${esc(animal.n)}</b></a>`).join('')}</div></div>`;
        return;
    }
    const here = savedGame(today);
    if (finished(here)) return; // Keep the general invitation once the day's fights are over.
    const fought = here?.picks.length || 0;
    const { slug, arena } = deal(today, pools)[fought];
    const animal = animals.get(slug);
    if (!animal) return;
    link.querySelector('b').textContent = fought ? 'Keep going' : 'Your turn';
    link.querySelector('small').textContent = fought ? `Fight ${fought + 1} of ${ROUNDS} is waiting` : askAbout(animal.n, arena);
    const img = link.querySelector('img');
    img.src = animal.i;
    img.hidden = false;
    // It looks at the words beside it.
    img.classList.toggle('turned', facing.left.includes(slug));
}
