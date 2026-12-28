import { answerEarly } from './early-tap.js';
import { shareGame } from './share-game.js';
import { sfx } from './sfx.js';
import { dayNumber } from '../../../lib/game-day.mjs';

const root = document.querySelector('.nfl');
const $ = selector => root.querySelector(selector);
const buttons = new Map([...root.querySelectorAll('[data-team]')].map(node => [node.dataset.team, node]));
const intro = $('[data-intro]').textContent;
const teamName = button => button.querySelector('b').textContent;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let selected;
let finish;

function greet() {
    const from = buttons.get(location.hash.slice(1).toLowerCase());
    if (!from) { $('[data-intro]').textContent = intro; return; }
    const name = teamName(from);
    $('[data-intro]').textContent = `${/^[aeiou]/i.test(name) ? 'An' : 'A'} ${name} fan sent you this: ${from.dataset.record}. Pick your team.`;
}
greet();
window.addEventListener('hashchange', greet);

function play(button, own = true) {
    selected = button;
    const { team, city, photo, facts, place, recap, ocean } = button.dataset;
    $('[data-chooser]').hidden = true;
    $('[data-play]').hidden = false;
    $('[data-play]').removeAttribute('aria-label');
    $('[data-said]').textContent = '';
    const picture = $('[data-photo-large]');
    const thumb = button.querySelector('img');
    picture.width = Number(thumb.getAttribute('width'));
    picture.height = Number(thumb.getAttribute('height'));
    picture.src = photo;
    $('[data-name]').textContent = city + ' ' + teamName(button);
    $('[data-name]').focus({ preventScroll: true });
    $('[data-facts-large]').textContent = facts;
    $('[data-place-label]').textContent = place + ' of ' + buttons.size;
    $('[data-recap-label]').textContent = recap;
    $('[data-ocean-label]').textContent = ocean || '';
    $('[data-score]').textContent = '0-0';
    $('[data-skip]').hidden = false;
    const final = root.querySelectorAll('[data-finish]');
    for (const node of final) node.hidden = true;
    const list = $('[data-games]');
    list.replaceChildren();
    const games = [...$('#games-' + team).querySelectorAll('[data-opponent]')].map(({ dataset }) => {
        const opponent = buttons.get(dataset.opponent);
        const tile = document.createElement('li');
        const result = document.createElement('b');
        result.textContent = { win: 'W', loss: 'L', draw: 'T' }[dataset.end];
        tile.dataset.end = dataset.end;
        tile.append(opponent.querySelector('img').cloneNode(), teamName(opponent), result);
        tile.style.visibility = 'hidden';
        list.append(tile);
        return { tile, ...dataset };
    });
    let done = 0;
    let timer;
    function step(skip = false) {
        const { tile, end, running } = games[done++];
        tile.style.visibility = '';
        $('[data-score]').textContent = running;
        if (!skip) {
            if (own && end === 'win') sfx.hit();
            if (own && end === 'loss') sfx.error();
            tile.animate([{ transform: 'scale(.72)' }, { transform: 'scale(1)' }], { duration: 120, easing: 'ease-out' });
        }
        if (done === games.length) {
            finish = null;
            for (const node of final) node.hidden = false;
            $('[data-skip]').hidden = true;
            $('[data-play]').setAttribute('aria-label', city + ' ' + teamName(button) + ', ' + running);
        } else if (!skip) timer = setTimeout(step, 120);
    }
    finish = () => {
        clearTimeout(timer);
        while (done < games.length) step(true);
    };
    if (motion.matches) finish(); else step();
    if (own) countFirst(team);
}

document.addEventListener('click', event => {
    if (!finish) return;
    event.preventDefault();
    event.stopPropagation();
    finish();
}, true);
document.addEventListener('keydown', event => {
    if (!finish || ![' ', 'Enter', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    finish();
});
for (const button of buttons.values()) button.addEventListener('click', () => play(button));
$('[data-again]').addEventListener('click', () => {
    $('[data-play]').hidden = true;
    $('[data-chooser]').hidden = false;
    selected.focus({ preventScroll: true });
    $('.stage').scrollIntoView({ block: 'nearest' });
});
$('[data-send]').addEventListener('click', () => {
    const words = `The ${selected.dataset.city} ${teamName(selected)} go ${selected.dataset.record} if the animals are real. What about your team?`;
    shareGame(words, location.origin + '/nfl-mascots#' + selected.dataset.team, 'nfl', $('[data-said]'));
});
for (const button of root.querySelectorAll('[data-row]')) button.addEventListener('click', () => {
    const row = $('#' + button.getAttribute('aria-controls'));
    row.hidden = !row.hidden;
    button.setAttribute('aria-expanded', String(!row.hidden));
});

// One device marker for the entire field. Use the same day as the games. Send only the team.
const marker = 'abs-nfl-day';
let counted;
function countFirst(team) {
    const today = String(dayNumber(Date.now()));
    if (counted === today) return;
    counted = today;
    try {
        if (localStorage.getItem(marker) === today) return;
        localStorage.setItem(marker, today);
    } catch { return; }
    if (!/(^|\.)animalbattlestats\.com$/.test(location.hostname) || navigator.webdriver) return;
    fetch('/api/tally', { method: 'POST', body: 'nfl_' + team, keepalive: true }).then(response => {
        if (response.ok) standings();
    }).catch(() => {});
}

let latest = 0;
async function standings() {
    const request = ++latest;
    try {
        const counts = await (await fetch('/api/tally?nfl')).json();
        if (request !== latest) return;
        const fans = [...buttons.keys()].map(key => ({ key, total: counts['nfl_' + key] || 0 })).sort((a, b) => b.total - a.total);
        if (fans.reduce((sum, row) => sum + row.total, 0) < 100) return;
        const [first, second] = fans;
        $('[data-lead]').textContent = first.total === second.total ? `Fans are tied at ${first.total}.` : `${teamName(buttons.get(first.key))} fans lead with ${first.total.toLocaleString('en-US')}.`;
        for (const { key, total } of fans) $(`[data-fan="${key}"]`).textContent = total.toLocaleString('en-US');
        for (const node of root.querySelectorAll('[data-fans], [data-fan]')) node.hidden = false;
    } catch { /* The standings work offline. */ }
}
answerEarly(root);
standings();

// /nfl-mascots?team=bills opens that team's season, for anybody who writes about it. Nobody picked it: no sound, not counted.
const linked = buttons.get(new URLSearchParams(location.search).get('team')?.toLowerCase());
if (linked) play(linked, false);
