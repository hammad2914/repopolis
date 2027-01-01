# the last step of bake.mjs: python scripts/plants/pack.py <work folder>
# holes keep the colour of what is next to them, so no dark rim shows where a picture is shrunk
import sys, pathlib
import numpy as np
from PIL import Image
work, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[2] / "public" / "assets"

def spread(rgb, a, steps):
    """fills what is see-through from ever larger neighbourhoods"""
    c, w = rgb * a[..., None], a.copy()
    done, got = c / np.maximum(w, 1e-4)[..., None], w > 0.02
    for _ in range(steps):
        h, k = c.shape[0] // 2, c.shape[1] // 2
        c = c[:h * 2, :k * 2].reshape(h, 2, k, 2, 3).mean((1, 3)); w = w[:h * 2, :k * 2].reshape(h, 2, k, 2).mean((1, 3))
        f = a.shape[0] // h
        big = np.repeat(np.repeat(c / np.maximum(w, 1e-5)[..., None], f, 0), f, 1); ok = np.repeat(np.repeat(w > 1e-3, f, 0), f, 1) & ~got
        done[ok] = big[ok]; got |= ok
    return done

def bark(size, palm):
    rng = np.random.default_rng(4 if palm else 3)
    def noise(nx, ny):
        return np.asarray(Image.fromarray(rng.random((ny, nx)).astype("float32")).resize((size, size), Image.BICUBIC))
    if palm:
        y = np.linspace(0, 1, size)[:, None]; rings = (y * 5 + noise(4, 3) * 0.25) % 1
        v = 0.62 + 0.3 * rings + 0.22 * (noise(70, 30) - 0.5) - 0.35 * (rings < 0.1)
        base = np.array([150, 134, 112])
    else:
        ridge = np.abs(noise(16, 5) - 0.5) * 2 + 0.5 * np.abs(noise(40, 12) - 0.5)
        v = 0.5 + 0.55 * np.clip(ridge, 0, 1) + 0.2 * (noise(90, 60) - 0.5)
        base = np.array([128, 112, 92])
    return np.clip(v[..., None] * base, 0, 255)

w, h = map(int, (work / "size.txt").read_text().split())
v = np.fromfile(work / "views.raw", np.uint8).reshape(h, w, 7).astype("float32")
a = v[..., 3] / 255
Image.fromarray(np.dstack([spread(v[..., :3], a, 5), v[..., 3]]).clip(0, 255).astype("uint8"), "RGBA").save(out / "plants.webp", quality=84, method=6, exact=True)
n = spread(v[..., 4:], a, 5)
Image.fromarray(n.clip(0, 255).astype("uint8")).save(out / "plants_n.webp", quality=82, method=6)
s = np.fromfile(work / "sheet.raw", np.uint8).reshape(1024, 1024, 7).astype("float32")
rgb, al = spread(s[..., :3], s[..., 3] / 255, 9), s[..., 3].copy()
rgb[768:, 512:768], rgb[768:, 768:] = bark(256, False), bark(256, True); al[768:, 512:] = 255; al[704:768, 512:] = 0
Image.fromarray(np.dstack([rgb, al]).clip(0, 255).astype("uint8"), "RGBA").save(out / "leaves.webp", quality=84, method=6, exact=True)
# half the size, for the lowest quality level
for f in ["plants", "plants_n"]:
    im = Image.open(out / f"{f}.webp"); Image.merge(im.mode, [c.reduce(2) for c in im.split()]).save(out / f"{f}_s.webp", quality=88, method=6, exact=True)
for f in ["plants.webp", "plants_n.webp", "leaves.webp"]: print(f, (out / f).stat().st_size // 1024, "KB")
# a look at it all
bg = Image.new("RGBA", (w, h), (150, 170, 190, 255)); im = Image.open(out / "plants.webp").convert("RGBA"); sh = np.asarray(im).astype("float32"); sh[..., :3] *= (0.25 + 1.1 * n[..., 2:3] / 255); bg.alpha_composite(Image.fromarray(sh.clip(0, 255).astype("uint8"), "RGBA")); bg.convert("RGB").save(work / "look.jpg", quality=90)
bg = Image.new("RGBA", (1024, 1024), (150, 170, 190, 255)); bg.alpha_composite(Image.open(out / "leaves.webp").convert("RGBA")); bg.convert("RGB").save(work / "sheet.jpg", quality=90)
