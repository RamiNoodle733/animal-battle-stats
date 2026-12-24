"""Turns the renders of build-extreme-diff-art.py into the files in images/games/extreme-diff/.

    python scripts/assets/export-extreme-diff-art.py <folder with land.png, water.png, logo.png> <font.ttf>

Colours the torch flames (Blender's film look washes them out), sizes the scenes and the
logo, and draws the link preview with one of the site's own animal cutouts (needs dist/).
A render that isn't in the folder stays as it is. After a new land.png also run
scripts/assets/build-share-pictures.cjs: those pictures show the arena too.
"""
import json
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

source, font_path = sys.argv[1], sys.argv[2]
out = 'images/games/extreme-diff/'


def light_flames(image):
    """Finds each washed-out flame, paints it yellow to red from its foot up, and adds a glow."""
    red, _, blue = image.split()
    band = Image.new('L', image.size, 0)
    ImageDraw.Draw(band).rectangle((0, 300, image.width, 440), fill=255)
    mask = ImageChops.multiply(red.point(lambda v: 255 if v > 205 else 0), blue.point(lambda v: 255 if v > 95 else 0))
    mask = ImageChops.multiply(mask, band)
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5))
    fire = Image.new('RGB', image.size)
    draw = ImageDraw.Draw(fire)
    columns = [x for x in range(image.width) if mask.crop((x, 0, x + 1, image.height)).getbbox()]
    groups = []
    for x in columns:
        if groups and x - groups[-1][1] < 12:
            groups[-1][1] = x
        else:
            groups.append([x, x])
    for x0, x1 in groups:
        top, bottom = (lambda box: (box[1], box[3]))(mask.crop((x0, 0, x1 + 1, image.height)).getbbox())
        for y in range(top, bottom):
            t = (bottom - y) / max(1, bottom - top)
            stops = [(0, (255, 244, 178)), (0.4, (255, 190, 56)), (0.75, (255, 112, 16)), (1, (214, 48, 6))]
            for (a, low), (b, high) in zip(stops, stops[1:]):
                if a <= t <= b:
                    k = (t - a) / (b - a)
                    draw.line((x0, y, x1, y), fill=tuple(round(p + (q - p) * k) for p, q in zip(low, high)))
                    break
    soft = mask.filter(ImageFilter.GaussianBlur(1.2))
    lit = Image.composite(fire, image, soft)
    halo = Image.composite(Image.new('RGB', image.size, (255, 120, 24)), Image.new('RGB', image.size), mask).filter(ImageFilter.GaussianBlur(26))
    return ImageChops.screen(lit, halo.point(lambda v: min(255, int(v * 1.5))))


def rendered(name):
    return Image.open(f'{source}/{name}.png') if os.path.exists(f'{source}/{name}.png') else None


land, water, logo = (rendered(name) for name in ('land', 'water', 'logo'))
land = light_flames(land.convert('RGB')) if land else None
for name, image in (('land', land), ('water', water and water.convert('RGB'))):
    if image:
        image.save(f'{out}{name}.webp', quality=80, method=6)
        image.resize((800, 450), Image.LANCZOS).save(f'{out}{name}-800.webp', quality=78, method=6)
land = land or Image.open(f'{out}land.webp').convert('RGB')

if logo:
    logo = logo.crop(logo.getbbox())
    logo = logo.resize((900, round(logo.height * 900 / logo.width)), Image.LANCZOS)
    logo.save(f'{out}logo.webp', quality=88, method=6)
    logo.resize((400, round(logo.height * 400 / 900)), Image.LANCZOS).save(f'{out}logo-400.webp', quality=78, method=6)
    print('logo', logo.size)
else:
    logo = Image.open(f'{out}logo.webp').convert('RGBA')

# The 1200 x 630 link preview: a wolf is waiting, and the other corner is empty.
with open('dist/data/animals-lite.json', encoding='utf8') as file:
    animals = {animal['s']: animal for animal in json.load(file)}
card = land.resize((1200, 675), Image.LANCZOS).crop((0, 45, 1200, 675)).convert('RGBA')


def soft(shape, blur, offset=(0, 0), strength=200):
    shade = Image.new('RGBA', card.size, (0, 0, 0, 0))
    shade.paste((0, 0, 0, strength), offset, shape)
    return shade.filter(ImageFilter.GaussianBlur(blur))


def stand(slug, x, floor, box):
    art = Image.open('dist' + animals[slug]['m']).convert('RGBA')
    art = art.crop(art.getbbox()).transpose(Image.FLIP_LEFT_RIGHT)
    scale = min(box[0] / art.width, box[1] / art.height)
    art = art.resize((round(art.width * scale), round(art.height * scale)), Image.LANCZOS)
    shadow = Image.new('RGBA', card.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse((x - art.width * .42, floor - 22, x + art.width * .42, floor + 18), fill=(0, 0, 0, 170))
    card.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(12)))
    card.alpha_composite(art, (round(x - art.width / 2), round(floor - art.height)))


stand('gray-wolf', 985, 520, (360, 260))
draw = ImageDraw.Draw(card)
ask = ImageFont.truetype(font_path, 330)
mask = Image.new('L', card.size, 0)
ImageDraw.Draw(mask).text((205, 388), '?', font=ask, fill=255, anchor='mm')
card.alpha_composite(soft(mask, 14, (0, 16)))
draw.text((205, 395), '?', font=ask, fill=(109, 74, 0), anchor='mm')
draw.text((205, 388), '?', font=ask, fill=(255, 201, 51), anchor='mm')
title = logo.resize((500, round(logo.height * 500 / logo.width)), Image.LANCZOS)
card.alpha_composite(soft(title.split()[3], 16, (350, 62)))
card.alpha_composite(title, (350, 50))
font = ImageFont.truetype(font_path, 58)
draw.text((600, 578), 'NAME AN ANIMAL THAT WINS. BUT ONLY BARELY.', font=font, fill=(255, 255, 255), anchor='mm', stroke_width=6, stroke_fill=(12, 9, 6))
card.convert('RGB').save(f'{out}preview.jpg', quality=86, optimize=True)
