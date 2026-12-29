// Our games on Roblox, in the order they stand everywhere: the page /roblox-games, the home page, /games, and the card under a finished
// round, where they take turns. docs/roblox-games.md
//   id     the name the counter uses (lib/counted.mjs)
//   place, universe   its two numbers on Roblox
//   picture           the number there of the picture we have a sharp copy of. When the game opens with another one, the build takes that
//                     (scripts/images/build-roblox-pictures.mjs), so whoever taps finds the picture they tapped
//   does   what somebody does in it, literally
//   dare   the card's line
//   shows  what our copy shows
// Set both fields on this line together. The news time is UTC, for example 2026-12-28T18:49:00Z.
const release = {
    open: true, newsAt: '2026-12-29T10:30:00Z'
};
export const DUEL = (import.meta.env ? import.meta.env.ROBLOX_DUEL : release.open) ? {
    ...release,
    id: 'extreme_diff', file: 'extreme-diff', name: 'Extreme Diff', full: 'Extreme Diff: Animal Battle Stats',
    place: 120502113093969, universe: 10796523187, picture: 119616256158359, film: false,
    does: 'Type an animal that beats theirs, but only just.', dare: 'Beat somebody live.', shows: 'A giraffe stands next to a bison on its back, 1 HP left'
} : null;
const others = [
    { id: 'dig_out', file: 'dig-out', name: 'Dig Out', full: 'Dig Out: Drill Every Floor', place: 115411470750854, universe: 10793539595, picture: 104643529680457,
        does: 'Drill through the floor, fall into the next room and drill again.', dare: 'Drill a bathtub.', shows: 'A giant golden drill hits a full bathtub' },
    { id: 'launch_an_ai', file: 'launch-an-ai', name: 'Launch an AI', full: 'ASMR Launch an AI', place: 122227857461367, universe: 10775473412, picture: 97436284653634,
        does: 'Shoot an old computer out of a cannon and tap to keep it in the air.', dare: 'Launch a fridge.', shows: 'A fridge is stuck in a cannon and the fuse burns' },
    { id: 'filthy', file: 'filthy', name: 'Filthy', full: 'Filthy: Wash a Space Station', place: 133772144387693, universe: 10793527611, picture: 99269269086079,
        does: 'Wash the dirt off a bus, a mountain and a whole space station.', dare: 'Wash a space station.', shows: 'A space station, one half frozen and filthy, the other half clean' },
    { id: 'big_swing', file: 'big-swing', name: 'Big Swing', full: 'Big Swing: Knock Down Buildings', place: 88827613177957, universe: 10793544780, picture: 93540620156228,
        does: 'Hang a house on a crane and knock buildings down with it.', dare: 'Swing a house at a building.', shows: 'A house on a chain crashes into a building' },
    { id: 'bubble_brawl', file: 'bubble-brawl', name: 'Bubble Brawl', full: 'Bubble Brawl: Frying Pan Fights', place: 89857797324924, universe: 10793544328, picture: 85306060526450,
        does: 'Sit in a bubble and pop the others with a giant frying pan.', dare: 'Pop a bubble with a frying pan.', shows: 'A frying pan with a pancake in it smashes a bubble' }
];
export const ROBLOX_GAMES = /* @__PURE__ */ Object.freeze(DUEL ? [DUEL, ...others] : others);
// Astro inlines just this array for the counter. Node and the edge worker read it here.
export const ROBLOX_IDS = /* @__PURE__ */ ROBLOX_GAMES.map(game => game.id);
export const heading = DUEL ? 'Free Roblox games' : 'Five free Roblox games';

// Roblox itself says who may open them ("Ages 16+" on each game's page). When that changes, change it here.
export const AGES = 16;
export const forWhom = (them) => `On Roblox ${them} open to players ${AGES} and older for now.`;

// Browsers keep files under /images for a year. A picture has its number in its name; anything else that changes gets a new name too.
const FOLDER = '/images/roblox-games/1';
const paths = ({ file, picture }) => ({ small: `${FOLDER}/${file}-${picture}-480.webp`, big: `${FOLDER}/${file}-${picture}-960.webp`, icon: `${FOLDER}/${file}-icon.webp`, film: `${FOLDER}/${file}.mp4` });
export const pictures = DUEL ? game => ({ ...paths(game), ...(game.film === false && { film: undefined }) }) : paths;
export const LOGO = `${FOLDER}/a2-ozoll.webp`;
export const SHARE = `${FOLDER}/share-2.jpg`;
export const TILE = `${FOLDER}/tile.webp`; // the home page's
export const playUrl = ({ place }) => `https://www.roblox.com/games/${place}`;
