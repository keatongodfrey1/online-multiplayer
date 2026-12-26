#!/usr/bin/env python3
"""A painted arcade cabinet and its screen picture -> client/public/arcade/. Run from the top folder:

  python3 scripts/import-cabinet.py <folder with the PNGs> mahjongg

It needs cabinet_<name>.png (832x1248, transparent around the machine, the screen in flat #00FF00)
and attract_<name>.png (960x712). It stops if the screen isn't exactly where every other machine
has it, because the arcade puts all screens in the same place.
"""
import sys
import numpy as np
from PIL import Image

SCREEN = (216, 421, 615, 717)  # left, top, right, bottom in the painting, both ends included
CROP = (40, 0, 792, 1248)      # PAINTING in client/src/arcade/cabinets.ts
OUT = "client/public/arcade/"


def main(folder: str, name: str) -> None:
    im = Image.open(f"{folder.rstrip('/')}/cabinet_{name}.png").convert("RGBA")
    assert im.size == (832, 1248), f"cabinet is {im.size}, not 832x1248"
    a = np.asarray(im).copy()
    green = (a[..., 0] == 0) & (a[..., 1] == 255) & (a[..., 2] == 0) & (a[..., 3] > 0)
    ys, xs = np.where(green)
    assert len(xs), "no #00FF00 screen in it"
    box = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
    assert box == SCREEN, f"the screen is at {box}, not {SCREEN}"
    whole = (SCREEN[2] - SCREEN[0] + 1) * (SCREEN[3] - SCREEN[1] + 1)
    print(f"screen: {len(xs)} of {whole} pixels are pure green")
    a[green] = 0  # see-through; whatever is painted over the screen stays
    near = (a[..., 1] > 200) & (a[..., 0] < 90) & (a[..., 2] < 90) & (a[..., 3] > 0)
    print("greenish pixels left:", int(near[SCREEN[1] - 4:SCREEN[3] + 5, SCREEN[0] - 4:SCREEN[2] + 5].sum()))
    out = Image.fromarray(a, "RGBA")
    lost = int((a[:, :CROP[0], 3] > 40).sum() + (a[:, CROP[2]:, 3] > 40).sum())
    if lost:
        print(f"careful: {lost} painted pixels lie outside the part the arcade shows")
    out.crop(CROP).save(f"{OUT}cabinet_{name}.webp", quality=88, method=6)
    pic = Image.open(f"{folder.rstrip('/')}/attract_{name}.png").convert("RGB")
    assert pic.size == (960, 712), f"screen picture is {pic.size}, not 960x712"
    pic.resize((640, 475), Image.LANCZOS).save(f"{OUT}attract_{name}.webp", quality=84, method=6)


if __name__ == "__main__":
    main(*sys.argv[1:3])
