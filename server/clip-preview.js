'use strict';

const { clips, pack } = require('../astro/src/scripts/clip-quiz/questions.json');
const { withHead } = require('./page-head');
const site = 'https://animalbattlestats.com';
const cardPath = n => '/clip-quiz/cards/v1/' + n + '.jpg';

// Mirror play.js's query aliases. Only an approved number and the public
// prompt may enter the head. Some of the later pack fields are answers.
function clipPreview(html, params) {
    const matches = params.getAll('clip');
    if (matches.length !== 1) return html;
    const key = matches[0].toLowerCase();
    const clip = clips.find(({ n, id }) => [n, String(+n), id, 'quiz-' + id].includes(key));
    if (!clip) return html;

    const [mode, first, last, hint] = pack[clip.id];
    const question = first + ' ' + last;
    const duel = clip.id === 'squid' ? ' Giant squid vs colossal squid.' : '';
    return withHead(html, {
        title: question + ' · Animal Battle Stats',
        description: hint + duel + ' Play clip ' + clip.n + ' without signing in.',
        url: site + '/clip-quiz?clip=' + clip.n,
        image: site + cardPath(clip.n),
        alt: mode + ' · ' + question + duel
    });
}

module.exports = { cardPath, clipPreview };
