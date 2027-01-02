import { escapeHtml as esc } from './site.js';
import { request } from '../lib/ja-talk.mjs';

let loading;
export function japanFeed(pane, button, getJson) {
    loading?.abort();
    loading = new AbortController();
    const { signal } = loading;
    const list = pane.querySelector('.cm-list'), more = pane.querySelector('button');
    list.textContent = 'Loading comments…';
    more.hidden = true;
    let before = '';
    async function next() {
        more.disabled = true;
        try {
            const page = await getJson('/api/comments?from=ja&limit=30' + (before ? '&before=' + encodeURIComponent(before) : ''), signal);
            if (signal.aborted) return;
            if (!before) {
                button.textContent = `From Japan · ${page.count} in 24 hours`;
                list.textContent = page.data.length ? '' : 'No comments in the last seven days.';
            }
            for (const row of page.data) {
                const photo = row.picture ? `<img loading="lazy" alt="" src="/images/animals/v/${esc(row.picture)}-128.webp">` : '';
                list.insertAdjacentHTML('beforeend', `<article class="cm">
                    <header><span class="cm-face">${photo}</span><bdi>${esc(row.name || 'Player')}</bdi>
                        <time datetime="${new Date(row.time).toISOString()}">${new Date(row.time).toLocaleString('en')}</time>
                    </header>
                    <div class="cm-subject">${esc(row.game)} · ${esc(row.date)}</div>
                    <p class="cm-body full" lang="ja">${esc(row.text)}</p>
                </article>`);
                if (row.mine || ['admin', 'moderator'].includes(window.ABS_USER?.role)) {
                    const remove = document.createElement('button');
                    remove.type = 'button';
                    remove.className = 'btn btn-sm';
                    remove.textContent = 'Delete';
                    remove.onclick = async () => {
                        if (!confirm('Delete this comment?')) return;
                        remove.disabled = true;
                        const answer = await request('?id=' + row.id, 'DELETE');
                        if (signal.aborted) return;
                        if (answer.success) return japanFeed(pane, button, getJson);
                        remove.disabled = false;
                        remove.textContent = 'Could not delete. Try again.';
                    };
                    list.lastElementChild.append(remove);
                }
            }
            before = page.before;
            more.hidden = !before;
            more.textContent = 'Load more';
        } catch {
            if (signal.aborted) return;
            if (!before) list.textContent = 'Could not load comments.';
            more.hidden = false;
            more.textContent = 'Try again';
        } finally {
            if (!signal.aborted) more.disabled = false;
        }
    }
    more.onclick = next;
    next();
}
