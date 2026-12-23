// After a fight on the Versus screen (components/VsScreen.astro), the next thing to do is today's Extreme Diff.
// This says who is up in it: the first opponent, or the one you stopped at. Loaded once a fight starts.
import pools from '../../../data/extreme-diff-fighters.json';
import facing from '../../../data/art-facing.json';
import { ROUNDS, dayNumber, deal } from '../lib/extreme-diff.mjs';
import { finished, savedGame } from '../lib/extreme-diff-day.mjs';

export function paintNext(link, animals) {
    const today = dayNumber(Date.now());
    const here = savedGame(today);
    const fought = finished(here) ? 0 : here?.picks.length || 0;
    const { slug, arena } = deal(today, pools)[fought];
    const animal = animals.get(slug);
    if (!animal) return;
    link.querySelector('b').textContent = fought ? 'Keep going' : 'Your turn';
    link.querySelector('small').textContent = fought
        ? `Fight ${fought + 1} of ${ROUNDS} is waiting`
        : `Who barely beats ${/^[aeiou]/i.test(animal.n) ? 'an' : 'a'} ${animal.n}${arena === 'water' ? ' underwater' : ''}?`;
    const img = link.querySelector('img');
    img.src = animal.i;
    img.hidden = false;
    // It looks at the words beside it.
    img.classList.toggle('turned', facing.left.includes(slug));
}
