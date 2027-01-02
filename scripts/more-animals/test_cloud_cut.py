"""Offline scoring and file-format tests. No rembg weights or downloads needed."""
import importlib.util
from pathlib import Path
from shutil import rmtree
from uuid import uuid4
import unittest

import cv2
import numpy as np
from PIL import Image, ImageFilter

spec = importlib.util.spec_from_file_location("cut", Path(__file__).with_name("cloud-cut.py"))
cut = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cut)
CACHE = cut.ROOT.parents[1] / ".cache"
THUMBS = CACHE / "more-animals-sample" / "thumbs"


def mask_for(image):
    w, h = image.size
    alpha = np.zeros((h, w), np.uint8)
    alpha[h // 4:3 * h // 4, w // 8:7 * w // 8] = 255
    return Image.fromarray(alpha)


class Offline(unittest.TestCase):
    def setUp(self):
        self.image = Image.fromarray(np.random.default_rng(11).integers(0, 256, (100, 200, 3), dtype=np.uint8))

    def test_score(self):
        good = np.array(mask_for(self.image))

        def check(alpha, image=None):
            return cut.score(image or self.image, Image.fromarray(alpha), "Mammal")

        baseline = check(good)
        self.assertFalse(baseline["edge"])
        self.assertEqual(baseline["largest"], 1)
        split = good.copy()
        split[:, 96:104] = 0
        self.assertIsNone(check(split))
        self.assertIsNone(check(np.zeros_like(good)))
        tiny = np.zeros_like(good)
        tiny[25:30, 30:40] = 255
        tall = np.zeros_like(good)
        tall[10:90, 80:120] = 255
        for other in [tiny, tall, np.roll(good, 25, axis=1), good // 2 + 1,
                      np.full_like(good, 255)]:
            self.assertLess(check(other)["score"], baseline["score"])
        self.assertLess(check(good, self.image.filter(ImageFilter.GaussianBlur(4)))["score"], baseline["score"])

    @unittest.skipUnless(THUMBS.exists(), "local Wikimedia fixtures only")
    def test_real_photos(self):
        # GrabCut supplies approximate masks solely to exercise scoring on real pixels.
        cv2.setRNGSeed(11)
        cv2.setNumThreads(1)
        for name in ["cattle", "chinook-salmon", "mallard", "common-clownfish", "european-mole"]:
            measured = []
            for path in sorted(THUMBS.glob(name + "-*.jpg")):
                with Image.open(path) as src:
                    image = src.convert("RGB")
                image.thumbnail((320, 320))
                w, h = image.size
                labels = np.zeros((h, w), dtype=np.uint8)
                cv2.grabCut(np.asarray(image), labels, (4, 4, w - 8, h - 8), None, None, 2, cv2.GC_INIT_WITH_RECT)
                mask = Image.fromarray((labels % 2) * 255)
                result = cut.score(image, mask, "Fish")
                if result:
                    self.assertTrue(0 <= result["score"] <= 100)
                    self.assertGreater(result["sharpness"], 0)
                    measured.append(result)
            self.assertTrue(measured, name)

    def test_sheets_to_picks_and_final(self):
        out = CACHE / ("cut-test-" + uuid4().hex)
        out.mkdir(parents=True)
        self.addCleanup(rmtree, out)
        self.image.save(out / "thumb.png")
        credit = dict(thumbnail="thumb.png", title="File:example", author="Example", license="CC0",
                      licenseUrl="https://creativecommons.org/publicdomain/zero/1.0/",
                      originalUrl="https://upload.wikimedia.org/wikipedia/commons/a/a2/test.jpg",
                      pageUrl="https://commons.wikimedia.org/wiki/File:example", width=1500, height=900)
        animals = [dict(a, candidates=[credit] * 5) for a in cut.read_json(cut.ROOT / "list.json")[:11]]
        animals[0]["candidates"] = [dict(credit, thumbnail="missing.png")]
        cut.save_json(out / "candidates.json", dict(shard=1, animals=animals))
        result = cut.sheets(out, 1, mask_for)
        self.assertEqual(result["missing"], ["dobermann"])
        self.assertEqual(len(result["animals"][1]["choices"]), 4)
        for index, rows in [(1, 10), (2, 1)]:
            with Image.open(out / "sheets" / f"1-{index}.jpg") as sheet:
                self.assertEqual(sheet.size, (1600, cut.ROW * rows))
                self.assertEqual(sheet.format, "JPEG")
        path = out / "picks.json"
        cut.save_json(path, {"duck": 2, "cow": credit, "dobermann": 4})
        self.assertFalse(list(cut.pick_rows(path, 2)))
        picks = list(cut.pick_rows(path, 1))
        self.assertEqual(picks[1][1]["number"], 2)

        def predict(image):
            alpha = np.array(mask_for(image))
            alpha[25:35, 25:35] = 0
            return Image.fromarray(alpha)

        result = cut.finalize(out, picks, "offline", predict, lambda url: self.image)
        self.assertEqual(result["errors"][0]["slug"], "dobermann")
        self.assertEqual([r["slug"] for r in result["credits"]], ["duck", "cow"])
        self.assertEqual(result["credits"][0]["author"], credit["author"])
        with Image.open(out / "cutouts/duck.webp") as pic:
            self.assertEqual(max(pic.size), 1024)
            self.assertEqual(pic.mode, "RGBA")
            self.assertEqual(pic.getchannel("A").getextrema(), (0, 255))
        with Image.open(out / "full/duck.jpg") as pic:
            self.assertEqual(pic.size, (1200, 600))
            self.assertEqual(pic.format, "JPEG")


if __name__ == "__main__":
    unittest.main()
