"""CPU cutouts. See cloud.md for the choices and picks formats."""
import argparse
from email.utils import parsedate_to_datetime
import io
import json
import os
from pathlib import Path
import re
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent
AGENT = "AnimalBattleStatsAssetReview/1.0 (https://animalbattlestats.com/about)"
CHARCOAL = "#16181d"
ROW = 280


def save_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def score(image, mask, kind):
    """Measure the foreground only. An empty mask or sizeable second subject loses."""
    alpha = np.asarray(mask.convert("L"))
    binary = (alpha >= 128).astype(np.uint8)
    _, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if len(stats) < 2:
        return None
    areas = stats[1:, cv2.CC_STAT_AREA]
    largest = int(areas.argmax()) + 1
    x, y, width, height, area = map(int, stats[largest])
    total = int(areas.sum())
    if len(areas) > 1 and np.partition(areas, -2)[-2] >= 0.08 * total:
        return None
    share = area / total
    fill = total / binary.size
    edge = x == 0 or y == 0 or x + width == mask.width or y + height == mask.height
    subject = labels == largest
    opaque = float(np.mean(alpha[subject] >= 230))
    gray = cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2GRAY)
    interior = cv2.erode(subject.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    sharpness = float(cv2.Laplacian(gray, cv2.CV_32F)[interior].var()) if interior.any() else 0
    wide = width > height
    points = (30 * (share > .92) + 25 * (not edge) + 20 * (.12 <= fill <= .80)
              + 10 * opaque + 10 * min(1, sharpness / 400)
              + 5 * (wide or kind in {"Bird", "Cnidarian", "Cephalopod"}))
    return dict(score=round(points, 3), largest=round(share, 4), fill=round(fill, 4),
                edge=edge, wide=wide, opaque=round(opaque, 4), sharpness=round(sharpness, 2))


def model(final=False):
    from rembg import new_session, remove

    names = ["isnet-general-use"]
    if final:
        import psutil
        names = ["birefnet-general-lite"]
        if psutil.virtual_memory().available >= 10 * 1024**3:
            names.insert(0, "birefnet-general")
    for name in names:
        try:
            session = new_session(name, providers=["CPUExecutionProvider"])
            break
        except Exception:
            if name == names[-1]:
                raise
            print("General model unavailable, trying lite", flush=True)

    def predict(image):
        return remove(image, session=session, only_mask=True).convert("L")

    return name, predict


def cutout(image, mask):
    box = mask.point(lambda v: 255 if v >= 8 else 0).getbbox()
    if not box:
        raise ValueError("Empty mask")
    result = image.crop(box)
    result.putalpha(mask.crop(box))
    return result


def font(size):
    for name in ("DejaVuSans-Bold.ttf", "arialbd.ttf"):
        try:
            return ImageFont.truetype(name, size=size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def add_row(sheet, index, name, best):
    top = index * ROW
    draw = ImageDraw.Draw(sheet)
    draw.text((15, top + 2), name, fill="white", font=font(30))
    for number, (_, photo) in enumerate(best, start=1):
        left = (number - 1) * 400
        draw.text((left + 14, top + 42), str(number), fill="#efc771", font=font(42))
        photo.thumbnail((332, ROW - 54), Image.Resampling.LANCZOS)
        sheet.paste(photo, (left + 56 + (332 - photo.width) // 2,
                            top + 44 + (ROW - 54 - photo.height) // 2), photo)


def sheets(out, shard, predict):
    data = read_json(out / "candidates.json")
    if data["shard"] != shard:
        raise ValueError("Wrong candidate shard")
    folder = out / "sheets"
    folder.mkdir(exist_ok=True)
    result = dict(shard=shard, animals=[], missing=[], errors=[])
    for index, animal in enumerate(data["animals"]):
        row = index % 10
        if row == 0:
            sheet = Image.new("RGB", (1600, ROW * min(10, len(data["animals"]) - index)), CHARCOAL)
        slug = animal["slug"]
        best = []
        for candidate in animal["candidates"]:
            try:
                with Image.open(out / candidate["thumbnail"]) as src:
                    image = src.convert("RGB")
                mask = predict(image)
                metrics = score(image, mask, animal["kind"])
                if metrics:
                    best.append(({**candidate, **metrics}, cutout(image, mask)))
                    best.sort(key=lambda pair: pair[0]["score"], reverse=True)
                    del best[4:]
            except Exception as exc:
                result["errors"].append(dict(slug=slug, file=candidate["title"], error=type(exc).__name__))
        if not best:
            result["missing"].append(slug)
        add_row(sheet, row, animal["name"], best)
        choices = [dict(photo, number=n) for n, (photo, _) in enumerate(best, 1)]
        filename = f"{shard}-{index // 10 + 1}.jpg"
        result["animals"].append(dict(slug=slug, name=animal["name"], species=animal["species"],
                                      sheet=filename, row=row + 1, choices=choices))
        sheet.save(folder / filename, quality=92, subsampling=0)
        save_json(out / "choices.json", result)
        print(slug, len(best), "choices", flush=True)
    return result


def download(url):
    if not re.fullmatch(r"https://upload\.wikimedia\.org/wikipedia/commons/[^?#]+", url):
        raise ValueError("Expected a Commons original")
    for attempt in range(3):
        delay = [1.5, 4, 0][attempt]
        time.sleep(.25)
        try:
            with urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=45) as response:
                with Image.open(io.BytesIO(response.read())) as src:
                    return ImageOps.exif_transpose(src).convert("RGB")
        except HTTPError as exc:
            if attempt == 2 or (exc.code < 500 and exc.code not in (408, 429)):
                raise
            retry = exc.headers.get("Retry-After")
            if retry:
                seconds = int(retry) if retry.isdigit() else parsedate_to_datetime(retry).timestamp() - time.time()
                delay = max(delay, seconds)
        except OSError:
            if attempt == 2:
                raise
        time.sleep(delay)


def longest(image, pixels):
    scale = pixels / max(image.size)
    return image.resize(tuple(max(1, round(v * scale)) for v in image.size), Image.Resampling.LANCZOS)


def pick_rows(path, shard):
    roster = read_json(ROOT / "list.json")
    picks = read_json(path)
    if not isinstance(picks, dict) or not picks or set(picks) - {a["slug"] for a in roster}:
        raise ValueError("Expected picks keyed by roster slug")
    lookup = None
    for animal in roster[(shard - 1) * 50:shard * 50]:
        slug = animal["slug"]
        if slug not in picks:
            continue
        chosen = picks[slug]
        if type(chosen) is int:
            if lookup is None:
                choices = path.parent / "choices" / f"{shard}.json"
                data = read_json(choices if choices.exists() else path.parent / "choices.json")
                if data["shard"] != shard:
                    raise ValueError("Wrong choices shard")
                lookup = {row["slug"]: row["choices"] for row in data["animals"]}
            chosen = next((p for p in lookup.get(slug, []) if p["number"] == chosen), None)
        yield slug, chosen


def finalize(out, picks, model_name, predict, load=download):
    result = dict(credits=[], errors=[])
    for folder in ("cutouts", "full"):
        (out / folder).mkdir(exist_ok=True)
    for slug, photo in picks:
        try:
            if not isinstance(photo, dict) or not all(photo.get(key) for key in
                    ("author", "license", "licenseUrl", "title", "pageUrl", "originalUrl", "width", "height")):
                raise ValueError("Missing choice or credit")
            image = load(photo["originalUrl"])
            trimmed = cutout(image, predict(image))
            webp, jpeg = f"cutouts/{slug}.webp", f"full/{slug}.jpg"
            longest(trimmed, 1024).save(out / webp, quality=86)
            longest(image, 1200).save(out / jpeg, quality=92, subsampling=0)
            result["credits"].append({**photo, "slug": slug, "model": model_name,
                                      "cutout": webp, "full": jpeg, "changes": "Background removed and resized"})
        except Exception as exc:
            result["errors"].append(dict(slug=slug, error=type(exc).__name__, status=getattr(exc, "code", None)))
        save_json(out / "credits.json", result)
        print(slug, len(result["credits"]), "complete", flush=True)
    save_json(out / "credits.json", result)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--shard", type=int, required=True, choices=range(1, 14))
    parser.add_argument("--out", type=Path)
    parser.add_argument("--final", type=Path)
    args = parser.parse_args()
    out = args.out or Path(".cache/more-animals") / str(args.shard)
    out.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("OMP_NUM_THREADS", "4")
    cv2.setNumThreads(1)
    if args.final:
        picks = list(pick_rows(args.final, args.shard))
        name, predict = model(True) if picks else (None, None)
        result = finalize(out, picks, name, predict)
        return int(bool(result["errors"]))
    _, predict = model()
    result = sheets(out, args.shard, predict)
    return int(len(result["missing"]) == len(result["animals"]))


if __name__ == "__main__":
    raise SystemExit(main())
