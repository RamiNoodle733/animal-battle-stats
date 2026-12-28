import { authApi, escapeHtml as esc, toast } from './site.js';
import { person } from './person.js';

export function ago(value) {
    const seconds = (Date.now() - new Date(value).getTime()) / 1000;
    for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
        if (seconds >= size) return new Intl.RelativeTimeFormat(document.documentElement.lang || 'en').format(-Math.floor(seconds / size), unit);
    }
    return 'just now';
}

const icon = path => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`;
const vote = (row, direction, label, path) => `<button type="button" data-vote="${direction}" aria-label="${label}" aria-pressed="${row.userVote === direction}">${icon(path)}</button>`;

export function subject(row, animals) {
    const names = row.animalName ? [row.animalName] : row.comparisonKey?.split(/ vs /i) || [];
    const pair = names.map(name => animals.get(name.toLowerCase()));
    if (!pair.length || pair.some(a => !a)) return esc(names.join(' vs '));
    const [a, b] = pair;
    const href = b ? '/compare?a=' + a.s + '&b=' + b.s : '/stats/' + a.s;
    return `<a class="cm-subject" href="${esc(href)}">${pair.map(p => `<img src="${esc(p.i)}" alt="" width="28" height="26" loading="lazy">`).join('')}<span>${esc(names.join(' vs '))}</span></a>`;
}

export function linkedPost() {
    const query = new URLSearchParams(location.search);
    const id = query.get('reply') || query.get('thread') || query.get('talk');
    return /^[a-f0-9]{24}$/i.test(id) ? id : null;
}

export async function comment(row, { animals, parent, expand } = {}) {
    const answers = [];
    function collect(node) {
        for (const child of node.replies || []) { answers.push(child); collect(child); }
    }
    if (!parent) collect(row);
    answers.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const folded = answers.length > 2 && !answers.some(item => item._id === expand);
    const children = await Promise.all(answers.map(child => comment(child, { parent: child.parentId || row._id })));
    const when = new Date(row.createdAt);
    return `<article class="cm" data-id="${esc(row._id)}" ${parent ? 'data-parent="' + esc(parent) + '"' : ''} ${row.canDelete ? 'data-deletable' : ''} ${row.reportedByMe ? 'data-reported' : ''}>
        <header>${await person(row, 'comment')}<time datetime="${esc(row.createdAt)}" title="${esc(when.toLocaleString())}">${ago(when)}</time></header>
        ${animals ? subject(row, animals) : ''}
        <p class="cm-body">${parent && row.parentUsername ? '<span class="cm-to">@' + esc(row.parentUsername) + ' </span>' : ''}${esc(row.content)}</p>
        <button type="button" data-read hidden aria-expanded="false">Read more</button>
        <footer>
            <span class="cm-votes">${vote(row, 'up', 'Upvote', 'M4 11l8-8 8 8h-5v10H9V11z')}<b aria-live="polite">${Number(row.score) || 0}</b>${vote(row, 'down', 'Downvote', 'M4 13l8 8 8-8h-5V3H9v10z')}</span>
            <button type="button" data-reply>${icon('M9 5l-7 6 7 6v-4c6 0 10 1 13 6-1-8-5-11-13-11z')}Reply</button>
            <button type="button" data-options aria-label="More actions" aria-haspopup="dialog">${icon('M5 12h.4m6.4 0h.4m6.4 0h.4')}</button>
        </footer>
        <div class="cm-status" role="status"></div>
        ${parent ? '' : `<div class="cm-answers">${folded ? '<button type="button" data-more-replies aria-expanded="false">View ' + answers.length + ' replies</button>' : ''}<div data-answers${folded ? ' hidden' : ''}>${children.join('')}</div></div>`}
    </article>`;
}

export function mark(post) {
    if (!post) return;
    post.tabIndex = -1;
    post.classList.add('reply-focus');
    post.focus({ preventScroll: true });
    post.scrollIntoView({ block: 'nearest' });
    setTimeout(() => post.classList.remove('reply-focus'), 3200);
}

function sheet(title, html, anchor) {
    const dialog = document.createElement('dialog');
    dialog.className = anchor ? 'cm-sheet cm-menu' : 'cm-sheet';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = html;
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
    dialog.showModal();
    if (anchor) {
        const { right, top, bottom } = anchor.getBoundingClientRect();
        dialog.style.margin = '0';
        dialog.style.left = Math.max(6, right - dialog.offsetWidth) + 'px';
        dialog.style.top = Math.max(6, bottom + dialog.offsetHeight < innerHeight ? bottom : top - dialog.offsetHeight) + 'px';
    }
    return dialog;
}

async function sendReport(post, type, undo) {
    const button = post.querySelector('[data-options]');
    if (button.disabled) return;
    button.disabled = true;
    const result = await authApi(undo ? 'unreport' : 'report', { method: 'POST', body: { type, id: post.dataset.id } });
    button.disabled = false;
    button.focus({ preventScroll: true });
    const status = post.querySelector('.cm-status');
    if (!result.ok || !result.body.success) {
        status.textContent = result.body.error || 'Could not save. Try again.';
        return;
    }
    post.toggleAttribute('data-reported', !undo);
    if (undo) { status.textContent = 'Report taken back'; return; }
    status.innerHTML = '<span>Reported <button type="button">Undo</button></span>';
    const line = status.firstElementChild;
    line.querySelector('button').onclick = () => sendReport(post, type, true);
    status.scrollIntoView({ block: 'nearest' });
    setTimeout(() => {
        if (line.contains(document.activeElement)) button.focus({ preventScroll: true });
        line.remove();
    }, 8000);
}

export function options(post, type, remove) {
    const undo = post.hasAttribute('data-reported');
    const menu = sheet('More actions', `<button data-copy>Copy link</button>
        <button data-report>${undo ? 'Take back my report' : 'Report'}</button>
        ${post.hasAttribute('data-deletable') ? '<button data-delete>Delete</button>' : ''}`, post.querySelector('[data-options]'));
    menu.querySelector('[data-copy]').onclick = async () => {
        menu.close();
        const url = new URL('/community', location.origin);
        url.searchParams.set(type === 'chat' ? 'talk' : 'thread', post.dataset.id);
        try { await navigator.clipboard.writeText(url.href); toast('Link copied'); }
        catch { window.prompt('Copy link', url.href); }
    };
    menu.querySelector('[data-delete]')?.addEventListener('click', () => {
        menu.close();
        if (confirm('Delete this comment? Replies to it are deleted too.')) remove();
    });
    menu.querySelector('[data-report]').onclick = () => {
        menu.close();
        if (undo) return sendReport(post, type, true);
        const confirmSheet = sheet('Report this comment?', `<h2>Report this comment?</h2><p>We look at every report.</p>
            <div><button autofocus data-cancel>Cancel</button><button class="btn btn-gold" data-confirm-report>Report</button></div>`);
        const cancel = confirmSheet.querySelector('[data-cancel]');
        cancel.focus();
        cancel.onclick = () => confirmSheet.close();
        confirmSheet.querySelector('[data-confirm-report]').onclick = () => {
            confirmSheet.close();
            sendReport(post, type, false);
        };
    };
}
