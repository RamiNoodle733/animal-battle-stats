// Use await person(serverPerson, 'small') in a post or await person(serverPerson, 'row') in a list.
import { escapeHtml, loadAnimalIndex } from './site.js';

let photos;
const colors = { frame_gold: '#ffd270', frame_frost: '#ade4ff', frame_lava: '#ffae89', frame_aurora: '#9defcc' };

export async function person(data, size = 'small') {
    const player = data?.isAnonymous ? {} : data || {};
    const animal = player.profileAnimal;
    let photo = '';
    if (animal) {
        photos ||= loadAnimalIndex().then(list => new Map(list.map(a => [a.n.toLowerCase(), a.i]))).catch(() => new Map());
        const src = (await photos).get(animal.toLowerCase());
        if (src) photo = '<img src="' + escapeHtml(src) + '" alt="" loading="lazy">';
    }
    const frameColor = Object.hasOwn(colors, player.frame) ? colors[player.frame] : null;
    const color = /^#[0-9a-f]{6}$/i.test(player.nameColor) ? player.nameColor : frameColor || 'var(--text)';
    const url = player.profileUrl;
    const linked = typeof url === 'string' && /^\/profile\/[^/?#]+$/.test(url);
    const tag = linked ? 'a' : 'span';
    return '<' + tag + (linked ? ' href="' + escapeHtml(url) + '"' : '') + ' class="person person-' + (size === 'row' ? 'row' : 'small') + '">' +
        photo + '<span><b style="color:' + color + '">' + escapeHtml(player.authorUsername || 'Somebody') + '</b>' +
        (player.vip === true ? ' <strong>VIP</strong>' : '') +
        (player.title ? '<small>' + escapeHtml(player.title) + '</small>' : '') + '</span></' + tag + '>';
}
