// The owner's card about one person: in the private box on a profile and on top of their events in Community.
// Loaded only after the server answered with the owner's view (lib/admin.js ownerView).
import '../styles/owner-card.css';
import { authApi, escapeHtml } from './site.js';
import { person } from './person.js';
import { label } from '../lib/sunday-mail.mjs';

const topics = { newFeatures: 'Feature and game updates', sundayPlace: label, tournamentUpdates: 'Tournament updates' };
const methods = { google: 'with Google', roblox: 'with Roblox', github: 'with GitHub', password: 'with a name and password', 'one tap': 'with one tap' };
const sources = { video: 'one of our videos' };
const date = (value) => new Date(value).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
const day = (value) => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const number = (value) => Number(value || 0).toLocaleString('en-US');
const gifts = import.meta.env.PUBLIC_ABS_VIP === 'on' ? { give: 'Give VIP forever', back: 'Take the VIP back' } : null;
const some = (n, word) => `${number(n)} ${word}${Number(n) === 1 ? '' : 's'}`;
const row = (name, main, small = '') => `<div><dt>${name}</dt><dd>${main}${small ? `<small>${small}</small>` : ''}</dd></div>`;

function ago(value) {
    const minutes = Math.floor((Date.now() - new Date(value)) / 60000);
    const step = [[1440, 'day'], [60, 'hour'], [1, 'minute']].find(([size]) => minutes >= size);
    return step ? `${some(Math.floor(minutes / step[0]), step[1])} ago` : 'Just now';
}

// events: the card stands on top of their events, so it shows who it is, how to go on and what happened to the account.
export function showOwnerDetails(root, player, events = null) {
    const data = player.private;
    const canSend = !player.deletedAt && data.emailConfigured && data.verified && data.topics.includes('newFeatures');
    const last = data.recent[0];
    const from = data.first && (data.first.from ? 'From ' + escapeHtml(sources[data.first.from] || data.first.from) : 'Came straight')
        + (data.first.page ? ' to ' + escapeHtml(data.first.page) : data.first.from ? '' : ' here');
    const renamed = player.startedAs && player.startedAs !== player.username
        ? `Signed up as ${escapeHtml(player.startedAs)}. ${escapeHtml(player.username)} since ${day(player.since)}.` : '';
    const today = data.seen && Date.now() - new Date(data.seen) < 86400000;
    const played = data.extreme;
    root.className = 'owner-card';
    root.innerHTML = `${events ? `<header>
        <span class="oc-face" aria-hidden="true"></span>
        <div><h3>${escapeHtml(player.username)}</h3>
        <p class="oc-marks"><b>Level ${number(player.level)}</b>${import.meta.env.PUBLIC_ABS_VIP === 'on' && player.vip ? `<b class="oc-vip">VIP #${number(player.vipNumber)}</b>` : ''}${player.role !== 'user' ? `<b>${player.owner ? 'Owner' : escapeHtml(player.role)}</b>` : ''}${player.shownAs && player.shownAs !== player.username ? `<span>Shown as ${escapeHtml(player.shownAs)}</span>` : ''}</p></div>
    </header>` : ''}
    <p class="oc-mail"><b>${escapeHtml(data.email || 'No email on file')}</b>
        ${data.email ? `<small>${data.verified ? 'Verified · ' : ''}${escapeHtml(data.status)}${data.unsubscribedAt ? ` · ${date(data.unsubscribedAt)}` : ''}</small><button class="btn btn-sm" type="button" data-copy>Copy</button>` : ''}</p>
    ${events?.html || ''}
    <dl>
        ${row('Signed up', `${player.createdAt ? day(player.createdAt) : 'Not recorded'} ${methods[data.method] || ''}`, [from, renamed, data.needsPassword ? 'No password yet, so only that device can get in.' : ''].filter(Boolean).join('<br />'))}
        ${row('Last seen', data.seen ? ago(data.seen) : 'No visit recorded', data.seen ? `${today ? 'Came on' : date(data.seen) + ' · came on'} ${some(data.daysHere, 'day')}` : '')}
        ${row('Where', escapeHtml(data.located?.place || 'Place unknown'), escapeHtml(last?.device || data.located?.device || ''))}
        ${row('Points', `${number(data.xp)} XP · ${number(data.bp)} BP`, `${some(data.days, 'day')} in a row, best ${number(data.bestDays)}`)}
        ${row('Extreme Diff', played.rounds ? some(played.rounds, 'round') : 'Not played yet', played.days ? `Average ${number(played.average)}, best ${number(played.best)}` : played.rounds ? `Best ${number(played.best)}` : '')}
    </dl>
    ${events ? `<div class="oc-go">${player.deletedAt ? '' : `<a class="btn btn-gold" href="/profile/${encodeURIComponent(player.username)}">Open profile</a>`}<button class="btn" type="button" data-everybody>Everybody</button></div>` : ''}
    <details class="oc-more"><summary>More about the account</summary>
        ${gifts && gifts[data.gift] && !player.deletedAt ? `<div class="oc-gift"><button class="btn btn-sm" type="button" data-gift>${gifts[data.gift]}</button><output role="status">${data.gift === 'give' ? 'Free, and not a sale.' : `VIP #${number(player.vipNumber)}, a gift from you.`}</output></div>` : ''}
        <small>ID · ${escapeHtml(player.id)}</small>
        <small>Linked accounts · ${escapeHtml(data.linked.join(', ') || 'None')}${data.needsPublicName ? ' · Name pending' : ''}</small>
        <small>${number(data.lifetimeXp)} lifetime XP · Prestige ${number(data.prestige)} · Best streak of right calls ${number(data.bestCalls)}</small>
        <small>${data.topics.length ? `Selected topics · ${data.topics.map((key) => topics[key]).join(', ')}` : 'No notification topics enabled'}</small>
        ${canSend ? `<form>
            <b>Write a game update</b>
            <label>Subject<input class="field" required name="subject" maxlength="120" /></label>
            <label>Message<textarea class="field" required name="message" maxlength="3000" rows="6"></textarea></label>
            <small>Only this player will receive it. We add preference and unsubscribe links. One attempt per player per UTC day.</small>
            <button type="submit" class="btn btn-gold btn-sm">Review and send</button>
            <output role="status"></output>
        </form>` : ''}
    </details>
    ${events ? '' : `<ol>${data.recent.map((ev) => `<li>${ev.username && ev.username !== player.username ? `<b>${escapeHtml(ev.username)}</b> · ` : ''}${escapeHtml([ev.type.replaceAll('_', ' '), ev.page].filter(Boolean).join(' · '))}
        <small>${escapeHtml([date(ev.at), ev.place, ev.device].filter(Boolean).join(' · '))}</small></li>`).join('') || '<li>No activity recorded yet.</li>'}</ol>`}`;
    // The picture comes a moment later into a place that is already there.
    if (events && player.animal) Promise.resolve(person({ profileAnimal: player.animal }, 'table')).then(({ avatar }) => {
        const face = root.querySelector('.oc-face');
        if (face) face.innerHTML = avatar;
    });
    root.querySelector('[data-everybody]')?.addEventListener('click', events?.everybody);
    if (gifts) root.querySelector('[data-gift]')?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        const { ok, body } = await authApi('admin', { method: 'POST', body: { op: 'vip', userId: player.id, on: data.gift === 'give' } });
        if (!root.contains(button)) return;
        if (!ok) {
            root.querySelector('.oc-gift output').textContent = body.error || 'Please try again.';
            button.disabled = false;
            return;
        }
        const { vip, vipNumber, gift } = body.data.user;
        showOwnerDetails(root, { ...player, vip, vipNumber, private: { ...data, gift } }, events);
        root.querySelector('.oc-more').open = true;
    });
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
