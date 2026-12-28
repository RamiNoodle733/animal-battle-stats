import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { PRIZE } from '../../astro/src/lib/prize.mjs';

const [, , look, folder] = process.argv;
if (!folder || !['smooth', 'metal', 'amber'].includes(look)) throw Error('Usage: pick-prize.mjs LOOK FOLDER');
const root = new URL('../../', import.meta.url);
const files = [];
for (const [name, { full, small }] of Object.entries(PRIZE)) {
    const source = join(folder, look, name + '.webp');
    const preview = await sharp(await readFile(source)).resize(96, 96, { fit: 'inside' }).webp().toBuffer();
    files.push({ source, preview, full, small });
}
await mkdir(new URL('images/ui/prize/', root), { recursive: true });
for (const { source, preview, full, small } of files) {
    await copyFile(source, new URL('.' + full, root));
    await writeFile(new URL('.' + small, root), preview);
}
