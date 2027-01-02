import { midness } from './most-mid.mjs';
import { NEVER_OURS } from './extreme-diff.mjs';

export const allowed = slug => !NEVER_OURS.includes(slug);
export const quick = ['capybara', 'koala', 'house-cat'];
// Hiragana and katakana are one word here.
const kana = text => text.trim().replace(/[ぁ-ゖ]/g, letter => String.fromCharCode(letter.charCodeAt(0) + 96));
// People type themselves too, and "ヒト" is no camel and no starfish.
const PEOPLE = new Set(['人', '人間', '人類', 'ヒト', 'ニンゲン']);
export const isPerson = text => PEOPLE.has(kana(text));
// A certificate only goes to the animal somebody meant: the one with that name, or one whose name ends with it (アカガエル finds ヤマアカガエル).
// メジロ is a little bird and no メジロザメ, so a name that only begins with it or has it in the middle stays a suggestion.
export function meant(text, { found, sure }) {
    const typed = kana(text);
    return sure || typed.length > 3 && found.find(({ n }) => kana(n).endsWith(typed)) || undefined;
}

export const fill = (text, fields) => text.replace(/\{(\w+)\}/g, (_, key) => fields[key]);

export function shareMessage({ words, slug }, origin) {
    const url = origin + '/ja/most-mid?animal=' + slug;
    return { url, text: words + '\n' + url };
}

export function standings(table) {
    return table.map(([slug, won, lost, drawn], i) => ({
        slug, won, lost, drawn, place: i + 1, total: table.length
    }));
}

export function closest(rows) {
    const distance = row => Math.abs(2 * row.place - row.total - 1);
    return rows.filter(row => allowed(row.slug)).sort((a, b) => distance(a) - distance(b)).slice(0, 10);
}

export function certificate(row, name, copy) {
    const { slug, place, total, drawn } = row;
    const percent = midness(place, total);
    const side = Math.sign(2 * place - total - 1);
    const band = percent >= 90 ? 0 : percent >= 70 ? 1 : percent >= 35 ? 2 : 3;
    const [seal, fallback] = copy.levels[side ? 1 + band * 2 + Number(side > 0) : 0];
    const line = fill(copy.remarks[slug] || fallback, row);
    const record = fill(copy.record + (drawn ? copy.draws : ''), row);
    const rank = fill(copy.rank, row);
    const words = [fill(copy.postTitle, { name, percent }), record, line].join('\n');
    return { ...row, name, percent, seal, line, record, rank, words };
}
