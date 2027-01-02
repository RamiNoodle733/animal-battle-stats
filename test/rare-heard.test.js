'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DRIVE, FROM, OPEN, NAME, ALT, chatOpen } = require('../astro/src/lib/heard.mjs');
const { newRules, milesOf, stepOf } = require('../astro/src/lib/rare-scale.mjs');
const { questionsOn, roundOf, newRound, payFor, FINISH, keepGame, finishedOn, playIn } = require('../astro/src/lib/rare-day.mjs');
const { pointsOf, kindOf } = require('../astro/src/lib/rare.mjs');
const { ABROAD } = require('../astro/src/lib/rare-abroad.mjs');
const { smallRoad } = require('../astro/src/lib/rare-editions.mjs');
const { replay, checkRares } = require('../lib/rare');
const { addGames } = require('../lib/game-record.mjs');
const { verify } = require('../lib/game-rounds');
const { startAt } = require('../lib/game-day.mjs');
const plan = require('../data/rare-days.json');
const ladders = require('../data/rare/ladders.json');
const { createRouter } = require('../server/routes');
const { moveFrom } = require('../scripts/rare-from.mjs');

function answers(ids) {
    const used = new Set();
    return ids.map(id => {
        const row = ladders[id].find(([name]) => !used.has(name));
        used.add(row[0]);
        return row;
    });
}

test('daily saves, league replay and profile replay agree on each side of the switch', async () => {
    playIn('en');
    for (const day of [plan.first, DRIVE - 1, DRIVE, FROM - 1, FROM]) {
        const drive = OPEN && day >= DRIVE;
        assert.equal(newRules(day), drive);
        assert.equal(newRules(day, null, 'de'), false);
        const rows = answers(questionsOn(day, plan));
        const typed = rows.map(row => row[0]);
        const picks = rows.map(([name, looks, photo]) => ({ name, looks, photo, points: (drive ? milesOf : pointsOf)(looks) }));
        keepGame(day, { typed, picks });
        const saved = finishedOn(day);
        const game = replay({ day, typed });
        const [league] = checkRares([{ day, typed }], startAt(day, 0));
        const [profile] = await verify([{ game: 'rare', d: day, typed }], day);
        assert.deepEqual(profile.v.picks, game.picks);
        if (OPEN) {
            const visible = addGames([profile], { publicDay: day }).rare;
            assert.equal(visible.rarest, undefined);
            assert.equal(visible.favorite, undefined);
            assert.equal(visible.best, game.points);
        }
        assert.equal(saved.points, game.points);
        assert.equal(league.points, saved.points);
        assert.equal(league.kinds, saved.kinds);
        assert.equal(game.kinds, picks.map(pick => (drive ? stepOf : kindOf)(pick.points).id[0]).join(''));
    }
    assert.equal(payFor(700, 1).coins, FINISH.coins + 700);
    assert.deepEqual(payFor(900, 1), payFor(700, 1));
    assert.equal(payFor(700, 1).xp, FINISH.xp + 70);
    assert.equal(payFor(700, 500).coins, payFor(700, 11).coins);
});

test('old and new challenge codes choose their own deck, score and rules even on later dates', async () => {
    assert.deepEqual(roundOf('k7m2x', plan), ['bear', 'place', 'turtle', 'fish', 'body', 'reptile', 'r']);
    for (const code of ['k7m2x', 'mk7m2x']) {
        const drive = code.length === 6;
        assert.equal(newRules(FROM + 77, code), drive);
        const rows = answers(roundOf(code, plan));
        const typed = rows.map(row => row[0]);
        const game = replay({ day: FROM, typed }, code, true);
        assert.deepEqual(game.picks.map(p => p[1]), rows.map(([, looks]) => (drive ? milesOf : pointsOf)(looks)));
        const input = { game: 'rare', d: FROM + 7, typed, code };
        const [timed, untimed, bad] = await verify([input, { ...input, untimed: true }, { ...input, code: 'z' + code }], input.d);
        assert.equal(bad, null);
        assert.deepEqual(timed.v.picks, game.picks);
        assert.equal(addGames([timed]).rare.best, game.points);
        assert.equal(addGames([untimed]).rare.best, undefined);
    }
    // Both deals have a crab question. The old one still accepts "horse" as a horse crab.
    for (const code of ['42222', 'mb2222']) {
        const ids = roundOf(code, plan);
        const typed = answers(ids).map(row => row[0]);
        const at = ids.indexOf('crab');
        assert.ok(at >= 0);
        typed[at] = 'horse';
        const played = replay({ day: FROM, typed }, code);
        assert.equal(played.picks[at]?.[0] ?? null, code === '42222' ? 'Horse crab' : null);
    }
    for (let i = 0; i < 50; i++) {
        const day = FROM + i;
        const code = newRound(day, plan, true);
        assert.match(code, /^m.{5}$/);
        assert.ok(!roundOf(code, plan).some(id => questionsOn(day, plan).includes(id)));
    }
});

test('only the English boundary moves, with no retroactive changes even in UTC+14', t => {
    if (FROM <= 11) return t.skip('the calendar has already moved');
    const root = fs.mkdtempSync(path.resolve('.rare-move-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    for (const name of ['data/rare-days.json', 'astro/src/lib/heard.mjs', 'test/rare-easier.test.js', ...ABROAD.map(code => 'data/rare/abroad/' + code + '/game.json')]) {
        fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
        fs.copyFileSync(name, path.join(root, name));
    }
    const first = startAt(11, -840);
    assert.throws(() => moveFrom(11, root, first), /not begun/);
    moveFrom(11, root, first - 1);
    const updated = require(path.join(root, 'data/rare-days.json'));
    assert.equal(updated.repeatFrom, 11);
    assert.deepEqual(updated.days.slice(0, 11 - plan.first), plan.days.slice(0, 11 - plan.first));
    assert.deepEqual(roundOf('mk7m2x', updated), roundOf('mk7m2x', plan));
    assert.deepEqual(updated.dealt, plan.dealt);
    assert.match(fs.readFileSync(path.join(root, 'astro/src/lib/heard.mjs'), 'utf8'), /FROM = 11;/);
    const rows = [['en', updated], ...ABROAD.filter(code => !smallRoad(code)).map(code => [code, require(path.join(root, 'data/rare/abroad', code, 'game.json')).plan])];
    for (const [, p] of rows.slice(1)) assert.equal(p.repeatFrom, 15);
    const prefix = rows.map(([code, p]) => [code, p.first, p.days.slice(0, p.repeatFrom - p.first)]);
    const pin = require('node:crypto').createHash('sha256').update(JSON.stringify(prefix)).digest('hex');
    assert.ok(fs.readFileSync(path.join(root, 'test/rare-easier.test.js'), 'utf8').includes(pin));
});

test('temporary redirects, chat transition and news are gated', () => {
    const router = createRouter(require('../vercel.json'));
    for (const [from, destination] of [['/never-heard-of-it', '/rare-spawn'], ['/rare-spawn/road', '/rare-spawn/unlimited']])
        assert.deepEqual(router.redirectFor(from), OPEN ? { destination, status: 307 } : null);
    assert.equal(chatOpen(14), false);
    assert.equal(chatOpen(15), OPEN);
    assert.equal(require('../lib/news').LINES.filter(l => l.words.startsWith('Rare Spawn is now ' + NAME)).length, Number(OPEN));
});

test('all daily and unlimited pages use the correct name, units, links and metadata', { skip: !fs.existsSync('dist/rare-spawn.html') }, () => {
    const starts = [];
    for (const code of ['en', ...ABROAD]) for (const more of [false, true]) {
        const drive = OPEN && code === 'en';
        const html = fs.readFileSync('dist/' + (code === 'en' ? '' : code + '/') + 'rare-spawn' + (more ? '/unlimited' : '') + '.html', 'utf8');
        if (smallRoad(code)) {
            assert.match(html, /data-look="road"[^>]*data-drive=/);
            assert.match(html, code === 'ja' ? /初耳アニマル/ : /أول مرة أسمع عنه/);
            assert.doesNotMatch(html, /Rare Spawn|Never Heard Of It/);
            continue;
        }
        assert.equal(html.includes('data-look="road"'), drive, code);
        assert.equal(html.includes(NAME), drive, code);
        if (!drive) {
            assert.ok(html.includes('Rare Spawn'));
            starts.push(html.match(/<section class="rs" data-rare[\s\S]*?<\/form>/)[0]);
            continue;
        }
        const title = NAME + (more ? ' Unlimited (Rare Spawn): No Daily Limit' : ' (Rare Spawn): a Daily Animal Trivia Game');
        const description = 'Name an animal. The fewer people know it, the farther you drive' + (more ? ', as many rounds as you like. Free, no sign-up, no daily limit, and you can switch the timer off.' : '. 7 questions a day, 25 seconds each. Free, no sign-up.');
        for (const line of ['<title>' + title + '</title>', description, ALT, '/images/road/preview.jpg', '250,000 look-ups', '700 miles', 'A cat, wild or tame', 'data-league-sheet', 'data-pay-coins', 'data-until', 'data-live', 'href="#languages"', 'data-drive=', more ? 'data-no-timer' : 'data-day-run']) assert.ok(html.includes(line), line);
        assert.ok(!html.includes('/never-heard-of-it'));
    }
    // Original 24 starts and question forms at f1e3bd96db. Exclude volatile headers, scripts and release numbers.
    if (!OPEN) assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(starts)).digest('hex'),
        '885b3682aff4de61691cf7faebbf52eee0f8f48219b6bd87fb93f06f0051ae68');
    for (const file of ['index', 'games']) {
        const html = fs.readFileSync('dist/' + file + '.html', 'utf8');
        assert.equal(html.includes('href="/rare-spawn">' + NAME + '</a>'), OPEN, file);
        assert.equal(html.includes('/images/road/'), OPEN, file);
        assert.ok(!html.includes('/never-heard-of-it'));
    }
    assert.ok(!fs.readFileSync('dist/sitemap.xml', 'utf8').includes('/never-heard-of-it'));
});
