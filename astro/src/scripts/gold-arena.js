import { WIN_KEEP } from '../lib/win-keep.mjs';

const loading = new WeakMap();

async function swap(stage) {
    const pictures = ['land', 'water'].map(arena => {
        const picture = stage.querySelector('.xd-' + arena);
        const url = '/images/games/extreme-diff/gold-' + arena;
        return { source: picture?.querySelector('source'), img: picture?.querySelector('img'), small: url + '-800.webp', wide: url + '.webp' };
    });
    if (pictures.some(({ source, img }) => !source || !img)) return;
    const mobile = matchMedia(pictures[0].source.media);
    // Keep the originals on screen through both decodes, even if the device
    // turns while the images are downloading.
    while (stage.isConnected) {
        const narrow = mobile.matches;
        const ready = pictures.map(({ small, wide }) => {
            const preload = new Image();
            preload.src = narrow ? small : wide;
            return preload;
        });
        await Promise.all(ready.map(image => image.decode()));
        if (!stage.isConnected || pictures.some(({ img, source }) => !stage.contains(img) || !stage.contains(source))) return;
        if (narrow !== mobile.matches) continue;
        for (const { source, img, small, wide } of pictures) {
            source.srcset = small;
            img.src = wide;
        }
        stage.dataset.gold = '';
        return;
    }
}

export async function goldArena(stage) {
    if (!WIN_KEEP || !stage?.isConnected || stage.hasAttribute('data-gold')) return;
    if (!loading.has(stage)) loading.set(stage, swap(stage).catch(() => { /* Keep both original scenes. */ }).finally(() => loading.delete(stage)));
    return loading.get(stage);
}
