export const OPEN = true;
export const NAME = 'Never Heard Of It';
// the first day with the easier questions: node scripts/rare-from.mjs DAY moves it
export const FROM = 11;
// December 31, 2026: from this day on the day's seven count in miles. Older days and links keep their points.
export const DRIVE = 9;

export const TITLE = OPEN ? NAME : 'Rare Spawn';
export const PICTURE = OPEN ? '/images/road/preview.jpg' : '/images/games/rare-spawn/preview.jpg';
// the same road without a word on it, for the tiles that say the name themselves
export const TILE = '/images/road/tile.webp';
export const SMALL = '/images/road/tile-small.webp';
export const STRIP = '/images/road/strip.webp';
export const ALT = 'A jeep on a dirt road from a farm into the forest';
export const chatOpen = day => OPEN && day >= 15;
