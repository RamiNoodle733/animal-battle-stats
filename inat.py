# CC0 photos of wild animals whose species other people have confirmed (iNaturalist), best 16 per animal on one sheet
import io, json, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from rembg import new_session, remove
from scipy import ndimage
part, parts = int(sys.argv[1]), int(sys.argv[2]); out = Path('out'); out.mkdir(exist_ok=True); began = time.time()
names = json.loads(Path('names.json').read_text(encoding='utf8')); mine = sorted(names)[part::parts]; quick = new_session('u2netp')
SKIP = {19, 23, 25, 26, 27, 28, 29, 30, 31, 32, 35, 3, 4, 5, 6, 7, 8, 16}  # dead, tracks, bones, eggs, young ones
def get(url, tries=6, timeout=60):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'photo-finder/1.0 (free animal photos)'}), timeout=timeout).read()
        except Exception as e:
            if i == tries - 1: raise
            time.sleep(3 * (i + 1))
def ask(taxon, grade, page):
    q = {**({'without_taxon_id': 47144} if taxon.startswith('Canis') else {}), 'taxon_name': taxon, 'photo_license': 'cc0', 'per_page': 200, 'page': page, 'order_by': 'votes'}
    q.update({'quality_grade': 'research'} if grade == 'wild' else {'captive': 'true'})
    time.sleep(1.1); return json.loads(get('https://api.inaturalist.org/v1/observations?' + urllib.parse.urlencode(q)))
def commons(q):
    return [row for start in (0, 50, 100) for row in commons50(q, start)]
def commons50(q, start):
    u = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'query', 'format': 'json', 'generator': 'search', 'gsrnamespace': 6, 'gsrlimit': 50, 'gsroffset': start, 'gsrsearch': q + ' haslicense:unrestricted filetype:bitmap filew:>900', 'prop': 'imageinfo', 'iiprop': 'size|url|extmetadata', 'iiurlwidth': 960, 'iiextmetadatafilter': 'LicenseShortName|Artist|ImageDescription'})
    for i in range(6):
        d = json.loads(get(u))
        if 'error' not in d: break
        time.sleep(5 * (i + 1))
    out = []
    for p in d.get('query', {}).get('pages', {}).values():
        if not p.get('imageinfo'): continue
        f = p['imageinfo'][0]; m = f.get('extmetadata', {}); lic = m.get('LicenseShortName', {}).get('value', '')
        if not re.match(r'(cc0|public domain|pd|no restrictions)', lic, re.I): continue
        text = lambda k: re.sub(r'<[^>]+>', '', m.get(k, {}).get('value', '')).strip()[:200]
        out.append({'name': p['title'][5:], 'url': f['url'], 'thumbUrl': f['thumburl'], 'width': f['width'], 'height': f['height'], 'license': lic, 'artist': text('Artist') or 'Unknown photographer', 'sourcePage': f['descriptionurl'], 'description': text('ImageDescription'), 'categories': 'commons'})
    return out
def photos(spec):
    taxon, rows, seen, users = spec['taxon'], [], set(), {}
    for q in spec['commons']:
        for row in commons(q):
            if row['url'] not in seen: seen.add(row['url']); rows.append(row)
    for grade in ('wild', 'kept'):
        if len(rows) >= 300: break
        for page in (1, 2):
            found = ask(taxon, grade, page)
            for o in found['results']:
                if {a.get('controlled_value_id') for a in o.get('annotations', [])} & SKIP: continue
                who = o['user'].get('name') or o['user']['login']
                for p in o.get('photos', [])[:3]:
                    size = p.get('original_dimensions') or {}
                    if p.get('license_code') != 'cc0' or p['id'] in seen or max(size.get('width') or 0, size.get('height') or 0) < 900 or users.get(who, 0) >= 25: continue
                    seen.add(p['id']); users[who] = users.get(who, 0) + 1
                    rows.append({'name': f"{o['taxon']['name']} {p['id']}", 'url': p['url'].replace('/square.', '/original.'), 'thumbUrl': p['url'].replace('/square.', '/large.'), 'width': size['width'], 'height': size['height'], 'license': 'CC0', 'artist': who, 'sourcePage': f"https://www.inaturalist.org/photos/{p['id']}", 'description': f"{o['taxon']['name']}, {o.get('place_guess') or ''}", 'categories': 'kept' if o.get('captive') else 'wild'})
            if found['total_results'] <= 200 * page or len(rows) > 400: break
    return rows[:400]
def look(row):
    try: im = ImageOps.exif_transpose(Image.open(io.BytesIO(get(row['thumbUrl'], 3, 40)))).convert('RGB'); im.thumbnail((640, 640), Image.LANCZOS); return row, im
    except Exception: return row, None
def score(row, im):
    a = np.asarray(remove(im, session=quick, only_mask=True), dtype=np.float32) / 255; h, w = a.shape; solid = a > 0.5; n = solid.sum()
    if n < 0.015 * h * w: return -1, a
    labels, k = ndimage.label(solid); sizes = ndimage.sum(solid, labels, range(1, k + 1)); main = labels == int(np.argmax(sizes)) + 1; whole = sizes.max() / n
    ys, xs = np.where(main); bw, bh = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1; share = max(bw / w, bh / h)
    edge = main[0].sum() / w + main[-1].sum() / w + main[:, 0].sum() / h + main[:, -1].sum() / h
    sure = ((a < 0.08) | (a > 0.92)).mean(); real = max(bw, bh) * max(row['width'], row['height']) / max(w, h)
    g = np.asarray(im.convert('L'), dtype=np.float32); lap = np.abs(ndimage.laplace(ndimage.gaussian_filter(g, 0.7))); crisp = lap[main].mean()
    s = 2.2 * min(share, 0.75) + 1.2 * whole + 2.0 * sure - 7 * min(edge, 0.5) + 0.9 * min(real / 1100, 1) + 0.9 * min(crisp / 9, 1) + (0.35 if bw > bh * 1.1 else 0) + 0.2 * min(g[main].mean() / 110, 1)
    return s, a
font = lambda size: ImageFont.load_default(size); W, H, COLS, PER = 196, 186, 8, 24; keep = {}
for slug in mine:
    if time.time() - began > 25 * 60: print('no time left for', slug); continue
    try: rows = photos(names[slug])
    except Exception as e: print('FAILED', slug, repr(e)); continue
    scored = []
    with ThreadPoolExecutor(12) as pool:
        for row, im in pool.map(look, rows):
            if im is not None: s, a = score(row, im); scored.append((s, row, im, a))
    scored.sort(key=lambda r: -r[0]); best, users = [], {}
    for r in scored:
        if users.get(r[1]['artist'], 0) < (12 if r[1]['categories'] == 'commons' else 4) and r[0] > 0: users[r[1]['artist']] = users.get(r[1]['artist'], 0) + 1; best.append(r)
        if len(best) == PER: break
    print(slug, names[slug], len(rows), 'photos', len(best), 'kept', round(time.time() - began), 's', flush=True)
    if not best: continue
    keep[slug] = {f'i{n + 1:02}': row for n, (_, row, _, _) in enumerate(best)}
    b = Image.new('RGB', (W * COLS, 22 + H * ((len(best) + COLS - 1) // COLS)), (10, 12, 18)); d = ImageDraw.Draw(b); d.text((6, 3), f'{slug}   ({names[slug]['taxon']})   from {len(rows)} wildlife photos', fill=(140, 230, 160), font=font(15))
    for n, (s, row, im, a) in enumerate(best):
        t = Image.new('RGB', (W - 4, H - 4), (96, 102, 116)); p = im.copy(); p.putalpha(Image.fromarray((a * 255).astype(np.uint8))); box = p.getchannel('A').point(lambda v: 255 if v > 60 else 0).getbbox(); p = p.crop(box) if box else p; p.thumbnail((W - 8, H - 62), Image.LANCZOS)
        t.paste(p, ((W - 4 - p.width) // 2, 46 + (H - 62 - p.height) // 2), p); o = im.copy(); o.thumbnail((104, 46)); t.paste(o, (W - 4 - o.width, 0)); e = ImageDraw.Draw(t)
        e.text((4, 2), f'#i{n + 1:02}', fill=(255, 255, 255), font=font(15)); e.text((4, 20), f"{row['width']}", fill=(170, 225, 255), font=font(11)); e.text((4, H - 17), f"{row['categories']}  {row['artist']}"[:30], fill=(255, 255, 255), font=font(10)); b.paste(t, ((n % COLS) * W + 2, 22 + (n // COLS) * H))
    b.save(out / f'{slug}.jpg', quality=86)
(out / f'inat-{part}.json').write_text(json.dumps(keep, indent=1))
