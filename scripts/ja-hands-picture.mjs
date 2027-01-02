// node --no-warnings scripts/ja-hands-picture.mjs [--sample | --from file.json] [--wide] [--out folder]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { FIRST } from '../astro/src/lib/ja-beat.mjs';
import { POLL } from '../astro/src/lib/beat.mjs';
import ja from '../data/tongues/ja.json' with { type: 'json' };

// The counter takes one player in ten, by lot, and writes them down as ten (data/quiet-guests.mjs). The picture names the people who were really counted.
const share = 10;
const minimum = 500 * share;
const sampleHands = { hands: {
    '000': 2200, '800': 3400, f80: 2000, fc0: 950, fe0: 450, ff0: 320, ff8: 220, ffc: 140, ffe: 80, fff: 240
} };
const portrait = { width: 1080, height: 1350 };
const landscape = { width: 1200, height: 675 };
const us = new Map(POLL.said.map(p => [p.slug, p.percent]));

export function tally(data) {
    const hands = data?.hands;
    if (!hands || typeof hands !== 'object' || Array.isArray(hands)) throw new Error('Invalid hands tally');
    const yes = Object.fromEntries(FIRST.map(slug => [slug, 0]));
    let total = 0, all = 0, none = 0;
    for (const [key, count] of Object.entries(hands)) {
        if (!/^[0-9a-f]{3}$/i.test(key) || !Number.isSafeInteger(count) || count < 0 ||
            !Number.isSafeInteger(total + count)) throw new Error('Invalid hand or count');
        const mask = parseInt(key, 16);
        total += count;
        if (mask === 0xfff) all += count;
        if (mask === 0) none += count;
        FIRST.forEach((slug, i) => {
            if (mask & (0x800 >> i)) yes[slug] += count;
        });
    }
    return { total, yes, all, none };
}

export function prepare(data) {
    const { total, yes, all, none } = tally(data);
    if (total < minimum) return { total };
    const percent = count => Math.round(count * 100 / total);
    const rows = FIRST.filter(slug => us.has(slug))
        .sort((a, b) => yes[b] - yes[a])
        .map(slug => ({ slug, name: ja.names[slug].name, japan: percent(yes[slug]), america: us.get(slug) }));
    const n = Math.round(total / share).toLocaleString('ja-JP');
    const note = [`日本：このゲームで答えた人から無作為に選んだ${n}人。`, '代表的な調査ではありません。', 'アメリカ：YouGov、2021年4月、1,224人。'];
    const text = [
        '素手で勝てる気がする？（日本／アメリカ）',
        ...rows.map(r => `${r.name} ${r.japan}%／${r.america}%`),
        `日本の${n}人のうち、100人あたり（四捨五入）`,
        `12匹すべてに「勝てる気がする」：${percent(all)}人`,
        `12匹すべてに「無理」：${percent(none)}人`
    ].join('\n');
    return { total, rows, note, text };
}

function image(path) {
    const file = new URL('../images/' + path, import.meta.url);
    return `data:image/${path.split('.').at(-1)};base64,${readFileSync(file).toString('base64')}`;
}

function plate({ slug, name, japan, america }) {
    return `<article>
        <img alt="" src="${image('animals/' + slug + '.png')}">
        <b>${name}</b>
        <span class="jp${japan > america ? ' higher' : ''}">${japan}<small>%</small></span>
        <span class="us${america > japan ? ' higher' : ''}">${america}<small>%</small></span>
    </article>`;
}

export function picture({ rows, note }, { wide = false, sample = false } = {}) {
    const { width, height } = wide ? landscape : portrait;
    return `<!doctype html><html lang="ja"><meta charset="utf-8">
<style>
* { box-sizing: border-box }
body {
    margin: 0; width: ${width}px; height: ${height}px; color: white;
    background: linear-gradient(#08090a55, #08090a88), url("${image('games/extreme-diff/land.webp')}") center bottom / cover;
    font: 700 34px/1.12 "Yu Gothic", "Noto Sans CJK JP", sans-serif;
    text-shadow: 0 3px 2px #000; text-align: center;
    display: grid; grid-template-rows: 192px 64px 1fr 122px;
}
header, footer { display: grid; align-content: center; gap: 10px }
h1 { margin: 0; font-size: 86px; text-shadow: 0 5px #8c4f0f, 0 9px 4px #000 }
h1, .jp { color: #ffcf4c }
section, article {
    margin-inline: 24px; padding-inline: 16px; display: grid; align-items: center;
    grid-template-columns: 160px minmax(0, 1fr) 205px 205px; gap: 10px; white-space: nowrap;
}
section { font-size: 42px }
section .jp { grid-column: 3 }
main { display: grid; grid-template-rows: repeat(7, 1fr); gap: 8px }
article {
    background: url("${image('ui/hex-card.webp')}") center / 156px 135px;
    border-image: url("${image('ui/btn-steel.png')}") 24 / 12px;
}
img { width: 100%; height: 126px; object-fit: contain; filter: drop-shadow(0 3px 3px #000a) }
b { text-align: left; font-size: 52px; min-width: 0 }
article span { font: 900 58px/1 Arial, sans-serif; letter-spacing: -.035em }
.higher { font-size: 82px; -webkit-text-stroke: 1px }
small { font-size: .65em }
footer {
    gap: 0; font-size: 29px; line-height: 1.28; white-space: nowrap;
    background: url("${image('ui/hex-panel.webp')}") center / 147px 127.5px;
}
aside {
    position: absolute; inset: 0; display: grid; place-content: center; pointer-events: none;
    font-size: 180px; color: #ffcf4cbb; -webkit-text-stroke: 4px #241603; text-shadow: none;
}
aside strong { transform: rotate(-20deg) }
${wide ? `
    body { grid-template-rows: 94px 38px 1fr 71px }
    header { font-size: 27px; gap: 2px }
    h1 { font-size: 52px; text-shadow: 0 3px #8c4f0f, 0 5px 3px #000 }
    section, article { margin-inline: 44px; grid-template-columns: 140px minmax(0, 1fr) 250px 250px }
    section { font-size: 32px }
    main { gap: 4px }
    article { border-image-width: 8px }
    img { height: 62px }
    b { font-size: 39px }
    article span { font-size: 39px }
    .higher { font-size: 55px }
    footer { font-size: 18px; line-height: 1.22 }
` : ''}
</style>
<header><h1>素手で勝てる気がする？</h1><div>アメリカの調査と同じことを、日本でも聞いてみた。</div></header>
<section><span class="jp">日本</span><span>アメリカ</span></section>
<main>${rows.map(plate).join('\n')}</main>
<footer>${note.map(line => `<div>${line}</div>`).join('')}</footer>
${sample ? '<aside><strong>サンプル</strong></aside>' : ''}
</html>`;
}

async function render(html, base, viewport, log) {
    const { chromium } = await import('playwright');
    let browser;
    try {
        const options = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } :
            existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' };
        browser = await chromium.launch({ ...options, headless: true });
    } catch {
        writeFileSync(base + '.html', html);
        log(`Chrome could not start. Saved the self-contained HTML for rendering at ${viewport.width}×${viewport.height}.`);
        return;
    }
    try {
        const page = await browser.newPage({ viewport, locale: 'ja-JP', offline: true });
        await page.setContent(html);
        const fits = await page.evaluate(async () => {
            await document.fonts.ready;
            if ([...document.images].some(img => !img.naturalWidth)) return false;
            const footer = document.querySelector('footer');
            if (footer.scrollHeight > footer.clientHeight) return false;
            for (const name of document.querySelectorAll('article b')) {
                let size = parseFloat(getComputedStyle(name).fontSize);
                while (size > 30 && name.scrollWidth > name.clientWidth) name.style.fontSize = --size + 'px';
            }
            return [...document.querySelectorAll('body,header,section,main,article')].every(box => {
                const bounds = box.getBoundingClientRect();
                return [...box.children].every(el => {
                    const rect = el.getBoundingClientRect();
                    return rect.left >= bounds.left && rect.right <= bounds.right && rect.top >= bounds.top &&
                        rect.bottom <= bounds.bottom && el.scrollWidth <= el.clientWidth;
                });
            });
        });
        if (!fits) throw new Error('Missing image or overflowing plate');
        await page.screenshot({ path: base + '.png' });
    } finally {
        await browser.close();
    }
}

export async function main(args, log = console.log) {
    const { values } = parseArgs({ args, options: {
        from: { type: 'string' }, out: { type: 'string', default: '.cache' },
        sample: { type: 'boolean' }, wide: { type: 'boolean' }
    } });
    let data;
    if (values.sample && values.from !== undefined) throw new Error('Choose either --sample or --from');
    if (values.sample) data = sampleHands;
    else if (values.from !== undefined) data = JSON.parse(readFileSync(values.from, 'utf8'));
    else {
        const reply = await fetch('https://animalbattlestats.com/api/tally?hands');
        if (!reply.ok) throw new Error(`Hands tally: HTTP ${reply.status}`);
        data = await reply.json();
    }
    const result = prepare(data);
    if (result.total < minimum) {
        log(`Too few: ${Math.round(result.total / share)} people counted, it takes ${minimum / share}. No picture, no text.`);
        return;
    }
    const base = join(values.out, 'ja-hands' + (values.wide ? '-wide' : '') + (values.sample ? '-sample' : ''));
    mkdirSync(values.out, { recursive: true });
    await render(picture(result, values), base, values.wide ? landscape : portrait, log);
    const text = (values.sample ? 'サンプル\n' : '') + result.text;
    writeFileSync(base + '.txt', text);
    log(text);
}
if (import.meta.main) await main(process.argv.slice(2));
