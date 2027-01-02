import { blocked, watch } from './check-field.js';
import { authApi } from './site.js';
import '../styles/name-field.css';

// `sure`: the name in it is one of ours and hardly ever taken. Nobody asks about it until somebody types.
export function nameField(input, preview = () => {}, autoFocus = true, words = line => line, sure = false) {
    watch(input);
    const feedback = document.createElement('div');
    feedback.className = 'name-feedback';
    feedback.innerHTML = '<small role="status" aria-live="polite"></small><div></div>';
    input.closest('label').after(feedback);
    const status = feedback.firstElementChild;
    const ideas = feedback.lastElementChild;
    let seeded;
    let version = 0;
    let timer;

    async function check(turn, seed) {
        const name = input.value.trim();
        if (name && (await blocked(input, name) || turn !== version)) return;
        const { ok, body } = await authApi('name&name=' + encodeURIComponent(name));
        if (turn !== version || input.value.trim() !== name || !input.isConnected) return;
        // A free name may have been taken while the form was sent. The form's own no is the newer answer.
        if (input.readOnly || (body.free && input.getAttribute('aria-invalid') === 'true')) return;
        if (seed && !name && ok && body.ideas?.length) {
            seeded = body.ideas[0];
            input.value = seeded;
            if (!autoFocus) input.defaultValue = input.value;
            if (autoFocus && (document.activeElement === input || document.activeElement === document.body)) {
                input.focus({ preventScroll: true });
                input.select();
            }
            changed(true);
            return;
        }
        status.textContent = words(body.error || (!ok ? 'Couldn’t check that name.' : body.free ? 'Free' : 'Taken'));
        status.classList.toggle('free', Boolean(ok && body.free));
        if (ok) input.setAttribute('aria-invalid', String(!body.free));
        ideas.replaceChildren();
        for (const idea of body.ideas || []) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = idea;
            button.addEventListener('click', () => {
                input.value = idea;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.focus();
                input.select();
            });
            ideas.append(button);
        }
    }
    function changed(now = false, seed = false) {
        clearTimeout(timer);
        const turn = ++version;
        preview(input.value.trim());
        input.removeAttribute('aria-invalid');
        status.textContent = '';
        if (now) check(turn, seed);
        else timer = setTimeout(() => check(turn, false), 280);
    }
    input.addEventListener('input', () => { seeded = undefined; changed(); });
    if (!sure) changed(true, !input.value);
    return () => seeded !== undefined && input.value === seeded;
}
