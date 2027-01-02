// Loaded on demand only for the owner's history and settings.
import { escapeHtml, toast } from './site.js';
import { showOwnerDetails } from './owner-profile.js';

const date = value => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const count = (n, word) => Number(n).toLocaleString() + ' ' + word + (n === 1 ? '' : 's');

export function showHistory(root, person, post, follow, clear) {
    const also = person.others.map(other =>
        `<a href="#events/${encodeURIComponent(other.username)}/${other.id}">${escapeHtml(other.username)}${other.deletedAt ? ' (deleted)' : ''}</a>`);
    const html = person.deletedAt || also.length ? `<div class="oc-gone">
        ${person.deletedAt ? `<span>Deleted on ${date(person.deletedAt)}, by ${person.by === 'staff' ? 'staff' : 'the person'}.</span>` : ''}
        ${also.length ? `<span>Also used this name · ${also.join(', ')}</span>` : ''}
        ${person.deletedAt ? `<span class="btn-row"><button class="btn btn-sm" data-copy-op="restore">Give it back</button>
            <button class="btn btn-sm" data-copy-op="purge">Delete the copy now</button></span>
            <span>Comments, messages and votes won't come back.</span><output role="status"></output>` : ''}</div>` : '';
    showOwnerDetails(root, person, { html, everybody: clear });
    const buttons = root.querySelectorAll('[data-copy-op]');
    for (const button of buttons) button.addEventListener('click', async () => {
        const op = button.dataset.copyOp;
        if (op === 'purge' && !window.confirm('Delete the private copy and events now? This cannot be undone.')) return;
        const output = root.querySelector('.oc-gone output');
        buttons.forEach(b => { b.disabled = true; });
        try {
            const send = username => post('/api/community?action=admin-account-copy', { op, accountId: person.id, username });
            let result = await send();
            const suggestion = result.body?.suggestion;
            if (result.body?.signInTaken) {
                output.textContent = result.body.error + ' A free name is ' + suggestion + '.';
                return;
            }
            if (!result.ok && suggestion && window.confirm(result.body.error + ' ' + suggestion)) result = await send(suggestion);
            if (!result.ok) {
                output.textContent = result.body?.error || 'Please try again.';
                return;
            }
            toast(result.body.data.message);
            if (!root.isConnected || !root.contains(button)) return;
            if (op === 'restore') follow({ player: result.body.data.username, id: person.id });
            else clear();
        } catch { output.textContent = 'Could not confirm the change. Refresh to check.'; }
        finally { buttons.forEach(b => { b.disabled = false; }); }
    });
}

export async function oldEvents(row, get, post, current, latest) {
    const url = '/api/community?action=admin-old-events';
    const message = data => count(data.open, 'event') + (data.open === 1 ? ' stays open.' : ' stay open.');
    try {
        const { data } = await get(url);
        if (!current() || !latest()) return;
        row.textContent = message(data);
        if (!data.joinable) return;
        row.textContent = `${count(data.joinable, 'event')} can join ${count(data.accounts, 'account')}. ${message(data)} ${count(data.unknownEvents, 'event')} under ${count(data.unknownNames, 'name')} with no account. `;
        const button = document.createElement('button');
        button.className = 'btn btn-sm';
        button.textContent = 'Join them';
        row.append(button);
        button.addEventListener('click', async () => {
            if (!current()) return;
            button.disabled = true;
            try {
                let total = 0;
                for (;;) {
                    const result = await post(url, {});
                    if (!current()) return;
                    if (!result.ok) throw new Error();
                    const batch = result.body.data;
                    total += batch.joined;
                    if (!batch.more) { if (latest()) row.textContent = message(batch); break; }
                    if (!batch.joined) throw new Error();
                    button.textContent = count(total, 'event') + ' joined';
                }
            } catch { button.disabled = false; button.textContent = 'Try again'; }
        });
    } catch { if (current() && latest()) row.textContent = 'Could not count old events. Reopen settings to retry.'; }
}
