'use strict';

// The tier lists of other makers' Roblox games: the animals each game names, ranked by how strong the real ones are
// (data/roblox-animal-games.json, astro/src/lib/animal-games.js, /tier-list/feral-animal-survival …).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { games } = require('../data/roblox-animal-games.json');
const rounds = require('../data/own-rounds.json');
const { slugify } = require('../lib/animal-metrics');

const dist = path.join(__dirname, '..', 'dist');
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
const skip = !fs.existsSync(path.join(dist, 'tier-list.html')) && 'dist/ isn’t built';
const roster = new Set(require('../animal_stats.json').map((animal) => slugify(animal.name)));
const plain = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '’').replace(/\s+/g, ' ');

test('every game’s list is of animals we have, each once, and its fights are between them', () => {
    for (const game of games) {
        assert.match(game.read, /^\d{4}-\d\d-\d\d$/, game.key);
        assert.equal(new Set(game.animals).size, game.animals.length, `${game.key}: twice in it`);
        assert.equal(game.listed, game.animals.length + (game.except ? 1 : 0), `${game.key}: the number the page tells`);
        for (const slug of game.animals) assert.ok(roster.has(slug), `${game.key}: ${slug}`);
        for (const slug of game.added || []) assert.ok(game.animals.includes(slug), `${game.key}: ${slug} is new but not on the list`);
        for (const fight of game.fights) for (const side of fight.split('-vs-')) assert.ok(game.animals.includes(side), `${game.key}: ${fight}`);
        assert.equal(new Set(game.fights).size, game.fights.length, `${game.key}: a fight twice`);
        assert.ok(rounds.kept.includes(game.round) && rounds.makers[game.round] === 'Animal Battle Stats', `${game.key}: its round stays and is ours`);
    }
});

test('the pages say whose game it is and that the numbers are the real animals’', { skip }, () => {
    const list = read('tier-list.html');
    for (const game of games) {
        const html = read(`tier-list/${game.key}.html`);
        const text = plain(html);
        assert.ok(list.includes(`href="/tier-list/${game.key}"`), `${game.key}: the tier list leads there`);
        const title = html.match(/<title>([^<]*)<\/title>/)[1];
        assert.ok(title.startsWith(`${game.name} Tier List`) && title.length <= 65, title);
        assert.ok(text.includes('ranked by how strong the real ones are. Not the game’s damage numbers') && text.includes(`not a page by its makers, ${game.maker}`), game.key);
        assert.equal((html.match(/class="tchip/g) || []).length, game.animals.length, `${game.key}: one tile for each animal`);
        assert.doesNotMatch(text, /None in this group|undefined|NaN|[—–]/, game.key);
        assert.ok(html.includes(`href="/round/${game.round}#play"`) && text.includes(`7 fights with ${game.short}’s animals`), `${game.key}: a round with its animals`);
        assert.equal((html.match(/data-roblox-place="tiers"/g) || []).length, 5, `${game.key}: our own five Roblox games`);
        for (const fight of game.fights) assert.ok(html.includes(`href="/compare/${fight}"`) && fs.existsSync(path.join(dist, 'compare', `${fight}.html`)), fight);
    }
});
