// Editions with their own road, header and ranking. They are playable without
// adding letter pages or alternate links to the indexed language editions.
export const SMALL = {
    ja: { account: 'A2_OZOLL', image: '/images/road/preview-ja.jpg' },
    ar: { account: 'AnimalBattStats', image: '/images/ar-rare/preview-ar.jpg' }
};
export const smallRoad = code => typeof code === 'string' && Object.hasOwn(SMALL, code);
export const ABROAD = ['de', 'es', 'fr', 'it', 'pl', 'pt', 'ru', 'tr', 'nl', 'sv', 'id', ...Object.keys(SMALL)];
