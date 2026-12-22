"""Prepare call-window rig layers for the layered fallback.

The ten aligned PNG layers were reconstructed from a flattened illustration.
Each part is a full-canvas cutout whose outer few pixels still carry the
original background/rim colour. When Chromium scales the layers down, that rim
shows up as a light fringe around the eyes, and a moved head exposes the face
cutout edge.

This script keeps the original files untouched and writes `*_clean.png`
variants where only the outermost few pixels are colour-blended into the layer
that sits behind them. Alpha and geometry are unchanged, so pivots in
eri-layer-manifest.json stay valid.

Usage:
    python scripts/prepare-call-rig-layers.py
    python scripts/prepare-call-rig-layers.py --blend 5
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".live2d" / "psd-tools"
if TOOLS.exists():
    sys.path.insert(0, str(TOOLS))

import numpy as np  # type: ignore  # noqa: E402
from PIL import Image, ImageFilter  # type: ignore  # noqa: E402

LAYER_DIR = ROOT / "src" / "chat" / "assets" / "live2d" / "eri_call_bust"

# 只处理会被移动或缩放的部位；身体、后发、袖子保持原样。
BLEND_TARGETS = {
    "03_FACE_BASE.png": ("background", 5),
    "05_EYE_LEFT.png": ("face", 4),
    "05_EYE_RIGHT.png": ("face", 4),
    "06_MOUTH.png": ("face", 3),
}


def load(name: str) -> Image.Image:
    return Image.open(LAYER_DIR / name).convert("RGBA")


def alpha_distance(mask: np.ndarray, width: int) -> np.ndarray:
    """Return per-pixel distance (0..width) to the nearest transparent pixel."""
    distance = np.zeros(mask.shape, dtype=np.float32)
    current = mask.copy()
    depth = 0
    while current.any() and depth < width:
        depth += 1
        eroded = np.array(
            Image.fromarray((current * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))
        ) > 0
        distance[mask & ~eroded] = depth
        current = eroded
    if current.any():
        distance[current] = width
    return distance


def smoothstep(values: np.ndarray) -> np.ndarray:
    clipped = np.clip(values, 0.0, 1.0)
    return clipped * clipped * (3.0 - 2.0 * clipped)


def blend_towards(image: Image.Image, behind: np.ndarray, width: int) -> Image.Image:
    source = np.array(image.convert("RGBA")).astype(np.float32)
    mask = source[:, :, 3] > 0
    distance = alpha_distance(mask, width)
    weight = smoothstep(distance / max(1, width))
    usable = mask & (behind[:, :, 3] > 0)
    weight = np.where(usable, weight, 1.0)

    result = source.copy()
    for channel in range(3):
        result[:, :, channel] = behind[:, :, channel] * (1 - weight) + source[:, :, channel] * weight
    return Image.fromarray(np.clip(result, 0, 255).astype(np.uint8), "RGBA")


def background_composite() -> np.ndarray:
    canvas = Image.new("RGBA", (846, 580), (0, 0, 0, 0))
    for name in ("01_BODY_BASE.png", "02_BACK_HAIR.png"):
        canvas.alpha_composite(load(name))
    return np.array(canvas).astype(np.float32)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--blend", type=int, default=0, help="override blend width for every target")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    if not LAYER_DIR.is_dir():
        print(f"layer directory not found: {LAYER_DIR}")
        return 1

    face = np.array(load("03_FACE_BASE.png")).astype(np.float32)
    background = background_composite()
    sources = {"face": face, "background": background}

    written = []
    for name, (mode, width) in BLEND_TARGETS.items():
        if args.blend:
            width = args.blend
        source_path = LAYER_DIR / name
        if not source_path.exists():
            print(f"skip missing {name}")
            continue
        image = load(name)
        result = blend_towards(image, sources[mode], width)
        out_name = name.replace(".png", "_clean.png")
        out_path = LAYER_DIR / out_name
        if not args.dry_run:
            result.save(out_path, optimize=True)
        written.append((out_name, width, out_path.stat().st_size if out_path.exists() else 0))

    for name, width, size in written:
        print(f"{name}: blend={width}px bytes={size}")
    print(f"done ({len(written)} layers) -> {LAYER_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
