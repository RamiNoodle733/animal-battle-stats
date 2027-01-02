import copy from '../../../data/tongues/small/ja-mid.json';

const width = 900, height = 1200, cqw = width / 100;
const font = size => `700 ${size}px "Hiragino Mincho ProN", "Yu Mincho", serif`;

export function fitSize(text, size, limit, measure) {
    while (size > 1 && measure(text, size) > limit) size--;
    return size;
}

export function remarkLines(text, limit, measure) {
    const chars = [...text];
    if (chars.length < 2 || measure(text) <= limit) return [text];
    const cuts = chars.slice(0, -1).map((_, i) => i + 1);
    const breaks = cuts.filter(i => /[、。]/.test(chars[i - 1]));
    let best, smallest = Infinity;
    for (const i of breaks.length ? breaks : cuts) {
        const pair = [chars.slice(0, i).join(''), chars.slice(i).join('')];
        const widest = Math.max(measure(pair[0]), measure(pair[1]));
        if (widest < smallest) { best = pair; smallest = widest; }
    }
    return best;
}

function load(src) {
    return new Promise((resolve, reject) => {
        const url = new URL(src, location.href);
        if (url.origin !== location.origin) { reject(new Error()); return; }
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url.href;
    });
}

function background(node) {
    return node.style.backgroundImage.match(/^url\(["']?([^"')]+)["']?\)$/)[1];
}

export async function pictureOf(result, photoUrl) {
    const article = document.querySelector('.jm article');
    const [paper, seal, photo] = await Promise.all([
        load(background(article)), load(background(article.querySelector('[data-stamp]'))), load(photoUrl)
    ]);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    // Inside the page it knows that it's Japanese. Otherwise some phones draw the Chinese shapes of these letters.
    canvas.style.display = 'none';
    article.append(canvas);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(paper, 0, 0, width, height);
    ctx.fillStyle = '#40230f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    function measure(text, size) {
        ctx.font = font(size);
        return ctx.measureText(text).width;
    }
    function label(text, size, y, x = width / 2, spacing = 0) {
        ctx.font = font(size);
        ctx.letterSpacing = spacing * size + 'px';
        ctx.fillText(text, x, y);
        ctx.letterSpacing = '0px';
    }

    const nameSize = fitSize(result.name, 6 * cqw, .8 * width, measure);
    const limit = .81 * width, remarkSize = 4.25 * cqw;
    const lines = remarkLines(result.line, limit, text => measure(text, remarkSize));
    const lineSize = Math.min(...lines.map(line => fitSize(line, remarkSize, limit, measure)));

    // Mirror the article's space-between layout. Both vertical margins use the paper width.
    const portrait = .28 * height;
    const rows = [7 * cqw * 1.3, portrait, nameSize * 1.3, 16 * cqw * 1.06,
        5.5 * cqw * 1.15, 4.2 * cqw * 1.3];
    if (result.later) rows.push(3.6 * cqw * 1.3);
    rows.push(lines.length * lineSize * 1.3, 3.8 * cqw * 1.4);
    const gap = (height - .19 * width - rows.reduce((sum, h) => sum + h, 0)) / (rows.length - 1);
    let top = .1 * width;
    function next() {
        const h = rows.shift();
        const middle = top + h / 2;
        top += h + gap;
        return middle;
    }

    label(copy.award, 7 * cqw, next(), width / 2, .11);
    const y = next(), box = .8 * width;
    const scale = Math.min(.61 * box / photo.naturalWidth, portrait / photo.naturalHeight);
    const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
    // As on the page: 8% from the left and 61% wide, so the seal next to it stays readable.
    ctx.drawImage(photo, width / 2 + (.08 + .61 / 2 - .5) * box - w / 2, y - h / 2, w, h);
    const side = .26 * box;
    ctx.save();
    ctx.translate(width / 2 + .47 * box - side / 2, y + .43 * portrait - side / 2);
    ctx.rotate(-13 * Math.PI / 180);
    ctx.drawImage(seal, -side / 2, -side / 2, side, side);
    ctx.fillStyle = '#b51f11';
    label(result.seal, 4.4 * cqw, 0, 0);
    ctx.restore();

    label(result.name, nameSize, next());
    const score = result.percent + '%', scoreY = next(), space = 3 * cqw;
    const titleWidth = measure(copy.average, 6.5 * cqw), scoreWidth = measure(score, 16 * cqw);
    label(copy.average, 6.5 * cqw, scoreY, (width - scoreWidth - space) / 2);
    label(score, 16 * cqw, scoreY, (width + titleWidth + space) / 2);
    label(result.record, 5.5 * cqw, next());
    label(result.rank, 4.2 * cqw, next());
    if (result.later) label(copy.later, 3.6 * cqw, next());
    const lineY = next();
    lines.forEach((line, i) => label(line, lineSize, lineY + (i - (lines.length - 1) / 2) * lineSize * 1.3));
    label(article.querySelector('footer').textContent, 3.8 * cqw, next(), width / 2, .04);
    canvas.remove();

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .9));
    if (!blob?.size || blob.type !== 'image/jpeg') throw new Error();
    return new File([blob], 'heikindo.jpg', { type: blob.type });
}
