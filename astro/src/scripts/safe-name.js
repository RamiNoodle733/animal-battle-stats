import '../styles/safe-name.css';
import { insideApp } from '../lib/in-app.mjs';
import { joinWords } from './account-words.js';
import { authApi, passwordSaved } from './site.js';

export async function safeName(slot, { logout, vip = window.ABS_USER?.vip } = {}) {
    const user = window.ABS_USER;
    if (!user?.needsPassword || slot.hasChildNodes()) return;
    const form = document.createElement('form');
    form.className = 'safe-name';
    form.method = 'post';
    form.noValidate = true;
    slot.append(form);
    const say = await joinWords(slot);
    const inside = insideApp(navigator.userAgent, navigator.standalone);
    const phone = /iPhone|iPod|Mobile|Windows Phone/i.test(navigator.userAgent) && !/iPad|Tablet/i.test(navigator.userAgent);
    const named = line => line.replace('{name}', user.username);
    form.innerHTML = `<p></p>
        <input name="username" autocomplete="username" readonly hidden>
        <div><input type="password" name="password" required minlength="8" maxlength="200" autocomplete="new-password"><button type="button" aria-pressed="false"></button></div>
        <small></small><strong role="alert"></strong>
        <button class="btn btn-gold" type="submit"></button>`;
    form.querySelector('p').textContent = logout ? named('Without a password nobody gets back into {name}, not even you.')
        : inside ? say('This name only lives in this app. Add a password and it’s safe.')
            : phone ? say('This name only lives on this phone. Add a password and it’s safe.')
                : say('This name only lives on this device. Add a password and it’s safe.');
    if (import.meta.env.PUBLIC_ABS_VIP === 'on' && vip && !logout) {
        const code = slot.closest('[lang]')?.lang;
        const extra = ['tr', 'nl', 'sv', 'id'].includes(code) && (await import('../../../data/extra-password.json')).default[code];
        const line = phone ? say(`Your {plan} lives on this phone only. Choose a password and it's yours everywhere.`)
            : say(`Your {plan} lives on this device only. Choose a password and it's yours everywhere.`);
        form.querySelector('p').textContent = (extra?.[line] || line).replace('{plan}', 'VIP');
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = extra?.Close || say('Close');
        close.onclick = () => slot.remove();
        form.append(close);
    }
    const { username, password } = form.elements;
    username.value = user.username;
    password.setAttribute('aria-label', say('Password'));
    const toggle = password.nextElementSibling;
    toggle.textContent = say('Show');
    toggle.onclick = () => {
        const show = password.type === 'password';
        password.type = show ? 'text' : 'password';
        toggle.textContent = show ? say('Hide') : say('Show');
        toggle.setAttribute('aria-pressed', String(show));
    };
    form.querySelector('small').textContent = say('At least 8 characters. Don’t reuse your Roblox password.');
    const submit = form.querySelector('[type=submit]');
    submit.textContent = say('Add password');
    if (!inside) {
        const link = document.createElement('a');
        link.href = '/profile?tab=account';
        link.textContent = say('or connect Google or Roblox');
        form.append(link);
    }
    const leave = document.createElement('button');
    if (logout) {
        leave.type = 'button';
        leave.textContent = 'Log out anyway';
        leave.onclick = logout;
        form.append(leave);
    }
    const alert = form.querySelector('strong');
    form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled) return;
        if (password.value.length < 8) {
            alert.textContent = say('Passwords need at least 8 characters.');
            return;
        }
        alert.textContent = '';
        leave.disabled = submit.disabled = true;
        const result = await authApi('password', { method: 'POST', body: { password: password.value } });
        if (!result.ok || !result.body.success) {
            leave.disabled = submit.disabled = false;
            alert.textContent = say(result.status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : 'Something went wrong. Please try again.');
            return;
        }
        passwordSaved(result.body.data);
        form.setAttribute('role', 'status');
        form.textContent = named(say('{name} is safe now.'));
    };
}
