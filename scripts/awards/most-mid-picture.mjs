#!/usr/bin/env node
// The picture people see when /most-mid is shared: the certificate with the winner beside it.
// Run it after scripts/awards/most-mid.mjs --write:  node scripts/awards/most-mid-picture.mjs
// Needs Chrome, Playwright and the built image variants (npm run build makes them).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { CERTIFICATE_CSS, certificate } from '../../astro/src/lib/most-mid-certificate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file) => readFileSync(path.join(root, file));
const award = JSON.parse(read('data/most-mid.json'));
const manifest = JSON.parse(read('.cache/image-variants/manifest.json'));
const data = (file, type) => `data:${type};base64,${read(file).toString('base64')}`;
const face = (family, file, rest = '') => `@font-face{font-family:"${family}";src:url(${data(`astro/src/assets/most-mid/${file}.woff2`, 'font/woff2')}) format("woff2");${rest}}`;
const animal = data(`.cache/image-variants/${path.basename(manifest[award.winner.slug].variants.at(-1).src)}`, 'image/webp');

const html = `<style>
${face('MM Black', 'black', 'font-weight:700')}${face('MM Caps', 'caps', 'font-weight:700')}${face('MM Serif', 'serif')}${face('MM Serif', 'numbers', 'unicode-range:U+30-39')}${face('MM Serif', 'serif-lean', 'font-style:italic')}${face('MM Script', 'script')}
${CERTIFICATE_CSS}
body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: radial-gradient(circle at 42% 30%, #3d4a37, #141a13 78%); }
.paper { position: absolute; left: -26px; top: 12px; width: 1010px; rotate: -2deg; box-shadow: 0 26px 60px #000a, 0 3px 8px #0008; }
.winner { position: absolute; right: -8px; bottom: -30px; height: 452px; filter: drop-shadow(-8px 16px 18px #000b); }
</style><div class="paper">${certificate(award, 'your alpaca')}</div><img class="winner" src="${animal}" alt="">`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
const shot = await page.screenshot();
await browser.close();
const picture = await sharp(shot).resize(1200, 630).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
writeFileSync(path.join(root, 'images', 'most-mid', 'preview.jpg'), picture);
console.log(`Wrote images/most-mid/preview.jpg, ${Math.round(picture.length / 1024)} KB`);
