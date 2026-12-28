import { blocked } from './check-field.js';
import { label as sundayLabel } from '../lib/sunday-mail.mjs';
import { authApi, escapeHtml, loadAnimalIndex } from './site.js';
import { measure } from './analytics.js';
import { nameField } from './name-field.js';

const active = new Set(['pick', 'fight', 'verdict', 'ask', 'show', 'answer', 'moving', 'move', 'found', 'play', 'ready', 'rest']);
function playing() {
    return document.querySelector('.is-fighting, [data-tourney] [data-pane="fight"]:not([hidden]), [data-stage][data-phase]:not([hidden])')
        || [...document.querySelectorAll('[data-phase]')].some(node => active.has(node.dataset.phase) && node.getClientRects().length);
}

function afterRound() {
    return new Promise(resolve => {
        const observer = new MutationObserver(() => {
            if (playing()) return;
            observer.disconnect();
            resolve();
        });
        observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'data-phase'] });
    });
}

export async function chooseName(user, saveGames) {
    const dialog = document.createElement('dialog');
    if (!dialog.showModal) return false;
    do {
        if (playing()) await afterRound();
        await Promise.race([saveGames(), new Promise(resolve => setTimeout(resolve, 4000))]);
    } while (playing());
    if (!user.needsPublicName) return false;

    // A Roblox name is only offered here. Until its owner taps it, nobody else sees it.
    const wanted = user.roblox?.username;
    const free = wanted && wanted !== user.username && !(await import('../lib/contact.mjs')).contactIn(wanted, { name: true }) && await Promise.race([
        authApi('name&name=' + encodeURIComponent(wanted)).then(({ ok, body }) => ok && body.free).catch(() => false),
        new Promise(resolve => setTimeout(resolve, 2500))
    ]);

    dialog.className = 'name-dialog';
    dialog.setAttribute('aria-labelledby', 'name-title');
    const offer = user.hasEmail && !user.emailNotifications?.enabled && !user.emailNotifications?.unsubscribedAt;
    const sunday = user.sundayMail && user.hasEmail && !user.emailNotifications?.sundayPlace && !user.emailNotifications?.unsubscribedAt;
    dialog.innerHTML = `<form>
        <h2 class="screen-title" id="name-title">Pick your name</h2>
        <p class="small">${user.hasStandIn ? `You’re ${escapeHtml(user.username)} right now. ` : ''}Everybody sees it next to your score. Don’t use your real name.</p>
        <label><span class="visually-hidden">Public username</span>
            <input class="field" name="handle" autocomplete="off" autocapitalize="none" spellcheck="false" autofocus required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" aria-describedby="name-help" />
            <span id="name-help" class="visually-hidden">3 to 20 letters, numbers or underscores.</span>
        </label>
        <div class="name-preview"><span hidden></span><img width="34" height="34" alt="" hidden /><b></b><strong></strong></div>
        ${offer ? '<label class="small"><input type="checkbox" name="updates" /> Email me about new features and game updates. Optional, unsubscribe anytime.</label>' : ''}
        ${sunday ? '<label class="small"><input type="checkbox" name="sundayPlace" /> ' + sundayLabel + '</label>' : ''}
        <p role="alert" class="small" hidden></p>
        <div class="name-action"><button class="btn btn-gold" type="submit">That’s me</button></div>
    </form>`;
    const form = dialog.querySelector('form');
    // Device scores that just arrived may have been the third round.
    if (user.connectProvider) authApi('me', { token: null }).then(async ({ body }) => {
        const current = body?.data?.user;
        if (current?.id !== user.id || !current.connectProvider) return;
        const { offerConnection } = await import('./connect-account.js');
        await offerConnection(current, form.querySelector('.name-action'));
    });
    const input = form.elements.handle;
    const error = form.querySelector('[role="alert"]');
    const [place, photo, name, xp] = form.querySelector('.name-preview').children;
    input.value = free ? wanted : user.username;
    xp.textContent = Number(user.lifetimeXp ?? user.xp ?? 0).toLocaleString('en-US') + ' XP';
    loadAnimalIndex().then(list => {
        const animal = list.find(a => a.n === user.profileAnimal);
        if (animal) { photo.src = animal.i; photo.hidden = false; }
    }).catch(() => {});
    fetch('/api/community?action=week', { credentials: 'same-origin', cache: 'no-store' })
        .then(response => response.ok && response.json()).then(({ data }) => {
            if (!(data?.place > 0)) return;
            place.textContent = data.place;
            place.hidden = false;
            xp.textContent = Number(data.xp).toLocaleString('en-US') + ' XP';
        }).catch(() => {});

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (input.readOnly || await blocked(input) || input.readOnly) return;
        input.readOnly = true;
        const username = input.value.trim();
        const body = { username, firstChoice: true };
        if (form.elements.sundayPlace?.checked) body.sundayPlace = true;
        if (form.elements.updates?.checked) body.updates = true;
        for (const button of form.querySelectorAll('button')) button.disabled = true;
        const result = await authApi('profile', { method: 'PUT', body });
        if ((result.ok && result.body.success) || result.body.code === 'already_chosen') {
            if (result.ok) {
                measure('player_name_selected', { choice: username === user.username ? 'suggested' : 'custom' });
                try { localStorage.setItem('abs:name', String(Date.now())); } catch { /* storage blocked */ }
            }
            location.reload();
            return;
        }
        input.readOnly = false;
        for (const button of form.querySelectorAll('button')) button.disabled = false;
        error.hidden = false;
        error.textContent = result.body.error || 'Could not save your name. Try again.';
        input.setAttribute('aria-invalid', 'true');
        input.focus();
    });
    dialog.addEventListener('cancel', event => event.preventDefault());
    document.body.append(dialog);
    nameField(input, value => { name.textContent = value; error.hidden = true; });
    const viewport = window.visualViewport;
    if (viewport) {
        const fit = () => {
            dialog.style.setProperty('--view-height', viewport.height + 'px');
            dialog.style.top = viewport.offsetTop + 'px';
            dialog.style.bottom = Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + 'px';
        };
        viewport.addEventListener('resize', fit);
        viewport.addEventListener('scroll', fit);
        fit();
    }
    dialog.showModal();
    input.select();
    return true;
}
