// The box where an animal is typed: up to six suggestions, the arrow keys, and a shake for one that can't enter.
// For You vs. your chat (extreme-chat.js) and a viewer's phone (join-room.js). components/ExtremePick.astro is its page.
import { tongue, heavy } from '../lib/tongue.mjs';
import { lookUp, spelledLike } from '../lib/animal-names.mjs';
import { notAnAnimal } from '../lib/extreme-diff-comments.mjs';
import { notHere } from './real-animal.js';
import { searchAnimals, escapeHtml as esc } from './site.js';
import { sfx } from './sfx.js';

// blocked(slug): why an animal can't enter, or nothing. look(animal): the one that would go in now, or null.
// pick(slug): it was sent. hint(): what to say while nothing is typed.
export function makePicker(root, { blocked, look, pick, hint, prefix = '', weight = heavy, include }) {
    const $ = (selector) => root.querySelector(selector.replace('data-', 'data-' + prefix));
    const [input, list] = [$('[data-input]'), $('[data-list]')];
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
        const joke = query && !found.length && tongue() === 'en' ? notAnAnimal(query) : null;
        if (query && !found.length && !joke && !search) found = spelledLike(roster, query);
        if (include) found = found.filter(animal => include(animal, query));
        // Animals that can enter come first, then the one with that name, then whole words: "bear" means a Polar Bear before a Bearded Vulture.
        const rank = (animal) => include && animal.n.toLowerCase() === query.toLowerCase() ? -1 :
            (blocked(animal.s) ? 4 : 0) + (animal === sure ? 0 : animal.n.toLowerCase().split(/[\s-]+/).includes(word) ? 1 : 2);
        matches = found.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
        active = 0;
        list.innerHTML = matches.map((animal, index) => {
            const why = blocked(animal.s);
            return `<li role="option" id="${list.id}-${index}" data-slug="${animal.s}" aria-selected="false"${why ? ' aria-disabled="true"' : ''}><img src="${animal.i}" width="46" height="40" alt=""><span>${esc(animal.n)}<small>${esc(why || weight(animal.w))}</small></span></li>`;
        }).join('');
        input.setAttribute('aria-expanded', String(matches.length > 0));
        $('[data-hint]').textContent = matches.length ? '' : query ? joke || '' : hint();
        if (query && !matches.length && !joke) notHere(query).then((words) => { if (opened && !matches.length && input.value.trim() === query) $('[data-hint]').textContent = words; });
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
            sfx.error();
            item?.animate?.([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 200 });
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
        if (matches[active]) choose(matches[active].s, list.children[active]);
        else if (opened && prefix && !input.value.trim()) input.focus();
        else if (opened) sfx.error();
    });
    input.addEventListener('input', suggest);
    input.addEventListener('keydown', (event) => {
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
