'use strict';

const { readMatchup, matchupParams, cardPath, mirrorArt } = require('../lib/challenge.mjs');
const { crowd } = require('../lib/crowd.mjs');
const { plural } = require('../lib/animal-label.mjs');
const model = require('../js/battle-engine.js');
const { toModel } = require('../astro/src/scripts/fighter.js');
const { HUMAN } = require('../astro/src/scripts/human.js');
const { mark } = require('../data/brand.json');

const site = 'https://animalbattlestats.com';
// A fight somebody sends has an address of its own, because /compare is a plain file: it answers even when the day's requests at
// Cloudflare are used up. Opened, the page goes on under /compare before anything on it reads the address.
const SHARED = '/vs';
const HOME = "<script>history.replaceState(history.state,'','/compare'+location.search+location.hash)</script>";
const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function previewRoster(animals) {
    const roster = new Map(animals.map(animal => [animal.s, {
        name: animal.n, image: animal.m, sea: animal.g === 'sea', ar: animal.ar, animal
    }]));
    roster.set('human', { name: HUMAN.n, image: HUMAN.m, animal: HUMAN });
    return roster;
}

// A copied HTML attribute sometimes contains literal "&amp;" separators.
// Redirect once so the game and crawler see exactly the same query.
function compareRequest(search) {
    const fixed = search.replace(/&amp;(?=(?:a|animal|b|na|nb|arena|challenge|pick)=)/g, '&');
    const params = new URLSearchParams(fixed);
    if (!params.has('challenge') && !(params.has('b') && (params.has('a') || params.has('animal')))) return null;
    if (fixed !== search) return { redirect: SHARED + '?' + params.toString() };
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

const start = /<div id="matchup-start" hidden>/;
const localImage = /^\/images\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:webp|png|svg)$/i;

// Reuse VsScreen's data attributes. Astro may add a style scope after any of them.
// Only the open simulator has an empty verdict. Leave the matchup index and its links alone.
const slots = new RegExp([
    start,
    /data-side="([ab])"/,
    /data-a="[^"]*" data-b="[^"]*"/,
    /href="\/stats\/[^"]*" data-f-link/,
    /(data-f-art[^>]*>\s*)<img[^>]*>/,
    /(?:style="--p:[^"]*" )?(data-(f-name|f-tier|f-meta|f-rank|t-[ab]|fan-[ab]|in-short|va|vb|verdict-text|chance-[ab]|winner|strength)\b[^>]*>)[^<]*/,
    /href="[^"]*" (data-vs-band\b[^>]*>[\s\S]*?<b\b[^>]*>)[^<]*/,
    /<div class="wb vs-under\b[\s\S]*?(?=<nav\b|<\/main>|$)/,
    /The fight is on neutral ground, [^<]*/
].map(pattern => pattern.source).join('|'), 'g');

function linkedFight(body, round, roster, place, opening) {
    const { a, b, na, nb, arena } = round;
    const left = team(roster, a, na);
    const right = team(roster, b, nb);
    const result = model.compareGroups(toModel(roster.get(a).animal), toModel(roster.get(b).animal), na, nb, { arena });
    const chance = model.percent(result.margin);
    const draw = model.outcome(result.probability) === 'draw';
    const [winner, loser, count, other] = chance >= 50 ? [left, right, na, nb] : [right, left, nb, na];
    const subject = count === 1 ? 'The ' + winner : winner;
    const opponent = other === 1 ? 'the ' + loser : loser;
    const sentence = draw
        ? `${subject} and ${opponent} are dead even ${place}, each winning 50 of 100 fights.`
        : `${subject} win${count === 1 ? 's' : ''} ${Math.max(chance, 100 - chance)} of 100 fights against ${opponent} ${place}.`;
    const words = {
        't-a': left, 'fan-a': left, 't-b': right, 'fan-b': right,
        'chance-a': chance + '%', 'chance-b': (100 - chance) + '%',
        winner: draw ? 'Draw' : winner, 'verdict-text': sentence
    };
    // The index of all matchups is most of the page. Leave it out.
    const index = body.indexOf('<nav class="debates');
    const end = index < 0 ? body.length : index;
    let fighter;
    return body.slice(0, end).replace(slots, (match, side, art, tag, key, band) => {
        if (match === start.source) return opening();
        if (side) { fighter = roster.get(round[side]).animal; return match; }
        if (art) return art + `<img alt="${escape(fighter.n)}"${localImage.test(fighter.m) ? ` src="${escape(fighter.m)}"` : ''}>`;
        if (tag) return tag + escape(key === 'f-name' ? fighter.n : words[key] || '');
        if (band) return 'href="/extreme-diff" ' + band;
        if (match.startsWith('href=')) return fighter.h ? 'data-f-link' : `href="/stats/${escape(fighter.s)}" data-f-link`;
        // A linked round is never the built page's own verdict or Extreme Diff question.
        if (match.startsWith('data-a=')) return 'data-a="" data-b=""';
        if (match.startsWith('The fight')) return arena === 'neutral' ? match : '';
        return ''; // The built pair's WhoBarely card.
    }) + body.slice(end);
}

// Both hosts transform the built HTML before returning it. Keep the indexable
// canonical page, game code and attribution intact. Never reflect free text.
function challengePreview(html, params, roster) {
    const challenge = params.has('challenge');
    const round = readMatchup(params, roster);
    const place = round && { land: 'on land', water: 'in deep water', neutral: 'on neutral ground' }[round.arena];
    const url = new URL(SHARED, site);
    let title = challenge ? 'Invalid challenge link' : 'Choose a matchup';
    let description = challenge ? 'Ask your friend for a new matchup link.' : 'Pick two animals to compare on Animal Battle Stats.';
    if (round) {
        const { a, b, na, nb, arena, pick } = round;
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
        .replace(/<head\b[^>]*>/, tag => tag + HOME)
        .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)} | Animal Battle Stats</title>`)
        .replace(/<meta (?:property|name)="(?:og:|twitter:)?([\w:]+)" content="[^"]*">/g,
            (tag, key) => Object.hasOwn(content, key) ? tag.replace(/content="[^"]*"/, () => `content="${escape(content[key])}"`) : tag);
    // Give the first paint (including a scriptless reader) the card's teams.
    // Reuse the two local images the simulator will display. Never fetch a card
    // or interpolate a query value into the page.
    const opening = () => {
        const side = (slug, count, position) => {
            const { image: src, ar } = roster.get(slug);
            if (!localImage.test(src)) return '';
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
    };
    const standard = round && round.na === 1 && round.nb === 1 && round.arena === 'neutral'
        && [round.a, round.b].every(slug => slug === 'african-lion' || slug === 'siberian-tiger');
    const body = html.slice(end);
    return head + (round && !standard
        ? linkedFight(body, round, roster, place, opening)
        : body.replace(start, opening));
}

module.exports = { compareRequest, challengePreview, previewRoster, cardPath, cardRound, team };
