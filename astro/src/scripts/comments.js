import '../styles/comments.css';
import { blocked, watch } from './check-field.js';
import { draft, toast, showReward, loginHere, wayIn, visitor } from './site.js';
import { sfx } from './sfx.js';
import { person } from './person.js';
import { comment, linkedPost, mark, options } from './discussion.js';

async function request(url, method = 'GET', body) {
    const headers = { 'X-Clock': String(new Date().getTimezoneOffset()), Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (window.ABS_TOKEN) headers.Authorization = 'Bearer ' + window.ABS_TOKEN;
    const response = await fetch(url, { method, headers, credentials: 'same-origin', body: JSON.stringify(body) }).catch(() => null);
    const result = await response?.json().catch(() => null);
    return response?.ok && result?.success ? result : { error: result?.error };
}

// Each mount owns its list and one movable editor. Replacing a matchup detaches both.
export function mountComments(root, target) {
    if (root.dataset.mounted) return;
    root.dataset.mounted = '1';
    const { chat, feed, animalName, comparisonKey } = target;
    const api = chat ? '/api/chat' : '/api/comments';
    const key = chat ? 'talk' : feed ? 'feed' : [target.threadId, animalName, comparisonKey].filter(Boolean).join(':');
    const before = draft(key);
    const list = document.createElement('div');
    list.className = chat ? 'cm-list feed scroll' : 'cm-list';
    list.setAttribute('aria-live', 'polite');
    list.innerHTML = '<p class="cm-empty">Loading comments…</p>';
    const home = document.createElement('div');
    root.replaceChildren(home, list);
    const form = document.createElement('form');
    form.className = 'cm-compose';
    form.setAttribute(chat ? 'data-composer' : 'data-cm-form', '');
    form.innerHTML = `<span class="cm-face"></span><div>
        <span class="cm-to"></span>
        <textarea rows="1" maxlength="${chat ? 500 : 1000}" placeholder="Add a comment" aria-label="Add a comment" ${chat ? 'data-msg' : 'data-cm-text'}></textarea>
        <div class="cm-tools" hidden>
            <label><input type="checkbox" role="switch" ${chat ? 'data-talk-anonymous' : 'data-cm-anonymous'}>Anonymous</label>
            <button type="button" data-cancel>Cancel</button><button type="submit" class="btn btn-gold btn-sm" data-post>Post</button>
            <small hidden>Your name and portrait stay hidden. Moderators can see your account.</small>
        </div><div role="alert"></div>
    </div>`;
    const text = form.querySelector('textarea');
    const tools = form.querySelector('.cm-tools');
    const unnamed = form.querySelector('input');
    const hint = form.querySelector('small');
    const send = form.querySelector('[data-post]');
    const cancel = form.querySelector('[data-cancel]');
    const error = form.querySelector('[role=alert]');
    let to = before.kept?.to || '';
    let replyTo = before.kept?.replyTo || null;
    let posting = false;
    let version = 0;
    let skip = 0;
    let busy = false;
    const find = id => id && list.querySelector('[data-id="' + CSS.escape(id) + '"]');
    const rootOf = post => post.closest('.cm-list > .cm');
    function checkLines() {
        for (const body of list.querySelectorAll('.cm-body:not(.full)')) {
            body.nextElementSibling.hidden = body.scrollHeight <= body.clientHeight + 1;
        }
    }
    if (window.ResizeObserver) new ResizeObserver(checkLines).observe(list);
    function expand(post) {
        const answers = rootOf(post).querySelector('[data-answers]');
        answers.hidden = false;
        answers.previousElementSibling?.remove();
        checkLines();
        return answers;
    }
    function place() {
        const post = find(replyTo);
        if (post) {
            to = post.querySelector('[data-name]').dataset.name;
            if (post.dataset.parent) expand(post);
            post.querySelector('.cm-status').after(form);
        } else if (feed && !replyTo) form.remove();
        else if (form.parentNode !== home) home.append(form);
        form.querySelector('.cm-to').textContent = to ? '@' + to : '';
        text.placeholder = to ? 'Add a reply' : 'Add a comment';
        text.setAttribute('aria-label', to ? 'Reply to ' + to : 'Add a comment');
    }
    function open() { tools.hidden = false; text.rows = 3; }
    async function portrait() {
        hint.hidden = !unnamed.checked;
        const photo = await person(window.ABS_USER, 'portrait');
        form.querySelector('.cm-face').innerHTML = unnamed.checked ? '' : photo;
    }
    function reset() {
        replyTo = null;
        to = text.value = error.textContent = '';
        unnamed.checked = false;
        text.dispatchEvent(new Event('input'));
        text.rows = 1;
        tools.hidden = true;
        portrait();
        place();
    }
    watch(text);
    text.onfocus = open;
    unnamed.onchange = portrait;
    cancel.onclick = () => {
        const back = find(replyTo)?.querySelector('[data-reply]');
        reset();
        if (back) back.focus();
        else { home.tabIndex = -1; home.focus(); }
    };
    if (before.kept) {
        text.value = before.kept.text;
        unnamed.checked = before.kept.anonymous;
        open();
    }
    place();
    visitor.then(portrait);

    async function load(more = false, highlight = null) {
        const turn = ++version;
        busy = true;
        if (feed) target.more.disabled = target.refresh.disabled = true;
        if (!more) skip = 0;
        try {
            const query = target.threadId ? 'thread=' + encodeURIComponent(target.threadId)
                : animalName ? 'animalName=' + encodeURIComponent(animalName) : 'comparison=' + encodeURIComponent(comparisonKey);
            const result = await request(feed ? '/api/chat?feed=true&limit=20&skip=' + skip : chat ? '/api/chat?limit=40' : api + '?' + query + '&limit=50');
            if (!Array.isArray(result.data)) throw new Error();
            const rows = result.data;
            const id = highlight || linkedPost();
            if (!highlight && chat && id && new URLSearchParams(location.search).has('talk')) {
                const linked = (await request('/api/chat?thread=' + id)).data?.[0];
                if (linked) {
                    const index = rows.findIndex(item => item._id === linked._id);
                    if (index < 0) rows.unshift(linked);
                    else rows[index] = linked;
                } else toast('This post is no longer available.');
            }
            const animals = feed && await target.animals;
            const items = await Promise.all(rows.map(row => comment(row, { animals, expand: replyTo || id })));
            if (turn !== version) return;
            if (target.threadId && rows.length) {
                target.threadId = rows[0]._id;
                target.onLoaded?.(rows[0]);
            }
            if (!more) list.replaceChildren();
            list.insertAdjacentHTML('beforeend', items.join(''));
            if (!list.children.length) list.innerHTML = '<p class="cm-empty">No comments yet.</p>';
            if (result.truncated) list.insertAdjacentHTML('beforeend', '<p class="cm-empty">Only part of this large discussion is shown.</p>');
            if (feed) {
                skip += items.length;
                target.more.hidden = !result.hasMore;
                target.more.textContent = result.total ? 'Load more (' + Math.max(0, result.total - skip) + ' left)' : 'Load more';
            }
            if (!more) {
                place();
                if (highlight || (!feed && !replyTo)) mark(find(id));
            }
            checkLines();
        } catch {
            if (turn !== version) return;
            if (!more && !list.querySelector('.cm')) list.innerHTML = '<p class="cm-empty">Comments are unavailable right now.</p>';
            else toast('Could not load comments. Try again.');
        } finally {
            if (turn === version) {
                busy = false;
                if (feed) target.more.disabled = target.refresh.disabled = false;
            }
        }
    }

    form.onsubmit = async event => {
        event.preventDefault();
        if (posting || await blocked(text) || posting) return;
        const content = text.value.trim();
        if (!window.ABS_USER) {
            const kept = before.keep({ text: content, anonymous: unnamed.checked, replyTo, to });
            if (content && !kept) return toast(`${wayIn()} to comment. Copy your words first, this browser can’t keep them.`);
            toast(`${wayIn()} to comment${content ? '. Your words will be here' : ''}`);
            setTimeout(() => { location.href = loginHere(); }, 700);
            return;
        }
        if (!content) return;
        const parentId = replyTo || target.threadId;
        const fields = parentId ? { parentId } : chat ? {} : animalName ? { targetType: 'animal', animalName } : { targetType: 'comparison', comparisonKey };
        posting = send.disabled = cancel.disabled = text.readOnly = unnamed.disabled = true;
        error.textContent = '';
        const result = await request(api, 'POST', { content, ...fields, isAnonymous: unnamed.checked });
        posting = send.disabled = cancel.disabled = text.readOnly = unnamed.disabled = false;
        if (!result.success) {
            sfx.error();
            error.textContent = result.error || 'Could not post. Try again.';
            return;
        }
        target.onPost?.(Boolean(parentId));
        if (result.reward?.awarded) showReward(result.reward, send);
        else sfx.coin();
        const parent = find(parentId);
        const parentUsername = to || parent?.querySelector('[data-name]')?.dataset.name;
        reset();
        if (!result.data?._id || (parentId && !parent) || busy) return load(false, result.data?._id);
        list.querySelector('.cm-empty')?.remove();
        const box = parent ? expand(parent) : list;
        const html = await comment({ ...result.data, parentUsername }, { parent: parentId });
        box.insertAdjacentHTML(parent ? 'beforeend' : 'afterbegin', html);
        checkLines();
        mark(find(result.data._id));
    };

    async function remove(post) {
        const id = post.dataset.id;
        const result = await request(api + (chat ? '?messageId=' : '?id=') + encodeURIComponent(id), 'DELETE');
        if (!result.success) return toast(result.error || 'Could not delete. Try again.');
        const removed = new Set([id]);
        for (const child of rootOf(post).querySelectorAll('[data-parent]')) {
            if (removed.has(child.dataset.parent)) { removed.add(child.dataset.id); child.remove(); }
        }
        if (removed.has(replyTo)) reset();
        if (!post.dataset.parent && feed) skip--;
        post.remove();
        if (!list.querySelector('.cm')) {
            list.innerHTML = '<p class="cm-empty">No comments yet.</p>';
            if (target.threadId) form.remove();
        }
        toast('Comment deleted');
    }

    list.onclick = async event => {
        const button = event.target.closest('button');
        const post = button?.closest('.cm');
        if (!post || !list.contains(post)) return;
        if (button.matches('[data-more-replies]')) {
            const first = expand(post).firstElementChild;
            first.tabIndex = -1;
            first.focus();
        } else if (button.matches('[data-read]')) {
            const full = button.previousElementSibling.classList.toggle('full');
            button.setAttribute('aria-expanded', String(full));
            button.textContent = full ? 'Show less' : 'Read more';
        } else if (button.matches('[data-options]')) {
            options(post, chat ? 'chat' : 'comment', () => remove(post));
        } else if (button.matches('[data-reply]') && !posting) {
            replyTo = post.dataset.id;
            place();
            text.focus();
        } else if (button.dataset.vote) {
            if (!window.ABS_USER) return toast('Log in to vote');
            const votes = button.parentElement;
            if (votes.getAttribute('aria-busy') === 'true') return;
            votes.setAttribute('aria-busy', 'true');
            const voteType = button.getAttribute('aria-pressed') === 'true' ? 'clear' : button.dataset.vote;
            const result = chat ? await request(api, 'PATCH', { messageId: post.dataset.id, voteType })
                : await request(api + '?id=' + encodeURIComponent(post.dataset.id), 'PATCH', { action: button.dataset.vote + 'vote' });
            votes.removeAttribute('aria-busy');
            if (!result.success) return toast(result.error || 'Could not vote. Try again.');
            sfx.tick();
            const updated = chat ? result.data : result;
            votes.querySelector('b').textContent = updated.score;
            for (const arrow of votes.querySelectorAll('button')) arrow.setAttribute('aria-pressed', String(arrow.dataset.vote === updated.userVote));
        }
    };
    if (feed) {
        target.more.onclick = () => load(true);
        target.refresh.onclick = () => load();
    }
    load();
    // Only repeat a cookie read when a separate signed-in credential arrived after the request.
    if (!window.ABS_USER) visitor.then(user => { if (user && window.ABS_TOKEN && root.contains(list)) load(); });
}
