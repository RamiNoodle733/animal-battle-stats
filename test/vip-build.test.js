'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.env.ABS_TEST_BUILD || 'dist');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const enabled = process.env.PUBLIC_ABS_VIP === 'on';
const built = fs.existsSync(path.join(root, 'extreme-diff.html'));
const trace = /\bVIP\b|vipNumber|\bvip_(?:open|gift|tap|paid)|\/vip\b|PUBLIC_ABS_VIP|ABS_VIP_OFFERS|buy\.stripe\.com/;

test('only an enabled build has the page, offers, calendar, gifts and payment terms', { skip: !built }, () => {
    assert.equal(fs.existsSync(path.join(root, 'vip.html')), enabled);
    assert.equal(fs.existsSync(path.join(root, 'ja/vip.html')), enabled);
    for (const path of ['ja/rare-spawn.html', 'ja/rare-spawn/unlimited.html']) {
        assert.equal(/<button [^>]*\bdata-answers\b/.test(read(path)), enabled);
    }
    if (enabled) {
        const localized = read('ja/vip.html');
        assert.match(localized, /<html lang="ja"/);
        assert.match(localized, /name="robots" content="noindex/);
        assert.match(localized, /data-join-here/);
        assert.doesNotMatch(localized, /data-review-example|data-share-tools|buy\.stripe\.com/);
    }
    for (const page of ['terms', 'privacy', 'profile', 'rewards']) assert.equal(trace.test(read(page + '.html')), enabled, page);
    const profile = read('profile.html');
    assert.match(profile, /href="\/profile#settings" data-p-settings/);
    assert.doesNotMatch(profile, /data-p-tab=|data-p-pane=/);
    assert.match(profile, /data-switches hidden/);
    for (const [file, count] of [['profile.html', 3], ['rewards.html', 2]]) {
        assert.equal((read(file).match(/class="vp-card"/g) || []).length, enabled ? count : 0, file);
    }
    for (const file of ['clip-quiz.html', 'six-orcas.html', 'pass-the-phone.html', 'nine-wolves.html', ...fs.readdirSync(path.join(root, 'zoo')).map(name => 'zoo/' + name)]) {
        const html = read(file);
        assert.equal(html.includes('href="/vip"'), enabled, file);
        if (!enabled) assert.equal(trace.test(html), false, file);
    }
    const ton = read('one-ton.html');
    assert.match(ton, /data-again/);
    assert.match(ton, /data-limit-text/);
    assert.match(ton, /Each one costs what it weighs and works only once/);
    if (!enabled) assert.equal(trace.test(ton), false);
    const game = read('extreme-diff.html');
    assert.equal(game.includes('data-calendar'), enabled);
    assert.equal(game.includes('data-limit-text'), true);
    for (const html of [game, ton]) {
        assert.match(html, /data-limit-template/);
        assert.equal(html.includes('data-doors'), enabled);
        assert.equal(html.includes('data-free-round'), enabled);
        assert.doesNotMatch(html, /data-trial(?: |>)|No password needed\./);
        if (enabled) assert.match(html, /<button [^>]*data-free-round[^>]*>[\s\S]*?door-level[\s\S]*?door-account[\s\S]*?<\/button>/);
        assert.doesNotMatch(html, /\.wall \.door/);
        assert.match(html, /data-limit-login/);
        assert.doesNotMatch(html, /rel="modulepreload"[^>]*(?:join-form|trial-end|round-wall)/);
        assert.doesNotMatch(html, /trial_seen|trial_tap|No limit forever|Last day without a limit/);
    }
    const first = game.split('data-screen="intro"')[1].split('data-screen="guess"')[0];
    assert.equal(trace.test(first), false);
    if (enabled) {
        const html = read('vip.html');
        assert.match(html, /past days, unlimited custom rounds/);
        assert.match(html, /VIP adds no points or prizes/);
        assert.match(html, /data-review-example/);
        assert.equal((game.match(/data-round-review hidden/g) || []).length, 1);
        assert.match(html, /noindex/);
        assert.equal((html.match(/<main\b/g) || []).length, 1);
        assert.ok(game.indexOf('data-calendar') > game.indexOf('data-rivals'), 'calendar is outside the result controls');
        assert.match(html, /Money back within 14 days/);
        assert.doesNotMatch(html, /buy\.stripe\.com|ABS_VIP_OFFERS/);
        const scripts = fs.readdirSync(path.join(root, '_astro')).filter(f => f.endsWith('.js')).map(f => read('_astro/' + f));
        assert.ok(scripts.some(asset => asset.includes('Your new round is here.') && asset.includes('No password needed.')));
        assert.ok(scripts.some(asset => asset.includes('Kostenloses') && asset.includes('Kein Passwort nötig.')));
        assert.ok(scripts.some(asset => asset.includes('Deine neue Runde ist da.')));
        assert.ok(scripts.some(asset => asset.includes('vip_tap_') && asset.includes('Get it for ')));
        assert.doesNotMatch(html, /data-doors/);
        assert.ok(scripts.some(asset => asset.includes('No limit forever for {price}') && asset.includes('trial_tap')));
        assert.ok(scripts.every(asset => !asset.includes('buy.stripe.com') && !asset.includes('ABS_VIP_OFFERS')));
    } else {
        for (const filename of fs.readdirSync(path.join(root, '_astro'))) {
            if (/\.(js|css)$/.test(filename)) {
                const asset = read('_astro/' + filename);
                assert.equal(trace.test(asset) || /account_limit|data-calendar|Play a past day|vip_parent|trial_seen|trial_tap|trial-end|No limit forever|Last day without a limit|Deine \{days\} Tage sind vorbei/.test(asset), false, filename);
            }
        }
    }
    for (const filename of ['sitemap.xml', 'llms.txt']) {
        if (fs.existsSync(path.join(root, filename))) assert.equal(trace.test(read(filename)), false, filename);
    }
    // The shared header and menu are the only membership links on these pages.
    for (const filename of ['index.html', 'vs-chat.html', 'join.html', 'stats.html', 'about.html']) {
        const html = read(filename);
        if (!enabled) assert.equal(trace.test(html), false, filename);
        const header = html.match(/<header class="hud"[^>]*>[\s\S]*?<\/header>/)[0];
        const menu = html.match(/<aside class="sheet"[^>]*>[\s\S]*?<\/aside>/)[0];
        assert.equal(header.includes('href="/vip"'), enabled);
        assert.equal(header.includes('vip-sign-small.webp'), enabled);
        assert.equal(menu.includes('class="vp-card"'), enabled);
        assert.match(menu, /href="\/profile#settings"/);
        assert.match(menu, /<details>\s*<summary>More pages<\/summary>/);
        assert.doesNotMatch(menu, /data-src=|<img /);
        assert.doesNotMatch(menu.slice(menu.indexOf('<h3>'), menu.indexOf('<details>')), /<svg /);
        assert.equal(trace.test(html.replace(header, '').replace(menu, '')), false, filename);
    }
    for (const page of ['rare-spawn', 'rare-spawn/unlimited', 'mystery-fighter', 'mystery-fighter/unlimited', 'common-spawn', 'guess-the-animal', 'wrong-size', 'vs-chat', 'join']) {
        const html = read(page + '.html');
        assert.equal(/data-limit-text|data-calendar|data-doors|\.wall \.door/.test(html), false, page);
    }
    const unlimited = read('games-like-krillion/unlimited.html');
    assert.doesNotMatch(unlimited, /Extreme Diff, where they fight|"name":"Extreme Diff","url":/);
    assert.ok(unlimited.includes(require('../astro/src/lib/heard.mjs').TITLE + ' Unlimited'));
});

test('only the website has membership code', () => {
    const editions = fs.readdirSync('.', { withFileTypes: true }).filter((dir) => dir.isDirectory() && /^(youtube|reddit|discord)/i.test(dir.name));
    for (const dir of editions) {
        for (const file of fs.readdirSync(dir.name, { recursive: true })) {
            if (!/\.[cm]?[jt]sx?$/.test(file) || /node_modules|dist|\.cache/.test(file)) continue;
            // Local Wrangler previews include bundled site dependencies. Only check the edition's source.
            if (file.startsWith('.wrangler' + path.sep + 'tmp' + path.sep)) continue;
            const source = fs.readFileSync(path.join(dir.name, file), 'utf8');
            assert.equal(trace.test(source) || /extra-rounds\.js|guest_limit|data-limit-text|action=allowance/.test(source), false, file);
        }
    }
});
