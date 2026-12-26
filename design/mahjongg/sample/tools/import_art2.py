"""The second art run -> what the game uses. Run after import_art.py:
python3 import_art2.py <folder with run 2's PNGs> <folder with run 1's PNGs> <game art folder>"""
import numpy as np, sys, os
from PIL import Image, ImageDraw, ImageFilter
D, D1, O = (p.rstrip('/') + '/' for p in sys.argv[1:4])
L = Image.LANCZOS
def rgba(n):
    a = np.asarray(Image.open(D + n).convert('RGBA')).astype(float)
    a[..., 3] = np.clip((a[..., 3] - 22) * 255 / 230, 0, 255)          # nearly invisible specks between the pieces
    return Image.fromarray(a.astype('uint8'), 'RGBA')
def cut(i, b, w=None, h=None):
    c = i.crop(b); x = c.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox(); c = c.crop(x)
    k = w / c.width if w else h / c.height
    return c.resize((round(c.width * k), round(c.height * k)), L)
size = {}
def save(i, n, q=84):
    i.save(O + n, quality=q, method=6); size[n] = (i.size, os.path.getsize(O + n) // 1024)

# ---- places. The two arrivals, the low table, and the evening of the wide one
for n, w in (('arrive_wide', 2000), ('arrive_tall', 1000), ('terrace_low', 2000), ('evening_wide', 2200)):
    i = Image.open(D + n + '.png').convert('RGB'); save(i.resize((w, round(i.height * w / i.width)), L), n + '.webp', 78)
# The evening on phones and upright iPads is put together exactly like the day (scene() in import_art.py), so one fades into the other.
day = np.asarray(Image.open(D1 + 'terrace_wide.png').convert('RGB')).astype(float)
eve = np.asarray(Image.open(D + 'evening_wide.png').convert('RGB').resize((day.shape[1], day.shape[0]), L)).astype(float)
H, W = eve.shape[:2]; FAR = .3825; S = W / 1344
p = eve[int(.735*H):int(.735*H)+230, int(.40*W):int(.40*W)+460]; pl = np.asarray(Image.fromarray(p.astype('uint8')).filter(ImageFilter.GaussianBlur(22))).astype(float); p = p - pl + p.reshape(-1, 3).mean(0)
def seam(p, ax, n):
    p = np.moveaxis(p, ax, 0); t = (np.arange(n) / n)[:, None, None]; t = t * t * (3 - 2 * t); o = p[n:].copy(); o[-n:] = o[-n:] * (1 - t) + p[:n] * t; return np.moveaxis(o, 0, ax)
wt = seam(seam(p, 0, 50), 1, 70); m0 = wt.reshape(-1, 3).mean(0); wt = wt - wt.mean(1, keepdims=True) + m0; wt = wt - wt.mean(0, keepdims=True) + m0
r0 = wt.std(1, keepdims=True).mean(2, keepdims=True); wt = m0 + (wt - m0) * (r0.mean() / r0)
cl = eve[int(.45*H):int(.82*H), int(.33*W):int(.67*W)].reshape(-1, 3).mean(0); wt = wt * (cl / wt.reshape(-1, 3).mean(0)); mean = wt.reshape(-1, 3).mean(0); th, tw = wt.shape[:2]
sky = day[..., 2] > day[..., 0] - 4; lim = int(60 * S); aw = np.zeros((H, W)); aw[:lim] = 1; aw[:lim][sky[:lim] & (np.mgrid[0:lim, 0:W][0] > 24 * S)] = 0
aw = np.asarray(Image.fromarray((aw * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2))).astype(float)[..., None] / 255
def scene(name, w, h, x0, x1, far, top, q=78):
    k = 2; fy = FAR * H; sc = w * k / ((x1 - x0) * S); dy = int(top * S); v = np.vstack([eve[dy:], eve[-dy:]]); c = v * (1 - aw) + eve * aw
    st = Image.fromarray(np.clip(c, 0, 255).astype('uint8')).crop((int(x0*S), 0, int(x1*S), int(fy - dy + 3))); st = st.resize((w*k, round(st.height * sc)), L); y0 = far * k - round((fy - dy) * sc)
    Y, X = np.mgrid[0:h*k, 0:w*k].astype(float); t = np.clip((Y - far*k) / (h*k - far*k), 0, 1); z = 1 / (1.7 - .9*t); U = (X - w*k/2) * z * 1.25; V = (h*k - far*k) * np.log(1.7 / (1.7 - .9*t)) / .9 * 1.55
    a = U % tw; b = V % th; xa = a.astype(int) % tw; ya = b.astype(int) % th; fx = (a % 1)[..., None]; f2 = (b % 1)[..., None]; xb = (xa + 1) % tw; yb = (ya + 1) % th
    tx = (wt[ya, xa]*(1-fx) + wt[ya, xb]*fx)*(1-f2) + (wt[yb, xa]*(1-fx) + wt[yb, xb]*fx)*f2; tx = mean + (tx - mean) * (.4 + .6*t[..., None])
    # low sun from the right: a little brighter there, as in the painting
    tx = tx * (1 + .07 * (X/(w*k) - .5)[..., None] - .05 * np.exp(-t*14)[..., None])
    img = Image.fromarray(np.clip(tx, 0, 255).astype('uint8'))
    if y0 < 0: st = st.crop((0, -y0, st.width, st.height)); y0 = 0
    m = Image.new('L', st.size, 255); d = ImageDraw.Draw(m)
    for i in range(6): d.line([(0, st.height-1-i), (st.width, st.height-1-i)], fill=round(255 * i / 6))
    img.paste(st, (0, y0), m); save(img, name, q)
scene('evening_tall.webp', 390, 900, 392, 968, 112, 92); scene('evening_ipad.webp', 768, 1180, 300, 1056, 190, 72)

# ---- people: four moods in a row (calm, thinking, delighted, rueful), all in the same box, the brush edge fading out
for n in ('junie', 'mae', 'otis'):
    i = rgba(n + '.png'); a = np.asarray(i.getchannel('A')) > 60; cols = a.sum(0) > 6; xs = np.where(np.diff(np.concatenate([[0], cols.astype(int), [0]])))[0]; runs = [(xs[k], xs[k+1]) for k in range(0, len(xs), 2) if xs[k+1] - xs[k] > 300]
    assert len(runs) == 4, (n, runs)
    sheet = Image.new('RGBA', (4 * 300, 380)); cw, ch = 740, 1050; k = min(300 / cw, 380 / ch)
    for j, (l, r) in enumerate(runs):
        mid = (l + r) // 2; ys = np.where(a[:, l:r].sum(1) > 6)[0]; top = ys[0] - 14
        c = i.crop((mid - cw // 2, top, mid + cw // 2, top + ch)); c = c.resize((round(cw * k), round(ch * k)), L)
        f = np.asarray(c).astype(float); y = np.linspace(0, 1, f.shape[0])[:, None]; f[..., 3] *= np.clip((1 - y) / .16, 0, 1) ** .8; c = Image.fromarray(f.astype('uint8'), 'RGBA')
        sheet.alpha_composite(c, (j * 300 + (300 - c.width) // 2, 0))
    save(sheet, n + '.webp', 86)

# ---- stationery and small things
s = rgba('stationery.png')
for n, b, w in (('card_closed', (150, 100, 740, 880), 300), ('card_open', (780, 100, 1850, 880), 460), ('invitation', (1870, 50, 2600, 836), 360), ('place_card', (220, 950, 850, 1410), 360), ('postcard', (1020, 910, 1710, 1400), 380), ('score_card', (1880, 836, 2340, 1480), 270)): save(cut(s, b, w=w), n + '.webp', 86)
t = rgba('small_things.png')
save(cut(t, (1390, 250, 1880, 760), w=200), 'bell.webp', 88); save(cut(t, (2010, 330, 2520, 710), w=200), 'marker.webp', 88); save(cut(t, (1950, 960, 2560, 1330), w=260), 'bow.webp', 86); save(cut(t, (190, 830, 1260, 930), w=420), 'pencil.webp', 86)
petals = Image.new('RGBA', (5 * 72, 72))
for j, b in enumerate(((190, 1030, 510, 1310), (530, 1010, 830, 1330), (880, 1010, 1180, 1330), (1220, 1010, 1510, 1330), (1550, 1020, 1870, 1310))):
    c = t.crop(b); c = c.crop(c.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()); c.thumbnail((66, 66), L); petals.alpha_composite(c, (j * 72 + (72 - c.width) // 2, (72 - c.height) // 2))
save(petals, 'petals.webp', 86)
# dice: the painted ivory with our pips on its three faces, one for each number on top
die = t.crop((228, 285, 636, 735)); P = {1: [(1, 1)], 2: [(0, 0), (2, 2)], 3: [(0, 0), (1, 1), (2, 2)], 4: [(0, 0), (0, 2), (2, 0), (2, 2)], 5: [(0, 0), (0, 2), (1, 1), (2, 0), (2, 2)], 6: [(0, 0), (0, 1), (0, 2), (2, 0), (2, 1), (2, 2)]}
FACES = {'top': [(430, 300), (618, 392), (430, 488), (244, 392)], 'left': [(246, 396), (428, 492), (430, 716), (254, 622)], 'right': [(432, 492), (616, 396), (610, 622), (432, 716)]}
def pips(img, q, n):
    d = ImageDraw.Draw(img); q = [(x - 228, y - 285) for x, y in q]
    def at(u, v): return tuple((q[0][c]*(1-u) + q[1][c]*u)*(1-v) + (q[3][c]*(1-u) + q[2][c]*u)*v for c in (0, 1))
    for r, c in P[n]:
        u, v = .24 + c * .26, .24 + r * .26
        for rad, col in ((.083, (120, 40, 28, 255)), (.072, (176, 66, 50, 255))): d.polygon([at(u + rad * np.cos(z), v + rad * np.sin(z)) for z in np.linspace(0, 6.283, 40)], fill=col)
SIDES = {1: (2, 3), 2: (6, 3), 3: (1, 2), 4: (6, 5), 5: (1, 4), 6: (2, 4)}                # no two opposite faces (they add up to 7) side by side
sheet = Image.new('RGBA', (7 * 110, 122))                          # the first one is blank: not rolled yet
for n in range(7):
    c = Image.new('RGBA', die.size); c.alpha_composite(die)
    if n: pips(c, FACES['top'], n); pips(c, FACES['left'], SIDES[n][0]); pips(c, FACES['right'], SIDES[n][1])
    c = c.resize((110, round(c.height * 110 / c.width)), L); sheet.alpha_composite(c, (n * 110, 0))
save(sheet, 'dice.webp', 88)
for n, v in size.items(): print(n, *v)
print('all', sum(v[1] for v in size.values()), 'KB')
