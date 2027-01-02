// node scripts/ja-said-picture.mjs 11 [--from file.json] [--out folder]
// Compare the biggest winning share with the best-known one-off. For each, take the
// distance above today's median for that measure (omit missing rows). Familiarity
// is log(1 + Japanese lookups) scaled to the game's top, so both gaps are fractions.
// Bigger gap leads. Ties favour share, then question order.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { numberOf, questionsOn } from '../astro/src/lib/rare-day.mjs';
import { makeTongue } from '../astro/src/lib/rare-abroad.mjs';
import { saidName } from '../astro/src/lib/quiet-guest.mjs';
import game from '../data/rare/abroad/ja/game.json' with { type: 'json' };
import { BAD } from './rare-abroad/shown.mjs';

const rules = makeTongue('ja', game, game.count);
const folder = new URL('../data/rare/abroad/ja/names/', import.meta.url);
const files = new Set(readdirSync(folder)), pages = new Map();
function page(key) {
    const file = key + '.json';
    if (!pages.has(file)) pages.set(file, files.has(file)
        ? JSON.parse(readFileSync(new URL(file, folder), 'utf8')) : { names: [], animals: [] });
    return pages.get(file);
}

// Same ballot as ja-said.mjs, retaining the game's photo and lookups for the picture.
function row(id, counts, rounds) {
    const animals = new Map();
    let answered = 0;
    for (const [word, count] of Object.entries(counts)) {
        if (!word || !saidName(word) || !Number.isInteger(count) || count <= 0) continue;
        const book = rules.bookOf(...rules.filesFor(word, id).map(page));
        const got = rules.judge(id, word, book);
        if (got.is !== 'yes') continue;
        answered += count;
        const { name, photo, looks } = got;
        animals.set(name, { name, photo, looks: looks || 0, count: (animals.get(name)?.count || 0) + count });
    }
    if (answered > rounds) throw new Error('More answers than rounds for ' + id);
    const ranked = [...animals.values()].sort((a, b) => b.count - a.count || b.looks - a.looks || a.name.localeCompare(b.name, 'ja'));
    const show = a => !BAD.ja.test(a.name) && !rules.isPig(a.name);
    // Never promote the runner-up when the real winner isn't publishable.
    const top = ranked.length && show(ranked[0]) ? ranked[0] : null;
    const once = ranked.find(a => a.count === 1 && show(a));
    const question = rules.askOf(id)[0].split('。')[0].split('か、')
        .map(part => part.replace(/^.*など[の、]?/, '')).join('か、');
    return { question, answered, top, once, share: top ? top.count / answered : 0 };
}

function peak(rows, measure) {
    if (!rows.length) return { gap: -1 };
    const sorted = rows.map(measure).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
    const max = sorted.at(-1);
    return { row: rows.find(r => measure(r) === max), gap: max - median };
}

export function lead(rows) {
    const common = peak(rows.filter(r => r.top), r => r.share);
    const rare = peak(rows.filter(r => r.once), r => Math.log1p(r.once.looks) / Math.log1p(game.count.top));
    if (rare.gap > common.gap || !common.row) return { row: rare.row, rare: true };
    return { row: common.row, rare: false };
}

const link = 'animalbattlestats.com/ja/rare-spawn';
// The only URL is the fixed line below. ASCII weighs one and Japanese weighs two.
export const weight = text => text.replace(link, 'x'.repeat(23)).replace(/[^\x00-\x7f]/gu, 'xx').length;
function percent(share) {
    const n = Math.round(share * 100);
    if (n === 0) return '1%未満';
    if (n === 100 && share < 1) return '99%超';
    return n + '%';
}
function post(rows) {
    const { row, rare } = lead(rows);
    const tail = '\n今日の新しい7問が出ました。\n' + link + '\n#初耳アニマル';
    if (!row) return '昨日の7問では、紹介できる答えがありませんでした。' + tail;
    const { question, top, once, share } = row;
    const common = top ? `回答の${percent(share)}が${top.name}でした。` : '';
    const single = once ? `${once.name}は1回だけ。` : '';
    const first = rare || top === once ? single : common;
    const next = top === once ? '' : rare ? common : single;
    const start = question + '、' + first;
    const text = weight(start + next + tail) <= 280 ? start + next + tail : start + tail;
    if (weight(text) > 280) throw new Error('Post exceeds 280 weighted characters');
    return text;
}

export function prepare(day, data) {
    const { rounds, said } = data;
    const ids = questionsOn(day, game.plan);
    if (data.day !== day || !ids || !Number.isInteger(rounds) || rounds < 0 || rounds > 6000 ||
        !Array.isArray(said) || said.length !== ids.length) throw new Error('Invalid tally or wrong day');
    if (rounds < 100) return null;
    const rows = ids.map((id, i) => row(id, said[i], rounds));
    return { day, rounds, rows, text: post(rows) };
}

const asset = path => new URL('../images/' + path, import.meta.url);
function image(path) {
    const type = path.endsWith('.svg') ? 'svg+xml' : path.split('.').at(-1);
    return `data:image/${type};base64,${readFileSync(asset(path)).toString('base64')}`;
}
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function plate({ question, answered, top, once, share }) {
    // rare-card.js photo(id) uses the full-size local file, not the small thumbnail.
    const file = top?.photo && `rare/${top.photo}.webp`;
    const photo = file && existsSync(asset(file));
    const title = top?.name ?? (answered ? '掲載なし' : '回答なし');
    return `<article>
        <img class="portrait${photo ? '' : ' paw'}" alt="" src="${image(photo ? file : 'ui/icons/paw.svg')}">
        <section><div class="question">${escape(question)}</div>
            <div class="winner">${escape(title)}</div>
            <div class="share">${top ? percent(share) : ''}</div>
        </section>
        ${once ? `<aside><div>1回だけ</div><div class="single">${escape(once.name)}</div></aside>` : ''}
    </article>`;
}

export function picture({ day, rounds, rows }) {
    return `<!doctype html><html lang="ja"><meta charset="utf-8">
<style>
* { box-sizing: border-box }
body {
    margin: 0; width: 1080px; height: 1350px; color: white; text-shadow: 0 3px 2px #000;
    background: linear-gradient(#08090a33, #08090a77), url("${image('ui/hex-bg.webp')}");
    font: 700 34px/1.12 "Yu Gothic", "Noto Sans CJK JP", sans-serif;
}
header, footer { display: flex; justify-content: center; align-items: center }
header { height: 208px; flex-direction: column; gap: 4px }
header div { display: flex; align-items: center; gap: 16px; letter-spacing: .05em }
header img { width: 60px; height: 60px }
h1 { margin: 0; font-size: 102px; letter-spacing: .05em; color: #ffcf4c; text-shadow: 0 5px #8c4f0f, 0 9px 4px #000 }
main { display: grid; gap: 9px; padding-inline: 24px }
article {
    height: 144px; padding: 0 26px; display: grid; align-items: center;
    grid-template-columns: 116px 1fr 246px; gap: 24px;
    border-image: url("${image('ui/btn-steel.png')}") 24 fill / 23px;
}
.portrait { width: 116px; height: 116px; object-fit: cover; border-radius: 50%; border: 5px solid #ffd15a; box-shadow: 0 4px 5px #000b }
.paw { object-fit: contain; padding: 10px }
section { display: grid; grid-template-columns: minmax(0, 1fr) 169px; align-items: center; gap: 6px 12px; min-width: 0 }
.question { grid-column: 1 / -1; font-size: 34px }
.winner { font-size: 58px; -webkit-text-stroke: 1px }
.share { text-align: right; color: #ffcf4c; font: 900 66px/1 Arial, sans-serif; letter-spacing: -.035em; -webkit-text-stroke: 1px }
aside { text-align: center; font-size: 31px; color: #ffda81 }
.single { margin-top: 9px; color: white; font-size: 40px }
footer { height: 80px; font-size: 32px }
</style>
<header><div><img src="${image('branding/abs-satin-v1/mark-128.webp')}" alt="ABS">初耳アニマル ${numberOf(day, game.plan)}日目</div><h1>みんなの答え</h1></header>
<main>${rows.map(plate).join('\n')}</main>
<footer>10回に1回を数えました（${rounds}回分）</footer>
<script>
document.fonts.ready.then(() => {
    for (const el of document.querySelectorAll('.winner,.single,.question,.share')) {
        el.style.whiteSpace = 'nowrap';
        let size = parseFloat(getComputedStyle(el).fontSize);
        while (size > 30 && el.scrollWidth > el.clientWidth) el.style.fontSize = --size + 'px';
        if (el.scrollWidth <= el.clientWidth) continue;
        // At the minimum size, allow names two lines. Only exceptionally long
        // labels need narrower glyphs, never fewer characters or smaller type.
        const wrap = el.matches('.winner,.single');
        if (wrap) {
            el.style.whiteSpace = 'normal';
            el.style.lineBreak = 'strict'; // no line begins with ョ or ー
            el.style.textWrap = 'balance';
        }
        const width = el.clientWidth;
        let wide = width;
        while (el.scrollWidth > el.clientWidth || el.offsetHeight > (wrap ? 68 : 38)) {
            el.style.width = (wide += 8) + 'px';
        }
        el.style.transformOrigin = 'left center';
        el.style.transform = 'scaleX(' + width / wide + ')';
    }
    document.body.dataset.ready = 'yes';
});
</script></html>`;
}

async function render(html, base, log) {
    const { chromium } = await import('playwright');
    let browser;
    try {
        const options = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } :
            existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' };
        browser = await chromium.launch({ ...options, headless: true });
    } catch {
        writeFileSync(base + '.html', html);
        log('Chrome could not start. Saved the self-contained HTML for rendering at 1080×1350.');
        return;
    }
    try {
        const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, locale: 'ja-JP', offline: true });
        await page.setContent(html);
        await page.waitForSelector('body[data-ready]');
        const fits = await page.evaluate(() => {
            if ([...document.images].some(img => !img.naturalWidth)) return false;
            return [...document.querySelectorAll('article')].every(plate => {
                const box = plate.getBoundingClientRect();
                return [...plate.querySelectorAll('div,img')].every(el => {
                    const rect = el.getBoundingClientRect();
                    return rect.left >= box.left && rect.right <= box.right && rect.top >= box.top &&
                        rect.bottom <= box.bottom && parseFloat(getComputedStyle(el).fontSize) >= 30;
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
    const { positionals, values } = parseArgs({ args, allowPositionals: true,
        options: { from: { type: 'string' }, out: { type: 'string', default: '.cache' } } });
    const day = Number(positionals[0]);
    if (positionals.length !== 1 || !Number.isSafeInteger(day) || day < game.plan.first) {
        throw new Error('Usage: node scripts/ja-said-picture.mjs <day> [--from file.json] [--out folder]');
    }
    let data;
    if (values.from !== undefined) data = JSON.parse(readFileSync(values.from, 'utf8'));
    else {
        const reply = await fetch('https://animalbattlestats.com/api/tally?said=' + day);
        if (!reply.ok) throw new Error(`Day ${day}: HTTP ${reply.status}. Only finished days are available.`);
        data = await reply.json();
    }
    const result = prepare(day, data);
    if (!result) {
        log(`集計が100ラウンド未満（${data.rounds}回）のため、画像と投稿文は作成しません。`);
        return;
    }
    const base = join(values.out, 'ja-said-' + day);
    mkdirSync(values.out, { recursive: true });
    await render(picture(result), base, log);
    writeFileSync(base + '.txt', result.text);
    log(result.text);
}
if (import.meta.main) await main(process.argv.slice(2));
