import { WIN_KEEP, SETS, has, complete, nextSet, wonOf, rimOf } from '../lib/win-keep.mjs';

// Device rows can only decorate the guest's own binder. The server handles
// account ownership and all purchases.
export function wonCards(kept) {
    const cards = {};
    if (WIN_KEEP) for (const slug of Object.keys(kept || {})) {
        if (!has(kept, slug)) continue;
        const [hp] = kept[slug];
        if (Number.isInteger(hp) && hp > 0 && hp <= 15) cards[slug] = { hp, rim: rimOf(hp) };
    }
    return cards;
}

export function paintSets(box, kept, { profile = false, other, device = false } = {}) {
    if (!WIN_KEEP || !box) return;
    const first = nextSet(kept);
    const target = location.hash.slice(1);
    const opening = box.hidden;
    box.hidden = false;
    box.querySelector('[data-win-device]').hidden = !device;
    for (const set of SETS) {
        const row = box.querySelector('#' + set.id);
        const done = complete(set, kept);
        row.hidden = !profile && set !== first && !done && target !== set.id;
        if (opening || row.dataset.done !== String(done)) row.open = profile || !done;
        row.dataset.done = String(done);
        row.querySelector('[data-won]').textContent = wonOf(set, kept);
        row.querySelector('[data-finished]').hidden = !done;
        row.querySelector('[data-win-rule]').hidden = done;
        for (const link of row.querySelectorAll('[data-win-card]')) {
            const { winCard: slug, animalName } = link.dataset;
            const hp = has(kept, slug) && kept[slug][0];
            const description = hp ? `won with ${hp} HP left, ${rimOf(hp)} rim` : 'not won yet';
            if (hp) link.dataset.winRim = rimOf(hp);
            else delete link.dataset.winRim;
            link.title = animalName + ', ' + description;
            link.setAttribute('aria-label', link.title + '. See card');
            link.href = '/collection?' + (other ? 'u=' + encodeURIComponent(other) + '&' : '') + 'animal=' + slug + '#cards';
        }
        if (opening && target === set.id) row.scrollIntoView({ block: 'nearest' });
    }
}
