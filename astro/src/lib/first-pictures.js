// The picture each of our five Roblox games opens with on Roblox: our sharp copy of it, or the one the build has just taken from there
// (scripts/images/build-roblox-pictures.mjs). Only for pages that are being built.
import fs from 'node:fs';
import path from 'node:path';
import { pictures } from './five.mjs';

const list = path.resolve('.cache', 'roblox-pictures', 'list.json');
const taken = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : {};

export function firstPicture(game) {
    const number = taken[game.file];
    if (!number) return { small: pictures(game).small, big: pictures(game).big, wide: 960, shows: game.shows };
    const at = (width) => `/images/roblox-games/now/${game.file}-${number}-${width}.webp`;
    return { small: at(480), big: at(768), wide: 768, shows: `${game.name} on Roblox` };
}
