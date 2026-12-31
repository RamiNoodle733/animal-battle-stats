export const OPEN = false;
export const NAME = 'Never Heard Of It';
export const FROM = 15;

export const TITLE = OPEN ? NAME : 'Rare Spawn';
export const PICTURE = OPEN ? '/images/road/preview.jpg' : '/images/games/rare-spawn/preview.jpg';
export const ALT = 'A jeep on a dirt road from a farm into the forest';
export const chatOpen = day => OPEN && day >= 15;
