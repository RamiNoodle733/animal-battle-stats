// In Japan a result goes on X, where everybody sees it. One tap opens a finished post there, and its link is the game in Japanese
// (pages/[tongue]/extreme-diff.astro), which shows a picture of its own on X. Nothing in it gives an answer away.
import { MAX_SCORE, rankFor, squares, totalOf } from '../lib/extreme-diff.mjs';
import { verdict as zoomVerdict } from '../lib/zoom.mjs';
import { pathIn } from '../lib/daily-abroad.mjs';
import { say, tongue as spokenTongue } from '../lib/tongue.mjs';
import { stepOf } from '../lib/rare-scale.mjs';
import { FILMS as OURS } from '../../../data/films-on-x.mjs';
import { tonChallenge } from '../lib/again.mjs';
import { latestDay } from '../../../lib/game-day.mjs';
import { measure } from './analytics.js';

// With a film of ours every shared result quotes it, and the game's address stands in the words.
const GAME = { daily: 'https://animalbattlestats.com' + pathIn('ja'), rare: 'https://animalbattlestats.com/ja/rare-spawn',
    size: 'https://animalbattlestats.com/ja/wrong-size', zoom: 'https://animalbattlestats.com/ja/guess-the-animal',
    mid: 'https://animalbattlestats.com/ja/most-mid',
    ton: 'https://animalbattlestats.com/ja/one-ton',
    men: 'https://animalbattlestats.com/ja/how-many-men', beat: 'https://animalbattlestats.com/ja/could-you-beat-it' };

// How little known somebody's best answer is, from 90 km on, but never which animal it was: whoever reads that wonders, and nobody's round
// is spoiled.
function rarestLine({ looks, points } = {}) {
    if (!(points >= 90)) return '';
    const few = looks === null ? 'ウィキペディアに記事もない' : looks ? `11月にウィキペディアで${looks.toLocaleString('ja-JP')}回しか読まれてない` : '11月にウィキペディアで一度も読まれてない';
    return few + '動物の名前、知ってた。';
}
// In an extra round it may say its name: everybody gets other questions there. It's the name from our book, never what somebody typed.
// (and not one of the old names with a rude word in it, which zoology still has)
const farthestLine = ({ name, points } = {}) => (name && points >= 75 && !name.includes('メクラ') ? `いちばん遠くまで行けたのは${name}（${points}km）` : '');

// Only the score, among how many that is, its seven squares, the best answer as above and a fixed verdict. Never what somebody typed.
export function rarePostFor({ no, sum, max, signs, verdict, rarest, top, challenge, untimed }, lang = spokenTongue()) {
    const note = untimed ? say(', no timer (doesn’t count for my best)') : '';

    const title = '#' + (lang === 'ar' ? say('Never Heard Of It').replace(/ /g, '_') : say('Never Heard Of It'));
    const label = no == null ? title : say('{title} No. {no}', { title, no });
    const distance = say('{label}: {sum} of {max} {unit}', { label, sum, max, unit: say('miles') });
    if (lang === 'ar') {
        const best = rarest && [say('Rarest animal'), say(stepOf(rarest.points).name), say('{n} {unit}', { n: rarest.points, unit: say('miles') })].join(' · ');
        return [distance, signs, best, verdict + note].filter(Boolean).join('\n');
    }
    return [distance, signs, top ? `今のところ上位${top}%` : '', no == null && !challenge ? farthestLine(rarest) : rarestLine(rarest), verdict + note].filter(Boolean).join('\n');
}
const MARK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';

export const postFor = ({ results, day, practice }) => [
    `「ギリギリ勝てる動物」を${results.length}回答えて${totalOf(results)}点（${MAX_SCORE}点満点）`,
    squares(results),
    `称号「${say(rankFor(results).title)}」`,
    practice ? '#EXTREMEDIFF' : `#EXTREMEDIFF ${day + 1}日目`
].join('\n');

export function linkFor(words, film = OURS.daily, which = 'daily', challenge = '', tongue = 'ja') {
    const replay = which === 'ton' ? tonChallenge(challenge, latestDay(Date.now()))
        : which === 'mid' ? /^\?animal=[a-z0-9-]+$/.test(challenge) : which === 'rare' && /^(?:#beat-\d{1,3}-\d{1,4}|\/unlimited#beat-\d{1,3}-m?[a-z0-9]{5})$/.test(challenge);
    const game = GAME[which].replace('/ja/', '/' + tongue + '/') + (replay ? challenge : '');
    const text = film ? `${words}\n${replay ? game : game.slice('https://'.length)}` : words;
    return `https://x.com/intent/tweet?text=${encodeURIComponent(text + '\n')}&url=${encodeURIComponent(film || game)}`;
}

export const intentFor = (which, words, ours, challenge, tongue = 'ja') =>
    linkFor(words, ours ?? (tongue === 'ja' ? OURS[which] : OURS[tongue]?.[which] || ''), which, challenge, tongue);

// Where a result is worth showing, this is the button that shines.
const GOLD = new Set(['rare', 'beat', 'mid']);

function offer(share, which, words, hidden, content, challenge, tongue = 'ja', label) {
    let link = share.parentNode.querySelector('.xd-x');
    if (!link) {
        link = Object.assign(document.createElement('a'), { className: `btn${GOLD.has(which) ? ' btn-gold' : ''} btn-lg xd-x`, target: '_blank', rel: 'noopener', innerHTML: MARK + '<span></span>' });
        link.querySelector('span').textContent = label || (GOLD.has(which) ? '結果をポスト' : 'ポスト');
        link.addEventListener('click', () => measure('share', { method: 'x', content_type: link.dataset.content, ...(['size', 'zoom', 'men', 'beat', 'mid', 'ton'].includes(which) && { tongue }) }));
        // (an animal we don't have and the day's ranking stand under the two buttons, not between them)
        (share.parentNode.querySelector('[data-answers], [data-missing], .rr-rank') || share).before(link);
    }
    link.dataset.content = content;
    link.hidden = share.hidden || hidden;
    link.href = intentFor(which, words, undefined, challenge, tongue);
}

export function smallPostFor(which, scores, line) {
    const sum = scores.reduce((a, b) => a + b, 0);
    const squares = scores.map(n => n >= 80 ? '🟩' : n >= 40 ? '🟨' : n ? '🟧' : '⬛').join('');
    return [`${which === 'size' ? 'サイズ感。' : '近すぎ。'} ${sum}点（500点満点）`, squares, which === 'size' ? line : say(zoomVerdict(sum))].join('\n');
}

export function offerSmallPost(share, which, scores, line) {
    offer(share, which, smallPostFor(which, scores, line), false, which === 'size' ? 'wrong_size' : 'zoom');
}

export function offerPost(share, game) {
    offer(share, 'daily', postFor(game), Boolean(game.themed || game.past), 'extreme_diff');
}

export function offerBeatPost(share, words, tongue, label) {
    offer(share, 'beat', words, false, tongue + '_beat', undefined, tongue, label);
}

export function offerMidPost(share, words, slug, label) {
    offer(share, 'mid', words, false, 'ja_mid', '?animal=' + slug, 'ja', label);
}

export function offerTonPost(share, words, label, challenge) {
    offer(share, 'ton', words, false, 'ja_ton', challenge, 'ja', label);
}

export function offerMenPost(share, words) {
    offer(share, 'men', words, false, 'ja_men');
}

export function offerRarePost(share, result, tongue = 'ja') {
    offer(share, 'rare', rarePostFor(result, tongue), false, result.no == null ? 'rare_spawn_more' : 'rare_spawn', result.challenge, tongue, tongue === 'ar' ? say('Post') : undefined);
}
