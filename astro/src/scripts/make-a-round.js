import { blocked, watch } from './check-field.js';
import pools from '../../../data/extreme-diff-fighters.json';
import { ROUNDS } from '../lib/extreme-diff.mjs';
import { dealSet } from '../lib/extreme-sets.mjs';
import { opponents, closeWins } from '../lib/own-round.mjs';
import { escapeHtml as esc, scoreVisitor } from './site.js';
import { makePicker } from './extreme-diff-picker.js';
import { $, root, message, engine, device, remember, roster, photo, share, call, count } from './own-round.js';

const pool = opponents(pools);
const slots = $('[data-slots]');
const form = $('[data-make]');
const input = form.elements.namedItem('name');
watch(input);
const surprise = $('[data-surprise]');
const picked = [];
let code;
let account;
let busy = false;

function historyOf(rounds, bySlug) {
    $('[data-mine]').hidden = !rounds.length;
    $('[data-history]').innerHTML = rounds.map(({ code, slugs, count, lead }) => `
        <article>
            <a class="own-photos" href="/round/${code}">${slugs.map(s => photo(bySlug.get(s))).join('')}</a>
            <p>${count ? count + (count === 1 ? ' person' : ' people') + ' played' : 'Nobody has played it yet'}${lead ? ' · Best: ' + esc(lead.name) + ' ' + lead.score : ''}</p>
            <button class="btn btn-white" data-send="${code}">Send it again</button>
            <p role="status"></p>
        </article>`).join('');
}

function error(error) {
    message.textContent = error.message;
    const link = document.createElement('a');
    if (import.meta.env.PUBLIC_ABS_VIP === 'on' && error.why === 'vip') {
        link.textContent = 'Keep going with VIP';
        link.href = '/vip?back=%2Fmake-a-round';
    } else if (error.why === 'guest') {
        link.textContent = 'Make a free account';
        link.href = '/signup?returnTo=%2Fmake-a-round';
    } else return;
    message.append(link);
}

function showAccount(name) {
    account = name;
    input.disabled = $('[data-guest]').hidden = Boolean(account);
    $('[data-account]').hidden = !account;
    $('[data-account]').textContent = account || '';
}

async function start() {
    count('own_open');
    const { animals, models, bySlug } = await roster();
    input.value = device.name || '';
    // A slow or unavailable history must not block picking or require a signed-in player to enter a nickname.
    scoreVisitor.then(user => { if (user && !account) showAccount(user.displayName || user.username); });
    const failure = $('[data-history-error]');
    const retry = failure.querySelector('button');
    let request = 0;
    async function loadHistory() {
        const current = ++request;
        retry.disabled = true;
        try {
            const mine = await call('mine');
            if (current !== request) return;
            showAccount(mine.account);
            historyOf(mine.rounds, bySlug);
            failure.hidden = true;
        } catch {
            if (current !== request) return;
            $('[data-mine]').hidden = failure.hidden = false;
            retry.disabled = false;
        }
    }
    retry.onclick = loadHistory;
    loadHistory();
    const counts = new Map();
    function wins(slug) {
        if (!counts.has(slug)) {
            const foe = pool.get(slug);
            const arenas = foe ? [foe.arena] : Object.keys(models);
            counts.set(slug, Math.max(...arenas.map(arena => closeWins(engine, models, { slug, arena }))));
        }
        return counts.get(slug);
    }

    const picker = makePicker(root, {
        // Keep an exact match first, even when the animal can't be picked.
        include: () => true,
        blocked(slug) {
            if (picked.includes(slug)) return 'Already picked. Pick another one.';
            if (pool.has(slug)) return '';
            const name = bySlug.get(slug).n;
            return wins(slug) ? name + " doesn't fight here. Pick another one." :
                'Nothing barely beats a ' + name + '. Pick another one.';
        },
        hint: () => picked.length ? 'Tap a photo to take it out.' : '',
        look() {},
        pick(slug) {
            if (busy || picked.length === ROUNDS) return;
            picked.push(slug);
            draw();
            if (!picker.touch()) (picked.length < ROUNDS ? $('[data-input]') : account ? form.querySelector('button') : input).focus();
        }
    });
    picker.load(animals);

    function draw() {
        code = null;
        input.readOnly = false;
        message.textContent = '';
        const full = picked.length === ROUNDS;
        slots.innerHTML = Array.from({ length: ROUNDS }, (_, i) => {
            const slug = picked[i];
            if (!slug) return '<li><span class="empty">' + (i + 1) + '</span></li>';
            const animal = bySlug.get(slug);
            const n = wins(slug);
            return `<li><button data-remove="${i}" aria-label="Remove ${esc(animal.n)}">${photo(animal)}
                <b>${esc(animal.n)}</b><small>${n} ${n === 1 ? 'animal beats' : 'animals beat'} it by a hair</small></button></li>`;
        }).join('');
        surprise.disabled = false;
        $('[data-pick]').hidden = surprise.hidden = full;
        form.hidden = !full;
        if (full) picker.close();
        else picker.open('Type any animal', { focus: false });
    }

    $('[data-panic]').remove();
    slots.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (busy || !button) return;
        const index = Number(button.dataset.remove);
        picked.splice(index, 1);
        draw();
        if (!picker.touch()) (slots.querySelectorAll('button')[index] || $('[data-input]')).focus();
    });
    surprise.onclick = () => {
        const foes = [...pool.values()].filter(foe => !picked.includes(foe.slug));
        const more = dealSet({ foes }, crypto.getRandomValues(new Uint32Array(1))[0], { secret: new Set(), ordinary: [] });
        picked.push(...more.slice(0, ROUNDS - picked.length).map(foe => foe.slug));
        draw();
        (account ? form.querySelector('button') : input).focus();
    };
    $('[data-history]').onclick = event => {
        const send = event.target.closest('[data-send]');
        if (send) share(send.dataset.send, undefined, send.nextElementSibling);
    };
    form.onsubmit = async event => {
        event.preventDefault();
        if (busy || picked.length !== ROUNDS || (!account && await blocked(input)) || busy) return;
        busy = true;
        const play = event.submitter?.value === 'play';
        const name = account ? undefined : input.value.trim();
        try {
            if (!code) {
                message.textContent = 'Making your round...';
                ({ code } = await call('make', { slugs: picked, name }));
                if (!account) remember({ name });
                count('own_made');
                input.readOnly = true;
                if (!play) loadHistory();
            }
            if (play) location.assign('/round/' + code);
            else await share(code);
        } catch (err) { error(err); }
        finally { busy = false; }
    };
    draw();
}

start().catch(error);
