"""Bring Water Fight art into the game. Run from anywhere:  npm run art:waterfight

Reads spacechase-art-incoming/ (loose PNGs, water_fight_*.zip and water_fight_* folders, never changed), trims, resizes
and converts to WebP in client/public/games/waterfight/, and rewrites the list of what exists in
client/src/games/waterfight/artManifest.ts. When the same picture was uploaded more than once,
the newest upload wins. A fighter with no poses yet is cut out of design/waterfight/references/.
Needs Python 3 with Pillow and numpy.
"""
import hashlib, io, json, re, subprocess, zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC, REFS = ROOT / "spacechase-art-incoming", ROOT / "design/waterfight/references"
OUT, MANIFEST = ROOT / "client/public/games/waterfight", ROOT / "client/src/games/waterfight/artManifest.ts"
FIGHTERS = ["striker", "guardian", "trickster", "speedster", "survivor", "tycoon"]
POSES = ["ready", "windup", "throw", "fire", "recoil", "special", "dodge", "dodge_smear", "hit", "soaked", "win", "portrait"]
LETTERS = re.compile(r"^(word|move|mode|name|logo|title)_[a-z_]+$")
# Cards, events and small pictures: name -> how many pixels its longer side needs
PICTURE = re.compile(r"^((card|event|splash)_[a-z0-9_]+|heart_full|heart_empty|coin|storm_cloud)$")
PICTURE_SIZE = {"storm_cloud": 760, "heart_full": 200, "heart_empty": 200, "coin": 200}
SCENES = {"r2_2_arena": ("arena", 1920)}
FIGURE = 1000  # height in pixels of a standing fighter
LETTER_WIDTH = 1000
# A few poses were drawn bigger or smaller than the rest of their fighter. 1 = as drawn.
FIT = {"survivor_soaked": 0.8, "survivor_dodge": 0.86, "trickster_win": 1.16, "trickster_throw": 1.08}

# Pictures saved under another card's name (first letters of the file's md5). A corrected upload is a
# different file, so it goes straight in; nothing needs changing here.
MIXED_UP = {"card_mega": "925e1ce91289", "card_triplesplash": "86a53f5413f9", "card_golden": "56cf8e69abaa",
            "card_splashzone": "6a7c8e1f371a", "card_giant": "8322a8f8ae70", "card_soaker": "c176fe3e5cc5",
            "card_flashflood": "c936c96fc2f9"}


def clean(name):
    """striker_fire (1).PNG and Striker_Fire_v2.png are both striker_fire."""
    s = re.sub(r"[\s-]+", "_", Path(name).stem.lower())
    return re.sub(r"(_\(\d+\)|_v\d+|_new|_final|_redo)+$", "", s)


def uploaded(path):
    out = subprocess.run(["git", "log", "-1", "--format=%ct", "--", str(path)], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return int(out or path.stat().st_mtime)


def collect():
    found = {}
    def add(name, when, data, where):
        if name not in found or when >= found[name][0]:
            found[name] = (when, data, where)
    for z in sorted(SRC.glob("water_fight_*.zip")):
        with zipfile.ZipFile(z) as pack:
            for n in pack.namelist():
                if n.lower().endswith((".png", ".webp")) and "__MACOSX" not in n:
                    add(clean(n), uploaded(z), pack.read(n), f"{z.name}:{n}")
    for f in [*sorted(SRC.glob("*.png")), *sorted(SRC.glob("water_fight_*/*.png"))]:
        add(clean(f.name), uploaded(f), f.read_bytes(), str(f.relative_to(SRC)))
    return found


def trim(img, floor=10):
    """The picture without its empty border (specks fainter than `floor` don't count)."""
    a = np.asarray(img.getchannel("A")) > floor
    ys, xs = np.where(a.sum(1) > 2)[0], np.where(a.sum(0) > 2)[0]
    return img.crop((int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1))


def save(img, name, quality=78):
    path = OUT / f"{name}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "WEBP", quality=quality, method=5)


def feet(img):
    """Where the fighter stands: the middle of the lowest fifth of the drawing."""
    a = np.asarray(img.getchannel("A")) > 60
    low = a[int(a.shape[0] * 0.8):]
    xs = np.where(low.any(0))[0]
    return float((xs[0] + xs[-1]) / 2)


def muzzle(img):
    """Everyone faces left, so whatever is farthest left in the top half is where water comes from."""
    a = np.asarray(img.getchannel("A")) > 60
    top = a[: int(a.shape[0] * 0.55)]
    x = int(np.where(top.sum(0) > 6)[0][0])
    return x, float(np.where(top[:, x : x + 12].any(1))[0].mean())


def cut_out(img):
    """A reference picture without its plain gray backdrop and floor shadow."""
    rgb = np.asarray(img.convert("RGB")).astype(int)
    h, w, _ = rgb.shape
    gray = (rgb.max(2) - rgb.min(2) < 20) & (rgb.min(2) > 150) & (rgb.max(2) < 232)
    # PIL's flood fill, on a mask with a border so one seed reaches every side.
    mask = Image.new("L", (w + 2, h + 2), 255)
    mask.paste(Image.fromarray((gray * 255).astype("uint8")), (1, 1))
    ImageDraw.floodfill(mask, (0, 0), 128)
    # Gaps between arm and body: patches that are exactly the backdrop's color.
    back = rgb[8:40, 8:40].reshape(-1, 3).mean(0)
    near = (np.abs(rgb - back).max(2) < 12)
    m = np.asarray(mask)[1:-1, 1:-1]
    near8 = near & (m != 128)
    ys, xs = np.where(near8[::6, ::6])
    for y, x in zip(ys * 6, xs * 6):
        if mask.getpixel((int(x) + 1, int(y) + 1)) != 255:
            continue
        trial = mask.copy()
        ImageDraw.floodfill(trial, (int(x) + 1, int(y) + 1), 128)
        patch = (np.asarray(trial)[1:-1, 1:-1] == 128) & (np.asarray(mask)[1:-1, 1:-1] == 255)
        if patch.sum() > 260 and near[patch].mean() > 0.7:
            mask = trial
        else:
            ImageDraw.floodfill(mask, (int(x) + 1, int(y) + 1), 200)  # looked at; not backdrop
    keep = Image.fromarray(((np.asarray(mask)[1:-1, 1:-1] != 128) * 255).astype("uint8"))
    keep = keep.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = img.convert("RGBA")
    out.putalpha(keep)
    return out


def main():
    art, poses, letters, pictures, notes = collect(), {}, {}, {}, []
    for f in FIGHTERS:
        have, sheet = {}, {}
        for p in POSES:
            if f"{f}_{p}" in art:
                img = Image.open(io.BytesIO(art[f"{f}_{p}"][1]))
                if "A" not in img.getbands():
                    notes.append(f"{f}_{p}: skipped, its background is not transparent")
                    continue
                sheet[p] = img.height
                have[p] = trim(img.convert("RGBA"))
        final = "ready" in have
        if not final:
            have["ready"] = trim(cut_out(Image.open(REFS / f"{f}.webp")))
        scale = FIGURE / have["ready"].height  # every pose keeps the size it was drawn at, even if its file is bigger or smaller
        poses[f] = {"final": final, "poses": {}}
        for p, img in have.items():
            k = 900 / img.width if p == "portrait" else scale * FIT.get(f"{f}_{p}", 1) * sheet.get("ready", 1) / sheet.get(p, sheet.get("ready", 1))
            img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
            save(img, f"fighters/{f}_{p}")
            mx, my = muzzle(img)
            poses[f]["poses"][p] = {
                "w": img.width, "h": img.height, "foot": round(feet(img)), "mx": mx, "my": round(my),
            }
    for name, (_, data, _) in sorted(art.items()):
        if LETTERS.match(name):
            img = Image.open(io.BytesIO(data))
            if "A" not in img.getbands():
                notes.append(f"{name}: skipped, its background is not transparent")
                continue
            img = trim(img.convert("RGBA"), 40)
            k = min(1, LETTER_WIDTH / img.width)
            img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
            save(img, f"letters/{name}")
            letters[name] = [img.width, img.height]
        elif PICTURE.match(name):
            if hashlib.md5(data).hexdigest().startswith(MIXED_UP.get(name, "-")):
                notes.append(f"{name}: skipped, it looks like another card's picture")
                continue
            img = Image.open(io.BytesIO(data))
            if "A" not in img.getbands() and name != "card_back" and not name.startswith("event_"):
                notes.append(f"{name}: skipped, its background is not transparent")
                continue
            img = trim(img.convert("RGBA"), 70)
            k = min(1, PICTURE_SIZE.get(name, 560 if name.startswith("event_") else 440) / max(img.size))
            img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
            save(img, f"pictures/{name}")
            pictures[name] = [img.width, img.height]
        elif name in SCENES:
            to, width = SCENES[name]
            img = Image.open(io.BytesIO(data)).convert("RGB")
            save(img.resize((width, round(img.height * width / img.width)), Image.LANCZOS), to, 80)
    body = json.dumps({"fighters": poses, "letters": letters, "pictures": pictures}, indent=1)
    MANIFEST.write_text(
        "/** Written by scripts/import-waterfight-art.py (npm run art:waterfight). Don't edit by hand. */\n"
        "export interface PoseArt {\n  w: number;\n  h: number;\n  /** Where the feet are, from the left. */\n  foot: number;\n"
        "  /** Where the water comes out. */\n  mx: number;\n  my: number;\n}\n"
        "export const MANIFEST: {\n  fighters: Record<string, { final: boolean; poses: Record<string, PoseArt> }>;\n"
        f"  letters: Record<string, number[]>;\n  pictures: Record<string, number[]>;\n}} = {body};\n")
    for f in FIGHTERS:
        p = poses[f]
        missing = [x for x in POSES if x not in p["poses"] and x != "recoil" and not (x in ("throw", "fire") and {"throw", "fire"} & p["poses"].keys())]
        print(f"{f:10} {'poses' if p['final'] else 'reference only'}; missing: {', '.join(missing) or 'nothing'}")
    print(f"lettering  {len(letters)}: {', '.join(letters)}")
    print(f"pictures   {len(pictures)}: {', '.join(pictures)}")
    for n in notes:
        print("!", n)


main()
