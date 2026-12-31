import { howMany, LIMIT } from '../lib/how-many.mjs';
import { question, resultText } from '../lib/how-many-words.mjs';
import { measure } from './analytics.js';
import { medalEffects } from './round-end.js';
import { landing } from '../lib/round-end.mjs';
import { matchupParams } from '../../../lib/challenge.mjs';

function oncePerVisit(name) {
    try {
        if (sessionStorage.getItem(name)) return;
        sessionStorage.setItem(name, '1');
    } catch { /* Without storage, measure still counts only once per page. */ }
    measure(name);
}

export function mount(box) {
    const [a, b] = JSON.parse(box.dataset.many);
    const vs = document.querySelector('[data-vs]');
    const $ = selector => box.querySelector(selector);
    const input = $('input');
    const [minus, plus] = box.querySelectorAll('.steps button');
    const teams = box.querySelectorAll('.team');
    const details = $('details');
    const play = $('[data-try]');
    const watch = $('[data-watch]');
    const result = $('[role=status]');
    const hit = $('p strong');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const effect = medalEffects();
    let arena, game, timer, count = 1;

    function clear() {
        clearTimeout(timer);
        effect.cancel();
        result.firstElementChild.textContent = hit.textContent = '';
        hit.classList.remove('won');
        watch.hidden = true;
    }
    function choose(n) {
        clear();
        count = Math.max(1, Math.min(LIMIT, Math.floor(Number(n) || 1)));
        input.value = String(count);
        minus.disabled = count === 1;
        plus.disabled = count === LIMIT;
        teams.forEach((team, index) => {
            const size = (index === 0) === game.first ? count : 1;
            const badge = team.querySelector('strong');
            badge.hidden = size + 1 <= 12; // Leave a spot for the lone opponent.
            badge.textContent = badge.hidden ? '' : '×' + size;
            const copies = badge.hidden ? size : 1;
            // Stack wide pairs like wolves. Three upright animals fit better side by side.
            const ratio = Number(team.firstElementChild.style.getPropertyValue('--ar'));
            const cols = copies === 2 && ratio > 1.4 ? 1 : copies === 3 && ratio < .8 ? 3 : Math.ceil(Math.sqrt(copies));
            team.style.setProperty('--cols', cols);
            while (team.childElementCount > copies + 1) team.lastElementChild.remove();
            while (team.childElementCount < copies + 1) team.append(team.firstElementChild.cloneNode());
        });
    }
    function refresh() {
        const next = vs?.querySelector('[data-arena][aria-pressed=true]')?.dataset.arena || 'neutral';
        if (next !== arena) {
            if (game) details.open = false;
            arena = next;
            game = howMany(a, b, arena);
            if (vs) {
                const { heading, answer } = question(game);
                $('[data-question]').textContent = heading;
                $('[data-answer]').textContent = answer;
            }
            choose(1);
        }
    }
    function peek() {
        if (vs?.classList.contains('is-sealed')) vs.dispatchEvent(new Event('many:peek'));
    }
    const change = n => { peek(); choose(n); };
    minus.onclick = () => change(count - 1);
    plus.onclick = () => change(count + 1);
    input.oninput = () => {
        if (input.value) change(input.value);
        else clear();
    };
    input.onchange = () => { if (Number(input.value) !== count) change(input.value); };
    input.onkeydown = event => { if (event.key === 'Enter') play.click(); };
    details.ontoggle = () => {
        if (!details.open) return;
        peek();
        details.scrollIntoView({ block: 'nearest' });
    };
    play.onclick = () => {
        change(input.value);
        oncePerVisit('many_fight');
        const [line, verdict] = resultText(box.lang, game.weak.name, count, game.percent(count), game.need);
        result.firstElementChild.textContent = line;
        hit.textContent = verdict;
        hit.classList.toggle('won', count === game.need);
        watch.hidden = false;
        $('.outcome').scrollIntoView({ block: 'nearest' });
        if (count !== game.need) return;
        oncePerVisit('many_enough');
        if (motion.matches || document.hidden || !hit.animate) return;
        effect.drop(result, hit);
        timer = setTimeout(() => {
            if (!motion.matches && !document.hidden) effect.impact(result, hit);
        }, landing(0)[1].at);
    };
    watch.onclick = () => {
        const counts = { na: game.first ? count : 1, nb: game.first ? 1 : count };
        if (vs) vs.dispatchEvent(new CustomEvent('many:watch', { detail: counts }));
        else {
            const params = matchupParams({ a: a.slug, b: b.slug, ...counts, arena });
            location.assign('/compare?' + params + '#watch-fight');
        }
    };
    refresh();
    if (vs) {
        document.addEventListener('abs:matchup', refresh);
        vs.querySelector('[data-hide-chance]').addEventListener('click', () => {
            details.open = false;
            choose(1);
        });
        if (details.open) peek();
    }
    input.disabled = play.disabled = false;
    box.dataset.ready = '';
}
