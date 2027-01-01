// node scripts/images/build-rare-road-ja.mjs
// Turn the opening stretch of the real map east, with the jeep on the straight.
import sharp from 'sharp';
import map from '../../images/road/road.json' with { type: 'json' };

const folder = 'images/road/';
const from = 1054, width = 1200, height = 630;
const tiles = map.tiles.filter(([, foot, tall]) => foot < from + width && foot + tall > from);
const road = await sharp({ create: { width: map.width, height: width, channels: 3, background: 'black' } })
    .composite(await Promise.all(tiles.map(async ([file, foot, tall]) => ({
        input: await sharp(folder + file).extract({
            left: 0, width: map.width, top: Math.max(0, foot + tall - from - width),
            height: Math.min(foot + tall, from + width) - Math.max(foot, from)
        }).png().toBuffer(),
        left: 0, top: Math.max(0, from + width - foot - tall)
    })))).png().toBuffer();
const car = await sharp(folder + 'car.webp').rotate(90).resize(160).png().toBuffer();
await sharp(road).rotate(90).resize(width, height)
    .composite([{ input: car, left: 280, top: 271 }])
    .jpeg({ quality: 89 }).toFile(folder + 'preview-ja.jpg');
