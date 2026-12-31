import { say } from '../lib/tongue.mjs';
import { paintBadge } from '../lib/prize.mjs';
import { goal, grounds, photo } from './ground.js';
import { authApi, escapeHtml, loadAnimalIndex, toast } from './site.js';
import '../styles/levels.css';

export async function stand(button, slug) {
    button.disabled = true;
    const reply = await authApi('place', { method: 'POST', body: { slug } });
    button.disabled = false;
    if (!reply.ok || reply.body?.data?.place !== slug) {
        toast(reply.body?.error || 'Couldn’t save that place. Try again.');
        return false;
    }
    const user = window.ABS_USER;
    if (user?.economy) Object.assign(user.economy, { place: slug, pickedPlace: true });
    return true;
}

// Only a committed grant contains levelsGained. Reopening a score, losing
// a race to another tab or catching up an old save returns no such levels.
export function showLevel(root, progress, reward) {
    const row = root.querySelector('[data-pay-part="levels"]');
    const label = row.querySelector('[data-pay-level]');
    if (!row.querySelector('.xd-badge')) {
        if (progress.prestige) paintBadge(label, progress.level, progress.prestige, say);
        else for (const key of ['data-prestige', 'role', 'title', 'aria-label']) label.removeAttribute(key);
    }
    const week = root.querySelector('[data-week-place]');
    root.querySelector('[data-ground-win]')?.remove();
    const link = row.querySelector('.ground-next') || document.createElement('a');
    link.className = 'ground-next';
    const ready = reward?.levelsGained?.includes(100);
    link.href = ready ? '/profile' : '/rewards#levels';
    link.textContent = ready ? say('You can prestige now.') : goal(progress);
    link.hidden = !link.textContent;
    row.append(link);

    if (progress.prestige) return;
    const opened = grounds.filter(item => reward?.levelsGained?.includes(item.level));
    const top = opened.pop();
    if (!top || row.hidden) return;
    const win = document.createElement('section');
    win.dataset.groundWin = top.slug;
    win.setAttribute('role', 'status');
    const others = opened.length ? `<p>Also open: ${opened.map(item => item.name).join(', ')}</p>` : '';
    const verb = ['mountains', 'northern-lights'].includes(top.slug) ? 'are' : 'is';
    win.innerHTML = `<div class="ground-walk" style="background-image:url('${photo(top.slug, 800)}')"></div>
        <h3>Level ${top.level}. The ${top.name.toLowerCase()} ${verb} yours.</h3>${others}`;
    (week || row).after(win);
    const animal = window.ABS_USER?.profileAnimal;
    if (animal) loadAnimalIndex().then(list => {
        const entry = list.find(item => item.n.toLowerCase() === animal.toLowerCase());
        if (entry && win.isConnected) win.firstElementChild.innerHTML = `<img src="${escapeHtml(entry.m || entry.i)}" alt="${escapeHtml(animal)}">`;
    }).catch(() => {});
    if (!reward.economy?.pickedPlace) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-gold';
    button.textContent = 'Stand there';
    button.onclick = async () => {
        if (await stand(button, top.slug)) {
            button.textContent = 'Standing here';
            button.disabled = true;
        }
    };
    win.append(button);
}
