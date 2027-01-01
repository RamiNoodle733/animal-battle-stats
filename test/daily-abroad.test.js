'use strict';

// The daily game's own page in the other languages it speaks, and the post a result becomes on X in Japan.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'ja', 'extreme-diff.html'));
const json = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

test('words change, and the tags, classes and numbers around them stay', async () => {
    const { inTongue } = await import('../astro/src/lib/in-tongue.mjs');
    const lines = { 'Name one,<br>but only barely.': '答えよう。<br>ただし、ギリギリで。', 'Say you’re fighting a <b>gray wolf</b>': '相手は<b>オオカミ</b>', '{n} HP left': '残りHP{n}', 'New every day: {n} fights, {seconds} seconds each': '毎日：{seconds}秒で{n}回', 'it\'s "yours"': '君のもの', Play: 'プレイ' };
    const html = '<p class="a">Name one,<br />\n  but only barely.</p><span>Say you’re fighting a <b class="x">gray wolf</b></span><small>99 HP left</small><p data-day>New every day: 7 fights, 30 seconds each</p>'
        + '<i>it&#39;s &quot;yours&quot;</i><input placeholder="Play" /><b>Ibex</b><script>"<b>Play</b>"</script><p>Play on</p><details><b>Play</b></details>';
    assert.equal(inTongue(html, lines, { Ibex: 'アイベックス' }), '<p class="a">答えよう。<br />ただし、ギリギリで。</p><span>相手は<b class="x">オオカミ</b></span><small>残りHP99</small><p data-day>毎日：30秒で7回</p>'
        + '<i>君のもの</i><input placeholder="プレイ" /><b>アイベックス</b><script>"<b>Play</b>"</script><p>Play on</p><details><b>Play</b></details>');
});

test('the game has a page in every language it speaks', async () => {
    const { CODES } = await import('../astro/src/lib/daily-abroad.mjs');
    assert.deepEqual([...CODES].sort(), fs.readdirSync(path.join(root, 'data/tongues/daily')).map((file) => file.slice(0, 2)).sort());
});

test('a post on X fits, says the score, gives no answer away and leads to the Japanese game', async (t) => {
    const { speak } = await import('../astro/src/lib/tongue.mjs');
    // Its counter needs a page to stand in.
    Object.assign(globalThis, { location: new URL('http://127.0.0.1/ja/extreme-diff'), document: { addEventListener() {}, querySelector: () => null } });
    t.after(() => { delete globalThis.location; delete globalThis.document; });
    const { linkFor, postFor } = await import('../astro/src/scripts/post-on-x.js');
    speak('ja', { ...json('data/tongues/ja.json'), lines: { ...json('data/tongues/ja.json').lines, ...json('data/tongues/daily/ja.json').lines } });
    const results = Array.from({ length: 7 }, () => ({ grade: 'extreme', points: 100, score: 100 }));
    const text = postFor({ results, day: 1234, practice: false });
    // X counts a Japanese letter twice and a link as 23.
    const count = (words) => [...words].reduce((sum, letter) => sum + (letter.codePointAt(0) < 0x1100 ? 1 : 2), 0);
    const game = 'animalbattlestats.com/ja/extreme-diff', film = 'https://x.com/somebody/status/2139000000000000000';
    for (const post of ['', film]) {
        const link = new URL(linkFor(text, post)).searchParams;
        assert.equal(link.get('url'), post || 'https://' + game);
        // X counts a Japanese letter twice and any link as 23. With the film it is the last link, so X shows it as a quote.
        assert.equal(link.get('text'), text + (post && '\n' + game) + '\n');
        const long = count(text) + 2 + 23 * (post ? 2 : 1);
        assert.ok(long <= 280, `${long} of 280`);
    }
    assert.match(text, /1235日目/);
});

test('the page is the game itself, in that language before any script runs', { skip: !built && 'dist/ not built' }, async () => {
    const { CODES, pathIn } = await import('../astro/src/lib/daily-abroad.mjs');
    for (const code of CODES) {
        const html = fs.readFileSync(path.join(dist, code, 'extreme-diff.html'), 'utf8');
        const lines = json(`data/tongues/daily/${code}.json`).lines;
        const one = (pattern) => html.match(pattern)?.[1];
        assert.equal(one(/<html lang="(\w+)"/), code);
        assert.equal(one(/<link rel="canonical" href="([^"]+)"/), 'https://animalbattlestats.com' + pathIn(code));
        assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
        const [title, description] = [one(/<title>([^<]+)</), one(/<meta name="description" content="([^"]+)"/)];
        assert.ok(title.length <= 90 && description.length > 50 && description.length <= 260, `${code}: ${title.length}, ${description.length}`);
        const intro = html.slice(html.indexOf('data-screen="intro"'), html.indexOf('<noscript>', html.indexOf('data-screen="intro"')));
        const tag = intro.match(/<p class="xd-tag">(.*?)<\/p>/s)[1].replace(/<br[^>]*>/, '<br>');
        assert.equal(tag, lines['Name an animal that wins the fight,<br>but only barely.'], code);
        const seen = intro.replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, ' ');
        assert.doesNotMatch(seen, /HP left|Loading|Say you|Win with|New every day|gray wolf|Polar Bear/, code);
        assert.match(html, /data-extreme/);
        const picture = new URL(one(/<meta property="og:image" content="([^"]+)"/)).pathname;
        assert.ok(fs.existsSync(path.join(dist, picture)), `${code}: ${picture}`);
        assert.equal(/-ja\./.test(picture), code === 'ja');
        assert.match(fs.readFileSync(path.join(dist, `${code}.html`), 'utf8'), new RegExp(`class="fq-door[^"]*"[^>]*href="${pathIn(code)}"`), `${code}: the door on its list`);
    }
});
