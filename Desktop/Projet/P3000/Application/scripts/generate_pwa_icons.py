"""Génère les icônes PWA carrées à partir du logo client.

Chrome Android n'installe l'application que si le manifeste déclare
de vraies images 192x192 et 512x512. Le logo source n'est pas carré.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LOGO = ROOT / "frontend" / "src" / "img" / "logo.png"
DESTINATIONS = [
    ROOT / "frontend" / "static",
    ROOT / "frontend" / "src" / "img",
    ROOT / "staticfiles",
]
SPECS = (
    ("icon-192.png", 192, 0.08),
    ("icon-512.png", 512, 0.08),
    ("icon-maskable-512.png", 512, 0.18),
)


def make_icon(size, pad):
    logo = Image.open(LOGO).convert("RGBA")
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    max_side = int(size * (1 - 2 * pad))
    logo.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    x = (size - logo.width) // 2
    y = (size - logo.height) // 2
    canvas.paste(logo, (x, y), logo)
    return canvas.convert("RGB")


def main():
    if not LOGO.is_file():
        raise SystemExit(f"Logo introuvable : {LOGO}")

    written = 0
    for folder in DESTINATIONS:
        if folder == ROOT / "staticfiles" and not folder.is_dir():
            continue
        folder.mkdir(parents=True, exist_ok=True)
        for name, size, pad in SPECS:
            path = folder / name
            make_icon(size, pad).save(path, "PNG")
            written += 1
    print(f"{written} icônes PWA écrites depuis {LOGO.name}")


if __name__ == "__main__":
    main()
