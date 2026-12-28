'use strict';

// Links with a player's name in them: /profile/<name>, and /beat/<name>, which opens Extreme Diff with that
// player's score to beat. This is what a chat app shows for one. The name in the address never goes into the
// words, because anybody can type anything there. The picture looks the player up (server/player-card.js).
// And /league/<code>, a group of friends who play it in one table (lib/leagues.js, server/league-card.js). /rare-spawn/<code> opens
// the same league in Rare Spawn.
const { withHead } = require('./page-head');

const SITE = 'https://animalbattlestats.com';
const LINK = /^\/(profile|beat)\/([A-Za-z0-9_]{3,20})$/;
const PICTURE = /^\/player-card\/([A-Za-z0-9_]{3,20})(?:\/([1-9]\d{0,4}))?\.jpg$/;
const CODE = '([2-9b-df-hjkmnp-tv-xz]{7})'; // as in astro/src/lib/league.mjs
const VALID_CODE = new RegExp('^' + CODE + '$');
const ROUND = /^\/round\/[^/]+$/;
const ROUND_PICTURE = new RegExp(`^/round-card/${CODE}\\.jpg$`);
const LEAGUE = new RegExp(`^/league/${CODE}$`, 'i');
const RARE = new RegExp(`^/rare-spawn/${CODE}$`, 'i');
const LEAGUE_PICTURE = new RegExp(`^/league-card/${CODE}\\.jpg$`);
const PAGES = { profile: '/profile', beat: '/extreme-diff' };
const ABOUT = 'Extreme Diff is seven new animal fights a day, the same for everyone. Win each one by as little as you can.';
const WORDS = {
    profile: { title: 'Think you can beat this?', alt: 'A player’s Extreme Diff scores, streak and animal' },
    beat: { title: 'Can you beat this score?', alt: 'A player’s Extreme Diff score and how each fight went' }
};

// The built page such a link opens, or null when it isn't one.
const pageFor = (pathname) => PAGES[LINK.exec(pathname)?.[1]] || (ROUND.test(pathname) ? '/round' : LEAGUE.test(pathname) ? PAGES.beat : RARE.test(pathname) ? '/rare-spawn' : null);
// The league whose picture this is, or null.
const roundOf = pathname => ROUND_PICTURE.exec(pathname)?.[1] || null;
const leagueOf = (pathname) => LEAGUE_PICTURE.exec(pathname)?.[1] || null;

// { username, day }: whose picture it is, and the day of the score to beat (0 is the first), or null for all of it.
function pictureOf(pathname) {
    const [, username, day] = PICTURE.exec(pathname) || [];
    return username ? { username, day: day ? Number(day) - 1 : null } : null;
}

// params.d is the day of the score. A profile's picture carries it only so that an app which keeps pictures
// fetches a new one when there is one.
function linkPreview(html, pathname, params) {
    const [, kind, name] = LINK.exec(pathname) || [];
    if (ROUND.test(pathname)) {
        const code = pathname.slice(7).toLowerCase();
        if (!VALID_CODE.test(code)) return html;
        return withHead(html, {
            title: 'Can you beat these 7 animals?', alt: 'Seven fights. Win, but only barely.',
            description: 'Beat them, but only barely.', url: SITE + '/round/' + code,
            image: SITE + '/round-card/' + code + '.jpg'
        });
    }
    const rare = RARE.exec(pathname)?.[1].toLowerCase();
    if (rare) return withHead(html, {
        title: 'Can you beat us?', alt: 'Rare Spawn: name an animal nobody else thinks of',
        description: 'Rare Spawn is seven questions a day, the same for everyone. Name an animal nobody else thinks of.',
        url: `${SITE}/rare-spawn/${rare}`, image: `${SITE}/images/games/rare-spawn/preview.jpg`
    });
    const code = LEAGUE.exec(pathname)?.[1].toLowerCase();
    if (!name && !code) return html;
    const whole = (key) => (/^[1-9]\d{0,4}$/.test(params.get(key) || '') ? params.get(key) : null);
    const day = whole('d');
    // The day, and how many had played when it was sent, only make it a new picture for an app that keeps them.
    if (code) return withHead(html, {
        title: 'Can you beat us?', alt: 'Today’s table of a league in Extreme Diff', description: ABOUT,
        url: `${SITE}/league/${code}`,
        image: `${SITE}/league-card/${code}.jpg${day ? `?d=${day}&n=${whole('n') || 0}` : ''}`
    });
    const url = `${SITE}/${kind}/${name}`;
    const picture = `${SITE}/player-card/${name}`;
    const page = kind === 'profile' ? html.replace(/(<link rel="canonical" href=")[^"]*/, (_, start) => `${start}${url}`) : html;
    return withHead(page, {
        ...WORDS[kind],
        description: ABOUT,
        url: kind === 'beat' && day ? `${url}?d=${day}` : url,
        image: !day ? `${picture}.jpg` : kind === 'beat' ? `${picture}/${day}.jpg` : `${picture}.jpg?d=${day}`
    });
}

const liveLocation = code => (VALID_CODE.test(code) ? '/round/' + code : '/extreme-diff')
    + '?utm_source=live&utm_medium=short-address&utm_campaign=live';

module.exports = { roundOf, leagueOf, linkPreview, pageFor, pictureOf, liveLocation };
