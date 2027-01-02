// 新規登録 in the header of the Japanese pages opens here, over the game: a name that is already written and one button. Until January 1, 2027
// it led to our English sign-up page. 260 people tapped it in half an hour that evening, and five had an account afterwards.
import '../styles/ja-join.css';
import { measure } from './analytics.js';
import { joinLinks, suggestedName } from './join.js';
import { nameForm } from './join-form.js';

let dialog, order;
async function build() {
    const box = document.querySelector('[data-join-here]').content.firstElementChild.cloneNode(true);
    const idea = await suggestedName();
    document.body.append(box);
    // The game asks once who is playing, when its page opens. A round of the day goes on where it was.
    const form = await nameForm(box, () => {
        if (order && box.open) {
            const { joined } = order;
            box.close();
            return joined();
        }
        try { sessionStorage.setItem('abs:welcome', box.querySelector('input').value); } catch { /* then without a word */ }
        location.reload();
    }, box.dataset.make, box.dataset.making, (idea.ok && idea.body.ideas?.[0]) || '');
    box.querySelector('[data-form]').replaceWith(form);
    for (const way of box.querySelectorAll('[data-close]')) way.addEventListener('click', () => box.close());
    // A tap next to the window closes it, too.
    box.addEventListener('click', (event) => {
        if (event.target.closest('[data-join-with], [data-join-login]')) order?.leave();
        const { left, right, top, bottom } = box.getBoundingClientRect();
        if (event.target === box && (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)) box.close();
    });
    return box;
}

export async function joinHere(checkout, message) {
    dialog ||= build().catch((error) => { dialog = null; throw error; });
    const box = await dialog;
    if (box.open) return;
    order = checkout;
    joinLinks(box, encodeURIComponent(order?.back || location.pathname + location.search + location.hash));
    if (order) box.querySelector('[data-join-login]').href += '&lang=' + document.documentElement.lang;
    let hint = box.querySelector('[data-order]');
    if (order && !hint) {
        hint = document.createElement('p');
        hint.dataset.order = '';
        box.querySelector('form').before(hint);
    }
    if (hint) {
        hint.hidden = !order;
        hint.textContent = order?.hint || '';
    }
    // After a round: "436kmを残す". Anywhere else it is the plain sign-up.
    const sum = document.querySelector('[data-rare][data-phase="end"]')?.dataset.sum;
    const title = box.querySelector('h2');
    title.dataset.plain ||= title.textContent;
    title.textContent = message || (sum > 0 ? box.dataset.keep.replace('*', sum) : title.dataset.plain);
    box.querySelector('[data-join-rank]').hidden = !document.querySelector('[data-rare][data-phase="end"][data-rank-day]');
    box.showModal();
    measure(document.documentElement.lang + '_join', { after: sum > 0 ? 'round' : 'start' });
}
