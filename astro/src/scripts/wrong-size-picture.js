import { personOf } from '../lib/line-up.mjs';
import { picture } from '../lib/size-html.mjs';
import { fit } from '../lib/wrong-size-fit.mjs';

const load = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
});

export async function draw({ one, factor, caption }, translate) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 1350 });
    const ctx = canvas.getContext('2d');
    const big = (size) => translate ? `900 ${size}px system-ui, sans-serif` : `900 ${size}px "Big Shoulders Display"`;
    const [person, animal] = await Promise.all([load('/images/human/human.svg'), load(picture(one, one.widths.at(-1))), document.fonts.load(big(100), 'Wrong Size')]);
    ctx.fillStyle = '#15110e';
    ctx.fillRect(0, 0, 1080, 1350);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    const words = translate ? [...caption] : ('I ' + caption).split(' ');
    let lines, size = 116;
    do {
        ctx.font = big(size);
        lines = [''];
        for (const word of words) {
            const line = (lines.at(-1) + (translate ? '' : ' ') + word).trim();
            if (ctx.measureText(line).width > 970) lines.push(word);
            else lines[lines.length - 1] = line;
        }
        if (lines.length <= 3) break;
        size -= 4;
    } while (size > 48);
    lines.forEach((line, i) => ctx.fillText(line, 540, 224 + (i - (lines.length - 1) / 2) * size, 970));

    // As on the stage: turn around the photo centre inside the measured box, then face left.
    const ref = personOf(), { x, right, scale } = fit(1000, 720, ref, one, factor);
    const w = one.w * scale * factor, h = one.h * scale * factor;
    const [left, top, wide, high] = one.img;
    ctx.drawImage(person, 40 + x - ref.w * scale / 2, 1120 - ref.h * scale, ref.w * scale, ref.h * scale);
    ctx.save();
    ctx.translate(40 + right, 1120);
    ctx.scale(one.left ? 1 : -1, 1);
    ctx.translate((left + wide / 2 - .5) * w, (top + high / 2 - 1) * h);
    ctx.rotate(one.turn * Math.PI / 180);
    ctx.drawImage(animal, -wide * w / 2, -high * h / 2, wide * w, high * h);
    ctx.restore();
    ctx.font = big(56);
    if (translate) ctx.fillText('animalbattlestats.com/ja/wrong-size', 540, 1230, 1000);
    else ctx.fillText('animalbattlestats.com/wrong-size', 540, 1230);
    if (one.credit) {
        ctx.font = '500 24px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#c3c7ce';
        ctx.fillText(one.credit, 540, 1286, 1000);
        ctx.fillText(translate ? translate('Source and terms at {url}', { url: 'animalbattlestats.com/credits' }) : 'Source and terms at animalbattlestats.com/credits', 540, 1320);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .92));
    if (!blob) throw Error('Could not save the picture');
    return new File([blob], translate ? translate('Wrong Size') + '.jpg' : 'wrong-size.jpg', { type: 'image/jpeg' });
}
