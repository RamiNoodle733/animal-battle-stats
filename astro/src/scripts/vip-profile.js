import { authApi, visitor, toast } from './site.js';

export async function profile(panel, player, own) {
    const me = await visitor;
    if (player.hidden) return;
    const mine = own || me?.username === player.username;
    const link = document.createElement('a');
    link.className = 'btn';
    link.style.minHeight = '44px';
    panel.style.maxWidth = '360px';
    panel.style.fontSize = '16px';
    link.href = mine ? '/vip' : '/vip?gift=' + encodeURIComponent(player.username);
    link.textContent = mine ? 'VIP and gifts' : 'Give VIP';
    panel.replaceChildren(link);
    panel.hidden = false;
    if (mine && player.vip) await seats(panel);
}

// The places somebody paid for, each with its link to pass on.
export async function seats(panel) {
    const result = await authApi('vip&seats=1');
    if (!result.ok) return;
    for (const { names, code, left } of result.body.data.seats) {
        const line = document.createElement('p');
        line.textContent = left + ' VIP places left' + (names.length ? ' · Taken by ' + names.join(', ') : '');
        panel.append(line);
        if (!left) continue;
        const button = document.createElement('button');
        button.className = 'btn';
        button.style.minHeight = '44px';
        button.textContent = 'Share your VIP link';
        button.onclick = async () => {
            const url = location.origin + '/vip#take-' + code;
            try {
                if (navigator.share) await navigator.share({ url });
                else { await navigator.clipboard.writeText(url); toast('Link copied.'); }
            } catch (error) {
                if (error.name === 'AbortError') return;
                const field = document.createElement('input');
                field.readOnly = true;
                field.value = url;
                button.after(field);
                field.select();
            }
        };
        panel.append(button);
    }
}
