import { blocked, watch } from './check-field.js';
// Settings on your own profile (pages/profile.astro): name, profile animal, Roblox, email, sign-ins,
// password, log out and delete. Loaded only when the owner opens it.
import { artVars, authApi as api, passwordSaved, escapeHtml as esc, loadAnimalIndex, toast } from './site.js';
import { ago, loadGame, trainerHtml } from './roblox-trainer.js';
import { trackLogout } from './track.js';
import { sfx } from './sfx.js';
import { accountWords } from './account-words.js';
import { insideApp } from '../lib/in-app.mjs';

const count = (value) => Number(value || 0).toLocaleString('en-US');
const post = (action, body = {}) => api(action, { method: 'POST', body });

// Why there is no fresh game progress, in words.
const SYNC_ERRORS = {
    not_configured: 'Game progress isn’t switched on yet.',
    no_access: 'Game progress isn’t switched on yet.',
    busy: 'Roblox is busy right now.',
    unavailable: 'Roblox didn’t answer just now.'
};

// player: the owner, as the server sent them. onChange(fields): something about them changed. reload(): ask the server again.
export function makeSettings({ root, player, onChange, reload }) {
    const view = root.querySelector('[data-p-settings-view]');
    const $ = (selector) => view.querySelector(selector);
    const $$ = (selector) => [...view.querySelectorAll(selector)];
    let me = player;
    let ready = {}; // which sign-ins are set up, and whether the server sends email
    let robloxFor = null; // the Roblox account the card is drawn for

    function change(fields) {
        me = { ...me, ...fields };
        onChange(fields);
        paint();
    }
    // Shows why something did not work. True when it did.
    function worked(result, otherwise) {
        if (!result.ok) {
            sfx.error();
            toast(result.body.error || otherwise);
        }
        return result.ok;
    }

    /* ---------------------------------------------------------------- name */

    const form = $('[data-p-form]');
    let editing;
    function editName(key) {
        const previous = editing;
        editing = key;
        for (const button of $$('[data-edit]')) {
            const field = button.dataset.edit;
            const active = key === field;
            button.setAttribute('aria-expanded', String(active));
            $('#' + field + '-editor').hidden = !active;
            form.elements[field].disabled = !active;
            form.elements[field].value = me[field] || me.username;
        }
        if (key) form.elements[key].focus();
        else if (previous) $('[data-edit="' + previous + '"]').focus();
    }
    for (const button of $$('[data-edit]')) button.addEventListener('click', () => editName(button.dataset.edit));
    for (const button of $$('[data-cancel]')) button.addEventListener('click', () => editName());

    let animals = [];
    function paintName() {
        const title = me.displayName || me.username;
        $('[data-current-name]').textContent = title;
        const animal = animals.find(a => a.n === me.profileAnimal || a.s === me.profileAnimal);
        $('[data-current-animal]').textContent = 'Level ' + (me.level || 1) + (animal ? ' · ' + animal.n : '');
        const picture = $('.portrait');
        if (animal) picture.replaceChildren(Object.assign(new Image(), { src: animal.m, alt: '' }));
        else picture.textContent = me.level || 1;
        $('[data-value="displayName"]').textContent = title;
        const remaining = me.usernameChangesRemaining;
        $('[data-value="username"]').textContent = me.username + (typeof remaining === 'number' ? ' · ' + remaining + (remaining === 1 ? ' change' : ' changes') + ' left this week' : '');
        const flag = $('[data-p-flag]');
        flag.hidden = !me.requiresUsernameChange;
        flag.textContent = `${me.moderationReason || 'Your name needs a change before it can show to other players.'} Until then everyone else sees you as "Player ${String(me.id).slice(-4)}".`;
        $('[data-p-admin]').hidden = !['admin', 'moderator'].includes(me.role);
    }
    async function save(changes, message) {
        const result = await api('profile', { method: 'PUT', body: changes });
        if (!worked(result, 'Could not save. Try again.')) return;
        if (result.body.data.token) {
            window.ABS_TOKEN = result.body.data.token;
            window.ABS_USER.username = result.body.data.user.username;
            for (const input of root.querySelectorAll('.safe-name [name=username]')) input.value = window.ABS_USER.username;
        }
        change(result.body.data.user);
        sfx.coin();
        toast(message);
        return true;
    }
    watch(form.elements.username);
    watch(form.elements.displayName);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const field = editing;
        if (!field) return;
        const input = form.elements[field];
        const value = input.value.trim();
        if (value === (me[field] || me.username)) return editName();
        if (await blocked(input, value) || editing !== field || input.value.trim() !== value) return;
        if (field === 'username' && !/^[A-Za-z0-9_]{3,20}$/.test(value)) {
            sfx.error();
            return toast('Usernames are 3 to 20 letters, numbers or underscores.');
        }
        if (await save({ [field]: value }, 'Profile saved') && editing === field) editName();
    });

    /* ---------------------------------------------------------------- profile animal */

    const grid = $('[data-p-grid]');
    const cardHtml = (animal) => `<span class="card tier-${animal.tier.toLowerCase()} bio-${animal.b}"><span class="card-inner">
        <span class="card-power"><b>${animal.p}</b><small>PWR</small></span>
        <span class="tier-badge tier-${animal.tier.toLowerCase()}">${animal.tier}</span>
        <span class="card-art"><img src="${animal.i}" alt="" style="${artVars(animal)}" loading="lazy" decoding="async"></span>
        <span class="card-plate"><span class="card-name">${esc(animal.n)}</span><span class="card-meta">${esc(animal.cls)}</span></span>
        <span class="card-glare"></span>
    </span></span>`;
    loadAnimalIndex().then((list) => {
        animals = list;
        paintName();
        const owned = new Set(me.ownedProfileAnimals || []);
        const choices = list.filter((animal) => owned.has(animal.s));
        $('[data-p-owned-count]').textContent = `${choices.length} owned card${choices.length === 1 ? '' : 's'} available as your profile picture.`;
        grid.innerHTML = choices.map((animal) => `<button type="button" class="p-opt" data-name="${esc(animal.n)}" data-q="${esc(`${animal.n} ${animal.sci} ${animal.t}`.toLowerCase())}" title="${esc(animal.n)}">${cardHtml(animal)}</button>`).join('') || '<p class="small muted">Collect your first card to choose a profile picture.</p>';
        grid.removeAttribute('aria-busy');
        paintPicked();
    });
    const paintPicked = () => grid.querySelectorAll('.p-opt').forEach((option) => option.setAttribute('aria-pressed', String(option.dataset.name === me.profileAnimal)));
    let choosing = false;
    grid.addEventListener('click', async (event) => {
        const option = event.target.closest('.p-opt');
        if (!option || choosing || option.dataset.name === me.profileAnimal) return;
        choosing = true;
        if (await save({ profileAnimal: option.dataset.name }, `${option.dataset.name} is your profile animal`)) {
            expand('animal', false);
            $('[data-change-animal]').focus();
        }
        choosing = false;
    });
    $('[data-p-q]').addEventListener('input', (event) => {
        const needle = event.target.value.trim().toLowerCase();
        for (const option of grid.querySelectorAll('.p-opt')) option.hidden = Boolean(needle) && !option.dataset.q.includes(needle);
    });

    /* ---------------------------------------------------------------- roblox */

    function paintRoblox() {
        const account = me.robloxLinked ? me.roblox : null;
        $('[data-provider-roblox]').hidden = !account && !ready.roblox;
        $('#roblox').hidden = $('[data-provider-roblox]').hidden || $('[data-p-roblox-account]').getAttribute('aria-expanded') !== 'true';
        $('[data-rb-linked]').hidden = !account;
        $('[data-rb-empty]').hidden = Boolean(account);
        $('[data-rb-off]').hidden = Boolean(ready.roblox);
        $('[data-rb-link]').toggleAttribute('aria-disabled', !ready.roblox);
        if (!account) { robloxFor = null; return; }
        $('[data-rb-display]').textContent = account.displayName || account.username || 'Roblox player';
        $('[data-rb-user]').textContent = account.username ? `@${account.username}` : '';
        $('[data-rb-profile]').href = account.profileUrl;
        $('[data-rb-public]').checked = Boolean(account.showPublic);
        if (robloxFor !== account.userId) loadRoblox(account.userId);
    }
    async function loadRoblox(userId, { sync = false } = {}) {
        robloxFor = userId;
        const button = $('[data-rb-sync]');
        button.disabled = true;
        const [result, game] = await Promise.all([api(`roblox-player${sync ? '&sync=1' : ''}`), loadGame().catch(() => null)]);
        button.disabled = false;
        const card = result.ok ? result.body.data : null;
        if (!card?.linked || robloxFor !== userId) return;
        if (card.headshot) {
            $('[data-rb-head]').src = card.headshot;
            $('[data-rb-head]').hidden = false;
        }
        const values = new Map((card.stats || []).map((stat) => [stat.id, stat.value]));
        for (const cell of $$('[data-rb-stat]')) {
            const value = values.get(cell.dataset.rbStat);
            cell.textContent = value == null ? '–' : count(value);
        }
        $('[data-rb-note]').textContent = !card.live ? 'Your stats show up here once the game is live.'
            : card.stats ? 'From the game’s global leaderboards.' : 'In-game stats are unavailable right now.';
        // The game progress, read from their save.
        const progress = card.game || {};
        const snap = progress.snapshot;
        $('[data-rb-trainer]').innerHTML = snap && game ? trainerHtml(game, snap, { own: true, days: player.extreme?.streak }) : '';
        button.hidden = !card.live;
        const error = progress.error ? SYNC_ERRORS[progress.error] || 'Your game progress couldn’t be read just now.' : '';
        $('[data-rb-sync-note]').textContent = !card.live ? 'Your game progress shows up here once the game is live.'
            : snap ? `${snap.playing ? 'You’re in the game right now. ' : ''}From the game ${ago(progress.at)}.${error ? ` ${error} This is the last one we got.` : ''}`
                : error || 'No game save yet: play once and your trainer, animals and trophies show up here.';
        const added = progress.added || [];
        $('[data-rb-fresh]').hidden = !added.length;
        if (added.length) {
            $('[data-rb-fresh]').textContent = `${added.length} card${added.length === 1 ? '' : 's'} from the game joined your collection: ${added.slice(0, 5).map((one) => one.name).join(', ')}${added.length > 5 ? ` and ${added.length - 5} more` : ''}.`;
            sfx.win();
        }
    }
    $('[data-rb-sync]').addEventListener('click', () => { if (me.roblox?.userId) loadRoblox(me.roblox.userId, { sync: true }); });
    $('[data-rb-unlink]').addEventListener('click', async () => {
        if (!confirm('Disconnect your Roblox account from this profile? Cards it brought over stay in your collection. You can connect it again any time.')) return;
        const result = await post('unlink-roblox');
        if (!worked(result, 'Could not disconnect Roblox.')) return;
        change(result.body.data.user);
        toast('Roblox account disconnected');
    });
    $('[data-rb-public]').addEventListener('change', async ({ target }) => {
        const showPublic = target.checked;
        if (!worked(await post('roblox-settings', { showPublic }), 'Could not save that.')) { target.checked = !showPublic; return; }
        if (me.roblox) me.roblox.showPublic = showPublic;
        toast(showPublic ? 'Your public profile now shows your Roblox name' : 'Your Roblox name is hidden on your public profile');
    });

    /* ---------------------------------------------------------------- email and sign-ins */

    const add = $('[data-add-email]');
    const saveEmail = add.querySelector('button');
    const emailNote = $('[data-email-note]');
    let say = (line) => line;
    let emailOpen = false;
    let asking = false;
    let canEnter = () => false;
    const editEmail = $('[data-edit-email]');
    const replace = $('[data-replace-email]');
    const remove = $('[data-remove-email]');
    let kept;
    try { kept = localStorage.getItem('abs:tongue'); } catch { /* browser language */ }
    const code = (new URLSearchParams(location.search).get('lang') || kept || navigator.language).split('-')[0];
    const translated = accountWords(code).then(words => {
        say = words;
        add.querySelector('span').textContent = say('Email');
        add.querySelector('small').textContent = say('Only to get back in if you forget your password. Never shown to anyone.');
        remove.textContent = say('Remove email');
        paintAccount();
    }).catch(() => { /* English still works offline */ });

    async function askEmail() {
        if (asking) return;
        asking = true;
        replace.hidden = editEmail.hidden = true;
        await translated;
        const { askFirst, visitChoice } = await import('../lib/visit.mjs');
        canEnter = () => visitChoice() === 'open';
        askFirst(add, say, async () => {
            const result = await post('allow-email', { emailAllowed: true });
            emailOpen = result.ok && result.body.success && visitChoice() === 'open';
            if (!emailOpen) {
                emailNote.hidden = false;
                emailNote.textContent = say('Something went wrong. Please try again.');
            }
            paintAccount();
        });
    }
    replace.addEventListener('click', () => {
        if (!me.email || me.hasEmail === false) return askEmail();
        editEmail.hidden = !editEmail.hidden;
        replace.setAttribute('aria-expanded', String(!editEmail.hidden));
    });
    $('[data-change-email]').addEventListener('click', askEmail);
    remove.addEventListener('click', async () => {
        if (!confirm(say('Remove your email?'))) return;
        remove.disabled = true;
        const result = await post('remove-email');
        if (result.ok && result.body.success) return location.reload();
        remove.disabled = false;
        toast(say('Something went wrong. Please try again.'));
    });
    saveEmail.disabled = false;
    add.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (saveEmail.disabled || add.hidden || !emailOpen || !canEnter()) return;
        saveEmail.disabled = true;
        const result = await post('add-email', { email: add.elements.email.value.trim(), ...(me.hasEmail && { replace: true }) });
        saveEmail.disabled = false;
        emailNote.hidden = false;
        if (!result.ok || !result.body.success) {
            emailNote.textContent = result.status === 429 ? say('Too many attempts. Wait a few minutes and try again.')
                : say(['Please provide a valid email address', 'An account with this email already exists', 'You already have an email.'].includes(result.body.error)
                    ? result.body.error : 'Something went wrong. Please try again.');
            add.elements.email.focus();
            return;
        }
        const { email, mailed } = result.body.data;
        emailOpen = asking = replace.hidden = false;
        add.reset();
        change({ email, hasEmail: true, emailVerified: false, authProviders: me.authProviders?.map(p => ({ ...p, email: null })) });
        emailNote.textContent = say(mailed ? 'Check your email to verify it.' : 'Email saved. We could not send the link.');
    });

    $('[data-send-link]').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        const result = await post('add-email', { email: me.email, resend: true });
        emailNote.hidden = false;
        emailNote.textContent = result.body?.data?.mailed ? 'Check your email to verify it.' : 'We could not send the link.';
        button.disabled = false;
    });

    function paintAccount() {
        const hasEmail = Boolean(me.email) && me.hasEmail !== false;
        remove.hidden = !hasEmail;
        const label = hasEmail ? say('Change email') : say('Add email');
        replace.textContent = hasEmail ? 'Edit' : label === 'Add email' ? 'Add' : label;
        replace.setAttribute('aria-label', hasEmail ? 'Edit email' : label);
        if (hasEmail) replace.setAttribute('aria-expanded', String(!editEmail.hidden));
        $('[data-change-email]').textContent = say('Change email');
        saveEmail.textContent = label;
        add.hidden = !emailOpen || !canEnter();
        const empty = say('No email yet');
        $('[data-p-email]').textContent = hasEmail ? me.email : empty === 'No email yet' ? 'Not added' : empty;
        const verified = $('[data-p-verified]');
        verified.hidden = !hasEmail;
        verified.textContent = me.emailVerified ? 'Verified' : 'Not verified';
        verified.classList.toggle('ok', Boolean(me.emailVerified));
        const confirmed = hasEmail && Boolean(me.emailVerified);
        $('[data-switches]').hidden = !confirmed;
        $('[data-sunday]').hidden = !me.sundayMail || !confirmed;
        $('[data-confirm-first]').hidden = Boolean(confirmed);
        $('[data-email-hint]').textContent = hasEmail ? 'Confirm your email first.' : 'Add an email first.';
        $('[data-send-link]').hidden = !hasEmail || !me.sundayMail || ready.email === false;
        const wanted = me.emailNotifications || {};
        for (const box of $$('[data-n]')) {
            box.checked = Boolean(wanted[box.dataset.n]);
            box.disabled = box.dataset.n === 'sundayPlace' ? !me.sundayMail || !me.emailVerified : box.dataset.n !== 'enabled' && !wanted.enabled;
        }
        for (const row of $$('[data-account-provider]')) {
            const name = row.dataset.accountProvider;
            const linked = (me.authProviders || []).find((entry) => entry.provider === name);
            // Google turns its sign-in away inside other apps.
            const refused = name === 'google' && !linked && ready.google && insideApp(navigator.userAgent, navigator.standalone);
            row.hidden = !linked && !ready[name];
            const detail = row.querySelector('[data-provider-detail]');
            detail.classList.toggle('ok', Boolean(linked));
            detail.textContent = linked ? 'Connected' + (linked.email ? ', ' + linked.email : '') : refused ? 'Open this page in your browser to connect it' : 'Not connected';
            const button = row.querySelector('[data-provider-button]');
            button.textContent = linked ? 'Disconnect' : 'Connect';
            button.setAttribute('aria-label', button.textContent + ' ' + row.querySelector('b').textContent);
            button.disabled = !linked && (!ready[name] || refused);
        }
        const rb = $('[data-p-roblox-detail]');
        rb.classList.toggle('ok', Boolean(me.robloxLinked));
        rb.textContent = me.robloxLinked ? 'Connected, ' + (me.roblox?.username || 'Roblox player') : 'Not connected';
        $('[data-p-roblox-account]').textContent = me.robloxLinked ? 'Manage' : 'Connect';
        $('[data-p-roblox-account]').setAttribute('aria-label', me.robloxLinked ? 'Manage Roblox' : 'Connect Roblox');
        $('[data-p-roblox-account]').classList.toggle('g', !me.robloxLinked);
        $('[data-p-roblox-account]').disabled = !me.robloxLinked && !ready.roblox;
        $('[data-current-password]').hidden = me.hasPassword === false;
        $('[data-password-state]').textContent = me.hasPassword === false ? 'Not set yet' : 'Set';
        $('[data-password-title]').textContent = me.hasPassword === false ? 'Set' : 'Change';
        $('[data-p-prestige-row]').hidden = !me.isPrestigeReady;
    }
    for (const box of $$('[data-n]')) {
        box.addEventListener('change', async () => {
            const result = await api('notification-preferences', { method: 'PUT', body: { [box.dataset.n]: box.checked } });
            if (!worked(result, 'Could not save that setting.')) { box.checked = !box.checked; return; }
            change({ emailNotifications: result.body.data.emailNotifications });
            sfx.tick();
        });
    }
    for (const button of $$('[data-provider-button]')) {
        button.addEventListener('click', async () => {
            const name = button.closest('[data-account-provider]').dataset.accountProvider;
            if (!(me.authProviders || []).some((entry) => entry.provider === name)) { location.href = `/api/auth?action=link-${name}`; return; }
            button.disabled = true;
            const result = await post(`unlink-${name}`);
            button.disabled = false;
            if (!worked(result, 'Could not disconnect that account.')) return;
            change(result.body.data.user);
            toast('Account disconnected');
        });
    }

    $('[data-password-form]').addEventListener('submit', async (event) => {
        event.preventDefault();
        const target = event.currentTarget;
        const { password, confirm: again, currentPassword } = Object.fromEntries(new FormData(target));
        const note = $('[data-password-note]');
        note.hidden = false;
        if (password.length < 8) { note.textContent = 'Use at least 8 characters.'; return; }
        if (password !== again) { note.textContent = 'The two passwords do not match.'; return; }
        const button = target.querySelector('button');
        button.disabled = true;
        const result = await post('password', { password, currentPassword });
        button.disabled = false;
        note.textContent = result.ok ? 'Password saved.' : result.body.error || 'Could not save your password.';
        if (!result.ok) return;
        target.reset();
        passwordSaved(result.body.data);
        change(result.body.data.user);
    });
    $('[data-password-form] button').disabled = false;
    $('[data-p-prestige-btn]').addEventListener('click', async () => {
        if (!confirm('Keep your level and claim a prestige star plus BattlePoints. Continue?')) return;
        const result = await post('prestige');
        if (!worked(result, 'Prestige failed.')) return;
        sfx.win();
        toast(result.body.message || 'Prestiged!');
        reload();
    });

    /* ---------------------------------------------------------------- leaving */

    const forget = (...keys) => { try { for (const key of keys) localStorage.removeItem(key); } catch { /* private mode */ } };
    async function logout() {
        await trackLogout();
        if (!worked(await post('logout'), 'That didn’t log you out. Try again.')) return;
        forget('auth_token', 'user', 'abs:quick', 'abs:new');
        location.href = '/';
    }
    $('[data-p-logout]').addEventListener('click', async ({ currentTarget }) => {
        if (!window.ABS_USER?.needsPassword) return logout();
        const { safeName } = await import('./safe-name.js');
        if ($('[data-safe-slot]')) return;
        const slot = document.createElement('div');
        slot.dataset.safeSlot = '';
        currentTarget.before(slot);
        await safeName(slot, { logout });
        slot.scrollIntoView({ block: 'nearest' });
    });
    // Delete account: the password, or for an account with none the username typed out.
    const goodbye = $('[data-p-delete-form]');
    const open = $('[data-p-delete-open]');
    const note = $('[data-p-delete-note]');
    open.addEventListener('click', () => {
        const passwordless = me.hasPassword === false;
        $('[data-p-delete-pass]').hidden = passwordless;
        $('[data-p-delete-name]').hidden = !passwordless;
        $('[data-p-delete-username]').textContent = me.username;
        note.hidden = true;
        goodbye.hidden = false;
        open.hidden = true;
        goodbye.querySelector(passwordless ? '[name="confirm"]' : '[name="password"]').focus();
    });
    $('[data-p-delete-cancel]').addEventListener('click', () => {
        goodbye.reset();
        goodbye.hidden = true;
        open.hidden = false;
    });
    goodbye.addEventListener('submit', async (event) => {
        event.preventDefault();
        const go = $('[data-p-delete-go]');
        go.disabled = true;
        const { password, confirm: typed } = Object.fromEntries(new FormData(goodbye));
        const result = await post('delete-account', { password: password || '', confirm: typed || '', copy: true });
        go.disabled = false;
        if (!result.ok) {
            sfx.error();
            note.textContent = result.body.error || 'The account could not be deleted. Please try again.';
            note.hidden = false;
            return;
        }
        forget('auth_token', 'user', 'abs-pending-votes');
        toast('Your account is deleted.');
        setTimeout(() => { location.href = '/'; }, 900);
    });

    // Keep provider returns and older links to individual sections working.
    function expand(id, open) {
        const button = $('[aria-controls="' + id + '"]');
        button.setAttribute('aria-expanded', String(open));
        $('#' + id).hidden = !open;
        if (id === 'animal') button.textContent = open ? 'Close' : 'Change';
    }
    for (const id of ['animal', 'roblox']) {
        const button = $('[aria-controls="' + id + '"]');
        button.addEventListener('click', () => {
            if (id === 'roblox' && !me.robloxLinked) {
                location.href = $('[data-rb-link]').href;
                return;
            }
            expand(id, $('#' + id).hidden);
        });
    }
    function show(name) {
        for (const id of ['animal', 'roblox']) expand(id, id === name);
        if (name === 'roblox') paintRoblox();
        const target = name === 'settings' ? $('#pf-settings-title')
            : name === 'animal' ? $('[data-change-animal]')
                : name === 'roblox' ? $('[data-p-roblox-account]') : $('#' + name);
        if (name === 'settings') return target.focus({ preventScroll: true });
        const focus = name === 'roblox' && !me.robloxLinked && !ready.roblox ? $('#account') : target;
        focus.focus({ preventScroll: true });
        focus.scrollIntoView({ block: 'start' });
    }

    function paint() {
        paintName();
        paintPicked();
        paintRoblox();
        paintAccount();
    }
    paint();
    api('providers').then((result) => {
        ready = result.body?.data || {};
        paint();
    });
    return { show, update(fresh) { me = fresh; paint(); } };
}
