// Shared keyboard, touch and suggestion behavior. No site startup or network calls.
import { japaneseInput } from '../lib/japanese-input.mjs';
import { lookUp, spelledLike } from '../lib/animal-names.mjs';
import { searchAnimals } from '../lib/animal-search.mjs';

// blocked(slug): why an animal can't enter, or nothing. look(animal): the one that would go in now, or null.
// pick(slug): it was sent. hint(): what to say while nothing is typed.
export function animalPicker(root, { blocked, look, pick, hint, prefix = '', include }, { label, jokeFor, notHere, error, shake = true }) {
    const $ = (selector) => root.querySelector(selector.replace('data-', 'data-' + prefix));
    const [input, list] = [$('[data-input]'), $('[data-list]')];
    const editing = input.lang === 'ja' && japaneseInput(input);
    const touch = matchMedia('(pointer: coarse)');
    let roster = [];
    let search = null; // another language's own search (lib/tongue-finder.mjs)
    let matches = [];
    let active = 0;
    let opened = 0; // since when somebody can type, or 0

    function suggest() {
        if (!opened) return;
        const query = input.value.trim();
        let { found, word, sure } = !query ? { found: [], word: '', sure: null } : search ? search(query) : lookUp(roster, query, searchAnimals);
        const joke = query && !found.length && jokeFor ? jokeFor(query) : null;
        if (query && !found.length && !joke && !search) found = spelledLike(roster, query);
        show(found, word, sure, query ? joke || '' : hint(), query);
        if (query && !matches.length && !joke) {
            let current = matches;
            const still = () => opened && matches === current && input.value.trim() === query;
            notHere(query, roster, still).then((result) => {
                if (!still()) return;
                show(result.found || [], word, null, result.hint ?? result, query);
                current = matches;
            });
        }
    }
    function show(found, word, sure, message, query) {
        if (include) found = found.filter(animal => include(animal, query));
        // Animals that can enter come first, then the one with that name, then whole words.
        const rank = (animal) => include && animal.n.toLowerCase() === query.toLowerCase() ? -1 :
            (blocked(animal.s) ? 4 : 0) + (animal === sure ? 0 : animal.n.toLowerCase().split(/[\s-]+/).includes(word) ? 1 : 2);
        matches = found.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
        active = 0;
        list.innerHTML = matches.map((animal, index) => {
            const why = blocked(animal.s);
            return `<li role="option" id="${list.id}-${index}" data-slug="${animal.s}" aria-selected="false"${why ? ' aria-disabled="true"' : ''}>${label(animal, why)}</li>`;
        }).join('');
        input.setAttribute('aria-expanded', String(matches.length > 0));
        $('[data-hint]').textContent = message;
        highlight();
    }
    function highlight() {
        [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === active)));
        const animal = matches[active];
        if (animal) input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
        else input.removeAttribute('aria-activedescendant');
        look(animal && !blocked(animal.s) ? animal : null);
    }
    function choose(slug, item) {
        if (!opened || !slug) return;
        if (blocked(slug)) {
            error();
            if (shake) item?.animate?.([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 200 });
        } else {
            close();
            pick(slug);
        }
    }
    function close() {
        opened = 0;
        input.blur();
        root.classList.remove('typing');
    }
    const toTop = () => {
        window.scrollTo({ top: 0 });
        document.querySelector('.screen')?.scrollTo({ top: 0 });
    };

    $('[data-pick]').addEventListener('submit', (event) => {
        event.preventDefault();
        if (editing && editing(event)) return;
        if (matches[active]) choose(matches[active].s, list.children[active]);
        else if (opened && prefix && !input.value.trim()) input.focus();
        else if (opened) error();
    });
    input.addEventListener('input', suggest);
    input.addEventListener('keydown', (event) => {
        if (editing && editing(event)) return;
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (!step || !matches.length) return;
        event.preventDefault();
        active = (active + step + matches.length) % matches.length;
        highlight();
    });
    // The keyboard takes half a phone's screen.
    input.addEventListener('focus', () => { if (touch.matches && !prefix) { root.classList.add('typing'); setTimeout(toTop, 60); } });
    input.addEventListener('blur', () => root.classList.remove('typing'));
    // Tapping an animal must not close the keyboard first, or the list would move from under the finger.
    list.addEventListener('mousedown', (event) => event.preventDefault());
    list.addEventListener('click', (event) => {
        if (editing && editing(event)) return;
        const item = event.target.closest('li');
        if (item && prefix) {
            const selected = matches.find((animal) => animal.s === item.dataset.slug);
            if (!selected) return;
            input.value = selected.n;
            matches = [selected];
            active = 0;
            list.replaceChildren();
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
        } else if (item) choose(item.dataset.slug, item);
    });
    $('[data-panic]')?.addEventListener('mousedown', (event) => event.preventDefault());
    $('[data-panic]')?.addEventListener('click', () => {
        // A second quick press was meant for the turn that just ended.
        if (Date.now() - opened < 400) return;
        const open = roster.filter((animal) => !blocked(animal.s));
        if (open.length) choose(open[Math.floor(Math.random() * open.length)].s);
    });

    return {
        load(animals, theirs = null) { [roster, search] = [animals, theirs]; },
        open(placeholder, { focus = true } = {}) {
            opened = Date.now();
            input.value = '';
            input.placeholder = placeholder;
            suggest();
            if (focus) input.focus({ preventScroll: true });
        },
        close,
        suggest,
        toTop,
        touch: () => touch.matches,
        // What would go in if the time ran out right now.
        get typed() { return opened && input.value.trim().length > 1 && matches[active] && !blocked(matches[active].s) ? matches[active].s : null; }
    };
}
