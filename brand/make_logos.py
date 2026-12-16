"""Generate The Boring Code Dev logo set.
usage: python make_logos.py            (needs Pillow + numpy)
SDR PNGs -> logo/ ; HDR "brighter than white" versions -> logo/hdr/
HDR trick: pixels are re-encoded as PQ (SMPTE ST 2084) luminance and the file is tagged with a
Rec.2100 PQ ICC profile (exported from macOS CoreGraphics), so color-managed viewers on HDR screens
(iPhone, MacBook, Chrome/Safari) render the white text above normal UI white."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "logo"); HDR = os.path.join(OUT, "hdr")
os.makedirs(HDR, exist_ok=True)
FONT = os.path.join(HERE, "fonts", "JetBrainsMonoNL-Bold.ttf")
ICC = open(os.path.join(HERE, "rec2100-pq.icc"), "rb").read()
LINES = ["THE", "BORING", "CODE", ">DEV"]
CURSOR_COL = 5            # ">DEV" + space, then block cursor -> 6 cells, same as BORING
COLS = 6
BG = 17                   # #111111
SDR_WHITE_NITS = 203      # BT.2408 reference white
GLOW_NITS = 1000          # peak for the text in HDR versions
M = 2048                  # master render size

def metrics(px):
    f = ImageFont.truetype(FONT, px)
    adv = f.getlength("M")
    cap = f.getbbox("H")[3] - f.getbbox("H")[1]
    gap = round(px * 0.30)
    return f, adv, cap, gap, adv * COLS, cap * len(LINES) + gap * (len(LINES) - 1)

def fit_px(max_w, max_h, circle_r=None):
    lo, hi = 4, 2000
    while hi - lo > 1:
        mid = (lo + hi) // 2
        *_, W, H = metrics(mid)
        ok = W <= max_w and H <= max_h and (not circle_r or ((W/2)**2 + (H/2)**2) ** .5 <= circle_r)
        lo, hi = (mid, hi) if ok else (lo, mid)
    return lo

def text_mask(w, h, px):
    """Coverage mask (0..255) of the left-aligned block, centered in a w x h canvas."""
    m = Image.new("L", (w, h), 0); d = ImageDraw.Draw(m)
    f, adv, cap, gap, W, H = metrics(px)
    x0, top = (w - W) / 2, (h - H) / 2
    ytop = f.getbbox("H")[1]
    for i, line in enumerate(LINES):
        y = top + i * (cap + gap)
        for c, ch in enumerate(line):       # place per cell so columns line up exactly
            d.text((x0 + c * adv, y - ytop), ch, font=f, fill=255)
    y = top + (len(LINES) - 1) * (cap + gap)
    d.rectangle((x0 + CURSOR_COL * adv + adv * 0.08, y, x0 + (CURSOR_COL + 1) * adv - adv * 0.08, y + cap), fill=255)
    return m

def shape_mask(w, h, radius):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    return m

# ---- color encodings ----
def srgb_to_lin(v): v = v / 255; return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
def pq_encode(nits):
    y = np.clip(nits / 10000, 0, 1); m1, m2, c1, c2, c3 = .1593017578125, 78.84375, .8359375, 18.8515625, 18.6875
    return ((c1 + c2 * y**m1) / (1 + c3 * y**m1)) ** m2

def compose(text, shape, hdr):
    t = np.asarray(text, np.float64) / 255
    if hdr:   # blend in linear light, then PQ-encode
        bg = srgb_to_lin(np.float64(BG)) * SDR_WHITE_NITS
        v = pq_encode(bg + t * (GLOW_NITS - bg)) * 255
    else:
        v = BG + t * (255 - BG)
    g = Image.fromarray(np.round(v).astype(np.uint8), "L")
    rgb = Image.merge("RGB", (g, g, g))
    if shape is None: return rgb
    rgba = rgb.convert("RGBA"); rgba.putalpha(shape); return rgba

def square(kind, size, hdr=False):
    circle = kind == "circle"
    px = fit_px(M * .66, M * .66, M * .40 if circle else None)
    t = text_mask(M, M, px).resize((size, size), Image.LANCZOS)
    s = shape_mask(M, M, int(M * .16)).resize((size, size), Image.LANCZOS) if kind == "rounded" else None
    return compose(t, s, hdr)

def wide(w, h, hfrac, hdr=False):
    px = fit_px(w * 2 * .8, h * 2 * hfrac)
    return compose(text_mask(w * 2, h * 2, px).resize((w, h), Image.LANCZOS), None, hdr)

def png(img, name, d=OUT, **kw): img.save(os.path.join(d, name), optimize=True, **kw)
def hdr_out(img, stem):
    png(img, stem + ".png", HDR, icc_profile=ICC)
    img.convert("RGB").save(os.path.join(HDR, stem + ".jpg"), quality=95, subsampling=0, icc_profile=ICC)

# ---- SDR set ----
for s in [16, 32, 48, 64, 128, 256, 512, 1024]:
    png(square("rounded", s), f"logo-rounded-{s}.png")
    png(square("square", s), f"logo-square-{s}.png")
png(square("rounded", 16), "favicon-16x16.png"); png(square("rounded", 32), "favicon-32x32.png")
png(square("square", 180), "apple-touch-icon.png")
png(square("rounded", 192), "android-chrome-192x192.png"); png(square("rounded", 512), "android-chrome-512x512.png")
png(square("circle", 400), "social-profile-400.png"); png(square("circle", 1024), "social-profile-1024.png")
square("rounded", 256).save(os.path.join(OUT, "favicon.ico"), sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
WIDE = [("og-image-1200x630", 1200, 630, .62), ("linkedin-banner-1584x396", 1584, 396, .8), ("x-header-1500x500", 1500, 500, .75)]
for n, w, h, f in WIDE: png(wide(w, h, f), n + ".png")

# ---- HDR set (social / web images) ----
hdr_out(square("circle", 400, True), "social-profile-400-hdr")
hdr_out(square("circle", 1024, True), "social-profile-1024-hdr")
hdr_out(square("square", 1024, True), "logo-square-1024-hdr")
for n, w, h, f in WIDE: hdr_out(wide(w, h, f, True), n + "-hdr")
print("done")
