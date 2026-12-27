// Plain slugs fit the existing room protocol. Only the server's animal nicknames travel back.
const PREFIX = 'common-spawn-';
export const slugOf = (id) => PREFIX + id;
export const LOBBY = slugOf('lobby');
export const isCommon = (slug) => typeof slug === 'string' && slug.startsWith(PREFIX);
export const boardId = (slug) => isCommon(slug) ? slug.slice(PREFIX.length) : '';
export const PHONE = 'room:';
const label = (name) => name.toLowerCase().replace(' ', '-');

// Each side of "used" holds up to seven slugs. One per claimed phone line, split by column.
export function owners(claims) {
    const used = { chat: [], you: [] };
    for (const { person, name, rank } of claims) {
        if (person.startsWith(PHONE)) used[rank <= 5 ? 'chat' : 'you'].push(`${rank}-${label(name)}`);
    }
    return used;
}
export function myLines(used, name) {
    const all = new Set([...used.chat, ...used.you]);
    return Array.from({ length: 10 }, (_, i) => i + 1).filter((rank) => all.has(`${rank}-${label(name)}`));
}
// A room caps a score at 700. All scores are multiples of ten, up to 1,650.
export const results = (scores) => scores.flatMap(({ person, points }, i) =>
    person.startsWith(PHONE) ? [[person.slice(PHONE.length), points / 10, i + 1]] : []);
