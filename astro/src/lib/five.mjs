// Our five games on Roblox, in the order they stand everywhere: the page /roblox-games, the home page, /games, and the card under a finished
// round, where they take turns. docs/roblox-games.md
//   id     the name the counter uses (lib/counted.mjs)
//   place  its number on Roblox
//   does   what somebody does in it, literally
//   dare   the card's line, about the one thing its first picture shows
export const FIVE = Object.freeze([
    { id: 'dig_out', file: 'dig-out', name: 'Dig Out', full: 'Dig Out: Drill Every Floor', place: 115411470750854,
        does: 'Drill through the floor, fall into the next room and drill again.', dare: 'Drill a bathtub.', shows: 'A giant golden drill hits a full bathtub' },
    { id: 'launch_an_ai', file: 'launch-an-ai', name: 'Launch an AI', full: 'ASMR Launch an AI', place: 122227857461367,
        does: 'Shoot an old computer out of a cannon and tap to keep it in the air.', dare: 'Launch a fridge.', shows: 'A fridge is stuck in a cannon and the fuse burns' },
    { id: 'filthy', file: 'filthy', name: 'Filthy', full: 'Filthy: Wash a Space Station', place: 133772144387693,
        does: 'Wash the dirt off a bus, a mountain and a whole space station.', dare: 'Wash a space station.', shows: 'A space station, one half frozen and filthy, the other half clean' },
    { id: 'big_swing', file: 'big-swing', name: 'Big Swing', full: 'Big Swing: Knock Down Buildings', place: 88827613177957,
        does: 'Hang a house on a crane and knock buildings down with it.', dare: 'Swing a house at a building.', shows: 'A house on a chain crashes into a building' },
    { id: 'bubble_brawl', file: 'bubble-brawl', name: 'Bubble Brawl', full: 'Bubble Brawl: Frying Pan Fights', place: 89857797324924,
        does: 'Sit in a bubble and pop the others with a giant frying pan.', dare: 'Hit somebody with toast.', shows: 'A toaster fires a slice of toast at a bubble' }
]);

// Roblox itself says who may open them ("Ages 16+" on each game's page). When that changes, change it here.
export const AGES = 16;
export const forWhom = (them) => `On Roblox ${them} open to players ${AGES} and older for now.`;

// Browsers keep files under /images for a year: a picture or a film that changes goes into a folder with the next number.
const FOLDER = '/images/roblox-games/1';
export const pictures = ({ file }) => ({ small: `${FOLDER}/${file}-480.webp`, big: `${FOLDER}/${file}-960.webp`, icon: `${FOLDER}/${file}-icon.webp`, film: `${FOLDER}/${file}.mp4` });
export const LOGO = `${FOLDER}/a2-ozoll.webp`;
export const SHARE = `${FOLDER}/share.jpg`;
export const TILE = `${FOLDER}/tile.webp`; // the home page's
export const playUrl = ({ place }) => `https://www.roblox.com/games/${place}`;
