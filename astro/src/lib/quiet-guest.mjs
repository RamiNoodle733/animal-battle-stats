// On a page full of guests one guest in twenty is counted for all twenty (data/quiet-guests.mjs, scripts/quiet-guest.js), and says so: "rare_start_ja*20".
// Only for the steps nearly everybody takes. Anything rarer, an account or a payment above all, everybody says for themselves, one by one.
// The counter (edge/tally.mjs) reads the same lines.
const USUAL = /^(?:came_ja_(?:rare|size|zoom|beat)|(?:rare|size|zoom)_(?:start|finish)_ja|ja_beat_(?:start|finish)|ja_km\d+|offer_seen)$/;
export const usual = (name) => USUAL.test(name);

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
