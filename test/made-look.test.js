'use strict';

// Buttons, bars, cards and boxes should look made: brushed metal, hex panels, photos. Between December 25, 2026 and January 1, 2027
// the ones that are nothing but one color went from 36 to 102, and the site looked blank. So each file has a number here that may only fall.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = join(__dirname, '..', 'astro', 'src');
const PIECE = /(^|[\s,(>+~.:[-])(button|btn|health|hp|bar|bars|fill|meter|card|box|tabs?|slots?|chip|plate)(?![a-z])/i;
const PLAIN = /(?:^|;|\s)background(?:-color)?:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\)|var\(--[\w-]+\)|white|black)\s*(?:;|$)/i;
// A light veil over something else is no look of its own, and these names hold pictures.
const veil = color => /^rgba\([^)]*,\s*0?\.[0-4]\d*\)$/.test(color) || /^var\(--(hex|tex|plate)/.test(color);
const blank = text => text.replace(/[^\n]/g, '');

function plainPieces() {
    const found = {};
    for (const folder of ['components', 'layouts', 'pages', 'styles']) for (const name of readdirSync(join(ROOT, folder), { recursive: true })) {
        if (!/\.(css|astro)$/.test(name)) continue;
        let css = readFileSync(join(ROOT, folder, name), 'utf8').replace(/\r/g, '');
        if (name.endsWith('.astro')) css = css.replace(/^[\s\S]*?(?=<style|$(?![\s\S]))/, blank).replace(/<\/style>[\s\S]*?(?=<style|$(?![\s\S]))/g, blank);
        css = css.replace(/\/\*[\s\S]*?\*\//g, blank);
        const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(rule => Object.assign(rule, { selector: rule[1].trim().replace(/\s+/g, ' ') }));
        // A picture that lies over the whole piece is its look, like the steel frame of every health bar.
        const framed = new Set(rules.filter(rule => /::(before|after)$/.test(rule.selector) && /url\(/.test(rule[2])).map(rule => rule.selector.replace(/::(before|after)$/, '')));
        for (const rule of rules) {
            const { selector } = rule, color = rule[2].match(PLAIN)?.[1];
            if (!color || veil(color) || framed.has(selector) || /:(hover|active|focus|focus-visible|focus-within)\b/.test(selector) || !PIECE.test(selector)) continue;
            const line = css.slice(0, rule.index + rule[1].length).split('\n').length;
            (found[`${folder}/${name.replaceAll('\\', '/')}`] ??= []).push(`line ${line}, ${selector.slice(0, 80)}: ${color}`);
        }
    }
    return found;
}

const LEFT = {
    'components/AnimalBracket.astro': 2, 'components/AnimalDatabase.astro': 1, 'components/AnimalWheel.astro': 2, 'components/ChatFight.astro': 1,
    'components/CommonChat.astro': 1, 'components/ExtremeDiff.astro': 1, 'components/GameAnimal.astro': 4, 'components/GameFight.astro': 1,
    'components/GameNumbers.astro': 2, 'components/GameRate.astro': 1, 'components/LetterTry.astro': 2, 'components/LionGame.astro': 4,
    'components/LiveNow.astro': 3, 'components/RandomAnimal.astro': 1, 'components/RareSpawn.astro': 7, 'components/SizeStage.astro': 4,
    'components/TierMaker.astro': 4, 'components/TrailerSlot.astro': 2, 'components/VsScreen.astro': 2, 'components/WeekPlace.astro': 2,
    'components/WinSets.astro': 2, 'pages/animal-of-the-day/[...day].astro': 1, 'pages/collection.astro': 2, 'pages/community.astro': 1,
    'pages/extreme-diff-meaning.astro': 1, 'pages/profile.astro': 1, 'pages/roblox.astro': 2, 'pages/six-orcas.astro': 2,
    'pages/stats/[slug].astro': 2, 'pages/zoo/[zoo].astro': 1, 'styles/abs.css': 6, 'styles/cards.css': 3, 'styles/career-review.css': 1,
    'styles/field-guide.css': 3, 'styles/league.css': 2, 'styles/name-field.css': 1, 'styles/own-round.css': 1,
    'styles/owner-card.css': 3, 'styles/profile.css': 4, 'styles/rare-list.css': 2, 'styles/rewards.css': 3, 'styles/round-wall.css': 2,
    'styles/shows.css': 2
};

test('no new button, bar, card or box that is only one color', () => {
    const found = plainPieces();
    const more = Object.entries(found).filter(([file, hits]) => hits.length > (LEFT[file] || 0));
    assert.deepEqual(more.map(([file, hits]) => `${file} may have ${LEFT[file] || 0}, has ${hits.length}:\n  ${hits.join('\n  ')}`), [],
        'Give it a look: the metal of .btn (--plate), --hex or --hex-strong, panel-frame.png, or its own picture in images/ui.');
});

test('a piece that got its look lowers the number, so it cannot come back', () => {
    const found = plainPieces();
    assert.deepEqual(Object.entries(LEFT).filter(([file, count]) => (found[file]?.length || 0) < count).map(([file]) => `${file}: ${found[file]?.length || 0}`), [],
        'Good. Write these smaller numbers into LEFT.');
});

test('it sees a plain button and leaves metal, pictures and light veils alone', () => {
    const look = body => { const color = body.match(PLAIN)?.[1]; return Boolean(color && !veil(color)); };
    for (const body of ['background: #24262c;', 'color: #fff; background: var(--gold)', 'background-color: rgb(1, 2, 3);', 'background: rgba(8, 9, 11, .82);']) assert.equal(look(body), true, body);
    for (const body of ['--plate: url("/images/ui/btn-gold.png")', 'background: var(--hex);', 'background: url("/images/ui/hex-card.webp")', 'background: rgba(255, 255, 255, .08);',
        'background: linear-gradient(#111, #222), var(--tex-bg);', 'background: none;']) assert.equal(look(body), false, body);
    for (const name of ['.gf-health i', '.rs-box button', '.card', '.xl-tabs button', '.hp.low i']) assert.match(name, PIECE);
    for (const name of ['.discard', '.barely', '.toolbox-note', 'main', '.hpx']) assert.doesNotMatch(name, PIECE);
});
