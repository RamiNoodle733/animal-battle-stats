// On a page full of players one in twenty is counted for all twenty (data/quiet-guests.mjs, scripts/quiet-guest.js), and says so: "rare_start_ja*20".
// Only for the steps nearly everybody takes. Anything rarer, an account or a payment above all, everybody says for themselves, one by one.
// The counter (edge/tally.mjs) reads the same lines.
import { beatEvents, beatHand } from './beat-editions.mjs';
const BEAT = new Set(beatEvents());
const USUAL = /^(?:came_ja_(?:rare|size|zoom|men|mid|ton)|(?:rare|size|zoom)_(?:start|finish)_ja|ja_(?:men|ton)_(?:start|finish)|ja_mid_(?:start|more)|came_ar_rare|rare_(?:start|finish)_ar|(?:ja|ar)_km\d+|ja_(?:shelf|key|back)|ja_offer(?:_take)?|offer_seen)$/;
export const usual = (name) => USUAL.test(name) || BEAT.has(name) || beatHand.test(name);

// Neither | nor ~ occurs in the Japanese book. Keep spaces inside a name off the tally's word boundaries.
export const saidName = name => typeof name === 'string' && name.trim() === name && /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー・()（）「」a-zA-Z0-9 ]{0,30}$/u.test(name);
export function saidWord(game, path) {
    if (game.kind !== 'day' && game.kind !== 'more') return '';
    const page = path.replace(/\/$/, '');
    const [, lang, unlimited] = /^\/(ja|ar)\/rare-spawn(\/unlimited)?$/.exec(page) || [];
    if (!lang || (unlimited && game.kind !== 'more')) return '';
    try {
        const lot = globalThis.localStorage.getItem('abs:lot');
        if (!lot || !(+lot >= 0 && +lot < (lang === 'ar' ? 0.05 : 0.1))) return '';
    } catch { return ''; }
    // Arabic sends only the short list of missing names, never into the public daily answers.
    if (lang === 'ar') return (game.gaps || []).map(word => 'gap_ar_' + word.replace(/ /g, '~')).join(' ');
    const words = (game.gaps || []).map(word => 'gap_' + word);
    if (game.kind === 'day' && !game.untimed) {
        // (an animal we know by its sound goes by its name in our book, never by the letters somebody typed. A family is no such name)
        const names = game.picks.map(pick => (/[綱目科属族類]$/.test(pick?.hiddenId) ? '' : pick?.hiddenId) || pick?.name).map(name => saidName(name) ? name.replace(/ /g, '~') : '');
        words.unshift(`said_${game.day}_${names.join('|')}`);
    }
    return words.join(' ');
}

// "NemuiKapibara27". A name has 20 letters at most.
export function nameIdea({ STYLES, WORDS, NUMBERS }, random = Math.random) {
    const one = (list) => list[Math.floor(random() * list.length)];
    const style = one(STYLES);
    return style + one(WORDS.filter((word) => style.length + word.length <= 18)) + one(NUMBERS);
}

// "rare_start_ja*20" is ["rare_start_ja", 20] and "share" is ["share", 1]. Nobody speaks for more than a hundred, or for somebody's payment.
export function spoken(word) {
    const [, name, times] = /^([^*]+)(?:\*([1-9]\d?|100))?$/.exec(word) || [];
    return name && (!times || usual(name)) ? [name, Number(times || 1)] : ['', 0];
}
