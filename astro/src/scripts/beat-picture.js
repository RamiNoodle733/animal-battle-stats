// The picture of somebody's list (scripts/beat-animals.js): their five tiers with the real photos, one line about them, the address. Nobody is drawn on
// it. Made for a phone and a group chat: 1080 × 1350.
import { SIZE, TIERS } from '../lib/beat.mjs';
import { picture } from '../lib/size-html.mjs';

const [WIDE, HIGH] = [1080, 1350];
const load = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });

export async function draw({ animals, picks, result, say }) {
    const canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH });
    const ctx = canvas.getContext('2d');
    const big = (size) => `900 ${size}px "Big Shoulders Display"`, plain = (size, weight = 600) => `${weight} ${size}px Inter, system-ui, sans-serif`;
    await Promise.all([document.fonts.load(big(90), 'ANIMALS'), document.fonts.load(plain(40), 'you')]);
    const photos = await Promise.all(animals.map((one) => load(picture(one, one.widths.find((width) => width >= 256) || one.widths.at(-1)))));
    const styles = getComputedStyle(document.documentElement);
    const color = (name) => styles.getPropertyValue(name).trim();
    const text = (words, x, y, font, fill, align = 'center') => { ctx.font = font; ctx.fillStyle = fill; ctx.textAlign = align; ctx.fillText(words, x, y); return ctx.measureText(words).width; };

    ctx.fillStyle = '#15110e';
    ctx.fillRect(0, 0, WIDE, HIGH);
    text('Animals I could beat in a fight', WIDE / 2, 98, big(86), '#fff');

    // The five tiers share what's between the title and the verdict; a full tier gets a second line of animals.
    const [left, label, top, bottom, gap, across] = [30, 214, 128, 1014, 8, 6];
    const some = TIERS.map((_, tier) => [...picks].flatMap((pick, index) => (Number(pick) === tier ? [index] : [])));
    const lines = some.map((list) => Math.max(1, Math.ceil(list.length / across)));
    const all = lines.reduce((sum, one) => sum + one, 0);
    const line = Math.min(176, (bottom - top - gap * 4) / all);
    let y = top;
    for (const [tier, list] of some.entries()) {
        const high = lines[tier] * line, wide = WIDE - left * 2;
        ctx.fillStyle = '#241d18';
        ctx.fillRect(left, y, wide, high);
        ctx.fillStyle = color(`--tier-${TIERS[tier].id}`) || '#888';
        ctx.fillRect(left, y, label, high);
        text(TIERS[tier].name, left + label / 2, y + high / 2 + 16, big(TIERS[tier].name.length > 8 ? 46 : 52), '#17110a');
        const cell = (wide - label - 12) / across;
        for (const [at, index] of list.entries()) {
            const [x, up] = [left + label + 6 + (at % across) * cell, y + Math.floor(at / across) * line], img = photos[index];
            const room = [cell - 10, line - 42], fits = Math.min(room[0] / img.naturalWidth, room[1] / img.naturalHeight);
            const [w, h] = [img.naturalWidth * fits, img.naturalHeight * fits];
            ctx.drawImage(img, x + (cell - w) / 2, up + 6 + (room[1] - h) / 2, w, h);
            const by = result.off[index];
            text(String(animals[index].wins), x + cell / 2, up + line - 9, big(30), by > 0 ? '#ff8a80' : by < 0 ? '#8cc8ff' : '#cfd3da');
        }
        y += high + gap;
    }
    text('How many of 100 fights I’d win. Red: too brave. Blue: too shy.', WIDE / 2, y + 32, plain(30, 500), '#c3c7ce');

    // One line about them, and where it's from.
    ctx.font = big(142);
    const number = `${say.big}%`, first = ctx.measureText(number).width;
    ctx.font = big(92);
    const second = ctx.measureText(say.word).width, start = (WIDE - first - 22 - second) / 2;
    text(number, start, 1184, big(142), '#ffd34d', 'left');
    text(say.word, start + first + 22, 1184, big(92), '#fff', 'left');
    text(say.line, WIDE / 2, 1243, plain(40), '#fff');
    text(`I said I’d beat ${result.said} of ${SIZE}. The numbers say ${result.real}.`, WIDE / 2, 1288, plain(29, 500), '#b4b8c0');
    text('animalbattlestats.com/beat', WIDE / 2, 1334, big(42), '#ffd34d');
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .9));
    return new File([blob], 'animals-i-could-beat.jpg', { type: 'image/jpeg' });
}
