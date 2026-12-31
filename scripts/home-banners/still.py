"""A still of an exercise animation for a banner of «Главная» (#364).

  python scripts/home-banners/still.py <clip> [share of the movement, 0..1]

Reads public/assets/exercise-animations/<clip>-dark.webp and -light.webp, takes the frame at the
given share of the clip (0.5 by default) and writes both to public/assets/home-banners/ at 540 x 405.
A banner whose picture moves uses the animation itself and needs no still.
"""
import sys
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[2]
clip = sys.argv[1]
share = float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
for tone in ("dark", "light"):
    with Image.open(root / "public/assets/exercise-animations" / f"{clip}-{tone}.webp") as film:
        frames = getattr(film, "n_frames", 1)
        film.seek(min(frames - 1, round(share * (frames - 1))))
        still = film.convert("RGB").resize((540, 405), Image.LANCZOS)
    target = root / "public/assets/home-banners" / f"{clip}-{tone}.webp"
    still.save(target, "WEBP", quality=84, method=6)
    print(target.name, frames, "frames,", target.stat().st_size, "bytes")
