// How something typed in any alphabet is compared: "Löwe" and "lowe" are one word, and so are ぞう and ゾウ.
// Letters that no accent makes: they are typed as others.
const TYPED = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ı: 'i' };
// Lower case, no accents, no signs, but every alphabet. ё and е are the same letter too.
export const folded = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+|@\w+/g, ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[ßæœøłđı]/g, (letter) => TYPED[letter])
    .replace(/[^\p{L}]+/gu, ' ').trim();
export const kana = (text) => text.replace(/[ぁ-ゖ]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 96));
