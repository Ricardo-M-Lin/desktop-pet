"""Draw the open-mouth overlay used by the layered rig.

The reconstructed layer set only contains the closed mouth. For the call demo we
need a visible open mouth without a real Cubism model, so this script draws a
small, soft-edged mouth patch at the measured lip position. It is clearly a 2D
stand-in (no moc3 involved) and only 28x26 px, sized against the 846x580 canvas
used by eri-layer-manifest.json.

Usage:
    python scripts/build-open-mouth.py
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".live2d" / "psd-tools"
if TOOLS.exists():
    sys.path.insert(0, str(TOOLS))

from PIL import Image, ImageDraw, ImageFilter  # type: ignore  # noqa: E402

OUT = ROOT / "src" / "chat" / "assets" / "live2d" / "eri_call_bust" / "06_MOUTH_OPEN.png"
SCALE = 8
W, H = 30, 20


def build(scale: int) -> Image.Image:
    width, height = W * scale, H * scale
    left, right = 4 * scale, (W - 4) * scale
    top, bottom = 2 * scale, (H - 2) * scale

    # 腔体轮廓：椭圆下半部分，上缘由唇线切平
    mask = Image.new("L", (width, height), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.ellipse((left, top - 2 * scale, right, bottom), fill=255)
    mask_draw.rectangle((0, 0, width, top - 1), fill=0)

    # 口腔底色：上深下暖
    cavity = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    cavity_draw = ImageDraw.Draw(cavity)
    for y in range(top, bottom + 1):
        ratio = (y - top) / max(1, bottom - top)
        color = (
            int(66 + 74 * ratio),
            int(10 + 30 * ratio),
            int(24 + 34 * ratio),
            255,
        )
        cavity_draw.line((left, y, right, y), fill=color)

    # 舌头
    tongue_w = int((right - left) * 0.66)
    tongue_h = int((bottom - top) * 0.42)
    cx = (left + right) // 2
    cavity_draw.ellipse(
        (cx - tongue_w // 2, bottom - tongue_h, cx + tongue_w // 2, bottom + tongue_h // 4),
        fill=(176, 86, 95, 240),
    )

    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    image.paste(cavity, (0, 0), mask)

    # 上唇投影
    shadow = Image.new("L", (width, height), 0)
    shadow_draw = ImageDraw.Draw(shadow)
    for offset in range(0, 3 * scale):
        alpha = int(120 * (1 - offset / (3 * scale)))
        shadow_draw.line(
            (left, top + offset, right, top + offset),
            fill=alpha,
            width=1,
        )
    shadow = Image.composite(shadow, Image.new("L", (width, height), 0), mask)
    image.paste((36, 5, 12, 255), (0, 0), shadow)

    # 下唇高光
    highlight = Image.new("L", (width, height), 0)
    highlight_draw = ImageDraw.Draw(highlight)
    highlight_draw.arc(
        (left + scale, bottom - 2 * scale, right - scale, bottom + 2 * scale),
        start=20,
        end=160,
        fill=255,
        width=max(1, scale // 2),
    )
    highlight = highlight.filter(ImageFilter.GaussianBlur(scale * 0.35))
    image.paste((246, 186, 186, 255), (0, 0), highlight)

    return image.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.5))


def main() -> int:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    build(SCALE).save(OUT, optimize=True)
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

