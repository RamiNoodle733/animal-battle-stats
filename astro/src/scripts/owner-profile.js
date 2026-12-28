// Imported only after the server returned the owner's projection for one player.
import { authApi, escapeHtml } from './site.js';

import { label } from '../lib/sunday-mail.mjs';
const topics = { newFeatures: 'Feature and game updates', sundayPlace: label, tournamentUpdates: 'Tournament updates' };
const date = (value) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const number = (value) => Number(value || 0).toLocaleString();

export function showOwnerDetails(root, player) {
    const data = player.private;
    const canSend = !player.deletedAt && data.emailConfigured && data.verified && data.topics.includes('newFeatures');
    const history = `/community#events/${encodeURIComponent(player.username)}/${encodeURIComponent(player.id)}`;
    root.className = 'private-grid';
    root.innerHTML = `<section>
        <b>${escapeHtml(data.email || 'No email on file')}</b>
        ${data.email ? '<button class="link-btn" type="button" data-copy>Copy</button>' : ''}
        <small>${data.verified ? 'Verified · ' : ''}${escapeHtml(data.status)}${data.unsubscribedAt ? ` · ${date(data.unsubscribedAt)}` : ''}</small>
        <small>${data.topics.length ? `Selected topics · ${data.topics.map((key) => topics[key]).join(', ')}` : 'No notification topics enabled'}</small>
        ${canSend ? `<details><summary>Write a game update</summary><form>
            <label>Subject<input class="field" required name="subject" maxlength="120" /></label>
            <label>Message<textarea class="field" required name="message" maxlength="3000" rows="6"></textarea></label>
            <small>Only this player will receive it. We add preference and unsubscribe links. One attempt per player per UTC day.</small>
            <button type="submit" class="btn btn-gold btn-sm">Review and send</button>
            <output role="status"></output>
        </form></details>` : ''}
    </section>
    <section><b>Account</b>
        <small>ID · ${escapeHtml(player.id)}</small>
        <small>Linked accounts · ${escapeHtml(data.linked.join(', ') || 'None')}${data.needsPublicName ? ' · Name pending' : ''}</small>
        <small>${number(data.xp)} XP · ${number(data.lifetimeXp)} lifetime XP · ${number(data.bp)} BP · Prestige ${number(data.prestige)}</small>
        <small>Best streaks · ${number(data.bestCalls)} correct calls · ${number(data.bestDays)} days</small>
        <small>${number(data.days)} days in a row</small>
    </section>
    <section><b>${escapeHtml(data.located?.place || 'Location unavailable')}</b>
        ${data.located ? `<small>Approximate · last recorded ${date(data.located.at)}</small>` : ''}
        <a href="${history}">All events</a>
        <ol>${data.recent.map((ev) => `<li><a href="${history}">${escapeHtml(ev.username && ev.username !== player.username ? ev.username + ' · ' + player.username : player.username)}</a>
            ${escapeHtml([ev.type.replaceAll('_', ' '), ev.page].filter(Boolean).join(' · '))}
            <small>${escapeHtml([date(ev.at), ev.place, ev.device].filter(Boolean).join(' · '))}</small></li>`).join('') || '<li>No activity recorded yet.</li>'}</ol>
    </section>`;
    root.querySelector('[data-copy]')?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        try { await navigator.clipboard.writeText(data.email); button.textContent = 'Copied'; }
        catch { button.textContent = 'Select the address to copy'; }
    });
    root.querySelector('form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button');
        if (button.disabled) return;
        const subject = form.elements.subject.value.trim();
        const message = form.elements.message.value.trim();
        if (!subject || !message) { form.querySelector('output').textContent = 'Add a subject and a message.'; return; }
        if (!window.confirm(`Send this game update to ${player.username} (${data.email})?\n\n${subject}\n\n${message}\n\nPreference and unsubscribe links will be included.`)) return;
        button.disabled = true;
        const response = await authApi('admin', { method: 'POST', body: { op: 'send-update', userId: player.id, username: player.username, confirm: true, subject, message } });
        form.querySelector('output').textContent = response.ok ? 'Accepted by the email provider. Delivery unconfirmed.' : response.body.error || 'No confirmation. Check delivery before retrying.';
        if (response.ok) form.reset();
        else button.disabled = false;
    });
}
