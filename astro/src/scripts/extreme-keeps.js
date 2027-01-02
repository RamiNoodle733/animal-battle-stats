// Private, game-only presentation of the wins in the existing round record.
import { SETS, WIN_KEEP, complete, has, nextSet, rimOf, together, wonOf } from '../lib/win-keep.mjs';
import { earned } from '../lib/kept-fights.mjs';
import { savedGame, saveKey, unsaved } from '../lib/extreme-diff-day.mjs';
import { KEPT_DAYS, panicField } from '../../../lib/extreme-pay.mjs';
import { addUp } from '../../../lib/extreme-record.mjs';
import { say } from '../lib/tongue.mjs';
import { COUNTED, ONCE } from '../lib/counted.mjs';
import { accountRecord, deviceRecord, prepareRecord } from './extreme-record.js';
import { stored } from './round-store.js';
import { authApi, loadAnimalIndex, scoreVisitor } from './site.js';
import { measure } from './analytics.js';

const [bears, cats] = SETS;
const cache = 'abs:xd-kept';
const told = 'abs:kept-told';

// The animals that come with a guest who makes an account, the closest win first and the newest of equals. The server takes
// the extra rounds of the last 60 days, and a day's seven fights only together with that day's score (verify in
// lib/extreme-rounds.js). A day that is on an account already stays there, and so do its animals.
export function comeAlong(today, hasCard = () => true) {
    if (!WIN_KEEP) return [];
    const days = new Set(unsaved(null, today).map(({ day }) => day));
    const { kept } = addUp(stored().filter(({ d, r }) => r === null ? days.has(d) : d > today - KEPT_DAYS));
    return Object.keys(kept).filter(slug => hasCard(slug) && has(kept, slug)).reverse()
        .sort((a, b) => kept[a][0] - kept[b][0] || kept[b][1] - kept[a][1])
        .map(slug => ({ slug, rim: rimOf(kept[slug][0]) }));
}

export function makeKeeps(root, today, redraw, hasCard) {
    const $ = selector => root.querySelector(selector);
    const link = $('[data-goal]');
    for (const name of ['bears_seen', 'animal_kept', 'bear_first', 'bear_second', 'bear_all', 'near_miss_seen', 'chase_seen', 'chase_start', 'chase_won']) {
        COUNTED.add(name);
        ONCE.add(name);
    }

    let id, revision = 0, server = {}, local = deviceRecord().kept, mask;
    const current = () => together(server, local);
    // Rounds from before this counted too. Whoever has some reads it until the next round starts.
    function already() {
        try { if (localStorage.getItem(told)) return 0; } catch { return 0; }
        const kept = current();
        const n = Object.keys(kept).filter(slug => hasCard(slug) && has(kept, slug)).length;
        if (n < 2) return 0;
        shown = true;
        return n;
    }
    let arena, shown;
    function preload() {
        if (complete(bears, current())) arena ||= import('./gold-arena.js').catch(() => { arena = null; });
    }
    function update() {
        local = deviceRecord().kept;
        preload();
        redraw();
    }
    function cached() {
        try {
            const saved = JSON.parse(localStorage.getItem(cache));
            if (saved?.id === id && id) server = saved.kept || {};
        } catch { /* the account request still runs */ }
    }
    async function refresh() {
        if (!id) return;
        const request = ++revision;
        const result = await accountRecord(authApi, id).catch(() => null);
        const data = result?.body?.data;
        if (request !== revision || !result?.ok || !data?.kept) return;
        server = data.kept;
        mask = data.today?.d === today && panicField(data.today.z).z;
        try { localStorage.setItem(cache, JSON.stringify({ id, kept: server })); } catch { /* this visit only */ }
        update();
    }
    function enter(user) {
        if (id === user?.id) return;
        id = user?.id;
        revision++;
        server = {};
        mask = null;
        cached();
        update();
        refresh();
    }
    scoreVisitor.then(enter);
    document.addEventListener('abs:ready', event => enter(event.detail));
    document.addEventListener('abs:guest', () => enter(null));
    document.addEventListener('abs:record', refresh);
    window.addEventListener('storage', event => {
        if (event.key === cache) cached();
        if ([cache, 'abs-rounds', 'abs:first-fights'].includes(event.key)) update();
    });
    prepareRecord(loadAnimalIndex).then(update);

    function intro(game, themed) {
        link.hidden = themed || Boolean(game?.sent);
        if (link.hidden) return;
        const kept = current();
        const set = nextSet(kept) || cats;
        const n = wonOf(set, kept);
        const list = link.firstElementChild;
        if (list.children.length !== set.animals.length) {
            list.classList.toggle('cats', set === cats);
            const pictures = JSON.parse(link.dataset.photos);
            list.innerHTML = set.animals.map(slug => `<li><img src="${pictures[slug]}" alt=""></li>`).join('');
        }
        const old = already();
        link.href = '/collection' + (old ? '' : '#' + set.id);
        set.animals.forEach((slug, i) => {
            const slot = list.children[i];
            if (has(kept, slug)) slot.className = rimOf(kept[slug][0]);
            else slot.removeAttribute('class');
        });
        link.lastElementChild.innerHTML = old ? say('<b>{n} animals are already yours.</b> See them', { n: old }) : set === cats
            ? say('<b>Big cats {n} of 8</b> · all eight put a tiger at your name', { n })
            : n ? say('<b>Bears {n} of 5</b> · all five turn your arena gold', { n })
                : '<b>' + say(`Win with 15 HP or less and it's yours.`) + '</b>';
        if (game && set === bears) requestAnimationFrame(() => { if (link.getClientRects().length) measure('bears_seen'); });
    }
    // Show the device's last result while the roster and language are loading.
    intro();

    function start(game) {
        if (shown) try { localStorage.setItem(told, '1'); } catch { /* the line stays */ }
        if (game.arenaReady || !complete(bears, current())) return;
        arena ||= import('./gold-arena.js');
        game.arenaReady = arena.then(module => module?.goldArena($('[data-stage]'))).catch(() => { arena = null; });
    }

    function award(game, i, withoutCard) {
        const before = current();
        if (game.picks.length === 7) game.before = before;
        const slug = game.picks[i];
        if (withoutCard || !earned(game, i) || has(before, slug)) return false;
        measure('animal_kept');
        if (bears.animals.includes(slug)) {
            const n = wonOf(bears, before) + game.picks.filter((s, j) => bears.animals.includes(s) && !has(before, s) && earned(game, j)).length;
            if (n === 1 || n === 2 || n === 5) measure(n === 1 ? 'bear_first' : n === 2 ? 'bear_second' : 'bear_all');
        }
        if (!i && game.goal?.set.animals.includes(slug)) measure('chase_won');
        // A round only counts once it's over. Somebody's very first animal says so.
        return Object.keys(before).some(hasCard) || game.picks.some((s, j) => j < i && hasCard(s) && earned(game, j)) ? true : 'first';
    }

    function before(game) {
        // An account's replay can arrive before its record, on a second device.
        if (!game.practice && mask && !game.before && !game.z) {
            const here = savedGame(today);
            if (here?.saved && here.picks.join() === game.picks.join()) {
                game.z = mask;
                try { localStorage.setItem(saveKey(today), JSON.stringify({ ...here, z: mask })); } catch { /* already saved on the server */ }
            }
        }
        return game.before || together(server, deviceRecord('D' + game.day).kept);
    }
    function include(after) {
        local = together(deviceRecord().kept, after);
        preload();
    }
    return { intro, start, award, before, include, current, refresh, already };
}
