'use strict';

// Matchup pages need text and links that are displayed without a tap (indexing audit,
// 2026-12-10). How each animal fights and the links to its other matchups sit under the
// fight screen, not inside the Verdict tab (hidden until opened), and /compare/all lists
// every matchup page. Run `npm run build` first; the built-page tests skip without dist/.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'compare.html')) && fs.existsSync(path.join(dist, 'compare'));
const skip = !built && 'dist/ not built';
const pages = built
    ? fs.readdirSync(path.join(dist, 'compare')).filter((file) => file.endsWith('.html') && file !== 'all.html').map((file) => file.slice(0, -5)).sort()
    : [];
const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');

// The first <section> whose opening tag matches: { tag, body, at }.
function section(html, pattern) {
    const match = html.match(new RegExp(`<section\\b[^>]*${pattern}[^>]*>`));
    if (!match) return null;
    const end = html.indexOf('</section>', match.index);
    return { tag: match[0], body: html.slice(match.index, end), at: match.index };
}
const isHidden = (tag) => /\shidden(?=[\s>=])/.test(tag);
// The opening tag of the fight screen's own element.
const fightScreen = (html) => (html.match(/<div\b[^>]*\bdata-vs\b[^>]*>/) || [''])[0];

test('a matchup page shows how each animal fights and its other matchups under the fight screen', { skip }, () => {
    // a spread of pages: the first, the last, one in the middle, a classic and one with the Human
    const sample = [...new Set([pages[0], pages[Math.floor(pages.length / 2)], pages.at(-1), 'gorilla-vs-african-lion', pages.find((slug) => slug.startsWith('human-vs-'))].filter((slug) => pages.includes(slug)))];
    assert.ok(sample.length >= 4, `sampled ${sample.length} pages`);
    for (const slug of sample) {
        const html = read(`compare/${slug}.html`);
        const more = section(html, 'class="vs-more');
        assert.ok(more, `${slug}: no section under the fight screen`);
        assert.equal(isHidden(more.tag), false, `${slug}: the section is displayed on load`);
        assert.ok(more.at > html.indexOf('data-cpane="talk"'), `${slug}: the section sits after the console, outside its tabs`);
        assert.match(fightScreen(html), /\bhas-more\b/, `${slug}: the fight screen knows a section follows it`);
        assert.match(more.body, /<h2[^>]*>How the [^<]+ fights<\/h2>/, `${slug}: how each animal fights`);
        assert.match(more.body, /<h2[^>]*>More [^<]+ matchups<\/h2>/, `${slug}: links to other matchups`);
        const links = [...more.body.matchAll(/href="\/compare\/([a-z0-9-]+)"/g)].map((match) => match[1]);
        assert.ok(links.length >= 3, `${slug}: ${links.length} matchup links`);
        for (const link of links) assert.ok(pages.includes(link), `${slug}: links to /compare/${link}, which has no page`);
        assert.equal(links.includes(slug), false, `${slug}: does not link to itself`);

        // Nothing of it is left inside the Verdict tab, which is hidden until opened.
        const pane = html.slice(html.indexOf('data-cpane="verdict"'), html.indexOf('data-cpane="talk"'));
        assert.ok(pane.length > 200, `${slug}: found the Verdict tab`);
        assert.doesNotMatch(pane, /How the [^<]+ fights/, `${slug}: the Verdict tab no longer holds the breakdown`);
        assert.doesNotMatch(pane, /more-fights/, `${slug}: the Verdict tab no longer holds the matchup links`);
    }
});

test('the Versus directory lists every matchup page once, with plain links', { skip }, () => {
    const html = read('compare.html');
    const index = section(read('compare/all.html'), 'data-matchup-index');
    assert.ok(index, 'no matchup list on /compare/all');
    assert.equal(isHidden(index.tag), false, 'the list is displayed on load');
    assert.doesNotMatch(index.body, /<details/, 'the list is not folded away');
    const links = [...index.body.matchAll(/href="\/compare\/([a-z0-9-]+)"/g)].map((match) => match[1]);
    const counts = new Map();
    for (const link of links) counts.set(link, (counts.get(link) || 0) + 1);
    assert.deepEqual([...counts.keys()].sort(), pages, 'the list holds every built matchup page and no other address');
    for (const [slug, count] of counts) assert.equal(count, 1, slug);
    assert.match(index.body, new RegExp(`All ${pages.length.toLocaleString('en-US')} Animal Matchups, A to Z`), 'the heading counts the pages');
    // Outside the simulator: it scrolls under the fight, it is not one of its tabs.
    const after = html.includes('data-matchup-index') ? 'data-matchup-index' : 'href="/compare/all"';
    assert.ok(html.indexOf(after) > html.indexOf('data-cpane="talk"'));
    assert.match(fightScreen(html), /\bhas-more\b/, 'the fight screen knows the list follows it');
});

test('the fight screen keeps one screen of height where the page itself scrolls', () => {
    // On phones the frame around the fight screen is as tall as everything in it. A fight screen sized as
    // 100% of that frame grew by the height of the section under it (a blank stretch 14,000 px tall on
    // /compare). With a section under it, it takes the height of one screen instead.
    const component = fs.readFileSync(path.join(root, 'astro', 'src', 'components', 'VsScreen.astro'), 'utf8');
    const rule = component.match(/@media \(max-width: 760px\), \(max-height: 540px\) \{\s*\.vs\.has-more \{([^}]+)\}/);
    assert.ok(rule, 'no rule for a fight screen with a section under it');
    assert.match(rule[1], /height: auto;/);
    assert.match(rule[1], /min-height: calc\(100dvh - var\(--hud-h\) - var\(--dock-h\)/);
    assert.doesNotMatch(rule[1], /min-height: 100%/);
    assert.match(component, /'has-more': hasMore/);
    const page = fs.readFileSync(path.join(root, 'astro', 'src', 'pages', 'compare.astro'), 'utf8');
    assert.match(page, /<VsScreen [^>]*\bfollowed\b[^>]*\/>\s*(\{\/\*[^*]*\*\/\}\s*)?<MatchupIndex \/>/, 'the page tells the fight screen that the list follows it');
});

test('the page script hides the section when the screen shows another fight', () => {
    const script = fs.readFileSync(path.join(root, 'astro', 'src', 'scripts', 'versus.js'), 'utf8');
    // The section is outside the fight screen's own element, so the script must look in the whole page.
    assert.equal((script.match(/document\.querySelectorAll\('\[data-pair-extra\]'\)/g) || []).length, 2);
    assert.doesNotMatch(script, /root\.querySelectorAll\('\[data-pair-extra\]'\)/);
});
