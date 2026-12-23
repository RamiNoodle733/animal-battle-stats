'use strict';

// What a chat app shows for a link to someone's profile. The name in the address never goes into the words,
// because anybody can type anything there. The picture looks the player up (server/player-card.js).
const { withHead } = require('./page-head');

const SITE = 'https://animalbattlestats.com';
const PROFILE = /^\/profile\/([A-Za-z0-9_]{3,20})$/;
const PICTURE = /^\/player-card\/([A-Za-z0-9_]{3,20})\.jpg$/;

const isProfile = (pathname) => PROFILE.test(pathname);
const picturePlayer = (pathname) => PICTURE.exec(pathname)?.[1] || null;

// params.d is the day of their newest score, so an app that keeps pictures fetches a new one when there is one.
function profilePreview(html, pathname, params) {
    const [, name] = PROFILE.exec(pathname) || [];
    if (!name) return html;
    const day = /^\d{1,5}$/.test(params.get('d') || '') ? `?d=${params.get('d')}` : '';
    const page = html.replace(/(<link rel="canonical" href=")[^"]*/, (_, start) => `${start}${SITE}/profile/${name}`);
    return withHead(page, {
        title: 'Think you can beat this?',
        description: 'Extreme Diff is seven new animal fights a day, the same for everyone. Win each one by as little as you can.',
        url: `${SITE}/profile/${name}`,
        image: `${SITE}/player-card/${name}.jpg${day}`,
        alt: 'A player’s Extreme Diff scores, streak and animal'
    });
}

module.exports = { isProfile, picturePlayer, profilePreview };
