// Add an edition here, with its page, data/tongues/small/<lang>-beat.json, its names in lib/counted.mjs and its film in data/films-on-x.mjs
// (test/quiet-guest.test.js says so when one is missing).
export const BEAT_LANGS = ['ja', 'ar', 'ko'];
export const BEAT_PATHS = BEAT_LANGS.map(lang => '/' + lang + '/could-you-beat-it');
export const beatLang = lang => BEAT_LANGS.includes(lang) ? lang : 'ja';
export const beatHand = new RegExp('^(?:' + BEAT_LANGS.join('|') + ')_hand_[0-9a-f]{3}$');
export const beatSteps = lang => ['start', 'finish', ...Array.from({ length: 11 }, (_, i) => 'p' + i * 10)]
    .map(step => lang + '_beat_' + step);
export const beatEvents = () => BEAT_LANGS.flatMap(lang => ['came_' + lang + '_beat', ...beatSteps(lang)]);

// Japanese and Arabic also have other high-traffic games. Keep other editions scoped to this page.
export const crowdPage = path => /^\/(?:ja|ar)\//.test(path) || BEAT_PATHS.includes(path?.replace(/\/$/, ''));
