// The host awards every line. A phone can check a spelling but never awards itself points.
import boards from '../../../data/boards.json';
import { commonReader, question, reaction } from '../lib/common-chat.mjs';
import { boardId, myLines } from '../lib/common-room.mjs';
import { sendable } from '../lib/rare-chat.mjs';
import { file, names } from './rare-card.js';
import { sfx } from './sfx.js';

const read = commonReader(names, boards, (id) => file(`traits/${id}`));
const nth = (n) => `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10] || 'th'}`;

export function makeCommon({ box, send, leave }) {
    const $ = (key) => box.querySelector(`[data-common-${key}]`);
    let at, timer, sent, shown = '', history = [];
    const says = (words) => { $('says').textContent = words; };
    async function answer(typed) {
        const mine = at;
        const { id, now } = mine;
        try {
            const got = await read(id, typed);
            if (mine !== at || now.step !== 'vote') return;
            if (!got.name && got.is !== 'pig') { says('Try another animal.'); return; }
            // Send only a board or dictionary name, never the sentence someone typed.
            const slug = sendable(boards[id].top[got.rank - 1]?.[0] || got.name || 'pig');
            if (!slug || sent.has(slug)) { says('Try another animal.'); return; }
            sent.set(slug, got);
            says('Sending…');
            send(now.round, slug);
        } catch { if (mine === at) says('No connection. Try again.'); }
    }
    function submit() {
        const typed = $('text').value.trim();
        $('text').value = '';
        if (typed && at?.now.step === 'vote') answer(typed);
    }
    $('form').addEventListener('submit', (event) => { event.preventDefault(); submit(); });
    $('leave').addEventListener('click', leave);
    function tick() {
        const left = Math.max(0, Math.ceil((at.ends - Date.now()) / 1000));
        $('clock').textContent = left;
        if (left) return;
        clearInterval(timer);
        submit();
        $('form').hidden = true;
        $('card').hidden = false;
        $('card').textContent = 'Time’s up. Watch the board.';
    }
    return {
        draw({ now, ends, mine, me }) {
            const key = [now.match, now.round, now.step, now.slug].join(':');
            if (key === shown) {
                if (now.step === 'vote') at.ends = ends;
                return;
            }
            shown = key;
            clearInterval(timer);
            const id = boardId(now.slug);
            const known = Object.hasOwn(boards, id);
            if (at?.now.match !== now.match) history = [];
            at = { now, ends, id };
            $('me').textContent = me.name;
            $('turn').textContent = known ? `Board ${now.round + 1} of 3` : 'Common Spawn';
            $('leave').hidden = known && now.step !== 'over';
            $('stay').textContent = '';
            $('form').hidden = true;
            $('card').hidden = false;
            if (known && now.step === 'vote') {
                sent = new Map();
                $('text').value = '';
                $('ask').textContent = question(id, boards[id]);
                $('form').hidden = false;
                $('card').hidden = true;
                says('');
                timer = setInterval(tick, 200);
                tick();
                sfx.whoosh();
            } else if (known && now.step === 'result') {
                const lines = myLines(now.used, me.name).map((rank) => `#${rank} ${boards[id].top[rank - 1][0]}`);
                history[now.round] = lines.length ? `Board ${now.round + 1}: ${lines.join(', ')}` : '';
                $('card').textContent = lines.length ? `You found ${lines.join(', ')}.` : 'No lines this time.';
            } else if (known && now.step === 'over') {
                const [tens, place] = mine || [];
                const result = place ? `You finished ${nth(place)} of ${now.people} with ${tens * 10} points.` : 'You didn’t find a line this round.';
                $('card').textContent = [result, ...history.filter(Boolean)].join(' ');
                $('stay').textContent = 'Stay here for the next round.';
            } else $('card').textContent = `You’re ${me.name}. When the board opens, type animals here.`;
        },
        took(round, slug) {
            if (at?.now.step !== 'vote' || at.now.round !== round) return;
            const got = sent.get(slug);
            if (!got) return;
            says(got.rank <= 10 && got.rank ? `${boards[at.id].top[got.rank - 1][0]} sent. Watch the board!` : reaction(at.id, got));
        },
        stays(why) {
            if (at?.now.step !== 'over') return false;
            $('stay').textContent = why;
            return true;
        },
        stop() { clearInterval(timer); at = null; shown = ''; }
    };
}
