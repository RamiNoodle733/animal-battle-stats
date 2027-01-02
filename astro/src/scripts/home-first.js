// Downloaded on the first focus. The matchup elsewhere on the page already uses the same cached animal index.
import { dayNumber, savedGame, saveKey } from '../lib/extreme-diff-day.mjs';
import { readGuess } from '../lib/next-guess.mjs';
import * as talk from '../lib/extreme-diff-comments.mjs';
import { named, tongue } from '../lib/tongue.mjs';
import { availableOn, withMore } from '../../../lib/extreme-roster.mjs';
import { learn } from './tongue.js';
import { loadAnimalIndex, loadMoreAnimals, freshPage } from './site.js';
import { blockedBy, fightPicker, refuse } from './fight-picker.js';

export async function homeFirst(stage, form) {
    const [animals, reader] = await Promise.all([loadAnimalIndex(), learn(import.meta.glob('../../../data/tongues/daily/??.json'))]);
    if (!animals.length) throw new Error('No animals');
    if (reader) talk.speakAs(reader.jokes);
    const day = Number(stage.dataset.day);
    const roster = named(withMore(day) ? animals.concat(availableOn(await loadMoreAnimals(tongue()), day)) : animals);
    const search = reader?.(roster).lookUp;
    const input = form.querySelector('input');
    const list = form.querySelector('ul');
    const hint = form.querySelector('[role=status]');
    // The daily deal always opens on land. Check the opponent again against the actual deal on the game page.
    const round = { slug: stage.dataset.slug, arena: 'land' };
    const blocked = animal => blockedBy(animal, round);
    const picking = () => form.parentElement.classList.contains('typing');
    const picker = fightPicker({ input, list, hint, blocked, choose, picking, weighed: day >= 2 });
    function choose(slug, item) {
        const why = blocked(roster.find(animal => animal.s === slug));
        if (why) {
            hint.textContent = why;
            return refuse(item);
        }
        if (stage.classList.contains('dg-resume')) return;
        const kept = savedGame(day);
        if (day !== dayNumber(Date.now()) || kept?.picks.length || kept?.startedAt || readGuess(day)) {
            return location.assign(form.action);
        }
        // A copied address must never spend another player's first pick.
        const hash = `#home-${day}/${round.slug}/${slug}`;
        try { sessionStorage.setItem('abs:home-fight', hash); } catch { /* private browsing */ }
        location.assign(form.action + hash);
    }

    let pending;
    function suggest() { pending = picker.suggest(roster, search, talk); }
    input.addEventListener('input', suggest);
    input.addEventListener('focus', suggest);
    input.addEventListener('keydown', event => {
        if (event.key === 'Escape') input.blur();
    });
    if (picking()) suggest(); // typed while the search downloaded

    // A typed field would otherwise prevent the page's usual refresh when a different tab starts today's round.
    window.addEventListener('storage', ({ key }) => {
        if (key !== saveKey(day) && key !== 'abs-next-' + day) return;
        const kept = savedGame(day);
        if (!kept?.picks.length && !kept?.startedAt && !readGuess(day)) return;
        input.value = '';
        input.blur();
        freshPage();
    });
    return {
        async submit() {
            // Some aliases are in the second, downloaded list. Do not send a newer word for an earlier Enter.
            const lookup = pending;
            if (lookup) await lookup;
            if (pending === lookup && picking()) picker.submit();
        }
    };
}
