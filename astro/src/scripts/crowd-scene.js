// The preview of a "human vs" page (build only, scripts/images/build-cards.mjs): a hundred men in the arena against one animal.
// The men are the site's own outline of a man, without a face.
import { PREVIEW, backdrop, goldTag, title } from './card-scenes.js';

const GOLD = '#f6b400';

// A hundred, shoulder to shoulder.
export const CROWD = [24, 22, 20, 18, 16]; // from the back row to the front one
// The plain blue shape as it is on the site, only darker the farther back he stands.
function inRow(man, depth, h) {
    const sprite = document.createElement('canvas');
    sprite.width = Math.ceil(h * man.width / man.height);
    sprite.height = Math.ceil(h);
    const one = sprite.getContext('2d');
    one.drawImage(man, 0, 0, sprite.width, sprite.height);
    one.globalCompositeOperation = 'source-atop';
    one.fillStyle = `rgba(12,9,12,${0.66 - depth * 0.14})`;
    one.fillRect(0, 0, sprite.width, sprite.height);
    return sprite;
}

// The arena with the hundred men in it: the same on every picture, so the build draws it once.
function stands(man, wall, S) {
    const { w: W, h: H } = PREVIEW;
    const scene = document.createElement('canvas');
    scene.width = W;
    scene.height = H;
    const bg = scene.getContext('2d');
    backdrop(bg, W, H, S, { tier: 's', arena: true, glowX: 0.76, glowY: 0.6 });
    if (wall) {
        const scale = Math.max(W / wall.width, H / wall.height), w = wall.width * scale, h = wall.height * scale;
        bg.drawImage(wall, (W - w) / 2, (H - h) * 0.7, w, h);
        const shade = bg.createLinearGradient(0, 0, 0, H);
        shade.addColorStop(0, 'rgba(8,6,5,0.82)');
        shade.addColorStop(0.34, 'rgba(8,6,5,0.3)');
        shade.addColorStop(1, 'rgba(8,6,5,0.5)');
        bg.fillStyle = shade;
        bg.fillRect(0, 0, W, H);
        bg.fillStyle = GOLD;
        bg.fillRect(0, 0, W, 10);
    }
    bg.shadowColor = 'rgba(0,0,0,0.6)';
    bg.shadowBlur = 7;
    bg.shadowOffsetX = 3;
    CROWD.forEach((men, depth) => {
        const h = 204 + depth * 21, sprite = inRow(man, depth, h);
        const from = 30 + depth * 4, to = 660 - depth * 10 - sprite.width, foot = 418 + depth * 27;
        for (let i = 0; i < men; i += 1) {
            // No two stand alike: a little taller, a little to the side. The same on every build.
            const odd = ((i * 7 + depth * 5) % 9) / 9, tall = h * (0.95 + odd * 0.1), x = from + (to - from) * i / (men - 1) + (odd - 0.5) * 9;
            bg.drawImage(sprite, x, foot - tall + (odd - 0.5) * 5, sprite.width * tall / h, tall);
        }
    });
    bg.shadowColor = 'transparent';
    if (S.logo) bg.drawImage(S.logo, 40, 40, 56, 56);
    return scene;
}

// `animal`: its cutout without an empty margin. `S`: what sceneArt() loads.
export function drawCrowdPreview(ctx, { words, tag }, { man, wall, animal }, S) {
    const { w: W } = PREVIEW;
    S.stands ||= stands(man, wall, S);
    ctx.drawImage(S.stands, 0, 0);
    if (animal) {
        const scale = Math.min(480 / animal.width, 414 / animal.height), w = animal.width * scale, h = animal.height * scale, x = 910 - w / 2, y = 542 - h;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.filter = 'blur(12px)';
        ctx.beginPath();
        ctx.ellipse(910, 534, w * 0.45, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.drawImage(animal, x, y, w, h);
    }
    title(ctx, words, W / 2 + 28, 116, 98, W - 236);
    goldTag(ctx, S, tag, W / 2, 573, 38);
}
