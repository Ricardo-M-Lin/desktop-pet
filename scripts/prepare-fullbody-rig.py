"""Export the full-body call candidate from the see-through PSD.

Source:
  .live2d/source/seethrough/candidate_20261121_seethrough_output.psd

Output:
  src/chat/assets/live2d/eri_call_fullbody/*.png
  src/chat/assets/live2d/eri_call_fullbody/eri-layer-manifest.json
  src/chat/assets/live2d/eri_call_fullbody/mouth_open.png
  src/chat/assets/live2d/eri_call_fullbody/layer-export-report.json

The half-body rig (eri_call_bust) is never touched. No model3.json / .moc3 /
.cmo3 is created or modified.

Known limitation of this candidate: the `face` layer already contains the baked
eyes, so hiding the separate eye layers cannot produce a real blink. The
manifest therefore declares blink/eyeFollow as disabled; the eye region metadata
is still exported for future cleanup or Cubism rigging.

Usage:
    python scripts/prepare-fullbody-rig.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".live2d" / "psd-tools"
if TOOLS.exists():
    sys.path.insert(0, str(TOOLS))

import numpy as np  # type: ignore  # noqa: E402
from PIL import Image  # type: ignore  # noqa: E402
from psd_tools import PSDImage  # type: ignore  # noqa: E402

PSD_PATH = ROOT / ".live2d" / "source" / "seethrough" / "candidate_20261121_seethrough_output.psd"
OUT_DIR = ROOT / "src" / "chat" / "assets" / "live2d" / "eri_call_fullbody"
BUST_MOUTH_OPEN = ROOT / "src" / "chat" / "assets" / "live2d" / "eri_call_bust" / "06_MOUTH_OPEN.png"

CANVAS_W = 768
CANVAS_H = 768

# PSD layer name -> rig metadata. The list order is the PSD stack order
# (psd-tools returns bottom-to-top); z is assigned from that order.
LAYER_SPECS = {
    "back hair": {"category": "hair", "group": "body", "role": "back_hair"},
    "legwear": {"category": "body", "group": "body", "role": "legwear"},
    "handwear-l": {"category": "accessory", "group": "body", "role": "handwear_left"},
    "handwear-r": {"category": "accessory", "group": "body", "role": "handwear_right"},
    "footwear": {"category": "body", "group": "body", "role": "footwear"},
    "bottomwear": {"category": "body", "group": "body", "role": "bottomwear"},
    "neck": {"category": "body", "group": "body", "role": "neck"},
    "topwear": {"category": "body", "group": "body", "role": "topwear"},
    "eyebrow-l": {"category": "head", "group": "head", "role": "eyebrow"},
    "face": {"category": "head", "group": "head", "role": "face"},
    "nose": {"category": "head", "group": "head", "role": "nose"},
    "mouth": {"category": "mouth", "group": "head", "role": "mouth"},
    "eyewhite-r": {"category": "eyes", "group": "head", "role": "eye_right"},
    "eyewhite-l": {"category": "eyes", "group": "head", "role": "eye_left"},
    "eyebrow-r": {"category": "head", "group": "head", "role": "eyebrow"},
    "ears-l": {"category": "head", "group": "head", "role": "ear"},
    "eyelash-l": {"category": "eyes", "group": "head", "role": "eye_left"},
    "ears-r": {"category": "head", "group": "head", "role": "ear"},
    "eyelash-r": {"category": "eyes", "group": "head", "role": "eye_right"},
    "irides-r": {"category": "eyes", "group": "head", "role": "eye_right"},
    "irides-l": {"category": "eyes", "group": "head", "role": "eye_left"},
    "headwear": {"category": "accessory", "group": "head", "role": "headwear"},
    "front hair": {"category": "hair", "group": "head", "role": "front_hair"},
}

EYE_SIDE_LAYERS = {
    "right": ["eyewhite-r", "eyelash-r", "irides-r"],
    "left": ["eyewhite-l", "eyelash-l", "irides-l"],
}


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    return slug or "layer"


def alpha_bbox(image: Image.Image, threshold: int = 16):
    alpha = np.array(image.getchannel("A"))
    ys, xs = np.where(alpha > threshold)
    if len(xs) == 0:
        return None
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def union_bbox(boxes):
    boxes = [box for box in boxes if box]
    if not boxes:
        return None
    return [
        min(box[0] for box in boxes),
        min(box[1] for box in boxes),
        max(box[2] for box in boxes),
        max(box[3] for box in boxes),
    ]


def normalized_box(box):
    if not box:
        return None
    return [box[0] / CANVAS_W, box[1] / CANVAS_H, box[2] / CANVAS_W, box[3] / CANVAS_H]


def build_open_mouth(width: int = 16, height: int = 14):
    if BUST_MOUTH_OPEN.exists():
        source = Image.open(BUST_MOUTH_OPEN).convert("RGBA")
        return source.resize((width, height), Image.LANCZOS)
    # Fallback: simple soft oval, used only if the bust asset is missing.
    scale = 8
    image = Image.new("RGBA", (width * scale, height * scale), (0, 0, 0, 0))
    from PIL import ImageDraw, ImageFilter  # local import

    draw = ImageDraw.Draw(image)
    draw.ellipse(
        (2 * scale, 2 * scale, (width - 2) * scale, (height - 2) * scale),
        fill=(78, 13, 27, 255),
    )
    draw.ellipse(
        (5 * scale, (height - 6) * scale, (width - 5) * scale, (height - 1) * scale),
        fill=(176, 86, 95, 235),
    )
    return image.resize((width, height), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.5))


def main() -> int:
    if not PSD_PATH.exists():
        print(f"PSD not found: {PSD_PATH}")
        return 1

    psd = PSDImage.open(PSD_PATH)
    if (psd.width, psd.height) != (CANVAS_W, CANVAS_H):
        print(f"unexpected canvas: {psd.width}x{psd.height}")
        return 1

    layers = list(psd)
    if len(layers) != 23:
        print(f"unexpected layer count: {len(layers)}")
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Remove only assets generated by this script; keep unrelated files.
    for old in OUT_DIR.glob("*.png"):
        if re.match(r"^\d{2}_", old.name) or old.name == "mouth_open.png":
            old.unlink()

    manifest_layers = []
    groups = {name: [] for name in ("body", "head", "hair", "eyes", "mouth", "accessory")}
    layer_boxes = {}
    layer_files = {}
    dropped = []
    sizes = {}

    for index, layer in enumerate(layers, start=1):
        spec = LAYER_SPECS.get(layer.name)
        if spec is None:
            print(f"unknown layer, please extend LAYER_SPECS: {layer.name!r}")
            return 1
        if layer.kind != "pixel":
            print(f"non-pixel layer is not supported: {layer.name!r} ({layer.kind})")
            return 1

        composite = layer.composite()
        if composite is None:
            dropped.append(layer.name)
            continue
        composite = composite.convert("RGBA")
        if composite.size != (layer.width, layer.height):
            print(f"unexpected layer image size: {layer.name} {composite.size}")
            return 1

        canvas = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
        canvas.alpha_composite(composite, (layer.left, layer.top))
        file_name = f"{index:02d}_{slugify(layer.name)}.png"
        target = OUT_DIR / file_name
        canvas.save(target, optimize=True)
        sizes[file_name] = target.stat().st_size

        box = alpha_bbox(canvas)
        layer_boxes[layer.name] = box
        layer_files[layer.name] = file_name

        layer_id = slugify(layer.name).replace("_", "-")
        pivot = [0.5, 0.5]
        if spec["group"] == "head":
            pivot = [0.5, 0.1706]  # replaced with the face-derived pivot below

        manifest_layers.append({
            "id": layer_id,
            "file": file_name,
            "sourceName": layer.name,
            "role": spec["role"],
            "category": spec["category"],
            "group": spec["group"],
            "z": index * 10,
            "pivot": pivot,
            "bbox": box,
        })
        groups[spec["category"]].append(layer_id)

    if dropped:
        print(f"dropped empty layers: {dropped}")
    if len(manifest_layers) != 23:
        print(f"expected 23 exported layers, got {len(manifest_layers)}")
        return 1

    face_box = layer_boxes.get("face")
    if not face_box:
        print("face layer is empty")
        return 1
    head_pivot = [
        round(((face_box[0] + face_box[2]) / 2) / CANVAS_W, 4),
        round((face_box[3] + 2) / CANVAS_H, 4),
    ]

    # Per-side eye region (union of eyewhite / eyelash / irides).
    eye_regions = {}
    for side, names in EYE_SIDE_LAYERS.items():
        box = union_bbox([layer_boxes.get(name) for name in names])
        if not box:
            print(f"missing eye region: {side}")
            return 1
        eye_regions[side] = box

    def lid_box(box):
        height = max(1, int(round((box[3] - box[1]) * 0.62)))
        return {
            "left": round(box[0] / CANVAS_W, 4),
            "top": round(box[1] / CANVAS_H, 4),
            "width": round((box[2] - box[0]) / CANVAS_W, 4),
            "height": round(height / CANVAS_H, 4),
        }

    eyes = {}
    for side, box in eye_regions.items():
        eyes[side] = {
            "pivot": [
                round(((box[0] + box[2]) / 2) / CANVAS_W, 4),
                round(((box[1] + box[3]) / 2) / CANVAS_H, 4),
            ],
            "bbox": box,
            "lid": lid_box(box),
        }

    mouth_box = layer_boxes.get("mouth")
    if not mouth_box:
        print("mouth layer is empty")
        return 1
    mouth_center_x = (mouth_box[0] + mouth_box[2]) / 2
    open_width, open_height = 16, 14
    open_top = max(0, mouth_box[1] - 1)
    mouth = {
        "bbox": mouth_box,
        "pivot": [round(mouth_center_x / CANVAS_W, 4), round(((mouth_box[1] + mouth_box[3]) / 2) / CANVAS_H, 4)],
        "open": {
            "left": 0.5,
            "top": round(open_top / CANVAS_H, 4),
            "width": round(open_width / CANVAS_W, 4),
            "height": round(open_height / CANVAS_H, 4),
        },
        "openImage": "mouth_open.png",
    }
    build_open_mouth(open_width, open_height).save(OUT_DIR / "mouth_open.png", optimize=True)

    # Use the face-derived head pivot for all head-following layers; eye/mouth
    # layers use their own pivots.
    for layer in manifest_layers:
        if layer["group"] == "head":
            if layer["sourceName"] in sum(EYE_SIDE_LAYERS.values(), []):
                side = "right" if layer["sourceName"].endswith("-r") else "left"
                layer["pivot"] = eyes[side]["pivot"]
            elif layer["sourceName"] == "mouth":
                layer["pivot"] = mouth["pivot"]
            else:
                layer["pivot"] = head_pivot

    layers_sorted = sorted(manifest_layers, key=lambda item: item["z"])
    # Rebuild the real composite bbox from all exported layers.
    full = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
    for layer in layers_sorted:
        image = Image.open(OUT_DIR / layer["file"]).convert("RGBA")
        full.alpha_composite(image)
    composite_bbox = alpha_bbox(full, threshold=8)
    preview_path = ROOT / ".live2d" / "reconstructed" / "eri_call_fullbody_preview.png"
    preview_path.parent.mkdir(parents=True, exist_ok=True)
    full.save(preview_path, optimize=True)

    manifest = {
        "type": "layered-rig",
        "version": 2,
        "model": "Erii_Call_Fullbody",
        "canvas": {"width": CANVAS_W, "height": CANVAS_H},
        "source": PSD_PATH.name,
        "requiredRoles": ["face", "bottomwear"],
        "headPivot": head_pivot,
        "look": {
            "headX": 0.55,
            "headY": 0.4,
            "headRot": 0.6,
            "eyeX": 0,
            "eyeY": 0,
            "smoothing": 10,
        },
        "features": {
            "blink": False,
            "eyeFollow": False,
            "mouthOpen": True,
            "note": "face 图层已烘焙眼睛，隐藏 eye 图层无法真正闭眼；眼部跟随/眨眼先关闭，避免重影。",
        },
        "eyes": eyes,
        "mouth": mouth,
        "groups": groups,
        "layers": layers_sorted,
        "notes": [
            "源 PSD 为 see-through 分解，face 层包含完整眼睛；eye 相关 PNG 是叠加层。",
            "多个图层存在重复/重叠像素，合成顺序必须严格按 PSD 的 bottom-to-top 顺序（z 10..230）。",
            "本 rig 仅使用 PNG，不包含 model3.json / .moc3；原生 Cubism 导出仍需手动完成。",
        ],
        "runtime": {
            "mode": "layered",
            "nativeModelUrl": None,
            "parameters": [
                "ParamAngleX",
                "ParamAngleY",
                "ParamAngleZ",
                "ParamEyeBallX",
                "ParamEyeBallY",
                "ParamEyeLOpen",
                "ParamEyeROpen",
                "ParamMouthOpenY",
                "ParamBreath",
            ],
        },
    }
    (OUT_DIR / "eri-layer-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    report = {
        "source": str(PSD_PATH),
        "canvas": [CANVAS_W, CANVAS_H],
        "layerCount": len(layers_sorted),
        "compositeBBox": composite_bbox,
        "headPivot": head_pivot,
        "eyes": eyes,
        "mouth": mouth,
        "groups": groups,
        "layers": [
            {
                "z": item["z"],
                "sourceName": item["sourceName"],
                "file": item["file"],
                "category": item["category"],
                "group": item["group"],
                "role": item["role"],
                "bbox": item["bbox"],
                "bytes": sizes.get(item["file"], 0),
            }
            for item in layers_sorted
        ],
        "sizes": sizes,
        "warnings": [
            "face 图层含烘焙眼睛：blink/eyeFollow 关闭",
            "see-through 图层存在重复/重叠像素；顺序敏感",
            "未生成 model3.json / .moc3 / .cmo3",
        ],
    }
    (OUT_DIR / "layer-export-report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    print(json.dumps({
        "layerCount": len(layers_sorted),
        "canvas": [CANVAS_W, CANVAS_H],
        "compositeBBox": composite_bbox,
        "headPivot": head_pivot,
        "groups": {key: len(value) for key, value in groups.items()},
        "eyes": {key: value["bbox"] for key, value in eyes.items()},
        "mouth": mouth["bbox"],
        "totalBytes": sum(sizes.values()),
        "output": str(OUT_DIR),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

