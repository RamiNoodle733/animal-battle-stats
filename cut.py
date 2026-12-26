import io, json, sys, time, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from pymatting.foreground.estimate_foreground_ml import estimate_foreground_ml
from rembg import new_session, remove
from scipy import ndimage
Image.MAX_IMAGE_PIXELS = None
part, parts = int(sys.argv[1]), int(sys.argv[2])
picks = json.loads(Path('picks.json').read_text(encoding='utf8'))[part::parts]
out = Path('out'); out.mkdir(exist_ok=True); fine = new_session('birefnet-general-lite'); quick = new_session('u2net')

def main_piece(alpha, keep=0.02):
    # The biggest piece and whatever belongs to it: a horn or a foot that a thin gap cut off.
    solid = alpha > 0.35
    labels, n = ndimage.label(ndimage.binary_dilation(solid, iterations=2))
    if not n: return alpha
    sizes = ndimage.sum(solid, labels, range(1, n + 1)); big = int(np.argmax(sizes)) + 1
    near = ndimage.binary_dilation(labels == big, iterations=max(4, alpha.shape[1] // 90))
    good = [i + 1 for i, s in enumerate(sizes) if i + 1 == big or (s > keep * sizes[big - 1] and near[labels == i + 1].any())]
    return np.where(ndimage.binary_dilation(np.isin(labels, good), iterations=3), alpha, 0)

done = []
for pick in picks:
    data = None
    for attempt in range(7):
        try:
            data = urllib.request.urlopen(urllib.request.Request(pick['url'], headers={'User-Agent': 'photo-cutout/1.0'}), timeout=120).read(); break
        except Exception as error: print(pick['slug'], error, flush=True); time.sleep(8 * (attempt + 1))
    if data is None: print('MISSING', pick['slug'], flush=True); continue
    try:
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB'); w, h = image.size
        l, t, r, b = pick.get('crop') or [0, 0, 1, 1]; image = image.crop((int(l * w), int(t * h), int(r * w), int(b * h)))
        small = image.copy(); small.thumbnail((1000, 1000), Image.LANCZOS)
        first = main_piece(np.asarray(remove(small, session=quick, only_mask=True), dtype=np.float32) / 255); ys, xs = np.where(first > 0.3)
        if len(xs):
            s = image.width / small.width; x0, x1, y0, y1 = xs.min() * s, xs.max() * s, ys.min() * s, ys.max() * s; m = 0.14 * max(x1 - x0, y1 - y0)
            image = image.crop((int(max(0, x0 - m)), int(max(0, y0 - m)), int(min(image.width, x1 + m)), int(min(image.height, y1 + m))))
        image.thumbnail((1500, 1500), Image.LANCZOS)
        alpha = main_piece(np.asarray(remove(image, session=fine, only_mask=True, post_process_mask=False).convert('L').resize(image.size), dtype=np.float32) / 255)
        alpha = np.clip((alpha - 0.06) / 0.88, 0, 1); rgb = np.asarray(image, dtype=np.float64) / 255
        color = estimate_foreground_ml(rgb, alpha.astype(np.float64))
        ys, xs = np.where(alpha > 0.05); box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
        cut = Image.fromarray(np.dstack([np.clip(color, 0, 1) * 255, alpha * 255]).astype(np.uint8), 'RGBA').crop(box)
        edge = [bool(xs.min() <= 1), bool(ys.min() <= 1), bool(xs.max() >= image.width - 2), bool(ys.max() >= image.height - 2)]
        cut.save(out / f"{pick['slug']}.png"); done.append((pick['slug'], cut, edge, image.size)); print(pick['slug'], image.size, cut.size, edge, flush=True)
    except Exception as error: print('FAILED', pick['slug'], repr(error), flush=True)
W, H = 300, 230; sheet = Image.new('RGB', (W * 5, H * ((len(done) + 4) // 5)), (74, 56, 42)); draw = ImageDraw.Draw(sheet)
for i, (slug, cut, edge, _) in enumerate(done):
    x, y = (i % 5) * W, (i // 5) * H; small = cut.copy(); small.thumbnail((W - 14, H - 34), Image.LANCZOS); sheet.paste(small, (x + (W - small.width) // 2, y + 26 + (H - 34 - small.height) // 2), small)
    draw.text((x + 5, y + 5), f"{slug}  {cut.width}x{cut.height}{'  CUT AT ' + ''.join(n for n, e in zip('LTRB', edge) if e) if any(edge) else ''}", fill=(255, 220, 120))
sheet.save(out / f'sheet-{part}.jpg', quality=90)
