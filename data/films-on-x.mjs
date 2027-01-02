// Our own posts on X with the films of the games. Every shared result quotes its game's film (scripts/post-on-x.js), and whoever
// misses an animal in the road game answers right under it (components/RareSpawn.astro).
import { BEAT_LANGS } from '../astro/src/lib/beat-editions.mjs';
const localized = { ar: { rare: '' } };
export const FILMS = {
    ...Object.fromEntries(BEAT_LANGS.filter(lang => lang !== 'ja').map(lang => [lang, { beat: '', ...localized[lang] }])),
    daily: 'https://x.com/A2_OZOLL/status/2139120448575312293',
    rare: 'https://x.com/A2_OZOLL/status/2139131773850366395',
    size: 'https://x.com/A2_OZOLL/status/2139149359610802489',
    zoom: '',
    men: 'https://x.com/A2_OZOLL/status/2139203986863648827',
    beat: 'https://x.com/A2_OZOLL/status/2139153746592436575'
};
