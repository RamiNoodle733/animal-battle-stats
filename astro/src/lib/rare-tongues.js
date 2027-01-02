// What the pages of Rare Spawn in other languages are built from: data/rare/abroad/<language> (game.json, page.json, ladders.json).
import fs from 'node:fs';
import path from 'node:path';
import { ABROAD, makeTongue } from './rare-abroad.mjs';
import { smallRoad } from './rare-editions.mjs';
import { SECONDS, SIZE, kindOf } from './rare.mjs';
import { TONGUES } from './tongue.mjs';

const folder = path.resolve('data', 'rare', 'abroad');
const read = (code, file) => JSON.parse(fs.readFileSync(path.join(folder, code, `${file}.json`), 'utf8'));
// Road editions have no letter pages or alternate-language metadata.
export const PLAYABLE = ABROAD.filter(code => fs.existsSync(path.join(folder, code, 'game.json')));
export const TONGUES_OF_RARE = PLAYABLE.filter(code => !smallRoad(code));
export function roadIn(code) {
    if (!fs.existsSync(path.join(folder, 'road', code + '.json'))) return null;
    const lines = { ...read(code, 'game').lines, ...read('road', code) };
    const rows = Object.values(read(code, 'ladders')).flat().filter(([name, , photo]) => photo && name.length <= 7);
    rows.sort((a, b) => b[1] - a[1]);
    return { lines, signs: [rows[0], rows.at(-1)] };
}

// {gaps} in a text
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
export const pathIn = (code, endless = false) => `${code === 'en' ? '' : `/${code}`}/rare-spawn${endless ? '/unlimited' : ''}`;
// for Google: the same page in every language
export const versions = (endless = false) => [['x-default', pathIn('en', endless)], ...['en', ...TONGUES_OF_RARE].map((code) => [code, pathIn(code, endless)])];
const names = { ...TONGUES, ar: new Intl.DisplayNames(['ar'], { type: 'language' }).of('ar'), tr: 'Türkçe', nl: 'Nederlands', sv: 'Svenska', id: 'Bahasa Indonesia' };
export const nameOf = (code) => names[code];
export const fightIn = (code) => (TONGUES[code] ? `/extreme-diff?lang=${code}` : '/extreme-diff');

const kept = new Map();
export function rareIn(code) {
    if (kept.has(code)) return kept.get(code);
    const [game, page, ladders] = ['game', 'page', 'ladders'].map((file) => read(code, file));
    const rules = makeTongue(code, game, game.count);
    const count = (number) => number.toLocaleString(code === 'ar' ? 'ar-u-nu-latn' : code);
    const row = ([name, looks, photo]) => { const points = rules.pointsOf(looks); return { name, looks, points, kind: kindOf(points).id, photo: `/images/rare/${photo}.webp` }; };
    const owls = ladders.owl.map(row);
    // the best known, one in the middle and the rarest
    const three = [owls[0], owls[Math.floor((owls.length - 1) / 2)], owls.at(-1)];
    const [easy, hard] = [owls[0], owls.at(-1)];
    const values = {
        n: SIZE, s: SECONDS, max: SIZE * 100, top: count(game.count.top), low: count(game.count.low), count: count(Math.floor(game.count.known / 1000) * 1000), more: fill(game.lines['{n} more questions'], { n: SIZE }),
        easy: easy.name, easyLooks: count(easy.looks), easyPoints: easy.points, hard: hard.name, hardLooks: count(hard.looks), hardPoints: hard.points
    };
    const own = { code, game, page, rules, ladders, values, example: { ask: game.lines['Name an owl'], rows: three }, text: (line) => fill(line, values), count };
    kept.set(code, own);
    return own;
}
