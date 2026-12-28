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
    for (const page of ['terms', 'privacy', 'profile', 'rewards']) assert.equal(trace.test(read(page + '.html')), enabled, page);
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
        assert.match(html, /data-limit-login/);
        assert.doesNotMatch(html, /rel="modulepreload"[^>]*(?:join-form|trial-end)/);
        assert.doesNotMatch(html, /trial_seen|trial_tap|No limit forever|Last day without a limit/);
    }
    const first = game.split('data-screen="intro"')[1].split('data-screen="guess"')[0];
    assert.equal(trace.test(first), false);
    if (enabled) {
        const html = read('vip.html');
        assert.match(html, /noindex/);
        assert.equal((html.match(/<main\b/g) || []).length, 1);
        assert.ok(game.indexOf('data-calendar') > game.indexOf('data-rivals'), 'calendar is outside the result controls');
        assert.match(html, /Money back within 14 days/);
        assert.doesNotMatch(html, /buy\.stripe\.com|ABS_VIP_OFFERS/);
        const scripts = fs.readdirSync(path.join(root, '_astro')).filter(f => f.endsWith('.js')).map(f => read('_astro/' + f));
        assert.ok(scripts.some(asset => asset.includes('Keep going with VIP')));
        assert.ok(scripts.some(asset => asset.includes('Mit VIP weiterspielen')));
        assert.ok(scripts.some(asset => asset.includes('vip_tap_')));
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
    for (const filename of ['sitemap.xml', 'llms.txt', 'index.html', 'vs-chat.html', 'join.html']) {
        if (fs.existsSync(path.join(root, filename))) assert.equal(trace.test(read(filename)), false, filename);
    }
    for (const page of ['rare-spawn', 'rare-spawn/unlimited', 'mystery-fighter', 'mystery-fighter/unlimited', 'common-spawn', 'guess-the-animal', 'wrong-size', 'vs-chat', 'join']) {
        const html = read(page + '.html');
        assert.equal(/data-limit-text|data-calendar|Keep going with VIP/.test(html), false, page);
    }
    const unlimited = read('games-like-krillion/unlimited.html');
    assert.doesNotMatch(unlimited, /Extreme Diff, where they fight|"name":"Extreme Diff","url":/);
    assert.match(unlimited, /Rare Spawn Unlimited/);
});

test('only the website has membership code', () => {
    const editions = fs.readdirSync('.', { withFileTypes: true }).filter((dir) => dir.isDirectory() && /^(youtube|reddit|discord)/i.test(dir.name));
    for (const dir of editions) {
        for (const file of fs.readdirSync(dir.name, { recursive: true })) {
            if (!/\.[cm]?[jt]sx?$/.test(file) || /node_modules|dist|\.cache/.test(file)) continue;
            const source = fs.readFileSync(path.join(dir.name, file), 'utf8');
            assert.equal(trace.test(source) || /extra-rounds\.js|guest_limit|data-limit-text|action=allowance/.test(source), false, file);
        }
    }
});
