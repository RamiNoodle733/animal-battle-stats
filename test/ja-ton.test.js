'use strict';

const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { registerHooks } = require('node:module');
const { land } = require('../scripts/build-one-ton.mjs');
const { TON, tonFor, challenge, cost, deal, pounds, rules } = require('../astro/src/lib/one-ton.mjs');
const { canFight, NEVER_OURS } = require('../astro/src/lib/extreme-diff.mjs');
const { makeTongue } = require('../astro/src/lib/tongue-finder.mjs');
const { tonGame, remark, say } = require('../astro/src/lib/ja-ton.mjs');
const { dealer, newCode } = require('../astro/src/lib/again.mjs');
const book = require('../data/tongues/ja.json');
const read = file => fs.readFileSync(file, 'utf8');
const path = '/ja/one-ton';
const out = process.env.JA_TON_DIST || 'dist';
let game, light, base, more;

before(async () => {
    const hooks = registerHooks({
        resolve(name, context, next) {
            // As in ja-beat, allow a clean checkout before the image variants have been generated.
            if (name.endsWith('.cache/image-variants/manifest.json') && !fs.existsSync('.cache/image-variants/manifest.json')) {
                const source = 'export default new Proxy({}, { get: (_, s) => ({ width: 512, height: 512, variants: [{ src: "/images/animals/v/" + s + "-0123456789-512.webp", width: 512 }] }) })';
                return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
            }
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        base = await require('../astro/src/pages/data/animals-lite.json.js').GET().json();
        more = await require('../astro/src/pages/data/animals-more-[code].json.js').GET({ params: { code: 'ja' } }).json();
    } finally { hooks.deregister(); }
    game = tonGame(base, more.map(a => ({ ...a, r: 1000 })), book);
    light = game.roster.filter(a => canFight(a, 'land')).map(a => a.s).sort((a, b) => game.weight(a) - game.weight(b));
});

test('ten English deals, costs and outcomes over the entire land roster and their full replays match the pre-change bytes', () => {
    assert.equal(TON, 2000);
    const original = rules(land);
    const sorted = [...land.keys()].sort((a, b) => original.weight(a) - original.weight(b));
    const snapshots = Array.from({ length: 10 }, (_, i) => {
        let run = original.start(i + 12);
        const foe = run.foe;
        while (!run.over) run = original.send(run, sorted.find(s => !original.blocked(run, s) && original.outcome(s, run.foe) === 'win'));
        return [deal(i + 12), sorted.map(s => [s, cost(land.get(s).weight_kg), original.outcome(s, foe)]), original.replay(i + 12, run.picks)];
    });
    assert.equal(createHash('sha256').update(JSON.stringify(snapshots)).digest('hex'), 'aea58d1da702f8dd4fc20e36ab73ed024a619cdddfe54ed69785a76dafe7d3a6');
});

test('both real books have names, photos and prices, including all photographed additions and no forbidden picks', () => {
    assert.equal(more.length, require('../data/more-animals.json').length);
    assert.equal(game.animals.size, base.length + more.length - NEVER_OURS.length);
    const { lookUp } = makeTongue(game.roster, book, 'ja');
    for (const a of game.roster) {
        assert.ok(!NEVER_OURS.includes(a.s));
        assert.match(a.n, /[ぁ-龯]/);
        assert.doesNotMatch(a.n, /[a-z]/i);
        assert.ok(a.m && a.i && a.w > 0, a.s);
        assert.equal(lookUp(a.n).found[0].s, a.s);
        assert.equal(game.price(a.s), Math.max(1, Math.round(a.w)).toLocaleString('ja-JP') + ' kg');
        if (!a.f) assert.ok(fs.existsSync('images/animals/' + a.s + '.png'), a.s);
        if (a.f || fs.existsSync('dist/sitemap.xml')) for (const url of [a.i, a.m]) assert.ok(fs.existsSync((a.f ? '.' : 'dist') + url), url);
    }
    for (const word of ['うしがえる', '牛蛙', '食用ガエル']) assert.equal(lookUp(word).found[0].s, 'bullfrog');
    for (const s of NEVER_OURS) assert.throws(() => game.send(game.start(12), s));
});

test('kg rounds charge even a loss, refuse repeated, standing, aquatic or overweight picks and stop exactly when no affordable win remains', () => {
    assert.equal(tonFor('kg'), 1000);
    assert.equal(pounds(1000, 'kg'), '1,000 kg');
    assert.equal(cost(.0001, 'kg'), 1);
    assert.equal(cost(42.5, 'kg'), 43);
    let run = game.start(12);
    for (const s of [run.foe, 'orca', 'african-elephant']) {
        assert.ok(game.reason(run, s));
        assert.throws(() => game.send(run, s));
    }
    for (const s of ['dobermann', 'house-cat', 'red-fox', 'gray-wolf', 'cheetah', 'leopard', 'mosquito', 'ladybug', 'syrian-hamster']) {
        run = game.send(run, s);
        assert.ok(game.reason(run, s));
        assert.throws(() => game.send(run, s));
    }
    assert.deepEqual([run.over, run.n, run.lives, run.left], ['lives', 6, 0, 786]);
    assert.equal(game.insight(run).kind, 'open');
    const next = dealer('ja-ton-test');
    const winner = (s, r) => s !== r.foe && !r.picks.includes(s) && game.weight(s) <= r.left && game.outcome(s, r.foe) === 'win';
    for (const key of [0, 12, 31, ...Array.from({ length: 10 }, () => newCode(next))]) {
        run = game.start(key);
        while (!run.over) {
            const s = light.find(x => winner(x, run));
            assert.ok(s);
            const left = run.left;
            run = game.send(run, s);
            assert.equal(run.left, left - game.weight(s));
            assert.ok(run.left >= 0 && run.n <= 30);
            assert.equal(new Set(run.picks).size, run.picks.length);
        }
        assert.equal(run.over, 'weight');
        assert.ok(!light.some(s => winner(s, run)));
        assert.deepEqual(game.replay(key, run.picks), run);
        const friend = challenge('#beat-' + run.n + '-' + key, 31);
        assert.equal(friend.goal, run.n);
        assert.deepEqual(game.start(friend.key).line, run.line);
        assert.ok(run.line.every(s => !NEVER_OURS.includes(s)));
        const tip = game.insight(run);
        if (tip.slug) {
            assert.equal(game.outcome(tip.slug, run.foe), 'win');
            assert.ok(game.result(run).tip.includes(game.price(tip.slug)));
        }
    }
});

// Jan 3 to Jan 22 locally, ten runs per day. Everyday players know a fixed set of 60.
// Round the desired extra third between adjacent available winners, capped at the heaviest.
test('200 runs each with all winners known and with 60 everyday animals', t => {
    const familiar = 'polar-bear saltwater-crocodile bengal-tiger african-lion grizzly-bear alligator jaguar camel snow-leopard gorilla cougar leopard hyena orangutan black-bear reindeer zebra ostrich gray-wolf wild-horse red-deer python giant-panda chimpanzee kangaroo king-cobra rottweiler donkey german-shepherd cheetah otter llama beaver golden-eagle coyote snowy-owl wombat japanese-macaque emperor-penguin raccoon red-fox capybara house-cat iguana swan goose red-panda koala hedgehog flamingo crow rabbit praying-mantis chameleon hornet syrian-hamster ladybug mosquito elephant-seal giraffe'.split(' ');
    const w = game.weight, random = dealer('ja-ton-balance');
    assert.equal(new Set(familiar).size, 60);
    for (const list of [light, familiar.sort((a, b) => w(a) - w(b))]) {
        const scores = [];
        for (let day = 12; day <= 31; day++) for (let i = 0; i < 10; i++) {
            let run = game.start(day);
            while (!run.over) {
                const choices = list.filter(s => w(s) <= run.left && !run.picks.includes(s) && s !== run.foe && game.outcome(s, run.foe) === 'win');
                if (!choices.length) break;
                let pick = choices[0];
                if (list === familiar) {
                    const target = w(pick) * 4 / 3;
                    const at = choices.findIndex(s => w(s) >= target);
                    if (at < 0) pick = choices.at(-1);
                    else {
                        const lo = choices[at - 1], hi = choices[at];
                        pick = random() < (target - w(lo)) / (w(hi) - w(lo)) ? hi : lo;
                    }
                }
                run = game.send(run, pick);
            }
            scores.push(run.n);
        }
        const average = scores.reduce((a, b) => a + b) / scores.length;
        t.diagnostic((list === familiar ? 'everyday' : 'greedy') + ' average ' + average + ' across ' + scores.length);
        assert.ok(average >= 5);
    }
});

test('best weight ratio only among wins, and even two longest names plus two links fit X', async t => {
    global.document = { addEventListener() {} };
    global.location = new URL('http://localhost' + path);
    t.after(() => { delete global.document; delete global.location; });
    const { intentFor } = await import('../astro/src/scripts/post-on-x.js');
    const run = game.replay(12, ['dobermann', 'house-cat', 'red-fox', 'gray-wolf', 'cheetah', 'leopard', 'mosquito', 'ladybug', 'syrian-hamster']);
    const { best, buy } = game.result(run);
    assert.equal(best.end, 'win');
    const ratio = f => game.weight(f.foe) / game.weight(f.slug);
    assert.equal(ratio(best), Math.max(...run.fights.filter(f => f.end === 'win').map(ratio)));
    // each of these weighed more than the animal it beat, so nothing was a bargain
    assert.ok(ratio(best) <= 1);
    assert.equal(buy, '');
    assert.equal(remark(run.fights.at(-1), game), '');
    assert.equal(game.result(game.replay(12, ['mosquito', 'ladybug', 'syrian-hamster'])).buy, '');
    const long = [...light].sort((a, b) => game.name(b).length - game.name(a).length);
    const slug = long[0], foe = long.find(s => game.weight(s) > game.weight(slug));
    const { post, buy: bargain } = game.result({ n: 30, left: 0, fights: [{ slug, foe, end: 'win' }] });
    assert.ok(bargain.includes(game.describe(slug)) && bargain.includes(game.describe(foe)) && post.includes(bargain));
    for (const film of ['', 'https://x.com/example/status/123']) {
        const params = new URL(intentFor('ton', post, film)).searchParams;
        assert.equal(params.get('url'), film || 'https://animalbattlestats.com' + path);
        if (film) assert.ok(params.get('text').includes('animalbattlestats.com' + path));
        const longest = post.replace(/[\d,]+ kg/g, '999,999 kg');
        assert.ok([...longest].reduce((n, c) => n + (c.codePointAt(0) < 0x1100 ? 1 : 2), film ? 48 : 24) < 280);
    }
});

test('three photos really total a ton, both images exist, the route is held out of search and plays locally', async () => {
    const cast = ['polar-bear', 'zebra', 'bengal-tiger'];
    for (const s of cast) assert.ok(read('scripts/images/build-ja-ton.mjs').includes("'" + s + "'"));
    assert.equal(cast.reduce((kg, s) => kg + land.get(s).weight_kg, 0), 1000);
    for (const [file, w, h] of [['preview-ja.jpg', 1200, 630], ['tile.webp', 640, 336]]) {
        const { width, height } = await require('sharp')('images/ja-ton/' + file).metadata();
        assert.deepEqual([width, height], [w, h]);
    }
    assert.match(read('astro/src/pages/ja/one-ton.astro'), /lang="ja" google=\{false\}/);
    assert.match(read('scripts/generate-sitemap.mjs'), /how-many-men\|[\w|-]*one-ton.*continue;/);
    assert.ok(!read('data/page-updates.json').includes(path));
    assert.doesNotMatch(read('astro/src/scripts/ja-ton.js'), /fetch\(|\/api\/|authApi|payFor|extraRounds/);
});

test('built game has no English UI, account prompt, alternate or sitemap entry', { skip: !process.env.JA_TON_DIST && !fs.existsSync('dist/sitemap.xml') }, () => {
    const html = read(out + path + '.html');
    assert.match(html, /<html lang="ja"/);
    assert.ok(html.includes('<title>' + say('One Ton of Animals') + '</title>'));
    assert.match(html, /data-arrival="ja_ton"/);
    assert.match(html, /<meta name="googlebot" content="noindex, follow"/);
    assert.match(html, /<meta property="og:image" content="[^"]+\/ja-ton\/preview-ja.jpg/);
    assert.doesNotMatch(html, /hreflang=|data-join-here|data-player-chip=/);
    for (const s of NEVER_OURS) assert.ok(!html.includes(s));
    const shipped = JSON.parse(html.match(/data-book="([^"]+)"/)[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
    for (const a of base) if (!NEVER_OURS.includes(a.s)) assert.equal(shipped.names[a.s].name, game.name(a.s));
    const body = html.split(/<body[^>]*>/)[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
    for (const text of [body.replace(/<[^>]*>/g, ''), ...Array.from(body.matchAll(/(?:aria-label|alt|placeholder)="([^"]*)"/g), m => m[1])]) {
        assert.doesNotMatch(text.replace(/EXTREME DIFF|HP|kg|Animal Battle Stats/g, ''), /[a-z]/i);
    }
    for (const file of fs.readdirSync(out).filter(name => /^sitemap.*\.xml$|^llms\.txt$/.test(name))) assert.ok(!read(out + '/' + file).includes(path));
});
