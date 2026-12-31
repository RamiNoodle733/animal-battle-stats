// A viewer's phone while the stream plays Rare Spawn (scripts/rare-chat.js): the question, a box for as many animals as somebody can think
// of, and what each of theirs is worth. Who was first and who takes the round is on the stream. It runs a few seconds behind, and nobody
// wants to read it here before they see it there. join-room.js holds the line to the room and loads this once it's needed.
import { chatJudge, askOf, makeReader, sendable, wordsOf, wrong } from '../lib/rare-chat.mjs';
import { ASKS, SIZE, kindOf as grade } from '../lib/rare.mjs';
import { measure } from './analytics.js';
import { again, names, small } from './rare-card.js';
import { sfx } from './sfx.js';
import { escapeHtml as esc } from './site.js';
import { stepOf } from '../lib/rare-scale.mjs';

const KEPT = 'abs:rare-said'; // in this tab, so a reload in the middle of a question still knows them
const nth = (place) => `${place}${{ 1: 'st', 2: 'nd', 3: 'rd' }[place % 100 > 10 && place % 100 < 14 ? 0 : place % 10] || 'th'}`;
const original = makeReader(names);
const drive = makeReader(names, chatJudge);

// send(round, slug): one answer to the room. leave(): back to the code.
export function makeRare({ box, send, leave }) {
    const $ = (name) => box.querySelector(`[data-rare-${name}]`);
    let at = null; // { now, ends, mine, me }: where the round stands, and at the end this phone's points and place
    const miles = () => at?.now.slug?.startsWith('rare-m-');
    const read = (...args) => (miles() ? drive : original)(...args);
    const kindOf = value => (miles() ? stepOf : grade)(value);
    let shown = '';
    let said = []; // this question's animals: { name, points, photo, slug, sent }
    let asked = ''; // the question they belong to
    let answered = 0; // questions this phone had an answer to
    let ticking = 0;
    let done = false; // the time is up
    let ending = false; // they have seen on the stream who won

    const keep = () => { try { sessionStorage.setItem(KEPT, JSON.stringify({ asked, said })); } catch { /* storage is blocked, so a reload forgets them */ } };
    const says = (words) => { $('says').textContent = words; };
    function card(html) {
        $('form').hidden = Boolean(html);
        $('card').hidden = !html;
        $('card').innerHTML = html;
    }
    function drawSaid() {
        $('said').innerHTML = said.map(({ name, points, photo, sent }) => `<li class="rs-${kindOf(points).id}">${photo ? `<img src="${small(photo)}" width="60" height="46" alt="" />` : '<i></i>'}<span><b>${esc(name)}</b><small>${sent ? kindOf(points).name : 'Sending…'}</small></span><strong>+${points}</strong></li>`).join('');
    }

    /* ------------------------------------------------------------ an answer */

    // The next one goes out once the room has the one before. A line that dropped says its last one again by itself (room-link.js).
    function pump() {
        const next = said.findLast(({ sent }) => !sent);
        if (next && at.now.step === 'vote') send(at.now.round, next.slug);
    }
    // What the stream's page reads as the same animal: its own name, or what was typed for it.
    async function wayTo(id, name, typed) {
        for (const slug of [sendable(name), sendable(typed)]) if (slug && (await read(id, wordsOf(slug))).name === name) return slug;
        return null;
    }
    async function answer(typed) {
        const id = askOf(at.now.slug);
        const question = asked;
        let got, slug;
        try {
            got = await read(id, typed);
            if (got.is === 'yes') slug = await wayTo(id, got.name, typed);
        } catch { got = { is: 'offline' }; }
        if (question !== asked || at.now.step !== 'vote') return;
        if (got.is !== 'yes' || !slug) { says(wrong(id, typed, got)); sfx.error(); return; }
        if (said.some(({ name }) => name === got.name)) { says('You already said that one.'); return; }
        said.unshift({ name: got.name, points: got.points, photo: got.photo, slug, sent: false });
        if (said.length === 1) answered += 1;
        says('');
        keep();
        drawSaid();
        pump();
        again($('said'), 'hit');
        [sfx.select, sfx.countdown, sfx.hit, sfx.crit, sfx.ko][Math.min(4, ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(kindOf(got.points).id))]();
    }
    function tick() {
        const left = Math.max(0, Math.ceil((at.ends - Date.now()) / 1000));
        $('clock').textContent = left;
        if (left || done) return;
        // What was typed and not sent yet goes in by itself.
        done = true;
        clearInterval(ticking);
        const typed = $('text').value.trim();
        if (typed) answer(typed);
        card(`<p class="jr-big">Time’s up</p><p>${said.length || typed ? 'Watch the stream. Did anybody say yours first?' : 'You get the next one.'}</p>`);
    }

    /* ------------------------------------------------------------ a round, step by step */

    const STEPS = {
        wait() {
            [answered, ending, said, asked] = [0, false, [], ''];
            drawSaid();
            card(`<p class="jr-big">You’re <b>${esc(at.me.name)}</b></p><p>Stay on this page and watch the stream. When the first question comes up, you type your animals right here.</p><button class="xd-link" type="button" data-rare-leave>Leave the room</button>`);
        },
        vote() {
            const { now } = at;
            const [words] = ASKS[askOf(now.slug)];
            if (now.round === 0) [answered, ending] = [0, false];
            const question = `${now.match}:${now.round}:${now.slug}`;
            if (question !== asked) {
                let kept = null;
                try { kept = JSON.parse(sessionStorage.getItem(KEPT)); } catch { /* blocked, or broken */ }
                [asked, said] = [question, kept?.asked === question ? kept.said : []];
                $('text').value = '';
                navigator.vibrate?.(90); // they are looking at the stream, not at the phone
                sfx.go();
            }
            done = false;
            card('');
            says('');
            $('ask').textContent = words;
            $('drain').getAnimations().forEach((one) => one.cancel());
            $('drain').animate([{ transform: `scaleX(${Math.min(1, now.left / (now.seconds * 1000 || 1))})` }, { transform: 'scaleX(0)' }], { duration: Math.max(1, now.left), fill: 'forwards' });
            drawSaid();
            pump();
            clearInterval(ticking);
            ticking = setInterval(tick, 200);
            tick();
            if (!matchMedia('(pointer: coarse)').matches) $('text').focus({ preventScroll: true });
        },
        result() {
            clearInterval(ticking);
            card(`<p class="jr-big">Time’s up</p><p>${said.length ? 'Watch the stream. Did anybody say yours first?' : 'You get the next one.'}</p>`);
        },
        over() {
            clearInterval(ticking);
            if (ending) { theEnd(); return; }
            said = [];
            drawSaid();
            card('<p class="jr-big">That was the last question</p><button class="btn btn-gold btn-lg" type="button" data-rare-end>See how you did</button><p class="jr-soft">Let the stream show it first.</p>');
        }
    };
    function theEnd() {
        ending = true;
        const [points, place] = at.mine || [];
        card(`${place ? `<p class="jr-place"><span>You finished</span><b>${nth(place)}</b><span>${at.now.people > 1 ? `of ${at.now.people}, with` : 'with'} ${points} ${miles() ? 'miles' : 'points'}</span></p>` : miles() ? '<p class="jr-big">You didn’t get any miles this time</p>' : '<p class="jr-big">You didn’t get any points this time</p>'}<a class="btn btn-gold btn-lg" href="/rare-spawn">Play today’s ${SIZE} questions</a><p class="jr-soft">The same game on your own. Everybody gets the same ${SIZE}.</p><p class="jr-stay" data-rare-stay>Stay here for the next round.</p>`);
        if (!place) return;
        sfx.win();
        measure('room_finish', { rounds: answered, game: 'rare_spawn' });
    }

    $('form').addEventListener('submit', (event) => {
        event.preventDefault();
        const typed = $('text').value.trim();
        if (!typed || done) return;
        $('text').value = '';
        answer(typed);
    });
    $('text').addEventListener('input', () => { if (/[a-z]{2}/i.test($('text').value)) sendable($('text').value) && read(askOf(at.now.slug), $('text').value).catch(() => { /* submitting says so */ }); });
    $('card').addEventListener('click', ({ target }) => {
        if (target.closest('[data-rare-end]')) theEnd();
        else if (target.closest('[data-rare-leave]')) leave();
    });

    return {
        draw(next) {
            at = next;
            const { now, me } = at;
            const id = askOf(now.slug);
            const step = `${now.match}:${now.step}:${now.round}:${now.slug}`;
            $('me').textContent = me.name;
            $('turn').textContent = now.step === 'wait' ? '' : `${now.round + 1} of ${SIZE}`;
            if (step === shown) return;
            shown = step;
            (now.step === 'vote' && !id ? STEPS.wait : STEPS[now.step] || STEPS.wait)();
        },
        // The room has it.
        took(round, slug) {
            const one = round === at?.now.round && said.find((each) => each.slug === slug);
            if (!one || one.sent) return;
            one.sent = true;
            keep();
            drawSaid();
            pump();
        },
        // The room is gone. Somebody who reads how they did goes on reading.
        stays(why) {
            if (at?.now.step !== 'over') return false;
            if ($('stay')) $('stay').textContent = why;
            return true;
        },
        stop() { clearInterval(ticking); shown = ''; }
    };
}
