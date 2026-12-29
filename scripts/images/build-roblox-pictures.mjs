// The first picture of each of our Roblox games, as Roblox shows it right now. More people press Play when the game's page opens with
// the picture they just tapped, so the site follows Roblox by itself. We keep sharper copies of the pictures we know (images/roblox-games);
// any other one comes from Roblox, 768 x 432. When Roblox doesn't answer, ours stay: this never stops a build. docs/roblox-games.md
//   node scripts/images/build-roblox-pictures.mjs      writes .cache/roblox-pictures: list.json and the pictures
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { ROBLOX_GAMES } from '../../astro/src/lib/five.mjs';

const OUT = path.resolve('.cache', 'roblox-pictures');
const ASK = 'https://thumbnails.roblox.com/v1/games/multiget/thumbnails?countPerUniverse=1&defaults=false&size=768x432&format=Png&isCircular=false'
    + `&universeIds=${ROBLOX_GAMES.map(({ universe }) => universe).join()}`;

// The games that open with a picture we have no copy of.
export function others({ data = [] }) {
    return ROBLOX_GAMES.flatMap(({ file, universe, picture }) => {
        const [first] = data.find(({ universeId }) => universeId === universe)?.thumbnails || [];
        if (first?.state !== 'Completed' || first.targetId === picture || !/^https:\/\/[a-z0-9]+\.rbxcdn\.com\//.test(first.imageUrl)) return [];
        return [{ file, number: first.targetId, from: first.imageUrl }];
    });
}

async function get(address) {
    const answer = await fetch(address, { signal: AbortSignal.timeout(10000) });
    if (!answer.ok) throw new Error(`Roblox answers ${answer.status}`);
    return answer;
}

async function main() {
    fs.rmSync(OUT, { recursive: true, force: true });
    fs.mkdirSync(OUT, { recursive: true });
    const taken = {};
    for (const { file, number, from } of others(await (await get(ASK)).json())) {
        const picture = Buffer.from(await (await get(from)).arrayBuffer());
        for (const width of [480, 768]) await sharp(picture).resize(width).webp({ quality: 82 }).toFile(path.join(OUT, `${file}-${number}-${width}.webp`));
        taken[file] = number;
    }
    fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify(taken));
    const names = Object.entries(taken).map(([file, number]) => `${file} (${number})`);
    console.log(`Roblox pictures: ${names.length ? `taken from Roblox for ${names.join(', ')}` : 'our copies show what Roblox shows'}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    await main().catch((error) => console.log(`Roblox pictures: our copies stay (${error.message}).`));
}
