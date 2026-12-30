// /admin: lists players for admins and moderators and runs the moderation
// actions (lib/admin.js). The server checks the role on every call.
import { authApi, escapeHtml, toast } from './site.js';
import { blocked, watch } from './check-field.js';
import { setNotesOwner } from './codex-notes.js';

const $ = (selector, root = document) => root.querySelector(selector);
const app = $('[data-admin-app]');
const gate = $('[data-admin-gate]');
const rows = $('[data-rows]');
const dialog = $('[data-dialog]');
dialog.addEventListener('submit', async event => {
    const fields = event.target.elements;
    if (event.submitter?.value !== 'ok' || !fields.displayName) return;
    event.preventDefault();
    if (await blocked(fields.username) || await blocked(fields.displayName)) return;
    if (dialog.open) dialog.close('ok');
});
const search = new URLSearchParams(location.search);
const initialFilter = ['all', 'names', 'muted', 'staff', 'recent', 'outreach', 'deleted'].includes(search.get('filter')) ? search.get('filter') : 'all';
const view = { filter: initialFilter, q: (search.get('q') || '').trim().slice(0, 40), page: 1, total: 0, pageSize: 50, you: null };
$('[data-search]').elements.q.value = view.q;
document.querySelectorAll('[data-filter]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.filter === view.filter)));

function fmtDate(value) {
    if (!value) return '–';
    return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function showGate(text, login = false) {
    $('[data-gate-text]').textContent = text;
    $('[data-gate-login]').hidden = !login;
}

let summaryRequest = 0;
async function loadSummary() {
    const current = ++summaryRequest;
    const result = await authApi('admin&op=summary');
    if (current !== summaryRequest) return false;
    setNotesOwner(result.ok && result.body.data?.you?.owner === true);
    if (!result.ok) return false;
    const data = result.body.data;
    for (const node of document.querySelectorAll('[data-stat]')) node.textContent = Number(data[node.dataset.stat] || 0).toLocaleString('en-US');
    view.you = data.you;
    $('[data-activity-links]').hidden = $('[data-filter="deleted"]').hidden = !data.you.owner;
    $('[data-filter="outreach"]').hidden = !data.outreach;
    $('[data-email-tile]').hidden = !data.outreach;
    if (data.outreach) {
        $('[data-updates]').textContent = data.outreach.newFeatures.toLocaleString();
        for (const option of $('[data-topic]').options) {
            option.dataset.label ||= option.textContent;
            option.textContent = `${option.dataset.label} (${data.outreach[option.value]})`;
        }
        $('[data-mail-info]').textContent = `${data.outreach.configured ? 'Provider configured' : 'Provider unavailable'} · ${data.outreach.verified} verified addresses. This list only includes players who opted into the selected topic. Send individual game updates from Profile.`;
    }
    $('[data-you]').textContent = data.you.owner ? 'Signed in as the owner (admin)' : `Signed in as ${data.you.role}`;
    return true;
}

function rowHtml(user) {
    const history = `/community#events/${encodeURIComponent(user.username)}/${encodeURIComponent(user.id)}`;
    if (user.deletedAt) return `<div class="adm-row"><a href="${history}">${escapeHtml(user.username)}</a>
        <span>Deleted on ${escapeHtml(fmtDate(user.deletedAt))}, by ${user.by === 'staff' ? 'staff' : 'the person'}</span>
        <a class="btn btn-sm" href="${history}">Events</a></div>`;
    const isAdmin = view.you?.role === 'admin';
    const state = [];
    if (user.role !== 'user') state.push(`<span class="chip chip-cyan">${escapeHtml(user.role)}${user.owner ? ' · owner' : ''}</span>`);
    if (user.hidden) state.push(`<span class="chip chip-red">Shown as ${escapeHtml(user.shownAs)}</span>`);
    if (user.brokenRule) state.push(`<span class="chip chip-orange">Breaks: ${escapeHtml(user.brokenRule)}</span>`);
    if (user.mutedUntil) state.push(`<span class="chip chip-red">Muted until ${escapeHtml(fmtDate(user.mutedUntil))}</span>`);
    if (!state.length) state.push('<span class="chip chip-green">OK</span>');
    const reason = user.reason ? `<small>${escapeHtml(user.reason)}${user.censoredBy === 'auto' ? ' (automatic)' : ''}</small>` : '';
    const acts = [];
    if (user.role !== 'admin') {
        acts.push(user.censored ? `<button class="btn btn-sm" type="button" data-act="restore">Show name</button>` : `<button class="btn btn-danger btn-sm" type="button" data-act="censor">Hide name</button>`);
        acts.push(user.mutedUntil ? `<button class="btn btn-sm" type="button" data-act="unmute">Unmute</button>` : `<button class="btn btn-sm" type="button" data-act="mute">Mute</button>`);
        if (isAdmin) acts.push(`<button class="btn btn-sm" type="button" data-act="rename">Rename</button>`);
        if (isAdmin) acts.push(`<button class="btn btn-sm" type="button" data-act="role">Role</button>`);
    }
    const profile = `/profile/${encodeURIComponent(user.username)}`;
    const when = (value) => value ? new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Not recorded';
    const latest = user.latest;
    const activity = latest ? [latest.username && latest.username !== user.username ? latest.username + ' · ' + user.username : '',
        latest.type.replaceAll('_', ' '), latest.page].filter(Boolean).join(' · ') : 'No events recorded';
    // The name everybody sees comes first. A hidden one stands here as it is, its chip says what others see.
    const shown = user.hidden ? user.displayName || user.username : user.shownAs || user.username;
    return `<div class="adm-row${user.hidden ? ' is-hidden' : ''}" data-user="${escapeHtml(user.id)}">
        <div class="who"><b><a href="${profile}">${escapeHtml(shown)}</a></b>
        <small>${shown !== user.username ? `Signs in as ${escapeHtml(user.username)} · ` : ''}Lv ${Number(user.level)} · Joined ${escapeHtml(fmtDate(user.createdAt))}${user.roblox ? ' · Roblox' : ''}${user.google ? ' · Google' : ''}</small>
        <div class="state">${state.join('')}${reason}${user.contact ? `<small>${escapeHtml(user.contact)}${user.needsPublicName ? ' · Name pending' : ''}</small>` : ''}</div></div>
        <div class="activity">
            ${view.you.owner ? `<strong>${escapeHtml(user.location || 'Location unavailable')}</strong>
            <small><a href="${history}">${escapeHtml(activity)}</a>${latest ? ` · ${escapeHtml(when(latest.at))}` : ''}</small>` : ''}
            <small>Last login · ${escapeHtml(when(user.lastLogin))}</small>
        </div>
        <div class="actions-wrap"><div class="acts">
            <a class="btn btn-sm" href="${profile}" target="_blank" rel="noopener">Profile</a>
            ${view.you.owner ? `<a class="btn btn-sm" href="${history}">Events</a>` : ''}
        </div>${acts.length ? `<details${view.filter === 'names' || view.filter === 'muted' || view.q === user.username ? ' open' : ''}><summary>Moderate</summary><div class="acts">${acts.join('')}</div></details>` : ''}</div>
    </div>`;
}

const cache = new Map();
let requestNumber = 0;
async function loadList() {
    const request = ++requestNumber;
    $('[data-sort]').hidden = view.filter === 'deleted';
    $('[data-audience]').hidden = view.filter !== 'outreach' || !view.you?.owner;
    $('[data-prev]').disabled = $('[data-next]').disabled = true;
    $('[data-page]').textContent = '';
    rows.innerHTML = '<p class="adm-note">Loading…</p>';
    const params = new URLSearchParams({ op: 'users', filter: view.filter, q: view.q, page: String(view.page), sort: $('[data-sort]').value, topic: $('[data-topic]').value });
    const result = await authApi(`admin&${params.toString()}`);
    if (request !== requestNumber) return;
    if (!result.ok) {
        if (result.status === 401 || result.status === 403) setNotesOwner(false);
        rows.innerHTML = `<p class="adm-note">${escapeHtml(result.body.error || 'Could not load players.')}</p>`;
        return;
    }
    const data = result.body.data;
    rows.scrollTop = 0;
    view.total = data.total;
    view.pageSize = data.pageSize;
    cache.clear();
    data.users.forEach((user) => cache.set(user.id, user));
    const day = n => String(n).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    const counts = data.tallies?.length ? '<h3 class="sub-h">Anonymous totals</h3>' + data.tallies.map(t =>
        `<p class="small">Joined ${day(t.joined)} · Left ${day(t.left)} · ${escapeHtml(t.method)} · Level ${t.level} · ${t.rounds} rounds · ${t.days} days</p>`).join('') : '';
    rows.innerHTML = data.users.map(rowHtml).join('') + counts || '<p class="adm-note">Nobody here.</p>';
    const pages = Math.max(1, Math.ceil(view.total / view.pageSize));
    $('[data-page]').textContent = `Page ${view.page} of ${pages} · ${view.total.toLocaleString('en-US')} ${view.filter === 'deleted' ? 'rows' : 'players'}`;
    $('[data-prev]').disabled = view.page <= 1;
    $('[data-next]').disabled = view.page >= pages;
    $('[data-list-note]').textContent = view.filter === 'names'
        ? 'Players whose username or display name breaks the name rules, and every name an admin hid. Hidden names show as "Player 1a2b" everywhere until the player renames.'
        : view.filter === 'deleted' ? 'Private copies last 30 days. Search only finds copies.'
        : `${view.total.toLocaleString()} matching players${view.you.owner ? ' · Locations are approximate, from the latest event with a location.' : ''}`;
}

// A small form in the dialog; resolves to the form values, or null when cancelled.
function ask(title, bodyHtml, okLabel = 'Save') {
    $('[data-dialog-title]').textContent = title;
    $('[data-dialog-body]').innerHTML = bodyHtml;
    dialog.querySelectorAll('[name=username], [name=displayName]').forEach(watch);
    $('[data-dialog-ok]').textContent = okLabel;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => {
        dialog.addEventListener('close', () => {
            if (dialog.returnValue !== 'ok') return resolve(null);
            resolve(Object.fromEntries(new FormData($('[data-dialog-form]')).entries()));
        }, { once: true });
    });
}

async function act(userId, action) {
    const user = cache.get(userId);
    if (!user) return;
    let body = { op: action, userId };
    if (action === 'censor') {
        const values = await ask(`Hide ${user.username}'s name`, `
            <p class="adm-note" style="margin:6px 0">Everyone else sees "Player ${escapeHtml(user.id.slice(-4))}" and the player is asked to pick a new name.</p>
            <label>Which name<select class="field" name="target"><option value="both">Username and display name</option><option value="username">Username</option><option value="displayName">Display name</option></select></label>
            <label>Reason the player sees<input class="field" name="reason" maxlength="200" placeholder="Your name breaks the site's name rules." /></label>`, 'Hide name');
        if (!values) return;
        body = { ...body, ...values };
    } else if (action === 'mute') {
        const values = await ask(`Mute ${user.username}`, `
            <label>For how long<select class="field" name="hours"><option value="1">1 hour</option><option value="24" selected>1 day</option><option value="168">1 week</option><option value="720">30 days</option><option value="0">Until unmuted</option></select></label>
            <label>Reason<input class="field" name="reason" maxlength="200" placeholder="Breaking the chat rules" /></label>`, 'Mute');
        if (!values) return;
        body = { ...body, hours: Number(values.hours), reason: values.reason };
    } else if (action === 'rename') {
        const values = await ask(`Rename ${user.username}`, `
            <label>Username (3 to 20 letters, numbers or _)<input class="field" name="username" maxlength="20" value="${escapeHtml(user.username)}" /></label>
            <label>Display name<input class="field" name="displayName" maxlength="30" value="${escapeHtml(user.displayName || user.username)}" /></label>`);
        if (!values) return;
        body = { ...body, username: values.username.trim(), displayName: values.displayName.trim() };
    } else if (action === 'role') {
        const values = await ask(`Role for ${user.username}`, `
            <label>Role<select class="field" name="role"><option value="user"${user.role === 'user' ? ' selected' : ''}>Player</option><option value="moderator"${user.role === 'moderator' ? ' selected' : ''}>Moderator (can hide names and mute)</option>${view.you?.owner ? '<option value="admin">Admin</option>' : ''}</select></label>`);
        if (!values) return;
        body = { ...body, role: values.role };
    }
    const result = await authApi('admin', { method: 'POST', body });
    if (!result.ok) {
        toast(result.body.error || 'That did not work.');
        return;
    }
    toast('Saved.');
    loadSummary();
    loadList();
}

async function init() {
    ++summaryRequest;
    setNotesOwner(false);
    if (window.ABS_AUTH === 'guest') {
        ++requestNumber;
        cache.clear();
        rows.replaceChildren();
        app.hidden = true;
        gate.hidden = false;
        showGate('Log in with an admin account to use these tools.', true);
        return;
    }
    const user = window.ABS_USER;
    if (!user) return;
    if (user.role !== 'admin' && user.role !== 'moderator') {
        showGate('This page is for Animal Battle Stats admins.');
        return;
    }
    if (!await loadSummary()) {
        showGate('This page is for Animal Battle Stats admins.');
        return;
    }
    gate.hidden = true;
    app.hidden = false;
    if (view.you.owner) loadReports();
    loadList();
}

document.addEventListener('abs:user', init);
document.addEventListener('abs:guest', init);
window.addEventListener('pagehide', () => { ++summaryRequest; setNotesOwner(false); });
window.addEventListener('pageshow', event => { if (event.persisted) init(); });
if (window.ABS_AUTH) init();

document.querySelectorAll('[data-filter]').forEach((tab) => tab.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach((other) => other.setAttribute('aria-selected', String(other === tab)));
    view.filter = tab.dataset.filter;
    view.page = 1;
    loadList();
}));
$('[data-search]').addEventListener('submit', (event) => {
    event.preventDefault();
    view.q = new FormData(event.currentTarget).get('q').trim();
    view.page = 1;
    loadList();
});
for (const selector of ['[data-sort]', '[data-topic]']) $(selector).addEventListener('change', () => { view.page = 1; loadList(); });
$('[data-search]').elements.q.addEventListener('search', (event) => {
    if (!event.target.value && view.q) { view.q = ''; view.page = 1; loadList(); }
});
async function loadReports() {
    const section = $('#reported');
    const list = $('[data-reports]');
    section.hidden = false;
    const result = await authApi('reported');
    if (!result.ok) { list.textContent = 'Could not load reports.'; return; }
    list.innerHTML = '<p>Posts hidden by the contact check: ' + Number(result.body.contactHidden || 0) + '</p>' +
        (result.body.data.map(row => `<article data-post="${escapeHtml(row.id)}" data-type="${escapeHtml(row.type)}">
        <b>${escapeHtml(row.writer)}</b> · ${row.count} ${row.count === 1 ? 'report' : 'reports'}
        ${row.reason ? `<p>${escapeHtml(row.reason)}</p>` : ''}
        <p>${escapeHtml(row.content)}</p>
        <button class="btn" data-decision="keep">Keep</button>
        <button class="btn" data-decision="hide">Hide</button>
    </article>`).join('') || 'No reports to review.');
    if (location.hash === '#reported') section.scrollIntoView();
}

$('[data-reports]').addEventListener('click', async event => {
    const button = event.target.closest('[data-decision]');
    if (!button) return;
    const post = button.closest('article');
    for (const b of post.querySelectorAll('button')) b.disabled = true;
    const result = await authApi('review', { method: 'POST', body: {
        id: post.dataset.post, type: post.dataset.type, decision: button.dataset.decision
    } });
    if (!result.ok) toast('Could not save your decision.');
    await loadReports();
});

$('[data-prev]').addEventListener('click', () => { view.page = Math.max(1, view.page - 1); loadList(); });
$('[data-next]').addEventListener('click', () => { view.page += 1; loadList(); });
rows.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    act(button.closest('[data-user]').dataset.user, button.dataset.act);
});
$('[data-check]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get('name').trim();
    if (!name) return;
    const result = await authApi(`admin&op=check&name=${encodeURIComponent(name)}`);
    const out = $('[data-check-result]');
    if (!result.ok) { out.textContent = result.body.error || 'Could not check.'; return; }
    const data = result.body.data;
    out.innerHTML = data.allowed
        ? `<b style="color:#86f2c2">Allowed.</b> "${escapeHtml(data.name)}" passes the name rules.`
        : `<b style="color:#ff9aa5">Blocked</b> (${escapeHtml(data.category || 'rules')}).${data.reservedOnly ? ' Only blocked for new names; existing players keep it.' : ''}`;
});
