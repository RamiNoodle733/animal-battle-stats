// Only a decision lasts for this visit. No number leaves the input.
export function decision(value) {
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 120) return null;
    return Number(value) < 13 ? 'closed' : 'open';
}

const key = 'abs:visit-choice';
let choice;
const listeners = new Set();
let channel;
function remember(next) {
    if (choice === 'closed' || choice === next) return;
    choice = next;
    try { globalThis.sessionStorage.setItem(key, next); } catch { /* this page only */ }
    for (const show of listeners) show(next);
}

export function visitChoice() {
    try {
        if (!choice || globalThis.sessionStorage.getItem(key) === 'closed') choice = globalThis.sessionStorage.getItem(key);
    } catch { /* storage is blocked */ }
    return choice;
}

// A second tab can ask other open tabs about a refusal. Never use another tab to grant access.
function listen() {
    if (channel) return;
    try {
        channel = new globalThis.BroadcastChannel(key);
        channel.onmessage = ({ data }) => {
            if (data === 'closed') remember(data);
            if (data === 'ask' && visitChoice() === 'closed') channel.postMessage('closed');
        };
        channel.postMessage('ask');
    } catch { /* session storage still covers back and reload */ }
}

export function askFirst(before, say, open, closed) {
    const form = globalThis.document.createElement('form');
    form.method = 'post';
    form.noValidate = true;
    form.autocomplete = 'off';
    form.className = 'auth-form visit';
    form.dataset.visit = '';
    form.innerHTML = '<label class="fld"><span></span><input class="field" type="number" inputmode="numeric" autocomplete="off"></label><p role="alert" class="small" hidden></p><button class="btn btn-gold" type="submit"></button>';
    form.querySelector('span').textContent = say('How old are you?');
    form.querySelector('button').textContent = say('Next');
    const input = form.querySelector('input');
    const error = form.querySelector('p');
    before.before(form);
    function show(answer) {
        if (!answer) return;
        input.value = '';
        form.hidden = true;
        if (answer === 'open') open();
        else {
            before.hidden = true;
            if (closed) closed();
            else {
                const note = globalThis.document.createElement('p');
                note.textContent = say(`You're all set. Ask a parent to help if you forget your password.`);
                form.replaceWith(note);
            }
        }
    }
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (visitChoice()) return show(choice);
        const answer = decision(input.value);
        if (!answer) {
            error.hidden = false;
            error.textContent = say('Type your age as a number.');
            return;
        }
        remember(answer);
        if (answer === 'closed') channel?.postMessage(answer);
    });
    listeners.add(show);
    listen();
    show(visitChoice());
    globalThis.addEventListener('pageshow', event => {
        if (event.persisted && (!form.hidden || visitChoice() === 'closed')) show(visitChoice());
    });
    return form;
}
