// The home opener and the timed fights use the same search, ordering and keyboard selection.
import { lookUp, spelledLike } from '../lib/animal-names.mjs';
import { escapeHtml as esc, searchAnimals } from '../lib/animal-search.mjs';
import { canFight, NEVER_OURS } from '../lib/extreme-diff.mjs';
import { heavy, say } from '../lib/tongue.mjs';
import { notHere } from './real-animal.js';
import { sfx } from './sfx.js';

export function blockedBy(animal, round, picks = []) {
    if (animal.s === round.slug) return say('That’s who you’re fighting');
    if (picks.includes(animal.s)) return say('Already fought today');
    if (!canFight(animal, round.arena)) return say(round.arena === 'water' ? 'Can’t fight underwater' : 'Can’t fight on land');
    return '';
}

export function refuse(item) {
    sfx.error();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        item?.animate?.([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 200 });
    }
}

export function fightPicker({ input, list, hint, blocked, choose, preview, picking, weighed }) {
    let matches = [];
    let active = 0;
    function highlight() {
        [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === active)));
        const animal = matches[active];
        if (animal) input.setAttribute('aria-activedescendant', list.children[active].id);
        else input.removeAttribute('aria-activedescendant');
        preview?.(animal && !blocked(animal) ? animal : null);
    }

    function show(found, word, sure, message) {
        // Prefer an eligible animal, then an exact alias, then whole words (bear before bearded vulture).
        const rank = (animal) => (blocked(animal) ? 4 : 0) + (animal === sure ? 0 : animal.n.toLowerCase().split(/[\s-]+/).includes(word) ? 1 : 2);
        matches = found.filter(animal => !NEVER_OURS.includes(animal.s)).sort((a, b) => rank(a) - rank(b)).slice(0, 6);
        active = 0;
        list.innerHTML = matches.map((animal, index) => {
            const why = blocked(animal);
            const note = why || (weighed ? heavy(animal.w) : '');
            return `<li role="option" id="xd-option-${index}" data-slug="${animal.s}" aria-selected="false"${why ? ' aria-disabled="true"' : ''}><img src="${animal.i}" width="46" height="40" alt=""><span>${esc(animal.n)}${note ? `<small>${note}</small>` : ''}</span></li>`;
        }).join('');
        input.setAttribute('aria-expanded', String(matches.length > 0));
        hint.textContent = message;
        highlight();
    }

    function suggest(roster, search, talk, empty = '') {
        const query = input.value.trim();
        if (!query) return show([], '', null, empty);
        let { found, word, sure } = search ? search(query) : lookUp(roster, query, searchAnimals);
        const joke = !found.length && talk?.notAnAnimal(query);
        if (!found.length && !joke && !search) found = spelledLike(roster, query);
        show(found, word, sure, joke || '');
        if (matches.length || joke) return;
        let current = matches;
        const still = () => picking() && matches === current && input.value.trim() === query;
        return notHere(query, roster, still).then(({ found: near = [], hint }) => {
            if (!still()) return;
            show(near, word, null, hint);
            current = matches;
        });
    }

    input.addEventListener('keydown', event => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (!step || !matches.length) return;
        event.preventDefault();
        active = (active + step + matches.length) % matches.length;
        highlight();
    });
    // Keep the keyboard open until the tap lands on its animal.
    list.addEventListener('mousedown', event => event.preventDefault());
    list.addEventListener('click', event => {
        const item = event.target.closest('li');
        if (item) choose(item.dataset.slug, item);
    });
    return {
        suggest,
        exact(roster) {
            const word = input.value.trim().toLowerCase();
            const found = roster.filter(animal => animal.n.toLowerCase() === word);
            const sure = found.length === 1 ? found[0] : null;
            show(sure ? found : [], word, sure, sure ? '' : say('Try again'));
        },
        get selected() { return matches[active]; },
        submit() {
            if (matches[active]) choose(matches[active].s, list.children[active]);
            else refuse(input);
        }
    };
}
