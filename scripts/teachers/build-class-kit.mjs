// Draws the class kit for /teachers: node scripts/teachers/build-class-kit.mjs
//
//   astro/public/teachers/class-kit.pdf   teacher notes, student sheet, answer page (US Letter, black and white).
//                                         Words only: nothing we print carries a picture of an animal
//   astro/public/teachers/slides.pdf      the slides: a fight, then its answer
//   astro/public/teachers/who-would-win-class-kit.zip   both, for the page's one download button
//   images/teachers/*.webp, preview.jpg   pictures of the pages for /teachers
//   data/class-kit-files.json             what the files were drawn from (test/class-kit.test.js reads it)
//
// The words are in data/class-kit.json and the results come from the battle engine (lib/class-kit.js).
// It stops if the two disagree. Needs Chromium: npx playwright install chromium, or CHROMIUM_PATH.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const { kit, fights: resolveFights, problems, fingerprint } = require('../../lib/class-kit');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const at = (...parts) => path.join(root, ...parts);
const json = (file) => JSON.parse(fs.readFileSync(at(file), 'utf8'));

const fights = resolveFights();
const wrong = problems(fights);
if (wrong.length) throw new Error('The class kit does not match the battle engine:\n' + wrong.join('\n'));

const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '’');
const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// ---------------------------------------------------------------- pictures and their credits
const facesLeft = new Set(json('data/art-facing.json').left);
const newer = json('data/image-credits.json').animals;
const older = new Map(json('data/animal-image-sources.json').entries.map((entry) => [slugOf(entry.animal), { artist: entry.creator, license: entry.license, licenseUrl: entry.licenseUrl, sourcePage: entry.sourcePage }]));
function creditFor(slug) {
    const credit = newer[slug] || older.get(slug);
    if (!credit?.artist || !credit.license || !credit.sourcePage) throw new Error('No photo credit for ' + slug);
    return credit;
}
// Drawn on white at the size the slide shows it, so the files stay small enough for school Wi-Fi.
async function photo(slug, { width, height, faceLeft }) {
    let image = sharp(at('images', 'animals', slug + '.png')).trim();
    image = sharp(await image.toBuffer());
    if (faceLeft !== undefined && facesLeft.has(slug) !== faceLeft) image = image.flop();
    image = image.resize({ width, height, fit: 'inside' }).flatten({ background: '#ffffff' });
    return 'data:image/jpeg;base64,' + (await image.jpeg({ quality: 84 }).toBuffer()).toString('base64');
}
const slides = new Map();
for (const { left, right } of fights) {
    for (const [side, faceLeft] of [[left, false], [right, true]]) slides.set(side.slug, await photo(side.slug, { width: 900, height: 640, faceLeft }));
}
// A group is drawn as the whole group.
const picture = (side) => {
    const image = '<img src="' + slides.get(side.slug) + '" alt="">';
    return side.count > 1 ? '<span class="group">' + image.repeat(side.count) + '</span>' : image;
};
const creditLine = (side) => {
    const credit = creditFor(side.slug);
    const license = credit.licenseUrl ? '<a href="' + esc(credit.licenseUrl) + '">' + esc(credit.license) + '</a>' : esc(credit.license);
    return side.name + ': <a href="' + esc(credit.sourcePage) + '">' + esc(credit.artist.replace(' from FRANCE', '')) + '</a>, ' + license;
};

// ---------------------------------------------------------------- shared styles
const font = (family, file, weight) => '@font-face{font-family:"' + family + '";font-weight:' + weight + ';src:url(data:font/woff2;base64,' + fs.readFileSync(at('node_modules', '@fontsource', file)).toString('base64') + ') format("woff2")}';
const FONTS = [
    font('Big', 'big-shoulders-display/files/big-shoulders-display-latin-900-normal.woff2', 900),
    font('Inter', 'inter/files/inter-latin-400-normal.woff2', 400),
    font('Inter', 'inter/files/inter-latin-700-normal.woff2', 700)
].join('');
const BASE = FONTS + '*{box-sizing:border-box;margin:0;padding:0}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Inter,sans-serif;color:#000;background:#fff}h1,h2,h3{font-family:Big,Inter,sans-serif;font-weight:900;line-height:1}ul,ol{list-style:none}a{color:inherit}.page{position:relative;overflow:hidden;break-after:page}.page:last-child{break-after:auto}';
const html = (title, css, pages) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + BASE + css + '</style></head><body>' + pages.join('') + '</body></html>';

const TRUTH = 'The winners come from a computer simulator, not from real fights. In nature, animals like these mostly avoid each other.';

// ---------------------------------------------------------------- the three printed pages
const MINUTES = [
    ['0 to 5', 'Slide 1. Hand out the sheets.', 'A computer simulator picked these winners. They are not real fights. In nature, animals like these mostly avoid each other. Your job is to back up your vote with evidence.'],
    ['5 to 9', 'Fight 1, all together. Read the slide aloud. Students vote, then write. Show the answer.', 'Which fact on this slide helps your animal? Say the body part and what it does.'],
    ['9 to 33', 'Fights 2 to 7, 4 minutes each: vote and write, tell a partner, hear one voice from each side, show the answer.', 'What makes you think so? Who used a different fact? You may change your vote, if you can say why.'],
    ['33 to 42', 'Last slide. Students fill in the bottom of the sheet.', 'Pick any animal, even one that lost. How does its body fit the way it lives?'],
    ['42 to 45', 'Two students read theirs aloud.', 'Losing here does not mean badly built. A cheetah’s body is just right for a cheetah’s life.']
];
const notes = '<section class="page notes"><header><h1>Who would win?</h1><p>Teacher notes. ' + kit.grades + ', ' + kit.minutes + ' minutes.</p></header>'
    + '<div class="tonight"><h2>Tonight</h2><ol><li><b>1.</b> Print page 2 of this file, one per student.</li><li><b>2.</b> Print pages 1 and 3 for yourself.</li><li><b>3.</b> Open slides.pdf on the computer you project from.</li></ol></div>'
    + '<p class="goal"><b>Students learn</b> that an animal’s body fits how it lives, and that a claim needs evidence.</p>'
    + '<table><thead><tr><th>Minutes</th><th>Do</th><th>Say</th></tr></thead><tbody>' + MINUTES.map(([time, act, say]) => '<tr><td>' + time + '</td><td>' + act + '</td><td>“' + say + '”</td></tr>').join('') + '</tbody></table>'
    + '<div class="pair"><div><h2>Short on time?</h2><p>Skip fights 4 and 5.</p></div><div><h2>“The simulator is wrong!”</h2><p>Good. Ask for the evidence. It compares things like size, strength, defense and agility, and it can be wrong.</p></div></div>'
    + '<div class="foot"><p><b>Only your screen is used.</b> Students need no phone, account, name or email. To show an answer on the website, open <a href="https://animalbattlestats.com/teachers">animalbattlestats.com/teachers</a> yourself and click the fight.</p>'
    + '<p><b>Standard:</b> practice for NGSS <a href="' + esc(kit.standard.url) + '">' + kit.standard.code + '</a>, grade 4 (nextgenscience.org). ' + esc(kit.standard.covers) + '</p></div></section>';

const pick = (side) => '<p class="pick"><i></i>' + side.label + '</p>';
const sheet = '<section class="page sheet"><header><div><h1>Who would win?</h1><p class="name">Name <u></u></p></div><p>1. Check your vote. &nbsp; 2. Write a body fact that backs it up. &nbsp; 3. Write the winner.</p></header>'
    + '<table><thead><tr><th></th><th>My vote</th><th>My evidence: it will win because its body has...</th><th>Winner</th></tr></thead><tbody>'
    + fights.map((fight) => '<tr><td class="n">' + fight.number + '</td><td class="vote">' + pick(fight.left) + pick(fight.right) + '</td><td class="lines"><u></u><u></u></td><td class="won"><u></u></td></tr>').join('')
    + '</tbody></table><div class="claim"><h2>Now make a claim about how one animal lives</h2><p class="tip">Pick any animal above, even one that lost.</p>'
    + '<p class="blank">The <u class="a"></u> has <u class="b"></u></p><p class="blank">This helps it live because <u class="c"></u></p><p class="blank">My evidence is <u class="c"></u></p><p class="blank"><u class="c"></u></p></div>'
    + '<p class="truth">' + TRUTH + '</p></section>';

const answers = '<section class="page answers"><header><h1>Answers</h1><p>' + TRUTH + '</p></header>'
    + '<table><thead><tr><th></th><th>Winner</th><th>Why, in the simulator</th><th>How the other animal’s body fits its life</th></tr></thead><tbody>'
    + fights.map((fight) => '<tr><td class="n">' + fight.number + '</td><td><b>' + fight.winner.label + '</b><small>beats ' + fight.loser.label + '</small><small>' + fight.chance + '% win chance</small>' + (fight.printed.smallerWins ? '<em>Smaller animal wins</em>' : fight.group ? '<em>Group fight</em>' : '') + '</td><td>' + esc(fight.why) + '</td><td>' + esc(fight.life) + '</td></tr>').join('')
    + '</tbody></table><div class="model"><h2>Listen for a body part, what it does, and a fact</h2><p><b>Not yet:</b> “The cheetah wins because it is cool.”</p><p><b>Yes:</b> “The cheetah has long legs. This helps it live because it has to catch fast prey. My evidence is that it chases prey in short bursts.”</p></div></section>';

const KIT_CSS = '@page{size:8.5in 11in;margin:0}.page{width:8.5in;height:11in;padding:.55in .6in .5in;font-size:11pt;line-height:1.38}header{border-bottom:3pt solid #000;padding-bottom:7pt}h1{font-size:34pt}h2{font-size:15pt;margin-bottom:3pt}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:9.5pt}td{vertical-align:top}'
    + '.notes{font-size:11.5pt;line-height:1.42}.notes header{display:flex;justify-content:space-between;align-items:flex-end}.tonight{display:grid;grid-template-columns:1.05in 1fr;align-items:start;border:1.5pt solid #000;border-radius:7pt;padding:10pt 13pt;margin:15pt 0 13pt}.tonight h2{font-size:21pt;margin:0}.goal{margin-bottom:13pt}.notes td,.notes th{padding:8pt 11pt 8pt 0;border-bottom:.75pt solid #777}.notes td:first-child{width:.95in;font-weight:700;white-space:nowrap}.notes td:nth-child(2){width:2.75in}.pair{display:grid;grid-template-columns:1.6in 1fr;gap:26pt;margin:16pt 0}.foot{border-top:1.5pt solid #000;padding-top:9pt;font-size:10.5pt}.foot p+p{margin-top:6pt}'
    + '.sheet{padding:.4in .5in .3in}.sheet header p{font-size:11.5pt;font-weight:700;margin-top:5pt}.sheet header div{display:flex;justify-content:space-between;align-items:flex-end}.sheet .name{display:flex;align-items:flex-end;gap:6pt;margin:0}.sheet .name u{width:2.6in;height:0}.sheet td{height:.9in;border-bottom:.75pt solid #777;padding:4pt 0}.sheet th{padding:5pt 0 3pt;font-size:10pt}.n{width:.27in;font:900 18pt/1 Big;padding-top:7pt!important}.vote{width:1.85in}.pick{display:flex;align-items:center;gap:7pt;height:.39in;font-size:13pt;font-weight:700;white-space:nowrap}.pick i{flex:none;width:13pt;height:13pt;border:1.4pt solid #000;border-radius:2pt}.lines{padding-left:9pt!important}.sheet u{display:block;text-decoration:none;border-bottom:.9pt solid #555;height:.39in}.won{width:1.15in;padding-left:12pt!important}.won u{height:.78in}.sheet th:nth-child(3){padding-left:9pt}.sheet th:nth-child(4){padding-left:12pt}'
    + '.claim{margin-top:10pt;border:1.5pt solid #000;border-radius:7pt;padding:9pt 12pt 11pt}.tip{font-size:10.5pt}.blank{display:flex;align-items:flex-end;gap:6pt;height:.375in;font-size:12pt;white-space:nowrap}.blank u{height:0;flex:1}.blank .a{flex:0 0 2in}.truth{font-size:8.5pt;margin-top:6pt}'
    + '.answers{padding:.45in .55in .3in;font-size:10.5pt;line-height:1.38}.answers header p{margin-top:4pt;font-weight:700}.answers td{padding:6.5pt 11pt 6.5pt 0;border-bottom:.75pt solid #777}.answers th{padding:7pt 0 3pt}.answers td:nth-child(2){width:1.6in}.answers td:nth-child(3){width:2.95in}.answers td b{display:block;font:900 15pt/1.05 Big}.answers small{display:block;font-size:9pt}.answers em{display:inline-block;margin-top:2pt;border:.9pt solid #000;border-radius:3pt;padding:0 4pt;font:700 8pt/1.5 Inter}.model{margin-top:12pt}.model p{margin-top:2pt}';
if (/<img|url\((?!data:font)/.test(notes + sheet + answers + KIT_CSS)) throw new Error('A printed page has a picture on it. Printables are words only.');

// ---------------------------------------------------------------- the slides
const card = (side) => '<div class="card"><div class="pic">' + picture(side) + '</div><h2>' + side.label + '</h2><dl><dt>Weight</dt><dd>' + side.weight + '</dd><dt>Body</dt><dd>' + esc(side.body) + '</dd><dt>Life</dt><dd>' + esc(side.life) + '</dd></dl></div>';
const question = (fight) => '<section class="page ask"><p class="count">Fight ' + fight.number + ' of ' + fights.length + '</p><div class="two">' + card(fight.left) + '<h1>or</h1>' + card(fight.right) + '</div><p class="bar">Vote. Then write one body fact that backs you up.</p><p class="credit">Photos: ' + creditLine(fight.left) + '. ' + creditLine(fight.right) + '. Backgrounds removed, some turned around.</p></section>';
const answer = (fight) => '<section class="page tell"><div class="pic"><img src="' + slides.get(fight.winner.slug) + '" alt=""></div><div class="words"><p class="count">Fight ' + fight.number + ' answer' + (fight.printed.smallerWins ? ': the smaller animal wins!' : '') + '</p><h1>' + fight.winner.label + '</h1><p class="chance"><b>' + fight.chance + '%</b> win chance on Animal Battle Stats</p><p class="why">' + esc(fight.why) + '</p><div class="life"><img src="' + slides.get(fight.loser.slug) + '" alt=""><p>' + esc(fight.life) + '</p></div></div></section>';
const open = '<section class="page first"><h1>Who would win?</h1><ol><li><b>1</b>Vote.</li><li><b>2</b>Back it up with a fact about its body.</li><li><b>3</b>See the answer.</li></ol><p>' + TRUTH.replace('. In', '.<br>In') + '</p></section>';
const close = '<section class="page last"><h1>How does its body fit its life?</h1><p class="sub">Pick any animal from today, even one that lost.</p><ol><li>The <u></u> has <u></u></li><li>This helps it live because <u></u></li><li>My evidence is <u></u></li></ol></section>';
const SLIDE_CSS = '@page{size:13.333in 7.5in;margin:0}.page{width:13.333in;height:7.5in;padding:.42in .6in}.count{font-size:17pt;font-weight:700}'
    + '.two{display:grid;grid-template-columns:1fr .7in 1fr;gap:.2in;margin-top:.02in}.two>h1{font-size:46pt;align-self:center;text-align:center;margin-top:-1.6in}.pic{position:relative;display:flex;align-items:flex-end;justify-content:center}.card .pic{height:2.5in}.card .pic img{max-width:4.6in;max-height:2.45in}.group{display:grid;grid-template-columns:auto auto;gap:.08in .2in}.card .pic .group img{max-width:2.4in;max-height:1.18in}.card h2{font-size:44pt;margin:.1in 0 .06in}dl{display:grid;grid-template-columns:1.25in 1fr;gap:.05in 0;font-size:21pt;line-height:1.22}dt{font-weight:700}.bar{position:absolute;left:.6in;right:.6in;bottom:.5in;background:#f6b400;border-radius:9pt;padding:.1in .25in;font-size:21pt;font-weight:700}.credit{position:absolute;left:.6in;right:.6in;bottom:.2in;font-size:8pt;color:#555}.credit a{text-decoration:none}'
    + '.tell{display:grid;grid-template-columns:4.9in 1fr;gap:.55in;align-items:center}.tell .pic img{max-width:4.9in;max-height:5.6in}.tell h1{font-size:78pt;margin:.02in 0 .1in}.chance{font-size:20pt}.chance b{background:#f6b400;border-radius:6pt;padding:0 .12in}.why{font-size:25pt;line-height:1.32;margin:.24in 0 .28in}.life{display:grid;grid-template-columns:1.75in 1fr;gap:.25in;align-items:center;border-top:2.5pt solid #000;padding-top:.22in;font-size:19pt;line-height:1.32}.life img{max-width:1.75in;max-height:1.3in}'
    + '.first,.last{display:flex;flex-direction:column;justify-content:center;padding:.6in 1.1in}.first h1{font-size:118pt}.first ol{margin:.35in 0 .45in}.first li{display:flex;align-items:center;gap:.25in;font-size:33pt;margin-top:.13in}.first li b{flex:none;width:.72in;height:.72in;border-radius:50%;background:#f6b400;font:900 34pt/.72in Big;text-align:center}.first p{font-size:21pt;line-height:1.4;border-top:2.5pt solid #000;padding-top:.2in}'
    + '.last h1{font-size:66pt;white-space:nowrap}.sub{font-size:27pt;margin:.15in 0 .35in}.last li{display:flex;align-items:flex-end;gap:.18in;font-size:33pt;font-weight:700;margin-top:.42in;white-space:nowrap}.last u{flex:1;border-bottom:3pt solid #000}.last li:first-child u:first-of-type{flex:0 0 3.6in}';

// The picture people see when /teachers is shared (1200 x 630).
const share = '<section class="page share"><h1>Who would win?</h1><p>A free 45-minute class kit. Print it tonight.</p><div><img src="' + slides.get('leopard') + '" alt=""><img src="' + slides.get('orca') + '" alt=""><img src="' + slides.get('moose') + '" alt=""></div></section>';
const SHARE_CSS = '.share{width:1200px;height:630px;padding:48px 60px;border-bottom:18px solid #f6b400}.share h1{font-size:128px}.share p{font-size:33px;font-weight:700;margin-top:10px}.share div{display:flex;align-items:flex-end;justify-content:space-between;height:320px;margin-top:22px}.share img{max-height:310px;max-width:390px}';

// ---------------------------------------------------------------- write the files
// A plain zip with nothing compressed (PDFs already are) and a fixed date.
function zip(files) {
    const parts = [];
    const index = [];
    let offset = 0;
    for (const [name, data] of files) {
        const head = Buffer.alloc(26);
        head.writeUInt16LE(20, 0);
        head.writeUInt16LE(0x5d97, 8); // 2026-12-23
        head.writeUInt32LE(zlib.crc32(data), 10);
        head.writeUInt32LE(data.length, 14);
        head.writeUInt32LE(data.length, 18);
        head.writeUInt16LE(name.length, 22);
        const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), head, Buffer.from(name), data]);
        const tail = Buffer.alloc(14);
        tail.writeUInt32LE(offset, 10);
        index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, Buffer.from(name)]));
        parts.push(local);
        offset += local.length;
    }
    const directory = Buffer.concat(index);
    const end = Buffer.alloc(18);
    end.writeUInt16LE(files.length, 4);
    end.writeUInt16LE(files.length, 6);
    end.writeUInt32LE(directory.length, 8);
    end.writeUInt32LE(offset, 12);
    return Buffer.concat([...parts, directory, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

const files = {};
function write(file, data) {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), data);
    files[file] = crypto.createHash('sha256').update(data).digest('hex');
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
    const draw = async (title, css, pages, viewport, pictures = []) => {
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1.25 });
        await page.setContent(html(title, css, pages), { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        // Nothing may be cut off or run past the edge of its page.
        const spills = await page.evaluate(() => [...document.querySelectorAll('.page')].flatMap((sheet, index) => {
            const edge = sheet.getBoundingClientRect();
            const bar = sheet.querySelector('.bar')?.getBoundingClientRect().top;
            const covered = [...sheet.querySelectorAll('dd')].filter((node) => node.getBoundingClientRect().bottom > bar - 6).map((node) => 'page ' + (index + 1) + ', under the bar: ' + node.textContent);
            return [...covered, ...sheet.querySelectorAll('*')].filter((node) => { if (typeof node === 'string') return true; const box = node.getBoundingClientRect(); return box.bottom > edge.bottom - 14 || box.right > edge.right - 14; }).map((node) => (typeof node === 'string' ? node : 'page ' + (index + 1) + ': ' + node.tagName + ' ' + node.textContent.slice(0, 40)));
        }));
        if (spills.length && css !== SHARE_CSS) throw new Error(title + ' runs off the page:\n' + spills.join('\n'));
        const shots = [];
        for (const [number, file, width] of pictures) shots.push([file, await sharp(await page.locator('.page').nth(number).screenshot()).resize({ width }), width]);
        for (const [file, shot] of shots) write(file, file.endsWith('.jpg') ? await shot.jpeg({ quality: 86 }).toBuffer() : await shot.webp({ quality: 84 }).toBuffer());
        const pdf = css === SHARE_CSS ? null : await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
        await page.close();
        return pdf;
    };
    const kitPdf = await draw('Who would win? Class kit', KIT_CSS, [notes, sheet, answers], { width: 816, height: 1056 }, [[0, 'images/teachers/notes.webp', 760], [1, 'images/teachers/student-sheet.webp', 760], [2, 'images/teachers/answers.webp', 760]]);
    const slidesPdf = await draw('Who would win? Slides', SLIDE_CSS, [open, ...fights.flatMap((fight) => [question(fight), answer(fight)]), close], { width: 1280, height: 720 }, [[3, 'images/teachers/slide-fight.webp', 1000], [4, 'images/teachers/slide-answer.webp', 1000]]);
    await draw('Share picture', SHARE_CSS, [share], { width: 1200, height: 630 }, [[0, 'images/teachers/preview.jpg', 1200]]);
    write('astro/public/teachers/class-kit.pdf', kitPdf);
    write('astro/public/teachers/slides.pdf', slidesPdf);
    write('astro/public/teachers/who-would-win-class-kit.zip', zip([['class-kit.pdf', kitPdf], ['slides.pdf', slidesPdf]]));
} finally {
    await browser.close();
}
fs.writeFileSync(at('data', 'class-kit-files.json'), JSON.stringify({ about: 'Written by scripts/teachers/build-class-kit.mjs. drawnFrom is the fingerprint of the fights the files show (lib/class-kit.js); files are their sha256.', drawnFrom: fingerprint(fights), files }, null, 2) + '\n');
for (const file of Object.keys(files)) console.log(file, Math.round(fs.statSync(at(file)).size / 1024) + ' KB');
