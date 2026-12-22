"""The Roblox game's picture on the home page: one frame of its trailer, a gorilla's card landing a hit on a cheetah's.

    python scripts/assets/export-roblox-duel.py

Needs ffmpeg. Paints out the recording's mouse pointer (with the fur just under it) and a sign that a
pillar cuts in two. The crop leaves the fight timer off the top.
"""
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageFilter

folder = Path('images/games/animal-battle-stats')
with tempfile.TemporaryDirectory() as work:
    still = Path(work) / 'still.png'
    subprocess.run(['ffmpeg', '-v', 'error', '-ss', '5.03', '-i', folder / 'trailer.mp4', '-vf', 'select=eq(n\\,9)', '-frames:v', '1', still], check=True)
    frame = Image.open(still).convert('RGB')


def cover(box, source):
    """Paints `box` with the same-sized patch whose corner is at `source`, soft at the edges."""
    size = (box[2] - box[0], box[3] - box[1])
    soft = Image.new('L', size, 0)
    soft.paste(255, (3, 3, size[0] - 3, size[1] - 3))
    frame.paste(frame.crop((*source, source[0] + size[0], source[1] + size[1])), box[:2], soft.filter(ImageFilter.GaussianBlur(1.6)))


cover((634, 362, 656, 386), (634, 387))
cover((734, 130, 787, 154), (734, 104))
cover((830, 130, 888, 155), (830, 155))

duel = frame.crop((400, 110, 1160, 640))
duel.save(folder / 'duel-760.webp', quality=80, method=6)
duel.resize((400, 279), Image.LANCZOS).save(folder / 'duel-400.webp', quality=80, method=6)
