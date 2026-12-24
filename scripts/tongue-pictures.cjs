'use strict';
// A match in every language, with a picture of each step, and a list of what doesn't fit or is still English.
// Needs the site with its rooms on 8799. node scripts/tongue-pictures.cjs <folder> [languages]
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const sharp = require('sharp');

const SITE = process.env.SITE || 'http://127.0.0.1:8799';
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const all = fs.readdirSync(path.join(__dirname, '..', 'data', 'tongues')).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, 2));
const codes = process.argv[3] ? process.argv[3].split(',') : all;
const file = (code) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'tongues', `${code}.json`), 'utf8'));
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true };

// Words that stick out of their box or off the screen, and lines that are still English.
const look = (english) => {
    const seen = (box) => { const { width, height } = box.getBoundingClientRect(); return width > 2 && height > 2 && box.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
    const wrong = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) wrong.push(`the page is ${document.documentElement.scrollWidth} wide`);
    for (const box of document.querySelectorAll('.xd *')) {
        const own = [...box.childNodes].filter((node) => node.nodeType === 3 && node.data.trim()).map((node) => node.data.trim()).join(' ');
        if (!own || !seen(box) || box.closest('[aria-hidden="true"], .sr-only, noscript')) continue;
        const { left, right } = box.getBoundingClientRect();
        if (left < -1 || right > innerWidth + 1) wrong.push(`off the screen: ${own.slice(0, 60)}`);
        if (box.scrollWidth > box.clientWidth + 2 && getComputedStyle(box).display !== 'inline') wrong.push(`${box.scrollWidth - box.clientWidth} px too long: ${own.slice(0, 60)}`);
        if (english.includes(own)) wrong.push(`English: ${own.slice(0, 80)}`);
    }
    return wrong;
};

// Every animal's name beside its health bar, and every stamp across the arena.
const STAMPS = ['Cooked', 'Double KO', 'AFK', 'Extreme diff', 'Chat takes it', 'You take it', '{who} takes it', 'Nobody takes it'];
const fits = ({ all, stamps }) => {
    const root = document.querySelector('.xd');
    const ruler = document.createElement('canvas').getContext('2d');
    ruler.font = `900 100px ${getComputedStyle(document.documentElement).getPropertyValue('--font-display')}`;
    const wide = (text) => ruler.measureText(text.toUpperCase()).width / 100 + text.length * 0.015;
    const wrong = [];
    root.classList.remove('typing');
    for (const side of ['you', 'them']) {
        const tag = root.querySelector(`[data-tag="${side}"]`);
        const b = tag.querySelector('b');
        const small = [];
        const out = [];
        for (const name of all) {
            b.textContent = name;
            tag.classList.toggle('long', name.length > 15);
            tag.style.setProperty('--word', Math.max(1, /[\u3040-\u30ff\u4e00-\u9fff]/.test(name) ? Math.min(5.1, wide(name)) : Math.max(...name.replace(/-/g, '- ').split(' ').map(wide))));
            if (b.scrollWidth > b.clientWidth + 1) out.push(`${name} ${b.scrollWidth - b.clientWidth}`);
            if (parseFloat(getComputedStyle(b).fontSize) < 10) small.push(name);
        }
        if (out.length) wrong.push(`names under the label (${side}): ${out.length}: ${out.slice(0, 8).join(', ')}`);
        if (small.length) wrong.push(`names in the smallest letters (${side}): ${small.length}: ${small.slice(0, 8).join(', ')}`);
    }
    const stamp = root.querySelector('[data-stamp]');
    stamp.hidden = false;
    for (const text of stamps) {
        stamp.textContent = text;
        stamp.style.setProperty('--n', Math.max(text.length, wide(text) / 0.47));
        if (stamp.scrollWidth > innerWidth || stamp.offsetWidth > innerWidth) wrong.push(`stamp ${stamp.offsetWidth} wide: ${text}`);
    }
    stamp.hidden = true;
    return wrong;
};

async function match(browser, code) {
    const { names, lines } = file(code);
    const english = Object.entries(lines).filter(([line, said]) => line !== said).map(([line]) => line);
    const shots = { laptop: [], phone: [] };
    const notes = new Set();
    const open = async (address, options) => {
        const page = await (await browser.newContext({ ...options, locale: code })).newPage();
        page.setDefaultTimeout(25000);
        page.on('pageerror', (error) => notes.add(`error: ${error}`));
        await page.goto(`${SITE}${address}`);
        await page.waitForFunction((lang) => document.querySelector('.xd').lang === lang, code);
        await page.evaluate(() => document.fonts.ready);
        return page;
    };
    const shoot = async (page, kind, step) => {
        await page.waitForTimeout(350);
        for (const wrong of await page.evaluate(look, english)) notes.add(`${kind} ${step}: ${wrong}`);
        shots[kind].push(await page.screenshot({ type: 'png' }));
    };
    const on = (page, phase, turn) => page.waitForFunction(([want, whose]) => { const { phase: is, turn: who } = document.querySelector('.xd').dataset; return is === want && (!whose || who === whose); }, [phase, turn]);
    const skip = async (page, until) => { while (await page.evaluate((phase) => document.querySelector('.xd').dataset.phase !== phase, until)) { await page.locator('[data-pit]').click({ force: true, timeout: 900 }).catch(() => {}); await page.waitForTimeout(60); } };
    const panic = async (page) => { await page.waitForTimeout(500); await page.locator('[data-panic]').click(); };
    const first = async (page, words) => { await page.locator('[data-input]').fill(words); await page.locator('[data-list] li:not([aria-disabled])').first().click(); };

    const laptop = await open('/vs-chat', { viewport: { width: 1366, height: 768 } });
    await laptop.waitForSelector('[data-play]:not([disabled])');
    await shoot(laptop, 'laptop', 'start');
    await laptop.locator('[data-tongue] summary').click();
    await laptop.locator('[data-open]').click();
    await laptop.waitForSelector('.vc-room:not([hidden])');
    const number = (await laptop.locator('.vc-code').innerText()).trim();
    const phone = await open('/join', PHONE);
    await shoot(phone, 'phone', 'door');
    await phone.locator('[data-code]').fill(number);
    await on(phone, 'lobby');
    await shoot(phone, 'phone', 'lobby');
    await shoot(laptop, 'laptop', 'room');
    await laptop.locator('[data-play]').click({ force: true });
    await on(laptop, 'pick', 'chat');
    await on(phone, 'pick');
    await shoot(laptop, 'laptop', 'chat picks');
    await phone.locator('[data-input]').fill(names['polar-bear'].name.slice(0, 3));
    await shoot(phone, 'phone', 'typing');
    await first(phone, names.gorilla.name);
    await phone.waitForSelector('[data-change]');
    await shoot(phone, 'phone', 'answered');
    await shoot(laptop, 'laptop', 'everyone is in');
    await laptop.locator('[data-lock]').click();
    await on(laptop, 'pick', 'you');
    await laptop.locator('[data-input]').fill(names['african-elephant'].name.slice(0, 4));
    await shoot(laptop, 'laptop', 'you pick');
    await shoot(phone, 'phone', 'chat sends');
    await first(laptop, names.hippopotamus.name);
    await laptop.waitForTimeout(2600);
    await shoot(laptop, 'laptop', 'fight');
    await skip(laptop, 'verdict');
    await laptop.waitForTimeout(900);
    await shoot(laptop, 'laptop', 'verdict');
    await phone.waitForSelector('[data-see]');
    await shoot(phone, 'phone', 'how did it go');
    await phone.locator('[data-see]').click();
    await skip(phone, 'verdict');
    await phone.waitForTimeout(900);
    await shoot(phone, 'phone', 'result');
    for (let round = 1; round < 7; round += 1) {
        const last = await laptop.evaluate((word) => document.querySelector('[data-next]').innerText.trim().toLowerCase() === word.toLowerCase(), lines['See who won']);
        await laptop.locator('[data-next]').click();
        if (last) break;
        await on(phone, 'pick');
        await panic(phone);
        await laptop.waitForSelector('[data-lock]:not([hidden])');
        await laptop.locator('[data-lock]').click();
        await on(laptop, 'pick', 'you');
        await panic(laptop);
        await skip(laptop, 'verdict');
    }
    if (await laptop.evaluate(() => document.querySelector('.xd').dataset.phase === 'verdict')) await laptop.locator('[data-next]').click();
    await on(laptop, 'over');
    await phone.locator('[data-end]').click();
    await on(phone, 'over');
    await phone.waitForTimeout(1200);
    await shoot(laptop, 'laptop', 'over');
    await shoot(phone, 'phone', 'over');

    // The streamer's page on a phone, and with the computer in the streamer's seat.
    const small = await open('/vs-chat', PHONE);
    await small.waitForSelector('[data-play]:not([disabled])');
    await shoot(small, 'phone', 'streamer start');
    await small.locator('[data-play]').evaluate((button) => button.scrollIntoView({ block: 'center' }));
    await small.locator('[data-play]').click({ force: true });
    await on(small, 'pick', 'chat');
    await shoot(small, 'phone', 'streamer picks');
    for (const wrong of await small.evaluate(fits, { all: Object.values(names).map(({ name }) => name), stamps: STAMPS.map((line) => (lines[line] || line).replace('{who}', 'Kestrel')) })) notes.add(`phone: ${wrong}`);
    const show = await open('/vs-chat?auto', { viewport: { width: 1366, height: 768 } });
    await show.waitForSelector('.vc-room:not([hidden])');
    await shoot(show, 'laptop', 'computer');
    // !fight: what the bot says, and the lines to copy.
    const bot = await open('/fight', { viewport: { width: 1366, height: 768 } });
    const thumb = await open('/fight', PHONE);
    for (const [page, kind] of [[bot, 'laptop'], [thumb, 'phone']]) {
        await page.waitForFunction(() => [...document.querySelectorAll('[data-example]')].every((line) => line.textContent.length > 20));
        await page.locator('[data-try]').nth(3).click();
        await page.waitForTimeout(700);
        await shoot(page, kind, '!fight');
        await page.locator('.cf-bots').first().evaluate((box) => box.scrollIntoView({ block: 'start' }));
        await shoot(page, kind, '!fight, the lines to copy');
    }
    // A version made for somebody: their name, their theme, and the first opponent by the name the theme gives it.
    const theirs = { de: 'gleggmire', es: 'heikki360es', fr: 'keola', pt: 'eudinha' }[code];
    const made = theirs && await open(`/vs-chat?lang=${code}#${theirs}`, { viewport: { width: 1366, height: 768 } });
    if (made) {
        await made.waitForSelector('[data-play]:not([disabled])');
        await shoot(made, 'laptop', `#${theirs}`);
        await made.locator('[data-play]').click({ force: true });
        await on(made, 'pick', 'chat');
        await shoot(made, 'laptop', `#${theirs}, the first opponent`);
    }
    for (const page of [laptop, phone, small, show, bot, thumb, made]) await page?.context().close();

    for (const [kind, columns, width] of [['laptop', 3, 700], ['phone', 6, 390]]) {
        const cells = await Promise.all(shots[kind].map((shot) => sharp(shot).resize({ width }).toBuffer({ resolveWithObject: true })));
        const height = cells[0].info.height;
        await sharp({ create: { width: columns * (width + 10) - 10, height: Math.ceil(cells.length / columns) * (height + 10) - 10, channels: 3, background: '#777' } })
            .composite(cells.map(({ data }, index) => ({ input: data, left: (index % columns) * (width + 10), top: Math.floor(index / columns) * (height + 10) })))
            .jpeg({ quality: 84 }).toFile(path.join(out, `${code}-${kind}.jpg`));
    }
    fs.writeFileSync(path.join(out, `${code}.txt`), [...notes].join('\n'));
    console.log(`${code}: ${shots.laptop.length} + ${shots.phone.length} pictures, ${notes.size} notes\n${[...notes].map((note) => `   ${note}`).join('\n')}`);
}

(async () => {
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
    const queue = [...codes];
    let failed = 0;
    await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) { const code = queue.shift(); await match(browser, code).catch((error) => { failed += 1; console.log(`${code}: ${error.stack}`); }); } }));
    await browser.close();
    process.exitCode = failed ? 1 : 0;
})();
