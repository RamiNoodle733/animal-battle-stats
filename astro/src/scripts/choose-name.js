import { authApi, escapeHtml } from './site.js';
import { measure } from './analytics.js';

export function chooseName(user) {
    const key = `abs-name-later-${user.id}`;
    try { if (sessionStorage.getItem(key)) return false; } catch { /* optional */ }
    const dialog = document.createElement('dialog');
    // An iPhone from before 2022 can't open it. The player keeps the name they have, and the page goes on.
    if (!dialog.showModal) return false;
    dialog.className = 'name-dialog';
    dialog.setAttribute('aria-labelledby', 'name-title');
    const offer = user.hasEmail && !user.emailNotifications?.enabled && !user.emailNotifications?.unsubscribedAt;
    dialog.innerHTML = `<form style="display:grid;gap:14px">
        <div><p class="eyebrow">Your player profile</p>
        <h2 class="screen-title" id="name-title" style="font-size:2rem">Pick your player name</h2></div>
        <p class="small">This is how you’ll appear in comments, fights and the rankings. Use a nickname and keep your real name private.</p>
        <label class="small">Public username
            <input class="field" style="display:block;width:100%;margin:6px 0" name="handle" autocomplete="off" autocapitalize="none" spellcheck="false" autofocus required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" placeholder="e.g. SnowLeopard7" aria-describedby="name-help" />
            <span id="name-help">3–20 letters, numbers or underscores. You can change it in Profile.</span>
        </label>
        ${offer ? '<label class="small"><input type="checkbox" name="updates" /> Email me about new features and game updates. Optional, unsubscribe anytime.</label>' : ''}
        <p role="alert" class="small" hidden></p>
        <div class="btn-row"><button class="btn btn-gold" type="submit">Save my name</button>
        <button class="btn btn-sm" type="button" data-keep>Keep ${escapeHtml(user.username)}</button>
        <button class="btn btn-sm" type="button" data-later>Later</button></div>
    </form>`;
    const form = dialog.querySelector('form');
    const error = form.querySelector('[role="alert"]');
    let busy = false;
    async function save(keep) {
        if (busy) return;
        busy = true;
        const username = form.elements.handle.value.trim();
        const changes = keep ? { keepPublicName: true } : { username, displayName: username, keepPublicName: username === user.username };
        if (form.elements.updates?.checked) changes.updates = true;
        for (const button of form.querySelectorAll('button')) button.disabled = true;
        const result = await authApi('profile', { method: 'PUT', body: changes });
        if (result.ok) {
            measure('player_name_selected', { choice: keep ? 'keep' : 'custom' });
            location.reload();
            return;
        }
        busy = false;
        for (const button of form.querySelectorAll('button')) button.disabled = false;
        error.hidden = false;
        error.textContent = result.body.error || 'Could not save your name. Try again.';
        form.elements.handle.focus();
    }
    form.addEventListener('submit', (event) => { event.preventDefault(); save(false); });
    form.querySelector('[data-keep]').addEventListener('click', () => save(true));
    form.querySelector('[data-later]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
        try { sessionStorage.setItem(key, '1'); } catch { /* optional */ }
        dialog.remove();
        document.dispatchEvent(new CustomEvent('abs:ready', { detail: user }));
    });
    document.body.appendChild(dialog);
    dialog.showModal();
    return true;
}
