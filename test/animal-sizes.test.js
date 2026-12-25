'use strict';

// /animal-size-comparison (astro/src/lib/sizes.js, line-up.mjs, data/photo-scale.json): every photo has its real size, nobody
// stands on anybody else, and every page and picture is there.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..'), dist = path.join(root, 'dist');
const scale = require('../data/photo-scale.json').animals;
const animals = require('../animal_stats.json');
const slugify = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const listed = Array.isArray(animals) ? animals : animals.animals;
const built = path.join(dist, 'data', 'animal-sizes.json');
const skip = !fs.existsSync(built) && 'needs npm run build first';
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');

test('every photo was measured, and it is still the same photo', () => {
    const slugs = new Set();
    for (const animal of listed) {
        const slug = slugify(animal.name), one = scale[slug];
        slugs.add(slug);
        assert.ok(one, `${slug} has no size in data/photo-scale.json`);
        const photo = /[?&]v=([0-9a-f]+)/.exec(animal.image)?.[1];
        assert.equal(one.photo, photo, `${slug} has a new photo: measure what it shows and put it into data/photo-scale.json`);
        assert.ok(one.w > 0 && one.h > 0 && one.img.length === 4, slug);
    }
    assert.deepEqual(Object.keys(scale).filter((slug) => !slugs.has(slug)), []);
});

test('everybody fits into the picture, at one scale and without standing on anybody', async () => {
    const { BOXES, besideFor, boxFor, bySize, lineUp } = await import('../astro/src/lib/line-up.mjs');
    const all = Object.entries(scale).map(([slug, one]) => ({ s: slug, name: slug.replace(/-/g, ' '), sizes: ['3.05 m leg span', '10 ft 11 in leg span'], w: one.w, h: one.h, line: one.line || 0 }));
    // The same groups every time.
    let seed = 7;
    const next = (many) => { seed = (seed * 48271) % 2147483647; return seed % many; };
    const groups = [[], [all.find((one) => one.s === 'blue-whale'), all.find((one) => one.s === 'mosquito')]];
    for (let i = 0; i < 60; i += 1) groups.push([...new Set(Array.from({ length: 1 + (i % 13) }, () => all[next(all.length)]))]);
    for (const group of groups) {
        const list = bySize([besideFor(group), ...group]);
        for (const key of Object.keys(BOXES)) {
            const box = boxFor(key, list.length), { scale: one, places } = lineUp(list, box), said = `${key}: ${list.map((each) => each.name).join(', ')}`;
            assert.equal(places.length, list.length);
            list.forEach((animal, i) => {
                const place = places[i];
                assert.ok(Math.abs(place.pw - animal.w * one) < 0.01 && Math.abs(place.ph - animal.h * one) < 0.01, `${animal.name} is at the scale of the others; ${said}`);
                assert.ok(place.x >= 0 && place.x + place.w <= box.w + 0.01 && place.px >= place.x - 0.01 && place.px + place.pw <= place.x + place.w + 0.01, `${animal.name} is inside its place; ${said}`);
                assert.ok(place.y - place.ph >= 0 && place.y + box.tag <= box.h + 0.01, `${animal.name} is inside the picture; ${said}`);
                places.slice(i + 1).forEach((other, j) => {
                    const beside = place.x + place.w <= other.x + 0.01 || other.x + other.w <= place.x + 0.01, apart = place.y + box.tag <= other.y - other.ph + 0.01 || other.y + box.tag <= place.y - place.ph + 0.01;
                    assert.ok(beside || apart, `${animal.name} and ${list[i + 1 + j].name}; ${said}`);
                });
            });
        }
    }
});

test('the list of the page has every size, both units and every picture', { skip }, () => {
    const list = JSON.parse(fs.readFileSync(built, 'utf8')), slugs = list.map((one) => one.s);
    for (const pig of ['warthog', 'wild-boar', 'giant-forest-hog']) assert.ok(!slugs.includes(pig), pig);
    assert.ok(list.length >= 340);
    for (const one of list) {
        assert.equal(one.sizes.length, 2, one.s);
        assert.match(one.sizes[0], /^[\d.,]+\s(m|cm|mm) /, one.s);
        assert.match(one.sizes[1], /^[\d.,]+\s(ft|in) /, one.s);
        assert.doesNotMatch(JSON.stringify(one), /NaN|undefined/, one.s);
        // Nobody has weighed an anglerfish: 0 means that no weight is published.
        assert.ok(['land', 'water', 'air'].includes(one.at) && one.kg >= 0 && Boolean(one.kg) === Boolean(one.row[2]), one.s);
        for (const width of one.widths) assert.ok(fs.existsSync(path.join(dist, 'images', 'animals', 'v', `${one.s}-${one.hash}-${width}.webp`)), `${one.s} ${width}`);
    }
});

test('every page has its own words, its picture as a file and a place in the sitemap', { skip }, () => {
    const folder = fs.readdirSync(path.join(dist, 'animal-size-comparison')).filter((name) => name.endsWith('.html'));
    assert.ok(folder.length >= 16);
    const titles = new Set(), covers = new Set(), sitemap = read('sitemap.xml'), pages = ['animal-size-comparison', ...folder.map((name) => `animal-size-comparison/${name.slice(0, -5)}`)];
    for (const page of pages) {
        const html = read(`${page}.html`), main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
        const title = html.match(/<title>([^<]+)</)[1], about = html.match(/<meta name="description" content="([^"]+)"/)[1];
        titles.add(title);
        assert.ok(title.length <= 70, `${page}: the title has ${title.length} letters`);
        assert.ok(about.length <= 165, `${page}: the description has ${about.length} letters`);
        assert.doesNotMatch(main, /\{count\}|undefined|NaN|[—–]/, page);
        assert.doesNotMatch(main, /warthog|wild-boar|forest-hog|megalodon/, page);
        assert.ok(html.includes(`<link rel="canonical" href="https://animalbattlestats.com/${page}"`), page);
        assert.ok(sitemap.includes(`https://animalbattlestats.com/${page}<`), `${page} is in the sitemap`);
        const cover = html.match(/<meta property="og:image" content="https:\/\/animalbattlestats\.com(\/images\/size\/[a-z-]+\.jpg)\?v=/)[1];
        assert.ok(fs.statSync(path.join(dist, cover)).size > 20000, cover);
        assert.ok(main.includes(`src="${cover}?v=`), `${page} shows its picture`);
        covers.add(cover);
        assert.ok((main.match(/<li class="sz-one"/g) || []).length >= 6, page);
        for (const other of pages) assert.ok(main.includes(`href="/${other}"`), `${page} leads to ${other}`);
        for (const [, link] of main.matchAll(/href="(\/(?:stats|compare)\/[^"#?]+)"/g)) assert.ok(fs.existsSync(path.join(dist, `${link}.html`)), `${page}: ${link}`);
    }
    assert.equal(titles.size, pages.length);
    assert.equal(covers.size, pages.length);
    assert.ok(read('llms.txt').includes('/animal-size-comparison/bears'));
    assert.match(read('games.html'), /href="\/animal-size-comparison"/);
    assert.ok(!fs.existsSync(path.join(dist, 'data', 'size-jobs.json')), 'the list for the build stays at home');
});

test('an animal page shows the animal next to a person, as a file', { skip }, () => {
    for (const [slug, beside] of [['moose', 'a person'], ['blue-whale', 'a person'], ['hummingbird', 'a tennis ball'], ['ladybug', 'a paper clip']]) {
        const html = read(`stats/${slug}.html`), figure = html.match(/<figure class="scale"[\s\S]*?<\/figure>/)[0];
        const picture = figure.match(/src="(\/images\/size\/[a-z-]+\.jpg)\?v=[0-9a-f]+"/)[1];
        assert.ok(fs.statSync(path.join(dist, picture)).size > 15000, picture);
        assert.ok(figure.includes(beside), `${slug} next to ${beside}`);
        assert.ok(figure.includes(`/animal-size-comparison#${slug}`), slug);
    }
    assert.doesNotMatch(read('stats/megalodon.html'), /images\/size\//);
});
