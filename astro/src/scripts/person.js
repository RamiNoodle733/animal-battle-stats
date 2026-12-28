// Use await person(serverPerson, 'small') in a post or await person(serverPerson, 'row') in a list.
import { escapeHtml, loadAnimalIndex } from './site.js';
import { shade } from './ground.js';
import { playerLink, rankedName } from './player-link.js';

let photos;
const colors = {
    frame_gold: '#ffd270', frame_frost: '#ade4ff', frame_lava: '#ff9854', frame_aurora: '#58d6b0',
    frame_statcard: '#53dfff', frame_oracle: '#ebb264', frame_loyal: '#eab185', frame_originals: '#e6b45c',
    frame_streak: '#ff955f', frame_clutch: '#ffcf63', frame_lowhp: '#ff8787', frame_prism: '#bfafff'
};

// Lists pass a resolved animal and keep their existing grid cells and links.
export function person(data, size = 'small', src) {
    const player = data?.isAnonymous ? {} : data || {};
    if (src === undefined && player.profileAnimal) {
        photos ||= loadAnimalIndex().then(list => new Map(list.flatMap(a => [[a.n.toLowerCase(), a.i], [a.s, a.i]]))).catch(() => new Map());
        return photos.then(index => person(player, size, index.get(player.profileAnimal.toLowerCase()) || ''));
    }
    const bg = player.place ? shade(player.place) : '';
    const image = src ? `src="${escapeHtml(src)}" alt="" loading="lazy"` : '';
    const photo = image ? `<img ${image}${bg}>` : '';
    if (size === 'portrait') return photo;
    if (size === 'table' || size === 'week') {
        const avatar = size === 'week' ? `<span${bg}>${image ? `<img ${image}>` : ''}</span>`
            : image ? `<img class="av" ${image} width="36" height="36"${bg}>` : `<span class="av av-blank"${bg}></span>`;
        return { avatar, name: playerLink(player.profileUrl, player.username) };
    }
    if (size === 'friend') return image ? `<img ${image} width="46" height="38"${bg}>` : '';
    if (size === 'world') return `<span class="wb-face"${bg}>${image ? `<img ${image} width="40" height="33">` : ''}</span>`;
    if (size === 'rival') return `<span class="rv-pic"${bg}>${image ? `<img ${image} width="46" height="38">` : player.me ? '?' : ''}</span>`;
    const frameColor = Object.hasOwn(colors, player.frame) ? colors[player.frame] : null;
    const color = /^#[0-9a-f]{6}$/i.test(player.nameColor) ? player.nameColor : frameColor || 'var(--text)';
    const url = player.profileUrl;
    const linked = typeof url === 'string' && /^\/profile\/[^/?#]+$/.test(url);
    const tag = linked ? 'a' : 'span';
    if (size === 'comment') {
        const name = escapeHtml(player.authorUsername || 'Somebody');
        const title = player.title ? '<small>' + escapeHtml(player.title) + '</small>' : '';
        return `<span class="cm-face">${photo}</span><${tag} data-name="${name}" ${linked ? 'href="' + escapeHtml(url) + '"' : ''} style="color:${color}">${rankedName(player, name)}</${tag}>${title}`;
    }
    return '<' + tag + (linked ? ' href="' + escapeHtml(url) + '"' : '') + ' class="person person-' + (size === 'row' ? 'row' : 'small') + '">' +
        photo + '<span><b style="color:' + color + '">' + rankedName(player, escapeHtml(player.authorUsername || 'Somebody')) + '</b>' +
        (player.title ? '<small>' + escapeHtml(player.title) + '</small>' : '') + '</span></' + tag + '>';
}
