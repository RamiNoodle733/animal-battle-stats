'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const map = require('../images/road/road.json');
const { MILES, atMile, camera, destination, frame, itinerary, lands, lookout, milesOf, onward, roadside, stepOf, zone } = require('../astro/src/lib/rare-road.mjs');
const { kindOf, pointsOf } = require('../astro/src/lib/rare.mjs');

const sizes = [[320, 568], [390, 844], [390, 400], [430, 932], [844, 390], [1920, 991]];
const length = ([x, y], [a, b]) => Math.hypot(a - x, b - y);
const total = map.path.slice(1).reduce((sum, point, i) => sum + length(point, map.path[i]), 0);

test('700 equally spaced miles run uphill from one tenth to nine tenths of the actual polyline', () => {
    assert.equal(MILES, 700);
    let i = 0, covered = 0, last = 0;
    for (let mile = 0; mile <= MILES; mile++) {
        const { x, up, angle } = atMile(mile);
        assert.ok(up > last && up <= map.height);
        assert.ok(x > map.road / 2 && x < map.width - map.road / 2 && Math.abs(angle) < Math.PI / 2);
        while (map.path[i + 1][1] < up) {
            covered += length(map.path[i], map.path[i + 1]);
            i++;
        }
        const here = length(map.path[i], [x, up]);
        assert.ok(Math.abs(here + length([x, up], map.path[i + 1]) - length(map.path[i], map.path[i + 1])) < 1e-6);
        assert.ok(Math.abs((covered + here) / total - (.1 + mile / 875)) < 1e-9);
        last = up;
    }
    assert.equal(map.tiles.reduce((foot, [, bottom, height]) => { assert.equal(bottom, foot); return foot + height; }, 0), map.height);
});

test('a new landscape begins on each 140th mile, including a perfect score in nowhere', () => {
    assert.deepEqual(lands, ['farm', 'forest', 'savanna', 'jungle', 'nowhere']);
    for (let i = 0; i < MILES; i++) assert.equal(zone(i), Math.floor(i / 140));
    assert.equal(zone(700), 4);
    assert.equal(destination(0), 'You’re still on the farm.');
    assert.equal(destination(512, true), 'I made it to the jungle.');
    assert.equal(destination(700), 'You made it to the middle of nowhere.');
});

test('a well-known animal gets farther than its old points, with the same word and the same 100', () => {
    assert.deepEqual([5e6, 250000, 1000, 1, 0].map(milesOf), [10, 10, 100, 100, 100]);
    for (let looks = 1000, last = 100; looks < 400000; looks = Math.round(looks * 1.01)) {
        const far = milesOf(looks), points = pointsOf(looks);
        assert.ok(far <= last && far >= points, String(looks));
        // Both round to whole numbers, so a word may change one step earlier or later.
        assert.ok([stepOf(far - 1).id, stepOf(far).id, stepOf(far + 1).id].includes(kindOf(points).id), `${looks}: ${far}, ${points}`);
        last = far;
    }
});

for (const [width, height] of sizes) test(`${width} × ${height}: jeep, tile budget and both sides of every bend`, () => {
    const size = frame(Math.min(width, 900), height - (width <= 760 ? 52 : 56));
    assert.equal(size.split, width === 844);
    if (width === 390) assert.ok(Math.abs(map.road * size.scale - 72) < 1);
    const samples = map.path.flatMap(([x, y], i) => {
        const [a, b] = map.path[i + 1] || [x, y];
        return [[x, y], [(x + a) / 2, (y + b) / 2]];
    });
    for (let mile = 0; mile <= MILES; mile++) {
        const ahead = Math.min(MILES, mile + 100);
        const raised = camera(size, mile, 'show', 1, ahead);
        for (const c of [camera(size, mile, 'ask'), camera(size, mile, 'show'), camera(size, mile, 'show', .5, ahead), raised]) {
            assert.ok(c.tiles.length >= 1 && c.tiles.length <= 3);
            assert.ok(c.bottom >= size.height - .001 && c.bottom - map.height * c.scale <= .001);
            const [, foot] = map.tiles[c.tiles[0]];
            const [, top, tall] = map.tiles[c.tiles.at(-1)];
            assert.ok(c.overview || c.bottom - foot * c.scale >= size.height - .001);
            assert.ok(c.bottom - (top + tall) * c.scale <= .001);
            assert.ok(c.x - c.jeep > 0 && c.x + c.jeep < size.width);
            assert.ok(c.y - c.jeep > 0 && c.y + c.jeep < size.height);
            assert.ok(Math.abs(c.jeep / (map.road * c.scale) - .62) < 1e-6);
        }
        // Check every possible integer sign position, even those not in today's ladders.
        for (const scale of [size.scale, raised.scale]) for (const index of [0, 1]) {
            const { up, side, edge } = roadside(size, mile, index, scale);
            const outer = size.center + (edge - map.width / 2) * scale + side * size.signWidth;
            assert.ok(outer >= size.width - size.span && outer <= size.width, `clipped at mile ${mile}`);
            for (const [x, y] of samples) {
                const dy = Math.max(0, Math.abs(y - up) - 51 / scale);
                if (dy > map.road / 2) continue;
                const dx = Math.max(0, (edge - x) * side);
                assert.ok(Math.hypot(dx, dy) > map.road / 2, `on the road at mile ${mile}`);
            }
        }
    }
});

test('the end names the next place, down to the last mile', () => {
    for (const [miles, words] of [[0, '140 more miles to the forest.'], [139, '1 more mile to the forest.'], [339, '81 more miles to the jungle.'], [420, '140 more miles to the middle of nowhere.'],
        [560, '140 more miles to the end of the road.'], [699, '1 more mile to the end of the road.'], [700, '']]) assert.equal(onward(miles), words);
});

test('the raised camera fits three better answers on a hairpin and on a short landscape screen', () => {
    for (const [width, height, miles, signs] of [[320, 516, 159, [177, 198, 224]], [844, 334, 10, [35, 67, 90]], [390, 792, 0, [58, 76, 81]], [390, 792, 31, [89, 106, 125]], [375, 615, 159, [177, 198, 224]]]) {
        const size = frame(width, height);
        const c = camera(size, miles, 'show', 1, signs.at(-1));
        const posts = lookout(size, miles, signs);
        assert.equal(posts.filter(Boolean).length, 3);
        const sameSide = new Map();
        for (const { up, side, edge } of posts) {
            const y = c.bottom - up * c.scale;
            const x = c.left + edge * c.scale + side * size.signWidth;
            assert.ok(x >= width - size.span && x <= width && y >= (size.heading ? 91 : 49) && y < height - 49);
            if (sameSide.has(side)) assert.ok(sameSide.get(side) - y >= 87);
            sameSide.set(side, y);
        }
    }
});

test('the overhead view separates consecutive timeouts and short hops on the same side', () => {
    for (const round of [[0, 0, 0, 0, 0, 0, 0], [100, 0, 0, 10, 10, 100, 10], [100, 100, 100, 100, 100, 100, 100], [29, 72, 96, 43, 63, 22, 95]]) {
        const { stops, tall, top } = itinerary(round.map((points) => points && { points }), 90, 220);
        assert.ok(Number.isFinite(tall) && Number.isFinite(top));
        assert.equal(stops.length, 7);
        stops.forEach(({ x, y, target }, i) => {
            assert.ok(y > 0 && y < 220);
            if (i) assert.ok(target <= stops[i - 1].target);
            if (i >= 2) assert.ok(stops[i - 2].y - y >= 45);
            // The first, third, fifth stand right of the road. Beside each other, neither may reach across it.
            if (i && stops[i - 1].y - y < 44) assert.ok(i % 2 ? x <= stops[i - 1].x : x >= stops[i - 1].x);
        });
    }
});

test('measure and visit tracking do nothing even on the production hostname without webdriver', () => {
    const sent = [];
    const record = (...args) => sent.push(args);
    const env = {
        document: { documentElement: { hasAttribute: (name) => name === 'data-preview' }, addEventListener() {}, visibilityState: 'visible' },
        window: { gtag: record, ABS_USER: {} }, navigator: { userAgent: 'Mozilla/5.0', sendBeacon: record },
        location: { hostname: 'animalbattlestats.com', pathname: '/rare-spawn/road', search: '' },
        URLSearchParams, localStorage: { getItem: () => null, setItem: record, removeItem() {} },
        sessionStorage: { setItem: record }, fetch: record, countedAs: record, quickStep: record
    };
    for (const [file, actions] of [['analytics', "measure('sign_up'); measure('rare_start'); measure('rare_finish'); measure('share'); visitStep('play');"], ['track', 'trackLogout();']]) {
        const source = fs.readFileSync(path.join(__dirname, '../astro/src/scripts', file + '.js'), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
        vm.runInNewContext(source + '\n' + actions, { ...env });
    }
    assert.deepEqual(sent, []);
});

const { NAME, OPEN } = require('../astro/src/lib/heard.mjs');
const dist = path.join(__dirname, '../dist');
test('only the preview opts in, with no tracking script, session, listing or early stylesheet', { skip: !fs.existsSync(path.join(dist, 'sitemap.xml')) }, () => {
    const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');
    const html = read('rare-spawn/road.html');
    assert.ok(html.includes('<title>' + NAME + '</title>'));
    assert.ok(require('node:zlib').gzipSync(html).length < 70 * 1024);
    assert.ok(fs.statSync(path.join(dist, 'data/rare/road-strip.webp')).size > 0);
    assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
    assert.match(html, /data-look="road"[^>]*data-endless/);
    assert.doesNotMatch(html, /data-player-chip|googletagmanager/);
    // (its styles name parts that only the public page has)
    assert.doesNotMatch(html.split('<main ')[1].split('</main>')[0].replace(/<style>[\s\S]*?<\/style>/g, ''), /data-pay-part|data-league|data-no-timer|data-limit-text/);
    for (const file of fs.readdirSync(dist, { recursive: true })) {
        const page = file.replaceAll('\\', '/');
        if (/^(?:[a-z]{2}\/)?rare-spawn(?:\/unlimited)?\.html$/.test(page)) {
            const enabled = OPEN && page.startsWith('rare-spawn');
            assert.equal(read(file).includes(NAME), enabled, page);
            if (/^(ja|ar)\//.test(page)) {
                assert.match(read(file), /data-look="road"[^>]*data-drive=/);
                assert.ok(read(file).includes(page.startsWith('ja/') ? '初耳アニマル' : 'أول مرة أسمع عنه'));
            } else if (enabled) assert.match(read(file), /data-look="road"/, page);
            else assert.doesNotMatch(read(file), /data-look="road"|data-preview|rare-road\.|rr-stage/, page);
        }
        if (/^(sitemap.*\.xml|llms.*\.txt|index\.html|games\.html)$/.test(page)) assert.ok(!read(file).includes('/rare-spawn/road'), file);
    }
});
