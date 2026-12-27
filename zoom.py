# For every animal: the free, credited photo the site already names, two places on the animal to start from, and six looks from close to whole.
import io, json, sys, time, urllib.parse, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from rembg import new_session, remove
from scipy import ndimage
Image.MAX_IMAGE_PIXELS = None
part, parts = int(sys.argv[1]), int(sys.argv[2])
picks = json.loads(Path('picks.json').read_text(encoding='utf8'))[part::parts]
for d in ('out/z', 'out/p', 'out/sheets'): Path(d).mkdir(parents=True, exist_ok=True)
session = new_session('birefnet-general-lite')
LOOKS, FW, FH = 6, 800, 600

def main_piece(alpha):
    labels, n = ndimage.label(ndimage.binary_dilation(alpha > 0.4, iterations=2))
    if not n: return alpha > 2
    sizes = ndimage.sum(alpha > 0.4, labels, range(1, n + 1))
    return (labels == int(np.argmax(sizes)) + 1) & (alpha > 0.5)

def fetch(title):
    url = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + urllib.parse.quote(title.replace(' ', '_'))
    for attempt in range(6):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'photo-crops/1.0'}), timeout=150).read()
        except Exception as error:
            print(title, error, flush=True); wait = getattr(error, 'headers', None) and error.headers.get('Retry-After'); time.sleep(min(600, int(wait))) if wait and str(wait).isdigit() else time.sleep(8 * (attempt + 1))

meta, rows = {}, []
for pick in picks:
    slug = pick['slug']; began = time.time()
    try:
        data = fetch(pick['title'])
        if data is None: print('MISSING', slug, flush=True); continue
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
        if max(image.size) > 9000: image.thumbnail((9000, 9000), Image.LANCZOS)
        W, H = image.size; small = image.copy(); small.thumbnail((1024, 1024), Image.LANCZOS); k = W / small.width
        mask = main_piece(np.asarray(remove(small, session=session, only_mask=True).convert('L').resize(small.size), dtype=np.float32) / 255)
        ys, xs = np.where(mask)
        if not len(xs): print('NO ANIMAL', slug, flush=True); continue
        x0, x1, y0, y1 = xs.min() * k, xs.max() * k, ys.min() * k, ys.max() * k; bw, bh = x1 - x0, y1 - y0
        w6 = min(W, H * 4 / 3, max(bw, bh * 4 / 3) * 1.12); h6 = w6 * .75
        if w6 < 1300: print('SMALL', slug, int(w6), flush=True); continue
        cx = min(max((x0 + x1) / 2, w6 / 2), W - w6 / 2); cy = min(max((y0 + y1) / 2 if bh <= h6 else y0 + .44 * h6, h6 / 2), H - h6 / 2)      # taller than the cut: hold on to the head
        w1 = max(.1 * w6, 300); h1 = w1 * .75
        filled = ndimage.uniform_filter(mask.astype(np.float32), size=(max(1, int(h1 / k)), max(1, int(w1 / k))))
        seen = []
        for y in np.arange(cy - h6 / 2 + h1 / 2, cy + h6 / 2 - h1 / 2 + 1, h1 / 2.5):
            for x in np.arange(cx - w6 / 2 + w1 / 2, cx + w6 / 2 - w1 / 2 + 1, w1 / 2.5):
                sy, sx = int(min(mask.shape[0] - 1, y / k)), int(min(mask.shape[1] - 1, x / k))
                if filled[sy, sx] < .985: continue
                crop = image.crop((int(x - w1 / 2), int(y - h1 / 2), int(x + w1 / 2), int(y + h1 / 2)))
                tile = np.asarray(crop.resize((160, 120), Image.BOX), dtype=np.float32); grey = tile.mean(axis=2)
                mean = grey.mean()
                if mean < 28 or mean > 232: continue
                coarse = float((ndimage.gaussian_filter(grey, 2) - ndimage.gaussian_filter(grey, 14)).std()); fine = float((grey - ndimage.gaussian_filter(grey, 1.2)).std())
                tint = float(np.abs(tile - tile.mean(axis=(0, 1))).mean())
                score = min(coarse, 26) / 26 + min(fine, 9) / 9 + min(tint, 40) / 60
                if fine < 1.4: score -= 1.2      # not sharp there
                seen.append((score, x, y))
        if not seen: print('NO PLACE', slug, flush=True); continue
        seen.sort(reverse=True); a = seen[0]; reach = .33 * max(bw, bh)
        far = [s for s in seen if (s[1] - a[1]) ** 2 + (s[2] - a[2]) ** 2 > reach ** 2]
        starts = {'a': a, **({'b': far[0]} if far else {})}
        tiles = []; meta[slug] = {'size': [W, H], 'w6': round(w6), 'w1': round(w1), 'whole': bool(bw <= w6 * 1.02 and bh <= h6 * 1.02), 'starts': {}}
        for name, (score, x, y) in starts.items():
            q = w1 / w6; fx, fy = (x - cx * q) / (1 - q), (y - cy * q) / (1 - q)
            meta[slug]['starts'][name] = {'x': round((fx - (cx - w6 / 2)) / w6, 4), 'y': round((fy - (cy - h6 / 2)) / h6, 4), 'r': round((w6 / w1) ** (1 / (LOOKS - 1)), 4), 's': round(score, 2)}
            for look in range(LOOKS):
                w = w1 * (w6 / w1) ** (look / (LOOKS - 1)); h = w * .75; mx, my = fx + (cx - fx) * w / w6, fy + (cy - fy) * w / w6
                view = image.resize((FW, FH), Image.LANCZOS, box=(max(0, mx - w / 2), max(0, my - h / 2), min(W, mx + w / 2), min(H, my + h / 2)))
                if look < LOOKS - 1 or name == 'a': view.save(f'out/z/{slug}-{name if look < LOOKS - 1 else "x"}{look + 1}.webp', quality=66, method=6)
                if look < 3: tiles.append((name + str(look + 1), view.resize((200, 150), Image.LANCZOS)))
                if look == LOOKS - 1 and name == 'a': last = view.resize((200, 150), Image.LANCZOS)
            pw = min(w1 * 1.3, W, H * 1200 / 630); ph = pw * 630 / 1200; px, py = min(max(x, pw / 2), W - pw / 2), min(max(y, ph / 2), H - ph / 2)
            image.resize((1200, 630), Image.LANCZOS, box=(px - pw / 2, py - ph / 2, px + pw / 2, py + ph / 2)).save(f'out/p/{slug}-{name}.jpg', quality=80, optimize=True, progressive=True)
        rows.append((slug, pick['name'], tiles, last)); print(slug, image.size, 'w1', round(w1), 'w6', round(w6), 'places', len(seen), f'{time.time() - began:.0f}s', flush=True)
    except Exception as error: print('FAILED', slug, repr(error), flush=True)
    time.sleep(1)
font = ImageFont.load_default(17)
for at in range(0, len(rows), 8):
    page = rows[at:at + 8]; sheet = Image.new('RGB', (7 * 204, len(page) * 178), (17, 17, 17)); draw = ImageDraw.Draw(sheet)
    for i, (slug, name, tiles, last) in enumerate(page):
        y = i * 178; draw.text((4, y + 2), f'{name}   [{slug}]', fill=(255, 211, 77), font=font)
        for j, (label, tile) in enumerate(tiles + [('all', last)]):
            x = (j if label != 'all' else 6) * 204; sheet.paste(tile, (x, y + 24)); draw.rectangle((x, y + 24, x + 30, y + 44), fill=(0, 0, 0)); draw.text((x + 3, y + 24), label, fill=(255, 255, 255), font=font)
    sheet.save(f'out/sheets/{part}-{at // 8 + 1:02d}.jpg', quality=84)
Path('out/meta.json').write_text(json.dumps(meta)); print('done', len(meta), 'of', len(picks))
