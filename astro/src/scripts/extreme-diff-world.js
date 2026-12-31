import { medal, PRIZE } from '../lib/prize.mjs';
import { rankedName } from './player-link.js';
// Where you stand in Extreme Diff among everybody who finished today (components/ExtremeDiff.astro, lib/world.js): how
// many have and the score to beat on the start screen, your place and the ten best on the score screen. When the
// server doesn't answer, both screens are what they are without it.
import { person } from './person.js';
import { FIRST_DAY, keepSpot, placeWords, shareWords, startWords } from '../lib/extreme-world.mjs';
import { say } from '../lib/tongue.mjs';
import { authApi, escapeHtml as esc, tagHtml, visitor } from './site.js';

// The day's token, and how many were ahead when the score was new. On this device only, and another one every day.
const KEPT = 'abs-extreme-world';
const letters = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// animalNamed(name): an animal's row in the roster. onNext(number): the player number a new account gets, once known.
export function makeWorld({ root, today, animalNamed, onNext }) {
    const $ = (selector) => root.querySelector(selector);
    const line = $('[data-world]');
    const place = $('[data-place]');
    const open = today >= FIRST_DAY;
    let world = null; // what the server said last
    let rare;
    let before = null; // how many were ahead when this score was new
    let own = null; // this player's number, which the save may bring after the ten best are up
    let asked = 0;
    let ending;

    line.hidden = !open;

    // Null when storage is blocked: a guest who can't be told apart from the next one isn't counted.
    function kept() {
        try {
            const mine = JSON.parse(localStorage.getItem(KEPT));
            if (mine?.day === today && mine.token) return mine;
            return keep({ day: today, token: letters() });
        } catch { return null; }
    }
    function keep(mine) { localStorage.setItem(KEPT, JSON.stringify(mine)); return mine; }

    const face = (animal, player) => person(player, 'world', animal && animalNamed(animal)?.i || '');
    function row(data) {
        const { place: at, score, name, username, animal, number, you, person: player } = data;
        const guest = you && window.ABS_AUTH !== 'user';
        const tag = you ? number || own : number;
        const who = rankedName(data, guest ? say('You, no name yet') : you ? say('You') : esc(name || ''));
        return `<li class="${you ? 'is-me' : ''}"><i>${medal(at)}</i>${guest ? '' : face(animal, player)}<b>${username && !you ? `<a href="/profile/${encodeURIComponent(username)}">${who}</a>` : who}</b>${tag ? tagHtml(tag) : ''}${guest ? `<a class="btn btn-sm btn-gold" href="${signup()}">${say('Sign up')}</a>` : ''}<strong>${score}</strong></li>`;
    }
    const signup = () => `/signup?returnTo=${encodeURIComponent(location.pathname + location.search)}`;
    const rows = () => world.top.map(row).join('');

    function drawStart() {
        const [first, second] = startWords(world);
        line.innerHTML = `<span>${first}</span><span>${second}${world.top.length ? ` <button class="xd-link" type="button" data-best-open>${say('See the best')}</button>` : ''}</span>`;
    }
    function drawOver() {
        const { mine } = world;
        place.hidden = !mine;
        if (mine) {
            const [where, among] = placeWords(world, before);
            if (mine.guest) keepSpot({ day: world.day, score: mine.score, words: where });
            place.classList.toggle('long', where.length > 26);
            const prize = PRIZE['medal-' + mine.place];
            const badge = prize ? `<img src="${prize.full}" width="108" height="108" alt="">` : '';
            place.innerHTML = `${badge}<b>${where}</b><small>${mine.guest ? `<a class="xd-link" href="${signup()}">${among}</a>` : among}</small>`;
        }
        $('[data-best]').hidden = !world.top.length;
        $('[data-best-rows]').innerHTML = rows();
        ending.rows($('[data-best-rows]'));
    }

    // One door is enough: with an offer under the place in the week, this line leads down to it.
    place.addEventListener('click', (event) => {
        const door = event.target.closest('a') && root.querySelector('.wp-door');
        if (!door?.offsetHeight) return;
        event.preventDefault();
        door.scrollIntoView({ block: 'center' });
        door.querySelector('button').focus({ preventScroll: true });
    });
    root.addEventListener('click', (event) => {
        if (!event.target.closest('[data-best-open]')) return;
        $('[data-best-all]').innerHTML = rows();
        // What the tags beside the names are, for as long as there are numbers left.
        const [next, node] = [world.next, $('[data-best-next]')];
        node.hidden = !next;
        if (next) node.innerHTML = `${tagHtml(next)}<div><strong>${say('Player {n} is next', { n: next })}</strong>${say('The first 100 people to finish with a free account keep their number for good.')}</div>`;
        $('[data-best-sheet]').showModal();
    });

    return {
        rareAt: index => rare?.[index],
        async intro() {
            if (!open) return;
            if (world) { drawStart(); return; }
            const { ok, body } = await authApi('world', { token: null });
            if (!ok || body.data?.day !== today) return;
            rare = body.data.rare;
            if (root.dataset.phase !== 'intro') return;
            world = body.data;
            drawStart();
        },
        // game: today's { day, picks }, or null after an extra round, which counts for nothing.
        async over(game, round) {
            ending = round;
            const turn = asked += 1;
            place.hidden = !game || !open;
            $('[data-best]').hidden = true;
            if (!game) return;
            place.innerHTML = '';
            await visitor; // an account counts as itself on every device
            if (turn !== asked) return; // and it had another game for today, which is on screen now
            const mine = kept();
            const { ok, body } = await authApi('world', { method: 'POST', body: { ...game, token: mine?.token } });
            if (turn !== asked || !open) return;
            if (!ok) { place.hidden = true; return; }
            world = body.data;
            onNext(world.next);
            const { place: at, score } = world.mine || {};
            before = at && mine?.score === score ? mine.ahead : null;
            if (at && mine && before === null) try { keep({ ...mine, score, ahead: at - 1 }); } catch { /* storage is blocked */ }
            drawOver();
            if (world.day === today) return world.crowd;
        },
        // Their number, as soon as the save has answered.
        numbered(number) {
            own = number;
            if (world) {
                $('[data-best-rows]').innerHTML = rows();
                ending?.rows($('[data-best-rows]'));
            }
        },
        // What goes on top of a shared score.
        line: () => { const words = shareWords(world); return words && `${words}\n`; }
    };
}
