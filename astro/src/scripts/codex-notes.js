import { authApi } from './site.js';

const toggle = document.querySelector('[data-codex-toggle]');
const panel = document.querySelector('#codex');
const note = panel.querySelector('textarea');
const send = panel.querySelector('[data-codex-send]');
const status = panel.querySelector('[data-codex-status]');
const checked = panel.querySelector('[data-codex-checked]');
const thread = panel.querySelector('[data-codex-thread]');
const active = () => !toggle.hidden && !panel.hidden && !document.hidden;
let refresh, pending, request = 0;

function clearThread() {
    thread.replaceChildren();
    thread.hidden = true;
    checked.textContent = '';
}

function updateButton() {
    const text = note.value.trim();
    send.disabled = note.readOnly || !text || note.value.length > note.maxLength;
    send.textContent = pending?.text === text && !note.readOnly ? 'Retry' : 'Send';
}

function show(open) {
    clearTimeout(refresh);
    ++request;
    note.readOnly = false;
    status.textContent = '';
    updateButton();
    toggle.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    clearThread();
    if (open) load();
}

export function setNotesOwner(owner) {
    if (!owner) {
        show(false);
        toggle.hidden = true;
        pending = null;
        note.value = '';
        updateButton();
    } else if (toggle.hidden) {
        toggle.hidden = false;
        if (location.hash === '#codex') show(true);
    }
}

const when = value => new Date(value).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
function line(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
}

function draw({ messages, checkedAt }) {
    checked.textContent = checkedAt ? 'Last checked by Codex · ' + when(checkedAt) : '';
    const items = messages.map(message => {
        const item = document.createElement('article');
        line(item, 'small', 'You · ' + when(message.createdAt));
        line(item, 'p', message.text);
        if (message.reply) {
            line(item, 'b', 'Codex' + (message.repliedAt ? ' · ' + when(message.repliedAt) : ''));
            line(item, 'p', message.reply);
        } else line(item, 'small', 'Saved · Reply pending');
        return item;
    });
    thread.replaceChildren(...items);
    thread.hidden = !items.length;
}

// A send supersedes any older read. Keep an unconfirmed ID in memory so a retry
// after a timeout cannot submit the same draft twice.
async function load(body) {
    if (!active() || note.readOnly) return;
    clearTimeout(refresh);
    const current = ++request;
    if (body) {
        note.readOnly = true;
        updateButton();
        status.textContent = 'Saving…';
    }
    const result = body ? await authApi('admin', { method: 'POST', body }) : await authApi('admin&op=codex');
    if (current !== request) return;
    if (result.status === 401 || result.status === 403) return setNotesOwner(false);
    note.readOnly = false;
    const data = result.ok && result.body.data;
    const valid = Array.isArray(data?.messages);
    if (valid && pending && data.messages.some(m => m.id === pending.id)) {
        if (note.value.trim() === pending.text) note.value = '';
        pending = null;
        status.textContent = 'Saved.';
        thread.scrollTop = 0;
    } else if (body) status.textContent = 'Could not confirm. Retry to check and save.';
    else if (!valid) status.textContent = 'Could not refresh. Trying again shortly.';
    else status.textContent = pending ? 'Save unconfirmed. Retry the same message.' : '';
    updateButton();
    if (!active()) return;
    if (valid) draw(data);
    refresh = setTimeout(() => load(), 30000);
}

note.addEventListener('input', () => {
    status.textContent = '';
    updateButton();
});
send.addEventListener('click', () => {
    const text = note.value.trim();
    if (!active() || send.disabled || !text || note.value.length > note.maxLength) return;
    if (pending?.text !== text) pending = { op: 'codex', id: crypto.randomUUID(), text };
    load(pending);
});
toggle.addEventListener('click', () => {
    if (toggle.hidden) return;
    show(panel.hidden);
    if (!panel.hidden) note.focus();
    else if (location.hash === '#codex') history.replaceState(history.state, '', location.pathname + location.search);
});
window.addEventListener('hashchange', () => {
    if (!toggle.hidden) show(location.hash === '#codex');
});
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        clearTimeout(refresh);
        clearThread();
    } else if (active()) load();
});
