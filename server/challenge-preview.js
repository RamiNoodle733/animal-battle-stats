'use strict';

const { readMatchup, matchupParams, cardPath, mirrorArt } = require('../lib/challenge.mjs');
const { crowd } = require('../lib/crowd.mjs');
const { plural } = require('../lib/animal-label.mjs');
const { mark } = require('../data/brand.json');

const site = 'https://animalbattlestats.com';
const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function previewRoster(animals) {
    const roster = new Map(animals.map(({ s, n, m, g, ar }) => [s, { name: n, image: m, sea: g === 'sea', ar }]));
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

function cardRound(pathname, roster) {
    const match = /^\/matchup-card\/v[1-5]\/([a-z0-9-]+)\/(\d{1,7})\/([a-z0-9-]+)\/(\d{1,7})\/(neutral|land|water)\.jpg$/.exec(pathname);
    if (!match) return null;
    const [, a, na, b, nb, arena] = match;
    return readMatchup(new URLSearchParams({ a, na, b, nb, arena }), roster);
}

function team(roster, slug, count) {
    const { name } = roster.get(slug);
    return count === 1 ? name : `${count.toLocaleString('en-US')} ${plural(name)}`;
}

// Both hosts transform the built HTML before returning it. Keep the indexable
// canonical page, game code and attribution intact. Never reflect free text.
function challengePreview(html, params, roster) {
    const challenge = params.has('challenge');
    const round = readMatchup(params, roster);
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
    // Give the first paint (including a scriptless reader) the card's teams.
    // Reuse the two local images the simulator will display. Never fetch a card
    // or interpolate a query value into the page.
    const body = html.slice(end).replace('<div id="matchup-start" hidden>', () => {
        const side = (slug, count, position) => {
            const { image: src, ar } = roster.get(slug);
            if (!/^\/images\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:webp|png|svg)$/i.test(src)) return '';
            // They stand as they will on the stage. The Human is a drawn figure, so there is only one of it.
            const spots = count > 1 && slug !== 'human' ? crowd(count) : null;
            const classes = 'intro-team' + (mirrorArt(slug, position) ? ' mirror' : '') + (spots ? ' horde' : '');
            const [{ room: [wide, high, deep], span }] = spots || [{ room: [] }];
            const room = spots ? ` style="--cw:${wide}cqw;--ch:${high}cqh;--deep:${deep};--span:${+span.toFixed(3)};--ar:${Number(ar) || 1}"` : '';
            const stand = (spot) => (spot ? ` style="${['x', 'y', 'z', 'size'].map((key) => `--${key}:${+spot[key].toFixed(3)}`).join(';')}"` : '');
            return `<div class="${classes}"${room}>${(spots || [null]).map((spot) => `<img alt="" src="${src}"${stand(spot)}>`).join('')}</div>`;
        };
        const left = round && side(round.a, round.na, 'a');
        const right = round && side(round.b, round.nb, 'b');
        const art = left && right ? `<div class="intro-pair">${left}<img alt="" src="/images/ui/vs.svg">${right}</div>` : '';
        return `<div id="matchup-start">${art}<strong>${escape(title)}</strong>`;
    });
    return head + body;
}

module.exports = { compareRequest, challengePreview, previewRoster, cardPath, cardRound, team };
