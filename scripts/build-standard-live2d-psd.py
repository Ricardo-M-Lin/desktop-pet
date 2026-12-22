"""Build a standard layered PSD from the aligned transparent PNG layers.

The PSD is written with psd-tools so Cubism receives a normal RGB 8-bit
document with real pixel layers rather than the earlier hand-written scaffold.
"""

from __future__ import annotations

import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".live2d" / "psd-tools"
sys.path.insert(0, str(TOOLS))

from PIL import Image  # type: ignore  # noqa: E402
from psd_tools import PSDImage  # type: ignore  # noqa: E402
from psd_tools.constants import Compression  # type: ignore  # noqa: E402


PNG_DIR = ROOT / ".live2d" / "reconstructed"
OUTPUT = PNG_DIR / "eri_call_bust_standard.psd"

LAYER_FILES = [
    ("01_BODY_BASE", "01_BODY_BASE.png"),
    ("02_BACK_HAIR", "02_BACK_HAIR.png"),
    ("03_FACE_BASE", "03_FACE_BASE.png"),
    ("04_FRONT_HAIR", "04_FRONT_HAIR.png"),
    ("05_EYE_LEFT", "05_EYE_LEFT.png"),
    ("05_EYE_RIGHT", "05_EYE_RIGHT.png"),
    ("06_MOUTH", "06_MOUTH.png"),
    ("07_BOW_LEFT", "07_BOW_LEFT.png"),
    ("07_BOW_RIGHT", "07_BOW_RIGHT.png"),
    ("08_SLEEVES", "08_SLEEVES_clean.png"),
]


def main() -> None:
    first = Image.open(PNG_DIR / LAYER_FILES[0][1])
    width, height = first.size
    first.close()

    psd = PSDImage.new(mode="RGB", size=(width, height), depth=8)
    for name, filename in LAYER_FILES:
        source = PNG_DIR / filename
        with Image.open(source) as image:
            layer_image = image.convert("RGBA")
            psd.create_pixel_layer(
                layer_image,
                name=name,
                top=0,
                left=0,
                compression=Compression.RLE,
            )

    psd.save(OUTPUT)
    print(f"wrote {OUTPUT} ({width}x{height}, {len(LAYER_FILES)} layers)")


if __name__ == "__main__":
    main()
