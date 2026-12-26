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
PICTURE_SIZE = {"storm_cloud": 760, "heart_full": 200, "heart_empty": 200, "coin": 200,
                "card_back": 800, "splash_hit": 560, "splash_miss": 560}
# Events fill a wide panel: this wide on phones, and a second, bigger copy in wide/ for iPads and computers.
EVENT_SIZE, EVENT_WIDE = 760, 1200
# Whole-screen pictures: upload -> (name, width in pixels, the part to keep as left and right edge from 0 to 1)
SCENES = {
    "r2_2_arena": [("arena", 1920, 0, 1)],
    # Held upright there is only room for the middle stall, so that copy is just the middle.
    "shop_background": [("shop", 1920, 0, 1), ("shop_tall", 1000, 0.25, 0.75)],
}
FIGURE = 1000  # height in pixels of a standing fighter
LETTER_WIDTH = 1000
# A few poses were drawn bigger or smaller than the rest of their fighter. 1 = as drawn.
FIT = {"survivor_soaked": 0.8, "survivor_dodge": 0.86, "trickster_win": 1.16, "trickster_throw": 1.08}

# Pictures that were saved under another card's name (first letters of the file's md5): what each one really
# is, or None when it is only a copy. A corrected upload is a different file and newer, so it simply wins.
REALLY = {"c936c96fc2f9": "card_mega", "925e1ce91289": "card_triplesplash", "c176fe3e5cc5": "card_golden",
          "86a53f5413f9": None, "56cf8e69abaa": None, "6a7c8e1f371a": None, "8322a8f8ae70": None}
COPIES = {"card_triplesplash", "card_golden", "card_splashzone", "card_giant"}  # the names those copies have
# The Dodge card everybody has when fighters are off. Its balloon also flies over each fighter's own Dodge card.
DODGE = "dodge_a3_slide_under"
# Which way each fighter slides, so their afterimages trail behind them.
TRAILS_LEFT = {"striker", "trickster", "tycoon"}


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
        md5 = hashlib.md5(data).hexdigest()[:12]
        if name.startswith("card_") and md5 in REALLY and (REALLY[md5] or name in COPIES):
            name = REALLY[md5]
            if not name:
                return
        if name == DODGE:
            add("card_dodge", when, data, where)  # the owner's pick; a newer card_dodge would replace it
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


def blob(alpha, seed):
    """The connected shape around a point, worked out at a quarter of the size."""
    small = alpha.resize((alpha.width // 4, alpha.height // 4), Image.BOX).point(lambda v: 255 if v > 70 else 0)
    ImageDraw.floodfill(small, (seed[0] // 4, seed[1] // 4), 128)
    return small.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(5)).resize(alpha.size, Image.BILINEAR)


def dodge_balloon(img):
    """The red balloon and its water from the Dodge picture, without the figure sliding under it."""
    alpha = img.getchannel("A")
    balloon, figure = np.asarray(blob(alpha, (1150, 430))), np.asarray(blob(alpha, (1400, 1150)))
    a = np.asarray(alpha).copy()
    rows = np.arange(a.shape[0])[:, None]
    a[(balloon < 100) & ((rows > 860) | (figure > 100))] = 0
    out = img.copy()
    out.putalpha(Image.fromarray(a))
    return trim(out, 40)


def dodge_card(f, pose, balloon):
    """A fighter's own Dodge card: them sliding clear, two afterimages, and the balloon that missed."""
    size, side = 2000, -1 if f in TRAILS_LEFT else 1
    k = min(1000 / pose.height, 1150 / pose.width)
    pose = pose.resize((round(pose.width * k), round(pose.height * k)), Image.LANCZOS)
    x, y = (size - pose.width) // 2, size - pose.height - 100
    card = Image.new("RGBA", (size, size))
    for step, color, see in ((2, (176, 92, 255), 0.62), (1, (0, 229, 255), 0.74)):
        ghost = Image.blend(pose.convert("RGB"), Image.new("RGB", pose.size, color), 0.62).convert("RGBA")
        ghost.putalpha(pose.getchannel("A").point(lambda v: round(v * see)))
        card.alpha_composite(ghost, (x + side * 130 * step, y - 70 * step))
    card.alpha_composite(pose, (x, y))
    # The balloon comes down as low as it can, a little left or right, without touching the fighter.
    b = balloon.resize((680, round(balloon.height * 680 / balloon.width)), Image.LANCZOS)
    solid = Image.new("L", (size, size))
    solid.paste(pose.getchannel("A").point(lambda v: 255 if v > 60 else 0), (x, y))
    body = np.asarray(solid.filter(ImageFilter.MaxFilter(9)).resize((250, 250), Image.BOX)) > 100
    shot = np.asarray(b.getchannel("A").resize((b.width // 8, b.height // 8), Image.BOX)) > 60
    best = (0, (size - b.width) // 2)
    middle = (size - b.width) // 2
    for bx in range(middle - 280, middle + 281, 40):
        by = 0
        while by + b.height + 8 < size - 500 and not (body[by // 8 + 1:][: shot.shape[0], bx // 8 : bx // 8 + shot.shape[1]] & shot).any():
            by += 8
        best = max(best, (by, bx))
    card.alpha_composite(b, (best[1], best[0]))
    return trim(card, 40)


def main():
    art, poses, letters, pictures, notes = collect(), {}, {}, {}, []
    dodges = {}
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
            if p == "dodge":
                dodges[f] = img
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
            img = Image.open(io.BytesIO(data))
            if "A" not in img.getbands() and name != "card_back" and not name.startswith("event_"):
                notes.append(f"{name}: skipped, its background is not transparent")
                continue
            img = trim(img.convert("RGBA"), 70)
            if name.startswith("event_"):
                wide = img.convert("RGB")
                wide.thumbnail((EVENT_WIDE, EVENT_WIDE), Image.LANCZOS)
                save(wide, f"wide/{name}", 74)
            k = min(1, PICTURE_SIZE.get(name, EVENT_SIZE if name.startswith("event_") else 440) / max(img.size))
            img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
            save(img, f"pictures/{name}")
            pictures[name] = [img.width, img.height]
        elif name in SCENES:
            whole = Image.open(io.BytesIO(data)).convert("RGB")
            for to, width, left, right in SCENES[name]:
                img = whole.crop((round(whole.width * left), 0, round(whole.width * right), whole.height))
                save(img.resize((width, round(img.height * width / img.width)), Image.LANCZOS), to, 80)
    if DODGE in art:
        balloon = dodge_balloon(Image.open(io.BytesIO(art[DODGE][1])).convert("RGBA"))
        for f, pose in dodges.items():
            if f"card_dodge_{f}" in pictures:
                continue  # painted by hand
            img = dodge_card(f, pose, balloon)
            img.thumbnail((440, 440), Image.LANCZOS)
            save(img, f"pictures/card_dodge_{f}")
            pictures[f"card_dodge_{f}"] = [img.width, img.height]
        pictures = dict(sorted(pictures.items()))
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
