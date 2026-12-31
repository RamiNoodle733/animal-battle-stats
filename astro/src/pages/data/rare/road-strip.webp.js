// One low-priority thumbnail for the full trip. Keep the original tiles untouched
// and the image bytes out of the HTML that has to arrive before the first tap.
import sharp from 'sharp';
import { resolve } from 'node:path';
import map from '../../../../../images/road/road.json';

export async function GET() {
    const width = 192;
    const y = (up) => Math.round((map.height - up) * width / map.width);
    const parts = await Promise.all(map.tiles.map(async ([file, foot, tall]) => ({
        input: await sharp(resolve('images/road', file)).resize(width, y(foot) - y(foot + tall), { fit: 'fill' }).png().toBuffer(),
        top: y(foot + tall), left: 0
    })));
    const strip = await sharp({ create: { width, height: y(0), channels: 3, background: '#111' } })
        .composite(parts).webp({ quality: 86 }).toBuffer();
    return new Response(strip, { headers: { 'Content-Type': 'image/webp' } });
}
