import { blocked, watch } from './check-field.js';
// Comment thread for an animal (or a matchup), mounted into any container:
//   mountComments(element, { animalName }) or mountComments(element, { comparisonKey })
// Loads on first call and posts roots or nested replies with the session cookie.
import { scoreVisitor, draft, escapeHtml, toast, showReward, loginHere, wayIn } from './site.js';
import { sfx } from './sfx.js';
import { person } from './person.js';
import { dates, focusReply, replies, reportButton } from './discussion.js';

function headers(json = false) {
    const result = { Accept: 'application/json' };
    if (json) result['Content-Type'] = 'application/json';
    if (window.ABS_TOKEN) result.Authorization = `Bearer ${window.ABS_TOKEN}`;
    return result;
}

export function mountComments(root, target) {
    if (root.dataset.mounted) return;
    root.dataset.mounted = '1';
    const label = target.animalName ? `the ${target.animalName}` : 'this matchup';
    const inputId = `cm-text-${target.threadId || target.animalName?.replace(/\W/g, '') || 'matchup'}`;
    root.innerHTML = `
        <form class="cm-compose" data-cm-form>
            <label class="visually-hidden" for="${inputId}">Comment</label>
            <textarea id="${inputId}" rows="2" maxlength="1000" placeholder="${target.threadId ? 'Reply to this thread…' : `What do you think about ${escapeHtml(label)}?`}" data-cm-text></textarea>
            <div class="cm-row"><label class="cm-anonymous"><input type="checkbox" data-cm-anonymous> Post anonymously</label><button type="button" class="cm-link" data-cm-cancel hidden>Cancel reply</button></div>
            <small class="cm-hint">Anonymous hides your name and avatar publicly. Moderators can still identify your account.</small>
            <div class="cm-row"><span class="cm-hint" data-cm-hint>+10 XP for your first comment on each post</span><button class="btn btn-cyan btn-sm" type="submit">Post</button></div>
        </form>
        <div class="cm-list" data-cm-list aria-live="polite"><p class="cm-empty">Loading comments…</p></div>`;
    const list = root.querySelector('[data-cm-list]');
    const form = root.querySelector('[data-cm-form]');
    const text = root.querySelector('[data-cm-text]');
    watch(text);
    let replyTo = target.threadId || null;
    let posting = false;
    const cancel = root.querySelector('[data-cm-cancel]');
    function resetReply() { replyTo = target.threadId || null; cancel.hidden = true; text.placeholder = target.threadId ? 'Reply to this thread…' : `What do you think about ${label}?`; }
    cancel.addEventListener('click', resetReply);
    function replyIn(id, name) {
        replyTo = id;
        cancel.hidden = false;
        text.placeholder = `Reply to ${name}…`;
    }
    const unnamed = root.querySelector('[data-cm-anonymous]');
    const before = draft([target.threadId, target.animalName, target.comparisonKey].filter(Boolean).join(':'));
    if (before.kept) {
        text.value = before.kept.text;
        unnamed.checked = before.kept.anonymous;
        if (before.kept.to) replyIn(before.kept.replyTo, before.kept.to);
    }
    async function item(comment, depth) {
        return `<article class="cm${depth ? ' cm-reply' : ''}" data-id="${escapeHtml(comment._id)}">
            <header>${await person(comment)}${dates(comment)}</header>
            <p>${depth && comment.parentUsername ? '<span class="answer-to">To ' + escapeHtml(comment.parentUsername) + ' · </span>' : ''}${escapeHtml(comment.content)}</p>
            <footer>
                <button type="button" class="cm-vote${comment.userVote === 'up' ? ' on' : ''}" data-vote="upvote" aria-label="Upvote">▲</button>
                <span class="cm-score" title="${Number(comment.upvoteCount) || 0} upvotes, ${Number(comment.downvoteCount) || 0} downvotes">${Number(comment.score) || 0}</span>
                <button type="button" class="cm-vote down${comment.userVote === 'down' ? ' on' : ''}" data-vote="downvote" aria-label="Downvote">▼</button>
                <button type="button" class="cm-link" data-reply>Reply</button>
                ${reportButton(comment, 'comment')}
                ${comment.canDelete ? '<button type="button" class="cm-link" data-delete>Delete</button>' : ''}
            </footer>
            ${depth ? '' : await replies(comment, row => item(row, 1))}
        </article>`;
    }

    async function load() {
        await scoreVisitor;
        const query = target.threadId ? `thread=${encodeURIComponent(target.threadId)}` : target.animalName ? `animalName=${encodeURIComponent(target.animalName)}` : `comparison=${encodeURIComponent(target.comparisonKey)}`;
        try {
            const response = await fetch(`/api/comments?${query}&limit=50`, { credentials: 'same-origin', headers: headers() });
            if (!response.ok) throw new Error(String(response.status));
            const body = await response.json();
            if (target.onLoaded && body.data?.[0]) target.onLoaded(body.data[0]);
            if (target.threadId && body.data?.[0]) {
                if (replyTo === target.threadId) replyTo = body.data[0]._id;
                target.threadId = body.data[0]._id;
            }
            const items = await Promise.all((body.data || []).map((comment) => item(comment, 0)));
            list.innerHTML = items.length ? items.join('') : `<p class="cm-empty">No comments yet. Start the debate about ${escapeHtml(label)}.</p>`;
            focusReply(list);
            if (body.truncated) list.insertAdjacentHTML('beforeend', '<p class="cm-hint">Only part of this large discussion is shown.</p>');
        } catch {
            list.innerHTML = '<p class="cm-empty">Comments are unavailable right now.</p>';
        }
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        await scoreVisitor;
        if (posting || await blocked(text) || posting) return;
        const content = text.value.trim();
        if (!window.ABS_USER) {
            const kept = before.keep({ text: content, anonymous: unnamed.checked, replyTo, to: cancel.hidden ? '' : text.placeholder.replace(/^Reply to |…$/g, '') });
            if (content && !kept) return toast(`${wayIn()} to comment. Copy your words first, this browser can’t keep them.`);
            toast(`${wayIn()} to comment${content ? '. Your words will be here' : ''}`);
            setTimeout(() => { location.href = loginHere(); }, 700);
            return;
        }
        if (!content) return;
        const body = replyTo ? { content, parentId: replyTo } : { content, ...(target.animalName ? { targetType: 'animal', animalName: target.animalName } : { targetType: 'comparison', comparisonKey: target.comparisonKey }) };
        body.isAnonymous = unnamed.checked;
        posting = true; form.querySelector('[type="submit"]').disabled = true;
        const response = await fetch('/api/comments', { method: 'POST', credentials: 'same-origin', headers: headers(true), body: JSON.stringify(body) }).catch(() => null);
        const result = await response?.json().catch(() => ({}));
        posting = false; form.querySelector('[type="submit"]').disabled = false;
        if (!response?.ok || !result?.success) { sfx.error(); toast(result?.error || 'Could not post. Try again.'); return; }
        const reward = result.reward;
        toast('Posted');
        if (reward?.awarded) showReward(reward, form);
        else sfx.coin();
        text.value = '';
        resetReply();
        load();
    });

    list.addEventListener('click', async (event) => {
        const comment = event.target.closest('.cm');
        if (!comment) return;
        if (event.target.closest('[data-reply]')) {
            replyIn(comment.dataset.id, comment.querySelector('b').textContent);
            text.focus();
            return;
        }
        if (event.target.closest('[data-delete]')) {
            if (!confirm('Delete this comment? Replies to it are deleted too.')) return;
            const response = await fetch(`/api/comments?id=${encodeURIComponent(comment.dataset.id)}`, { method: 'DELETE', credentials: 'same-origin', headers: headers() }).catch(() => null);
            const result = await response?.json().catch(() => ({}));
            if (!response?.ok || !result?.success) { sfx.error(); toast(result?.error || 'Could not delete. Try again.'); return; }
            // Flattened replies may be siblings of the removed row. Reload the surviving tree.
            resetReply();
            comment.remove();
            if (!target.threadId || comment.dataset.id !== target.threadId) load();
            if (!list.querySelector('.cm')) list.innerHTML = `<p class="cm-empty">No comments yet. Start the debate about ${escapeHtml(label)}.</p>`;
            toast('Comment deleted');
            return;
        }
        const vote = event.target.closest('[data-vote]');
        if (!vote) return;
        if (!window.ABS_USER) { toast('Log in to vote'); return; }
        const footer = vote.parentElement;
        if (footer.getAttribute('aria-busy') === 'true') return;
        footer.setAttribute('aria-busy', 'true');
        footer.querySelectorAll('.cm-vote').forEach((button) => { button.disabled = true; });
        const response = await fetch(`/api/comments?id=${encodeURIComponent(comment.dataset.id)}`, { method: 'PATCH', credentials: 'same-origin', headers: headers(true), body: JSON.stringify({ action: vote.dataset.vote }) }).catch(() => null);
        const result = await response?.json().catch(() => ({}));
        footer.removeAttribute('aria-busy');
        footer.querySelectorAll('.cm-vote').forEach((button) => { button.disabled = false; });
        if (!response?.ok || !result?.success) { sfx.error(); toast(result?.error || 'Could not vote. Try again.'); return; }
        sfx.tick();
        footer.querySelector('.cm-score').textContent = result.score;
        footer.querySelectorAll('.cm-vote').forEach((button) => button.classList.toggle('on', result.userVote === (button.dataset.vote === 'upvote' ? 'up' : 'down')));
    });

    load();
}
