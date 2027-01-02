import '../styles/ja-talk.css';
import words from '../../../data/rare/abroad/ja/talk.json';
import { COUNTED } from '../lib/counted.mjs';
import { messages, request, talkDraft } from '../lib/ja-talk.mjs';
import { say } from '../lib/tongue.mjs';
import { measure } from './analytics.js';
import { authApi, escapeHtml as esc, scoreVisitor } from './site.js';

COUNTED.add('ja_talk_seen').add('ja_talk_tap').add('ja_talk_line').add('ja_talk_line_post');
const relative = new Intl.RelativeTimeFormat('ja');
const prompt = words["How were today's seven?"];
const failed = words['Could not send. Try again.'];
// The game's existing heart, outlined until tapped.
const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C6.3 16.5 2.6 13 2.6 8.9 2.6 6 4.8 4 7.4 4c1.9 0 3.6 1 4.6 2.6C13 5 14.7 4 16.6 4c2.6 0 4.8 2 4.8 4.9 0 4.1-3.7 7.6-9.4 11.6z"/></svg>';

function ago(time) {
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return words['Just now'];
    if (minutes < 60) return relative.format(-minutes, 'minute');
    if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour');
    return relative.format(-Math.floor(minutes / 1440), 'day');
}

// A small native dialog keeps focus in the menu and returns it to the same comment after Cancel.
function menu(post, remove, report) {
    const box = document.createElement('dialog');
    box.className = 'jt-menu';
    box.setAttribute('aria-labelledby', 'jt-question');
    const item = key => `<button type="button" class="btn" data-act="${key}">${words[key]}</button>`;
    const canDelete = post.mine || ['admin', 'moderator'].includes(window.ABS_USER?.role);
    box.innerHTML = `<h3 id="jt-question">${words.Menu}</h3>${item('Report')}${canDelete ? item('Delete') : ''}${item('Cancel')}`;
    box.querySelector('[data-act=Report]').disabled = Boolean(post.reported);
    let chosen;
    box.onclick = event => {
        const action = event.target.dataset.act;
        if (!action) return;
        if (action === 'Cancel') return box.close();
        if (!chosen) {
            chosen = action;
            box.querySelector('h3').textContent = words[action + ' this comment?'];
            for (const button of box.querySelectorAll('button')) button.hidden = ![action, 'Cancel'].includes(button.dataset.act);
            box.querySelector('[data-act=Cancel]').focus();
            return;
        }
        box.close();
        if (action === 'Delete') remove();
        else report();
    };
    box.onclose = () => box.remove();
    document.body.append(box);
    box.showModal();
}

export function openTalk(host, day, line, prefix = 'ja-rare') {
    if (host.hidden || (host.firstChild && host.dataset.day === String(day))) return;
    host.dataset.day = day;
    const topic = prefix + '-' + day;
    const draft = talkDraft(day);
    const root = document.createElement('section');
    root.className = 'jt';
    root.setAttribute('aria-labelledby', 'jt-heading');
    root.innerHTML = `<h2 id="jt-heading">${words.Comments}</h2>
        <form class="answer">
            <textarea rows="2" aria-label="${prompt}" placeholder="${prompt}"></textarea>
            <button type="submit" class="btn btn-gold">${words.Send}</button>
        </form>
        <p role="status"></p>
        <div class="jt-list"></div>
        <p class="jt-empty" hidden>${words['No comments yet. Be the first.']}</p>
        <p class="jt-error" role="alert"></p>
        <button type="button" class="btn jt-more" hidden>${words['More comments']}</button>`;
    host.replaceChildren(root);
    const form = root.querySelector('form'), field = form.querySelector('textarea'), send = form.querySelector('button');
    const list = root.querySelector('.jt-list'), more = root.querySelector('.jt-more'), empty = root.querySelector('.jt-empty');
    const status = root.querySelector('[role=status]'), error = root.querySelector('[role=alert]');
    const seen = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
            seen.disconnect();
            measure('ja_talk_seen');
        }
    });
    seen.observe(root);
    field.addEventListener('focus', () => measure('ja_talk_tap'), { once: true });
    const center = () => {
        if (document.activeElement !== field) return;
        form.scrollIntoView({ block: 'center' });
        // Safari can shrink only the visual viewport while .screen keeps its full height.
        const view = window.visualViewport;
        if (!view) return;
        const bottom = form.getBoundingClientRect().bottom - (view.offsetTop + view.height) + 12;
        if (bottom > 0) form.closest('.screen')?.scrollBy(0, bottom);
    };
    field.addEventListener('focus', () => {
        center();
        window.visualViewport?.addEventListener('resize', center);
    });
    field.addEventListener('blur', () => window.visualViewport?.removeEventListener('resize', center));
    const restore = draft.read();
    if (restore) {
        field.value = restore;
        requestAnimationFrame(() => {
            if (!root.isConnected || host.hidden) return;
            form.scrollIntoView({ block: 'center' });
            send.focus({ preventScroll: true });
        });
    }
    field.addEventListener('input', () => {
        status.textContent = '';
        if (restore || draft.read()) draft.write(field.value);
    });
    async function join(message) {
        if (!draft.write(field.value)) {
            status.textContent = failed;
            return;
        }
        try {
            const { joinHere } = await import('./ja-join.js');
            await joinHere(undefined, message);
        } catch { status.textContent = failed; }
    }

    let before = '', loading = false;
    const known = new Set();
    // The line under the buttons: one comment, or the question as long as there is none, and the way down to the rest.
    const viaLine = 'abs:talk-line';
    function front(post) {
        if (!line) return;
        line.dataset.post = post?.id || '';
        line.querySelector('span').textContent = post?.text || prompt;
    }
    front();
    if (line) line.onclick = () => {
        measure('ja_talk_line');
        try { sessionStorage.setItem(viaLine, day); } catch { /* no storage */ }
        if (!known.size) return field.focus();
        root.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    function add(post, first = false) {
        if (known.has(post.id)) return;
        known.add(post.id);
        const row = document.createElement('article');
        row.dataset.id = post.id;
        const name = post.mine ? words.You : post.name || say('Player');
        const title = 'jt-' + post.id;
        row.setAttribute('aria-labelledby', title);
        row.innerHTML = `<header>${post.picture ? `<img src="/images/animals/v/${esc(post.picture)}-128.webp" loading="lazy" width="32" height="32" alt="">` : ''}
            <bdi id="${esc(title)}">${esc(name)}</bdi><time>${ago(post.time)}</time></header>
            <button class="jt-like" type="button">${heart}<span></span></button>
            <button class="jt-dots" type="button" aria-haspopup="dialog" aria-label="${words.Menu}">···</button>
            <p dir="auto">${esc(post.text)}</p><small role="status"></small>`;
        const like = row.querySelector('.jt-like'), dots = row.querySelector('.jt-dots'), note = row.querySelector('small');
        function paint({ hearts, hearted }) {
            like.setAttribute('aria-pressed', String(hearted));
            like.setAttribute('aria-label', words.Like + ' ' + hearts);
            like.querySelector('span').textContent = hearts;
        }
        paint(post);
        like.onclick = async () => {
            if (!window.ABS_USER) return join();
            like.disabled = true;
            const answer = await request('?id=' + post.id, 'PATCH', { action: 'upvote' });
            like.disabled = false;
            note.textContent = answer.success ? '' : words[messages[answer.code]] || failed;
            if (answer.success) paint(answer);
        };
        async function remove() {
            const answer = await request('?id=' + post.id, 'DELETE');
            if (!answer.success) { note.textContent = failed; return; }
            const next = row.nextElementSibling || row.previousElementSibling;
            row.remove();
            if (line?.dataset.post === post.id) front();
            empty.hidden = Boolean(list.childElementCount || before);
            (next?.querySelector('.jt-dots') || send).focus();
            status.textContent = words['Deleted.'];
        }
        const mark = 'abs:reported:' + post.id;
        try { if (!window.ABS_USER && sessionStorage.getItem(mark)) post.reported = true; } catch { /* no storage */ }
        async function report() {
            const result = await authApi('report', { method: 'POST', body: { type: 'comment', id: post.id } });
            if (!result.ok || !result.body.success) {
                note.textContent = result.status === 429 ? words[messages.slow] : failed;
                return;
            }
            post.reported = true;
            if (line?.dataset.post === post.id) front();
            // Direct GETs omit the report cookie. Keep this guest's receipt in this tab as well.
            try { if (!window.ABS_USER) sessionStorage.setItem(mark, '1'); } catch { /* server still has the report */ }
            note.textContent = words['Thanks, we will look at it.'];
        }
        dots.onclick = () => menu(post, remove, report);
        if (first) list.prepend(row);
        else list.append(row);
        empty.hidden = true;
    }

    async function read() {
        if (loading) return;
        loading = more.disabled = true;
        await scoreVisitor;
        const page = await request('?topic=' + topic + '&clock=' + new Date().getTimezoneOffset() +
            (before ? '&limit=30&before=' + encodeURIComponent(before) : '&limit=8'));
        loading = more.disabled = false;
        if (!Array.isArray(page.data)) {
            error.textContent = words['Could not load comments. Try again.'];
            more.hidden = false;
            return;
        }
        error.textContent = '';
        for (const post of page.data) add(post);
        if (page.line) front(page.line);
        before = page.before;
        more.hidden = !before;
        empty.hidden = Boolean(list.childElementCount);
    }
    more.onclick = read;
    form.onsubmit = async event => {
        event.preventDefault();
        if (send.disabled) return;
        if (!field.value.trim()) { field.focus(); status.textContent = prompt; return; }
        send.disabled = true;
        send.textContent = words['Sending...'];
        status.textContent = '';
        try {
            await scoreVisitor;
            if (!window.ABS_USER) return await join(words['Pick a name first, then send.']);
            const content = field.value;
            draft.write(content);
            const answer = await request('', 'POST', { topic, content });
            if (!answer.data) {
                status.textContent = (words[messages[answer.code]] || failed).replace('{n}', '80');
                return;
            }
            if (field.value === content) field.value = '';
            draft.write(field.value);
            add(answer.data, true);
            if (!line?.dataset.post) front(answer.data);
            try { if (sessionStorage.getItem(viaLine) === String(day)) measure('ja_talk_line_post'); } catch { /* no storage */ }
            status.textContent = words['Your comment is up.'];
        } finally {
            send.disabled = false;
            send.textContent = words.Send;
        }
    };
    read();
}
