'use strict';

// The tier lists of other makers' Roblox games: the animals each game names, ranked by how strong the real ones are
// (data/roblox-animal-games.json, astro/src/lib/animal-games.js, /tier-list/feral-animal-survival …).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { games } = require('../data/roblox-animal-games.json');
const numbers = require('../data/game-numbers.json');
const guests = require('../data/guest-animals.json').animals;
const { codesBuy, gameRanking } = require('../astro/src/lib/game-fight.mjs');
const { packSize, standings, siteSlugs } = require('./helpers/game-cards.cjs');
const { gameCodes } = require('../astro/src/lib/game-codes.mjs');
const { plural } = require('../lib/animal-label.mjs');
const rounds = require('../data/own-rounds.json');
const { slugify } = require('../lib/animal-metrics');

const dist = process.env.ANIMAL_GAMES_DIST || path.join(__dirname, '..', 'dist');
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
const skip = process.env.GAME_CARDS_ONLY || !fs.existsSync(path.join(dist, 'tier-list.html')) && 'dist/ isn’t built';
const roster = new Set(require('../animal_stats.json').map((animal) => slugify(animal.name)));
const plain = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '’').replace(/\s+/g, ' ');

test('every game’s list is of animals we have, each once, and its fights are between them', () => {
    for (const game of games) {
        assert.match(game.read, /^\d{4}-\d\d-\d\d$/, game.key);
        assert.equal(new Set(game.animals).size, game.animals.length, `${game.key}: twice in it`);
        const unseen = Object.values(numbers[game.code]?.animals || {}).filter(card => card.photo === false).length;
        assert.equal(game.listed, game.animals.length + unseen + (game.except ? 1 : 0), `${game.key}: the number the page tells`);
        if (game.of) assert.ok(game.of > game.animals.length, `${game.key}: more in the game than on our page`);
        for (const slug of game.animals) assert.ok(roster.has(slug), `${game.key}: ${slug}`);
        for (const slug of game.added || []) assert.ok(game.animals.includes(slug), `${game.key}: ${slug} is new but not on the list`);
        const fights = (slug) => game.animals.includes(slug) || numbers[game.code]?.animals[slug]?.photo === false;
        for (const [a, b] of [...game.first ? [game.first] : [], ...game.matchups || [], ...game.then || [], ...game.packs || []]) assert.ok(a !== b && fights(a) && fights(b), `${game.key}: ${a}, ${b}`);
        for (const [slug] of game.profiles || []) assert.ok(fights(slug) && (game.animals.includes(slug) || guests[slug]), slug);
        if (game.codes) {
            const { tried, where, works, gone = [] } = game.codes;
            const all = [...works.map(({ code }) => code), ...gone];
            assert.equal(new Date(tried).toISOString().slice(0, 10), tried);
            assert.ok(all.length && new Set(all).size === all.length, `${game.key}: a code twice`);
            for (const code of all) assert.ok(code === code.trim() && /^.{2,40}$/.test(code) && !/fixture/i.test(code), code);
            for (const words of [where, ...works.map(({ gives = '' }) => gives)]) assert.doesNotMatch(words, /\bfree\b|giveaway|[—–]/i);
            assert.match(where, /^[A-Z].*\.$/);
            // A page with a list of codes can’t say that it has none.
            assert.doesNotMatch(JSON.stringify(game.asked || ''), /don’t keep a list of codes/);
        }
        for (const fight of game.fights) for (const side of fight.split('-vs-')) assert.ok(game.animals.includes(side), `${game.key}: ${fight}`);
        assert.equal(new Set(game.fights).size, game.fights.length, `${game.key}: a fight twice`);
        assert.ok(rounds.kept.includes(game.round) && rounds.makers[game.round] === 'Animal Battle Stats', `${game.key}: its round stays and is ours`);
    }
});

test('the pages say whose game it is and which numbers decide', { skip }, () => {
    const list = read('tier-list.html');
    for (const game of games) {
        const html = read(`tier-list/${game.key}.html`);
        const text = plain(html);
        assert.equal((html.match(/data-day-start/g) || []).length, game.daily ? 2 : 0);
        if (game.daily) {
            assert.match(text, /Play today’s 7 fights/);
            assert.match(text, /Who barely wins\? 30 seconds each/);
        }
        // The codes we typed in stand there as plain text, between the fight and the tiers, and a small button leads to them.
        const codes = gameCodes(game), block = html.match(/<section class="gc"[\s\S]*?<\/section>/)?.[0];
        assert.deepEqual([Boolean(block), html.split('href="#codes"').length - 1], codes ? [true, 1] : [false, 0], game.key);
        if (codes) {
            const order = ['data-fight', 'id="codes"', 'data-game-rate='].map(part => html.indexOf(part));
            assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], String(order));
            for (const words of [game.short + ' codes', codes.tried.replaceAll('\u00a0', ' '), codes.where, codes.gone, ...codes.works.map(({ code, gives = '' }) => code + ' ' + gives)]) assert.ok(plain(block).includes(words), words);
            assert.equal(plain(block).split('Codes named after a holiday aren’t on this list.').length, 2, game.key);
            // What they buy, with that animal's picture and a link that puts it against the strongest one it beats clearly.
            const buy = codesBuy(game, gameRanking(game.animals.map(slug => ({ slug })), numbers[game.code]), numbers[game.code].currency);
            assert.equal(block.includes('class="gc-buy"'), Boolean(buy), game.key);
            if (buy) {
                const { animal, rival, words } = buy;
                assert.ok(plain(block).includes(words + (rival ? ' Who does the ' + animal.name + ' beat?' : '')), words);
                if (rival) assert.match(block, new RegExp(`<img[^>]*/images/animals/v/${animal.slug}-[\\s\\S]*<a class="btn" href="#${animal.slug}/${rival.slug}"`));
            }
            const asked = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?"FAQPage"[\s\S]*?)<\/script>/)[1]);
            assert.ok(JSON.stringify(asked).includes(JSON.stringify(codes.answer).slice(1, -1)), game.key);
        }
        if (game.except) assert.ok(text.includes(game.except), `${game.key}: names the omitted animal`);
        if (game.of) assert.ok(text.includes(`${game.animals.length} of ${game.short}’s ${game.of} animals`), `${game.key}: says that some are missing`);
        assert.ok(list.includes(`href="/tier-list/${game.key}"`), `${game.key}: the tier list leads there`);
        const title = html.match(/<title>([^<]*)<\/title>/)[1];
        assert.ok(title.startsWith(`${game.name} Tier List`) && title.length <= 65, title);
        const ranked = numbers[game.code] && standings(numbers[game.code], siteSlugs(game));
        let packTiles = 0;
        if (ranked) {
            assert.ok(text.includes(`by ${game.short}’s own numbers`) && text.includes(`not connected with its makers, ${game.maker}`), game.key);
            assert.equal((html.match(/data-animal="/g) || []).length, ranked.length);
            const partial = ranked.length < game.listed;
            const coverage = `${ranked.length} of ${game.listed}`;
            if (game.look !== 'field-guide') assert.ok(text.includes((partial ? coverage + ' ranked' : ranked.length + ' animals') + ' · '), game.key);
            assert.equal(html.match(/<h2 id="gn-title"[^>]*>([^<]*)<\/h2>/)[1], partial ? coverage + ' animals ranked' : 'Every animal in ' + game.short);
            assert.match(html, /data-game-board/);
            assert.ok(text.includes(`Who wins a 1v1 in ${game.short}?`));
            // How many of each it takes to beat the best one: real text and a link to that fight, without a script.
            const packs = html.match(/<section class="gn gn-packs"[\s\S]*?<\/section>\s*<\/div>\s*(?:<p[^>]*><small[^>]*>[^<]*<\/small><\/p>\s*)?<\/section>/)[0];
            const [best, ...others] = ranked;
            const counts = Map.groupBy(others, a => packSize(best, a));
            counts.delete(0);
            const rows = [...counts].sort(([a], [b]) => a - b);
            packTiles = rows.flatMap(([, some]) => some).length;
            assert.ok(plain(packs).includes(`How many does it take to beat the ${best.name} in ${game.short}? ${rows[0][0]} ${plural(rows[0][1][0].name)} are enough, but it takes ${rows.at(-1)[0]} ${plural(rows.at(-1)[1][0].name)}.`));
            assert.deepEqual([...packs.matchAll(/<header class="tier-label"[^>]*>\s*<b[^>]*>(\d+)<\/b>/g)].map(match => +match[1]), rows.map(([n]) => n));
            const tiles = [...packs.matchAll(/<a class="tchip[^>]*href="([^"]+)" title="([^"]+)"[\s\S]*?<\/a>/g)];
            assert.deepEqual(tiles.map(([tile, href, title]) => [href, title, plain(tile).replace(/\u00ad/g, '').trim()]), rows.flatMap(([n, some]) => some.map(a =>
                [`#${n}-${a.slug}/${best.slug}`, `${n} ${plural(a.name)} beat the ${best.name}`, `${n} ${plural(a.name)}`])));
            const animal = slug => ranked.find(a => a.slug === slug);
            const questions = game.packs.filter(([many, one]) => packSize(animal(one), animal(many)) > 1);
            assert.equal((html.match(/"name":"How many [^"]* does it take to beat the /g) || []).length, questions.length);
            assert.equal(text.split('In a pack all attack at once, and the other animal takes them one by one.').length, 2, game.key);
            if (ranked[0].grow != null) {
                const { currency, stage, checked, table } = numbers[game.code], armor = ranked.some(a => a.plates != null);
                const parts = plain((html.match(/<section class="g[fn][\s\S]*?<\/section>/g) || []).join(' '));
                assert.ok(parts.length > 2000);
                if (!armor) assert.doesNotMatch(parts.replace('in 6 seconds', '').replace('30 seconds each', ''), /bite|second|amber|stamina/i);
                const count = ranked.length < game.listed ? `${ranked.length} of the ${game.listed}` : `All ${ranked.length}`;
                assert.ok(text.includes(`${count} animals by ${game.short}’s own numbers, read in the game on `));
                assert.ok(text.includes('Best animal for your time') && text.includes(`Best animal for your ${currency}`));
                assert.ok(text.includes(game.rule));
                if (stage) assert.ok(text.includes(stage));
                // Who checked it against what, with the way there.
                assert.equal(html.split(`<a href="${table}" target="_blank" rel="noopener"`).length - 1, checked ? 1 : 0);
                assert.ok(text.includes(armor ? 'Animal Wins Health Damage Armor Speed Stamina Grown up in Bones' : 'Animal Wins Health Damage Special Speed Swimming Grown up in Coins'));
                const stats = html.match(/<table data-stats>[\s\S]*?<\/table>/)[0];
                assert.equal((stats.match(/<td>–<\/td>/g) || []).length, ranked.flatMap(a => armor ? [a.price, a.speed] : [a.special]).filter(n => n == null).length);
                // Not one of ours: its own picture in the fight, the tiers, the packs and the table, and no link to a page we don’t have.
                for (const { slug } of ranked.filter(a => a.photo === false)) {
                    assert.ok(guests[slug], slug);
                    const files = html.match(new RegExp(`/images/animals/v/${slug}-[0-9a-f]{10}-\\d+\\.webp`, 'g'));
                    for (const file of new Set(files)) assert.ok(fs.statSync(path.join(dist, file)).size < 90000, file);
                    for (const part of [stats.match(new RegExp(`<a href="#${slug}"[\\s\\S]*?</a>`))[0], ...html.match(new RegExp(`<a class="tchip[^>]*href="#(?:\\d+-)?${slug}["/][\\s\\S]*?</a>`, 'g'))]) assert.match(part, new RegExp(`<img[^>]*/images/animals/v/${slug}-`));
                    assert.ok(!html.includes(`/stats/${slug}"`) && !text.includes('No photo yet') && !text.includes('We have no photo'), slug);
                    assert.match(html, new RegExp(`data-animal="[^"]*${slug}[^"]*&quot;guest&quot;:true`));
                }
                // What an update changed about the packs stands around the list, and the small print says who hits three.
                for (const words of game.reach || []) assert.ok(plain(packs).includes(words), words);
                assert.equal(text.includes('hit up to three smaller ones with one bite'), Boolean(game.reach));
            }
            if (game.first) assert.deepEqual([...html.matchAll(/<option value="([^"]+)" selected/g)].map(m => m[1]), game.first);
            for (const a of ranked) assert.ok(html.includes(`<details id="${a.slug}"`), a.slug);
        } else {
            assert.ok(text.includes('ranked by how strong the real ones are. Not the game’s damage numbers') && text.includes(`not a page by its makers, ${game.maker}`), game.key);
            assert.doesNotMatch(html, /data-game-fight|data-game-board|GameFight\.astro/);
        }
        assert.equal((html.match(/class="tchip/g) || []).length, game.animals.length + (ranked?.length || 0) + packTiles, game.key);
        assert.doesNotMatch(plain(html.replaceAll('<td>–</td>', '')), /None in this group|undefined|NaN|[—–]/, game.key);
        assert.ok(html.includes(`href="/round/${game.round}#play"`) && text.includes(ranked ? '7 fights with the real animals' : `7 fights with ${game.short}’s animals`), `${game.key}: a round with its animals`);
        assert.equal((html.match(/data-roblox-place="tiers"/g) || []).length, require('../astro/src/lib/five.mjs').ROBLOX_GAMES.length, `${game.key}: our own Roblox games`);
        for (const fight of game.fights) assert.ok(html.includes(`href="/compare/${fight}"`) && fs.existsSync(path.join(dist, 'compare', `${fight}.html`)), fight);
    }
});
