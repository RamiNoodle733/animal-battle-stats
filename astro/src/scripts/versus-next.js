// After a fight on the Versus screen (components/VsScreen.astro), the next thing to do is today's Extreme Diff.
// This says who is up in it: the first opponent, or the one you stopped at. Somebody new is asked about an animal they
// have just watched, the winner first, and starts with a warm-up against it. Loaded once a fight starts.
import pools from '../../../data/extreme-diff-fighters.json';
import facing from '../../../data/art-facing.json';
import { ROUNDS, dayNumber, deal, warmUp } from '../lib/extreme-diff.mjs';
import { finished, knowsIt, savedGame } from '../lib/extreme-diff-day.mjs';

export function paintNext(link, animals, watched = []) {
    const today = dayNumber(Date.now());
    const here = savedGame(today);
    const fought = finished(here) ? 0 : here?.picks.length || 0;
    const warm = knowsIt(today) ? null : watched.map((slug) => warmUp(slug, today, pools)).find(Boolean);
    const { slug, arena } = warm || deal(today, pools)[fought];
    const animal = animals.get(slug);
    if (!animal) return;
    link.setAttribute('href', `/extreme-diff${warm ? `#${slug}` : ''}`);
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
