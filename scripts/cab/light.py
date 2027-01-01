# the last step of scripts/cab/bake.mjs: python scripts/cab/light.py <work folder>
import sys, pathlib
from PIL import Image
out = pathlib.Path(__file__).resolve().parents[2] / "public" / "assets" / "cab_light.webp"
Image.open(pathlib.Path(sys.argv[1]) / "cab_light.pgm").save(out, quality=88, method=6)
print(out.name, out.stat().st_size // 1024, "KB")
