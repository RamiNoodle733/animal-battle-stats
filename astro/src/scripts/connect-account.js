import { accountWords } from './account-words.js';

export async function offerConnection(user, before) {
    const key = 'abs:hide-connect:' + user.id;
    let stored;
    try {
        if (localStorage.getItem(key)) return;
        stored = localStorage.getItem('abs:tongue');
    } catch { /* close for this page */ }
    const code = (new URLSearchParams(location.search).get('lang') || stored || navigator.language).split('-')[0];
    const say = await accountWords(code).catch(() => line => line);
    const line = document.createElement('p');
    line.className = 'small';
    line.dataset.connectAccount = '';
    const link = document.createElement('a');
    link.className = 'link';
    link.href = '/login?connect=' + user.connectProvider;
    link.textContent = say('Played here before? Connect your old account.');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-sm';
    close.textContent = say('Close');
    close.onclick = () => {
        line.remove();
        try { localStorage.setItem(key, '1'); } catch { /* closed here */ }
    };
    line.append(link, ' ', close);
    before.before(line);
}
