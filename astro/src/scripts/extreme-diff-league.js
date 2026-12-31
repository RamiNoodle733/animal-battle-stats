import { blocked } from './check-field.js';
import { badgeAttrs, medal } from '../lib/prize.mjs';
import { rankedName } from './player-link.js';
import { person } from './person.js';
// The leagues somebody is in (lib/leagues.js, lib/league.mjs), on Extreme Diff's start and score screens: one table for a
// group of friends, every day. A guest is known by a key that stays in this browser. The rows look like the rivals'
// (styles/rivals.css), the rest is in styles/league.css. Rare Spawn has the same leagues, with tables of its own (scripts/rare-spawn.js).
import { FACES, LONG, inView, placed, scoreIn, standings, tableWords } from '../lib/league.mjs';
import { say } from '../lib/tongue.mjs';
import { packGrades, unpackGrades } from '../../../lib/extreme-pay.mjs';
import { measure } from './analytics.js';
import { authApi, escapeHtml as esc, toast, visitor } from './site.js';
import { sfx } from './sfx.js';

const KEPT = 'abs:leagues';
const SHOWN = 10; // rows on the score screen, until somebody asks for the rest
const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// What the tables need to know about the game they are for.
const EXTREME = {
    kind: 'extreme', seen: 'seen', event: 'league', home: '/extreme-diff', at: '/league/',
    screens: ['intro', 'over'],
    number: (day) => day, // the days counted from 0
    send: ({ day, picks }) => ({ day, picks }), // what the server needs of a finished game
    grades: (game) => packGrades(game.grades),
    looks: (grades) => unpackGrades(grades).map((grade) => `g-${grade}`), // a class for each square of a day
    invite: (league) => say('Seven animal fights a day, the same for all of us. Get into “{league}” and beat me.', { league }),
    query: (table, day) => `?d=${day + 1}&n=${table.rows.filter((row) => row.today).length}` // with the day in it, a chat app draws a new picture every day (server/player-links.js)
};

// today(): the day on screen. animalOf(slug), animalNamed(name): an animal's row in the roster. finished(): today's finished game with its
// `score`, or null.
export function makeLeague({ root, today, animalOf, animalNamed, finished, game = EXTREME }) {
    const $ = (selector) => root.querySelector(selector);
    const [START, END] = game.screens;
    const LINK = new RegExp(`^${game.at}([\\w-]{7})/?$`); // as long as a code: /rare-spawn/unlimited is a page
    const touch = matchMedia('(pointer: coarse)');
    let link = LINK.exec(location.pathname)?.[1].toLowerCase() || null; // until they leave that league again
    const sheet = $('[data-league-sheet]');

    let kept = { key: null, codes: [], seen: [] };
    try { kept = { ...kept, ...JSON.parse(localStorage.getItem(KEPT)) }; } catch { /* storage is blocked, or what's in it is broken */ }
    let leagues = kept[game.seen] || []; // the tables as the server sends them. Until it has, the top of the ones last seen here ("old").
    let invite = null; // the table behind the link, for somebody who isn't in it yet
    let gone = false; // there is no such league
    let asking = Boolean(link);
    let open = link || kept.open || null;
    let view = 'today';
    let every = false; // all rows
    let editing = false;
    let leaving = false;
    let counted = false; // the score on screen is today's, not an extra round's
    let typed = kept.name || '';
    let animal = kept.animal || null;
    let account = null;
    let asked = 0;
    let askedAt = 0;

    // (while the one behind the link is on its way, none of the others stands in for it)
    const league = () => invite || leagues.find(({ code }) => code === open) || (asking && link ? null : leagues[0]) || null;
    // The animal beside their name: the one from last time, from their account, or any.
    const chosen = () => (animal ||= animalNamed(account?.profileAnimal)?.s || FACES[Math.floor(Math.random() * FACES.length)]);

    /* ---------------------------------------------------------------- the server */

    const old = ({ code, name, count, you, rows }) => ({ code, name, count, you, old: true, rows: inView(rows, 'today').filter((row, index) => index < 3 || row.id === you).map((row) => ({ ...row, face: animalOf(row.animal)?.i || row.face })) });
    function remember(more = {}) {
        Object.assign(kept, more, { codes: leagues.map(({ code }) => code), [game.seen]: leagues.map(old) });
        try { localStorage.setItem(KEPT, JSON.stringify(kept)); } catch { /* storage is blocked: it lasts as long as the page */ }
    }
    // Today's finished game goes along, so it stands in every table. Answers what the server said, or { why }.
    async function ask(more = {}) {
        kept.key ||= newKey();
        const turn = asked += 1;
        askedAt = Date.now();
        const mine = finished();
        const { ok, body } = await authApi('league', { method: 'POST', body: { key: kept.key, codes: kept.codes, ...(link && { look: link }), ...(mine && { game: game.send(mine) }), ...(game !== EXTREME && { kind: game.kind }), ...more } });
        if (!ok) return { why: body.why || 'failed' };
        if (!more.do && turn !== asked) return {}; // something newer is on its way
        const { data } = body;
        const had = kept.codes.length > 0;
        leagues = data.leagues;
        if (!more.do && link) {
            invite = data.look;
            gone = !invite && !leagues.some(({ code }) => code === link);
        }
        if (had || leagues.length) remember();
        return data;
    }
    let running = null;
    const refresh = () => (running ||= visitor.then(async (user) => {
        account = user;
        if (user && !typed) typed = (user.displayName || user.username || '').slice(0, LONG.name);
        if (link || kept.codes.length || user) await ask();
    }).finally(() => { running = null; asking = false; draw(); }));
    const inAll = () => leagues.length > 0 && !invite && leagues.every((table) => !table.old && table.day === today() && table.rows.find(({ id }) => id === table.you)?.today);

    const why = (reason) => ({
        name: say('Pick another name.'),
        taken: say('Somebody here has that name. Add something to it.'),
        full: say('This league is full.'),
        gone: say('This league doesn’t exist'),
        many: say('That’s a lot of leagues for one day. Try again tomorrow.')
    }[reason] || say('That did not work. Try again.'));

    /* ---------------------------------------------------------------- the rows */

    function face(row) {
        const portrait = person(row.person, 'rival', animalOf(row.animal)?.i || row.face || '');
        if (!row.person?.prestige) return portrait;
        const { level, prestige } = row.person;
        return `<span class="xl-player">${portrait}<span class="lvl" ${badgeAttrs(level, prestige, say)}>${Number(level)}</span></span>`;
    }
    const strip = (looks) => `<i class="rv-strip" aria-hidden="true">${looks.map((look) => `<i class="${look}"></i>`).join('')}</i>`;
    const about = (row, which) => (which === 'today' ? (row.today ? strip(game.looks(row.today.grades)) : '')
        : which === 'week' ? strip(Array.from({ length: 7 }, (_, day) => (row.on & (1 << day) ? 'g-extreme' : 'xl-off')))
        : `${say('Days played')}: ${row.played}`);
    const nameField = () => `<input name="name" value="${esc(typed)}" aria-label="${say('Nickname')}" placeholder="${say('Nickname')}" maxlength="${LONG.name}" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="go" required />`;
    const faceButton = () => `<button class="xl-face" type="button" data-league-face aria-label="${say('Change your animal')}" title="${say('Change your animal')}">${face({ animal: chosen() })}</button>`;
    function rowHtml(row, table, which) {
        const you = row.id === table.you;
        const score = table.old ? null : scoreIn(row, which);
        const place = `<i class="xl-place">${medal((!table.old && row.place[which]) || '')}</i>`;
        const end = score === null ? `<em>${table.old ? '…' : say(you ? 'Your turn' : 'Not yet')}</em>` : `<strong>${score}</strong>`;
        if (row.guest) return `<li class="is-me"><span class="rv-row xl-new">${place}${faceButton()}${nameField()}${score === null ? '' : end}</span></li>`;
        const under = table.old ? '' : about(row, which);
        const last = editing && table.yours && !you ? `<button class="rv-away" type="button" data-league-out="${esc(row.id)}" aria-label="${say('Take {name} out', { name: esc(row.name) })}">×</button>` : end;
        return `<li class="${you ? 'is-me' : ''}"><span class="rv-row">${place}${face(row)}<span class="rv-who"><b>${rankedName(row.person || {}, esc(row.name))}</b>${under ? `<small>${under}</small>` : ''}</span>${last}</span></li>`;
    }
    // The best `most` rows, and this person's own.
    function top(rows, you, which, most) {
        const all = inView(rows, which);
        const shown = all.slice(0, most);
        const own = all.find(({ id }) => id === you);
        if (own && !shown.includes(own)) shown.splice(-1, 1, own);
        return shown;
    }

    /* ---------------------------------------------------------------- the two screens */

    function drawDare() {
        const node = $('[data-league-dare]');
        node.hidden = !link || (!asking && !invite && !gone);
        if (node.hidden) return;
        const [best] = invite ? inView(invite.rows, 'today') : [];
        const [name, line] = invite ? [esc(invite.name), best?.today ? say('{name} leads today. Beat that.', { name: esc(best.name) }) : say('Nobody has played today. Go first.')]
            : gone ? [say('This league doesn’t exist'), say('Check the link, or play without it.')]
            : [say('Your friends’ league'), say('Getting the table…')];
        node.innerHTML = `${best ? face(best) : ''}<span><b>${name}</b>${line}</span>${best?.today ? `<strong>${best.today.score}</strong>` : ''}`;
    }

    // Somebody in a league has seen the worked example. In its place, and as tall, stands today's table.
    function drawIntro() {
        const table = invite ? null : league();
        const example = $('[data-example]');
        const lobby = $('[data-league-lobby]');
        if (table && lobby.hidden && example?.offsetHeight) lobby.style.minHeight = `${example.offsetHeight}px`;
        root.classList.toggle('leagued', Boolean(table));
        lobby.hidden = !table;
        $('[data-league-new]').hidden = Boolean(table || link || !animalOf(FACES[0]));
        if (table) {
            const room = innerHeight < 600 ? 2 : innerHeight < 720 ? 3 : 4;
            lobby.innerHTML = `<h2>${esc(table.name)}</h2><ol class="rv-list">${top(table.rows, table.you, 'today', room).map((row) => rowHtml(row, table, 'today')).join('')}</ol>${table.count === 1 && !table.old ? `<button class="btn btn-sm" type="button" data-league-send>${say('Send the link to your friends')}</button>` : ''}`;
        }
        drawDare();
    }

    function drawOver() {
        const box = $('[data-league]');
        const table = counted ? league() : null;
        box.hidden = !table;
        root.classList.toggle('tabled', Boolean(table));
        const card = $('[data-league-card]');
        card.hidden = Boolean(table) || !counted || asking;
        if (game === EXTREME && !card.hidden && !card.querySelector('a')) {
            card.insertAdjacentHTML('beforeend', '<a class="xd-link" href="/make-a-round" style="grid-column:1/-1;justify-content:center;min-height:44px">Or make your own round</a>');
        }
        if (!table) return;
        // Somebody who came by the link sees where they'd stand, and their row waits for a name.
        const joining = Boolean(invite);
        if (joining && box.contains(document.activeElement) && document.activeElement.matches('input')) return;
        const mine = finished();
        const own = joining && standings([{ id: 'you', name: '', animal: chosen(), days: mine ? [[today(), mine.score, game.grades(mine)]] : [], sum: mine?.score || 0, played: mine ? 1 : 0 }], today())[0];
        const rows = joining ? placed([...table.rows, { ...own, guest: true }]) : table.rows;
        const you = joining ? 'you' : table.you;
        const shown = every ? inView(rows, view) : top(rows, you, view, SHOWN);
        $('[data-league-name]').textContent = table.name;
        for (const tab of box.querySelectorAll('[data-league-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.leagueView === view));
        const others = $('[data-league-others]');
        others.hidden = joining || leagues.length < 2;
        others.innerHTML = others.hidden ? '' : leagues.map(({ code, name }) => `<button type="button" data-league-open="${code}" aria-pressed="${code === table.code}">${esc(name)}</button>`).join('');
        $('[data-league-rows]').innerHTML = shown.map((row) => rowHtml(row, { ...table, you }, view)).join('')
            + (rows.length > shown.length ? `<li><button class="xd-link" type="button" data-league-every>${say('See {n} more', { n: rows.length - shown.length })}</button></li>` : '');
        const best = table.last?.names.join(', ');
        const link_ = (name, words) => `<button class="xd-link" type="button" data-league-${name}>${words}</button>`;
        $('[data-league-foot]').innerHTML = joining ? `<p>${say('A nickname is enough. Everyone with the link can see it.')}</p><p class="xl-say" role="status" data-league-say></p><button class="btn btn-gold btn-lg" type="submit">${say('Join {league}', { league: esc(table.name) })}</button>`
            : leaving ? `<p>${say('Leave this league? Your points in it are gone then.')}</p><p>${link_('leave', say('Leave'))}${link_('stay', say('Not now'))}</p>`
            : (table.last && view === 'week' ? `<p>${say('Last week {name} won with {n} points.', { name: esc(best), n: table.last.points })}</p>` : '')
            + `<button class="btn btn-gold btn-lg" type="button" data-league-send>${table.count > 1 ? say('Send it to your league') : say('Send the link to your friends')}</button>`
            + `<p class="xl-say" role="status" data-league-say></p>`
            + (window.ABS_AUTH === 'user' ? '' : `<p>${say('Your place is only in this browser. A <a>free account</a> keeps it everywhere.').replace('<a>', '<a href="/signup">')}</p>`)
            + `<p>${link_('start', say('Start another league'))}${table.yours && table.count > 1 ? link_('edit', editing ? say('Done') : say('Take somebody out')) : ''}${link_('leaving', say('Leave'))}</p>`;
    }

    const draw = () => (root.dataset.phase === START ? drawIntro() : root.dataset.phase === END && drawOver());

    /* ---------------------------------------------------------------- sending */

    const address = (table) => `${location.origin}${game.at}${table.code}`;
    async function send(table) {
        const words = table.count > 1 && table.rows.some((row) => row.today) ? tableWords(table, game.number(today()), say) : game.invite(table.name);
        const url = address(table) + game.query(table, today());
        if (navigator.share && touch.matches) {
            try {
                await navigator.share({ text: words, url });
                measure('share', { method: 'native', content_type: game.event });
                return;
            } catch (error) { if (error?.name === 'AbortError') return; }
        }
        try {
            await navigator.clipboard.writeText(`${words}\n${url}`);
            toast(say('Copied. Paste it into your group chat.'));
            measure('share', { method: 'copy', content_type: game.event });
        } catch { ready(table); } // the link stands there to be copied by hand
    }

    /* ---------------------------------------------------------------- starting one */

    const label = sheet.getAttribute('aria-labelledby');
    function starting() {
        sheet.setAttribute('aria-labelledby', label);
        $('[data-league-ready]').hidden = true;
        const form = $('[data-league-make]');
        form.hidden = false;
        form.elements.name.value = typed;
        $('[data-league-you]').innerHTML = faceButton();
        form.querySelector('[data-league-say]').textContent = '';
        if (!sheet.open) sheet.showModal();
        form.elements.title.focus();
    }
    // The link is what a new league needs next.
    function ready(table) {
        $('[data-league-make]').hidden = true;
        $('[data-league-ready]').hidden = false;
        const heading = $('[data-league-ready-name]');
        heading.textContent = table.name;
        heading.id = label + '-ready';
        sheet.setAttribute('aria-labelledby', heading.id);
        $('[data-league-link]').textContent = address(table).replace(/^https?:\/\//, '');
        if (!sheet.open) sheet.showModal();
    }
    // Answers whether it worked. When it didn't, the form says why.
    async function enter(form, more, event) {
        const button = form.querySelector('[type="submit"]');
        if (more.title && await blocked(form.elements.title, more.title)) return false;
        if (await blocked(form.elements.name) || button.disabled) return false;
        typed = form.elements.name.value.trim();
        if (!typed) { form.elements.name.focus(); return false; }
        button.disabled = true;
        const answer = await ask({ ...more, name: typed, animal: chosen() });
        button.disabled = false;
        if (answer.why) {
            form.querySelector('[data-league-say]').textContent = why(answer.why);
            if (['name', 'taken'].includes(answer.why)) form.elements.name.focus();
            return false;
        }
        open = answer.code;
        invite = null;
        remember({ name: typed, animal, open });
        measure(event);
        return true;
    }
    $('[data-league-make]').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!await enter(form, { do: 'start', title: form.elements.title.value }, `${game.event}_start`)) return;
        form.elements.title.value = '';
        sfx.select();
        ready(league());
        draw();
    });
    $('[data-league-join]').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!invite) return;
        document.activeElement?.blur();
        if (!await enter(event.currentTarget, { do: 'join', code: invite.code }, `${game.event}_join`)) return;
        sfx.win();
        drawOver();
        $('[data-league-foot] [data-league-send]').focus({ preventScroll: true });
    });
    root.addEventListener('input', ({ target }) => {
        if (!target.closest('[data-league-join], [data-league-make]')) return;
        if (target.name === 'name') typed = target.value;
        if (['title', 'name'].includes(target.name)) blocked(target);
    });

    root.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const { leagueView, leagueOpen, leagueOut } = button.dataset;
        const has = (name) => name in button.dataset;
        if (leagueView) { view = leagueView; drawOver(); $(`[data-league-view="${view}"]`).focus(); }
        else if (leagueOpen) { open = leagueOpen; every = editing = leaving = false; remember({ open }); drawOver(); }
        else if (has('leagueEvery')) { every = true; drawOver(); }
        else if (has('leagueNew') || has('leagueStart')) starting();
        else if (has('leagueSend')) send(league());
        else if (has('leagueFace')) {
            animal = FACES[(FACES.indexOf(chosen()) + 1) % FACES.length];
            for (const each of root.querySelectorAll('[data-league-face]')) each.innerHTML = face({ animal });
            sfx.tick();
        } else if (has('leagueEdit')) { editing = !editing; drawOver(); }
        else if (has('leagueLeaving') || has('leagueStay')) { leaving = has('leagueLeaving'); drawOver(); }
        else if (has('leagueLeave') || leagueOut) {
            button.disabled = true;
            const answer = await ask(leagueOut ? { do: 'out', code: league().code, id: leagueOut } : { do: 'leave', code: league().code });
            leaving = false;
            if (answer.why) toast(why(answer.why));
            else if (link && !leagueOut) { link = null; history.replaceState(null, '', game.home); }
            drawOver();
        }
    });
    sheet.addEventListener('close', () => {
        if (root.dataset.phase === END && !$('[data-league-ready]').hidden) $('[data-league]').scrollIntoView({ block: 'center' });
    });

    // A tab somebody comes back to after a while: the others may have played.
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && (link || kept.codes.length) && game.screens.includes(root.dataset.phase) && Date.now() - askedAt > 60000) refresh();
    });

    if (link) measure(`${game.event}_link`);
    drawIntro();
    refresh();

    return {
        intro: drawIntro,
        start: starting,
        async open() {
            if (running) await running;
            const table = league();
            if (!table) return starting();
            ready(table);
            const scores = document.createElement('ol');
            scores.className = 'rv-list';
            scores.innerHTML = inView(table.rows, 'today').map(row => rowHtml(row, table, 'today')).join('');
            $('[data-league-ready-name]').after(scores);
            sheet.addEventListener('close', () => scores.remove(), { once: true });
        },
        // The score screen is up, with today's game or an extra round (which counts for nothing). The tables may not have it yet.
        over(todays) {
            counted = todays;
            every = editing = leaving = false;
            drawOver();
            if (!counted || (!link && !kept.codes.length) || inAll()) return;
            if (running) running.then(refresh); else refresh();
        },
        invited: () => Boolean(link) && !gone,
        // Today's scores of the others, for the one to beat while playing.
        scores: () => { const table = league(); return !table || table.old ? [] : table.rows.filter((row) => row.today && row.id !== table.you).map((row) => row.today.score); }
    };
}
