// Draws the pictures a chat shows for a link to the random animal pages, the Animal of the day, Mystery Fighter and the animal bracket: our own arena from
// images/games/extreme-diff/, one or two of the site's animals from the live site, and the page's name.
//
//     node scripts/assets/build-share-pictures.cjs [folder] [which]     (into images/games/ or into `folder` to look at first; `which`
//     is part of a file's name, for one of them)
//
// Run it again whenever the arena changes.
const { chromium } = require('playwright');
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');

const SITE = 'https://animalbattlestats.com';
const root = path.join(__dirname, '../..');
const out = path.resolve(process.argv[2] || path.join(root, 'images/games'));
// file, animal, the name in lines, the line under it, whether only the animal's shape shows, what stands in front of it, and an animal
// across from it (then the name goes on top)
const PICTURES = [
    ['random/animal', 'red-panda', ['Random', 'animal'], 'Press the button. Get an animal.'],
    ['random/land', 'african-elephant', ['Random', 'land', 'animal'], 'Press the button. Get one.'],
    ['random/sea', 'orca', ['Random', 'sea', 'creature'], 'Press the button. Get one.'],
    ['random/birds', 'toucan', ['Random', 'bird'], 'Press the button. Get a bird.'],
    ['random/mammals', 'siberian-tiger', ['Random', 'mammal'], 'Press the button. Get a mammal.'],
    ['random/reptiles', 'chameleon', ['Random', 'reptile'], 'Press the button. Get a reptile.'],
    ['random/snakes', 'rattlesnake', ['Random', 'snake'], 'Press the button. Get a snake.'],
    ['random/fish', 'lionfish', ['Random', 'fish'], 'Press the button. Get a fish.'],
    ['random/bugs', 'praying-mantis', ['Random', 'bug'], 'Press the button. Get a bug.'],
    ['random/predators', 'african-lion', ['Random', 'predator'], 'Press the button. Get a predator.'],
    ['random/facts', 'capybara', ['Random', 'animal', 'facts'], 'Press the button. Get a true one.'],
    ['animal-of-the-day/preview', 'giraffe', ['Animal', 'of the', 'day'], 'A new one at midnight', true],
    ['mystery-fighter/preview', 'african-lion', ['Mystery', 'Fighter'], 'Guess the animal in 8 tries', true, '?'],
    ['animal-bracket/preview', 'grizzly-bear', ['Animal bracket'], '16 animals. Who’s the strongest?', false, '', 'bengal-tiger']
];

const only = PICTURES.filter(([file]) => file.includes(process.argv[3] || ''));

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 } })).newPage();
    await page.route(/google-analytics|googletagmanager/, (route) => route.abort());
    await page.route('**/arena-from-here/*', (route) => route.fulfill({ path: path.join(root, 'images/games/extreme-diff', path.basename(new URL(route.request().url()).pathname)) }));
    await page.goto(`${SITE}/random-animal-facts`);
    const animals = await page.evaluate(() => fetch('/data/random-animals.json').then((response) => response.json()));
    const photo = ({ s, h, w }) => `/images/animals/v/${s}-${h}-${w.at(-1)}.webp`;
    for (const [file, slug, lines, small, shape, front, facing] of only) {
        const animal = animals.find(({ s }) => s === slug);
        const other = animals.find(({ s }) => s === facing);
        const longest = Math.max(...lines.map((line) => line.length));
        await page.evaluate(async ({ src, across, ground, lines, small, size, shape, front }) => {
            const stand = 'position:absolute;bottom:26px;width:520px;height:350px;object-fit:contain;filter:drop-shadow(0 14px 16px rgba(0,0,0,.55))';
            if (across) document.body.innerHTML = `<div style="position:fixed;inset:0;overflow:hidden;background:#17100b">
                <img src="/arena-from-here/${ground}.webp" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 78%;filter:brightness(1.12) saturate(.9)">
                <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,6,5,.88) 26%,rgba(8,6,5,.4) 46%,transparent 62%)"></div>
                <img src="${src}" style="${stand};left:44px;object-position:0 100%;transform:scaleX(-1)"><img src="${across}" style="${stand};right:44px;object-position:100% 100%">
                <div style="position:absolute;left:0;right:0;top:34px;text-align:center;font:900 176px/.9 var(--font-display);color:#fff;text-transform:uppercase;text-shadow:0 4px 18px rgba(0,0,0,.55)">${lines.join(' ')}</div>
                <div style="position:absolute;left:0;right:0;top:204px;text-align:center;font:800 40px/1.1 var(--font-body, Inter, sans-serif);color:#ffd65a;text-shadow:0 2px 8px rgba(0,0,0,.7)">${small}</div></div>`;
            else document.body.innerHTML = `<div style="position:fixed;inset:0;overflow:hidden;background:#17100b">
                <img src="/arena-from-here/${ground}.webp" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 78%;filter:brightness(1.12) saturate(.9)">
                <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,6,5,.9) 22%,rgba(8,6,5,.45) 48%,transparent 66%)"></div>
                <img src="${src}" style="position:absolute;right:30px;bottom:34px;width:548px;height:530px;object-fit:contain;object-position:100% 100%;filter:${shape ? 'brightness(0) ' : ''}drop-shadow(0 14px 16px rgba(0,0,0,.55))">
                ${front ? `<div style="position:absolute;right:190px;bottom:96px;font:900 330px/.8 var(--font-display);color:#ffc933;text-shadow:0 9px 0 #6d4a00,0 20px 34px rgba(0,0,0,.7)">${front}</div>` : ''}
                <div style="position:absolute;left:56px;top:${lines.length === 3 ? 74 : 118}px;font:900 ${size}px/.88 var(--font-display);color:#fff;text-transform:uppercase;text-shadow:0 4px 18px rgba(0,0,0,.55)">${lines.join('<br>')}</div>
                <div style="position:absolute;left:60px;bottom:62px;font:800 38px/1.1 var(--font-body, Inter, sans-serif);color:#ffd65a;text-shadow:0 2px 8px rgba(0,0,0,.7)">${small}</div></div>`;
            await Promise.all([...document.images].map((image) => image.decode()));
            await document.fonts.ready;
        }, { src: photo(animal), across: other && photo(other), ground: animal.at === 'water' ? 'water' : 'land', lines, small, shape, front, size: lines.length === 3 ? 146 : longest <= 6 ? 172 : longest === 7 ? 164 : 146 });
        await page.waitForTimeout(500);
        fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
        await sharp(await page.screenshot()).jpeg({ quality: 84, progressive: true, mozjpeg: true }).toFile(path.join(out, `${file}.jpg`));
    }
    await browser.close();
    console.log(`${only.length} pictures in ${out}`);
})();
