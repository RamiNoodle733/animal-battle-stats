// In Japan a result goes on X, where everybody sees it. One tap opens a finished post there, and its link is the game in Japanese
// (pages/[tongue]/extreme-diff.astro), which shows a picture of its own on X. Nothing in it gives an answer away.
import { MAX_SCORE, rankFor, squares, totalOf } from '../lib/extreme-diff.mjs';
import { pathIn } from '../lib/daily-abroad.mjs';
import { say } from '../lib/tongue.mjs';
import { measure } from './analytics.js';

const GAME = 'https://animalbattlestats.com' + pathIn('ja');
// Our own post on X with the film. With its address here every shared result quotes it, and the game's address stands in the words.
const FILM = '';
const MARK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';

export const postFor = ({ results, day, practice }) => [
    `「ギリギリ勝てる動物」を${results.length}回答えて${totalOf(results)}点（${MAX_SCORE}点満点）`,
    squares(results),
    `称号「${say(rankFor(results).title)}」`,
    practice ? '#EXTREMEDIFF' : `#EXTREMEDIFF ${day + 1}日目`
].join('\n');

export function linkFor(words, film = FILM) {
    const text = film ? `${words}\n${GAME.slice('https://'.length)}` : words;
    return `https://x.com/intent/tweet?text=${encodeURIComponent(text + '\n')}&url=${encodeURIComponent(film || GAME)}`;
}

export function offerPost(share, game) {
    let link = share.parentNode.querySelector('.xd-x');
    if (!link) {
        link = Object.assign(document.createElement('a'), { className: 'btn btn-lg xd-x', target: '_blank', rel: 'noopener', innerHTML: MARK + '<span>ポスト</span>' });
        link.addEventListener('click', () => measure('share', { method: 'x', content_type: 'extreme_diff' }));
        share.before(link);
    }
    link.hidden = share.hidden || Boolean(game.themed || game.past);
    link.href = linkFor(postFor(game));
}
