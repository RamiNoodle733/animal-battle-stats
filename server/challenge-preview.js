'use strict';

const { readChallenge, matchupParams } = require('../lib/challenge.mjs');
const { plural } = require('../lib/animal-label.mjs');
const { mark } = require('../data/brand.json');

const site = 'https://animalbattlestats.com';
const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function previewRoster(animals) {
    const roster = new Map(animals.map(({ s, n, m }) => [s, { name: n, image: m }]));
    roster.set('human', { name: 'Human', image: '/images/human/human.svg' });
    return roster;
}

// A copied HTML attribute sometimes contains literal "&amp;" separators.
// Redirect once so the game and crawler see exactly the same query.
function compareRequest(search) {
    const fixed = search.replace(/&amp;(?=(?:a|animal|b|na|nb|arena|challenge|pick)=)/g, '&');
    const params = new URLSearchParams(fixed);
    if (!params.has('challenge') && !(params.has('b') && (params.has('a') || params.has('animal')))) return null;
    if (fixed !== search) return { redirect: '/compare?' + params.toString() };
    return { params };
}

function cardPath({ a, b, na, nb, arena }) {
    return `/matchup-card/v1/${a}/${na}/${b}/${nb}/${arena}.jpg`;
}

function cardRound(pathname, roster) {
    const match = /^\/matchup-card\/v1\/([a-z0-9-]+)\/(\d{1,7})\/([a-z0-9-]+)\/(\d{1,7})\/(neutral|land|water)\.jpg$/.exec(pathname);
    if (!match) return null;
    const [, a, na, b, nb, arena] = match;
    return readChallenge(new URLSearchParams({ a, na, b, nb, arena, challenge: '1' }), roster);
}

function team(roster, slug, count) {
    const { name } = roster.get(slug);
    return count === 1 ? name : `${count.toLocaleString('en-US')} ${plural(name)}`;
}

// Both hosts transform the built HTML before returning it. Keep the indexable
// canonical page, game code and attribution intact. Never reflect free text.
function challengePreview(html, params, roster) {
    const challenge = params.has('challenge');
    const fields = new URLSearchParams(params);
    if (!challenge) fields.set('challenge', '1');
    const round = readChallenge(fields, roster);
    const url = new URL('/compare', site);
    let title = challenge ? 'Invalid challenge link' : 'Choose a matchup';
    let description = challenge ? 'Ask your friend for a new matchup link.' : 'Pick two animals to compare on Animal Battle Stats.';
    if (round) {
        const { a, b, na, nb, arena, pick } = round;
        const place = { land: 'on land', water: 'in deep water', neutral: 'on neutral ground' }[arena];
        title = `${team(roster, a, na)} vs ${team(roster, b, nb)}${arena === 'neutral' ? '' : ' ' + place}`;
        description = `${place[0].toUpperCase() + place.slice(1)}. Pick the winner and watch the fight on Animal Battle Stats.`;
        url.search = matchupParams(round, { challenge, pick });
    }
    const content = {
        title, description, url: url.href, robots: 'noindex, follow',
        image: site + (round ? cardPath(round) : mark), 'image:alt': title,
        'image:width': round ? '1200' : '512', 'image:height': round ? '630' : '512',
        card: round ? 'summary_large_image' : 'summary'
    };
    const end = html.indexOf('</head>');
    if (end < 0) return html;
    const head = html.slice(0, end)
        .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)} | Animal Battle Stats</title>`)
        .replace(/<meta (?:property|name)="(?:og:|twitter:)?([\w:]+)" content="[^"]*">/g,
            (tag, key) => Object.hasOwn(content, key) ? tag.replace(/content="[^"]*"/, () => `content="${escape(content[key])}"`) : tag);
    return head + html.slice(end);
}

module.exports = { compareRequest, challengePreview, previewRoster, cardPath, cardRound, team };
