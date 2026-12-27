import { authApi, escapeHtml, toast } from './site.js';

export function ago(value) {
    const seconds = (Date.now() - new Date(value).getTime()) / 1000;
    for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
        if (seconds >= size) return new Intl.RelativeTimeFormat(document.documentElement.lang || 'en').format(-Math.floor(seconds / size), unit);
    }
    return 'just now';
}

export function dates(post) {
    const lifted = new Date(post.lastActivityAt) > new Date(post.createdAt);
    return '<time>' + ago(post.createdAt) + '</time>' + (lifted ? '<time>replied ' + ago(post.latestReplyAt || post.lastActivityAt) + '</time>' : '');
}

export function reportButton(post, type) {
    return '<button type="button" class="post-action" data-report="' + type + '" data-post="' + escapeHtml(post._id) + '">Report</button>';
}

// Use one chronological list per thread so two recent replies at any depth are visible.
export async function replies(root, render) {
    const all = [];
    const visit = row => { all.push(row); row.replies?.forEach(visit); };
    root.replies?.forEach(visit);
    all.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const target = linkedPost();
    let hidden = 0;
    const items = await Promise.all(all.map(async (row, index) => {
        const closed = index < all.length - 2 && row._id !== target;
        if (closed) hidden++;
        return '<div data-answer' + (closed ? ' hidden' : '') + '>' + await render(row) + '</div>';
    }));
    const more = hidden ? '<button type="button" class="post-action" data-more-replies>Show ' + hidden + ' more</button>' : '';
    return more + items.join('');
}

function linkedPost() {
    const query = new URLSearchParams(location.search);
    return query.get('reply') || query.get('thread') || query.get('talk');
}

export function focusReply(container) {
    const id = linkedPost();
    if (!/^[a-f0-9]{24}$/i.test(id)) return;
    const post = container.querySelector('[data-id="' + id + '"]');
    if (!post) return;
    post.tabIndex = -1;
    post.classList.add('reply-focus');
    post.focus({ preventScroll: true });
    post.scrollIntoView({ block: 'center' });
    setTimeout(() => post.classList.remove('reply-focus'), 3200);
}

document.addEventListener('click', async event => {
    const more = event.target.closest('[data-more-replies]');
    if (more) {
        const answers = more.parentElement.querySelectorAll(':scope > [data-answer][hidden]');
        for (const answer of answers) answer.hidden = false;
        const first = answers[0]?.querySelector('article');
        if (first) { first.tabIndex = -1; first.focus(); }
        more.remove();
        return;
    }
    const button = event.target.closest('[data-report]');
    if (!button || button.disabled) return;
    button.disabled = true;
    const result = await authApi('report', { method: 'POST', body: { type: button.dataset.report, id: button.dataset.post } });
    if (!result.ok) {
        button.disabled = false;
        toast(result.body.error || 'Could not report. Try again.');
        return;
    }
    const thanks = document.createElement('span');
    thanks.setAttribute('role', 'status');
    thanks.textContent = "Thanks. We'll look at it.";
    button.replaceWith(thanks);
});
