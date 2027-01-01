// The daily game's own address in the other languages it speaks: /ja/extreme-diff and so on (pages/[tongue]/extreme-diff.astro).
import fs from 'node:fs';
import path from 'node:path';
import { animals } from './catalog.js';
import { LIKE } from './like-krillion.mjs';
import { stamped } from './games.js';

const read = (file) => JSON.parse(fs.readFileSync(path.resolve('data/tongues', file), 'utf8'));
const LOADING = { de: 'Lädt…', es: 'Cargando…', fr: 'Chargement…', it: 'Caricamento…', ja: '読み込み中…', pl: 'Ładowanie…', pt: 'Carregando…', ru: 'Загрузка…' };
// A title of its own instead of the game's name and its first line, and a picture with the words in that language.
const TITLES = { ja: 'ギリギリで勝てる動物は？毎日7試合の動物バトル EXTREME DIFF' };
const PICTURES = { ja: { src: '/images/games/extreme-diff/preview-ja.jpg', alt: '闘技場にオオカミが1頭。「ギリギリで勝てる動物は？」' } };

export const CODES = Object.keys(LOADING);
export const pathIn = (code) => `/${code}/extreme-diff`;
export function wordsIn(code) {
    const file = read(`${code}.json`);
    const lines = { ...file.lines, ...read(`daily/${code}.json`).lines, ...read(`vip/${code}.json`).lines, 'Loading…': LOADING[code] };
    const names = Object.fromEntries(animals.map(({ slug, name }) => [name, file.names[slug]?.name]).filter(([, local]) => local)
        .map(([name, local]) => [name, local[0].toLocaleUpperCase(code) + local.slice(1)]));
    const first = lines['Name an animal that wins the fight,<br>but only barely.'].replace('<br>', code === 'ja' ? '' : ' ');
    const { src, alt } = PICTURES[code] || { src: '/images/games/extreme-diff/preview.jpg', alt: `Extreme Diff: ${first}` };
    return {
        lines, names, alt,
        title: TITLES[code] || `Extreme Diff: ${first}`,
        description: [LIKE[code].lead, LIKE[code].daily[1]].join(code === 'ja' ? '' : ' '),
        image: stamped(src)
    };
}
