// How mid an animal is (/most-mid): 100% for the exact middle of the table, 0% for first and last.
export const midness = (place, animals) => Math.round(100 * (1 - Math.abs(place - (animals + 1) / 2) / ((animals - 1) / 2)));

export const ordinal = (value) => {
    const tail = value % 100;
    return `${value}${tail > 10 && tail < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] || 'th'}`;
};

// What people type first gets its own line. Each one has to be true.
const REMARKS = Object.freeze({
    alpaca: 'perfect.',
    'boa-constrictor': 'half a point too good. it had this award for 49 minutes.',
    'ethiopian-wolf': 'two places too good for the certificate.',
    goose: '100% confident.',
    'house-cat': 'do not show it this.',
    capybara: 'it will be fine with that.',
    'honey-badger': 'do not tell its fans.',
    koala: 'and asleep for most of the day.',
    sloth: '83 wins. for a sloth that is incredible.',
    quokka: '86 wins, looking like that.',
    axolotl: '28 wins. honestly good for it.',
    'african-lion': 'king of 45th place.',
    megalodon: 'won every fight. also extinct.',
    mosquito: 'lost every fight. still ruins your summer.'
});
export function remark(slug, place, animals) {
    if (REMARKS[slug]) return REMARKS[slug];
    const mid = midness(place, animals);
    const good = place < (animals + 1) / 2;
    if (mid >= 90) return 'painfully mid.';
    if (mid >= 70) return good ? 'mid, on a good day.' : 'mid, on a bad day.';
    if (mid >= 35) return good ? 'too good to be mid.' : 'mid is within reach.';
    return good ? 'not mid. run.' : 'mid is the dream.';
}

export const record = ([, won, lost, drawn]) => `${won} won, ${lost} lost${drawn ? `, ${drawn} drawn` : ''}`;

// A name for the certificate, from the box or from a link: one line, no odd characters, short enough for the line it sits on.
export const NAME_MAX = 34;
export const plainName = (value) => String(value ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .,'’&!?#()-]/gu, '').replace(/\s+/g, ' ').trimStart().slice(0, NAME_MAX);
