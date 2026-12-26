// How Rare Spawn travels through a room (lib/room.mjs). A room passes on short words with dashes: a question goes to the phones as
// "rare-shark", an answer comes back as "goblin-shark", and both ends look it up in our own names, so nobody can put words on a stream.
export const LOBBY = 'rare-lobby';
export const slugOf = (id) => `rare-${id}`;
export const isRare = (slug) => /^rare-/.test(slug || '');
