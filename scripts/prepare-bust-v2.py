"""Build the halfbody V2 candidate from the 1280 See-through PSD.

Source:
  .live2d/source/seethrough/candidate_20261122_halfbody_1280.psd

Output:
  src/chat/assets/live2d/eri_call_bust_v2/

The production v1 rig (eri_call_bust) and the fullbody rig are read-only here.
No model3.json / .moc3 / .cmo3 is created.

The 1280 PSD is a halfbody character. It is uniformly scaled and cropped to the
existing 846x580 call canvas so the face width matches the current stable bust.
The face layer contains no eyes; eye whites, irides and eyelashes are separate
layers and are kept separate in the v2 manifest (features.layeredEyes = true).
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

PSD_PATH = ROOT / ".live2d" / "source" / "seethrough" / "candidate_20261122_halfbody_1280.psd"
V1_DIR = ROOT / "src" / "chat" / "assets" / "live2d" / "eri_call_bust"
V1_MANIFEST = V1_DIR / "eri-layer-manifest.json"
OUT_DIR = ROOT / "src" / "chat" / "assets" / "live2d" / "eri_call_bust_v2"
PREVIEW_DIR = ROOT / ".live2d" / "reconstructed"
CANVAS_W = 846
CANVAS_H = 580
HAIR_TOP_MARGIN = 2

# PSD layer name -> rig metadata. PSD list order is bottom-to-top.
LAYER_SPECS = {
    "back hair": {"category": "hair", "group": "head", "role": "back_hair"},
    "handwear-l": {"category": "accessory", "group": "body", "role": "sleeves"},
    "handwear-r": {"category": "accessory", "group": "body", "role": "sleeves"},
    "neck": {"category": "body", "group": "body", "role": "neck"},
    "headwear": {"category": "accessory", "group": "head", "role": "headwear"},
    "topwear": {"category": "body", "group": "body", "role": "body"},
    "eyebrow-r": {"category": "head", "group": "head", "role": "eyebrow"},
    "eyebrow-l": {"category": "head", "group": "head", "role": "eyebrow"},
    "ears-r": {"category": "head", "group": "head", "role": "ear"},
    "bottomwear": {"category": "body", "group": "body", "role": "bottomwear"},
    "ears-l": {"category": "head", "group": "head", "role": "ear"},
    "face": {"category": "head", "group": "head", "role": "face"},
    "nose": {"category": "head", "group": "head", "role": "nose"},
    "mouth": {"category": "mouth", "group": "head", "role": "mouth"},
    # PSD "-r" is viewer-left and "-l" is viewer-right (same convention as v1).
    "eyewhite-r": {"category": "eyes", "group": "head", "role": "eye_white_left"},
    "eyewhite-l": {"category": "eyes", "group": "head", "role": "eye_white_right"},
    "irides-r": {"category": "eyes", "group": "head", "role": "eye_left"},
    "eyelash-r": {"category": "eyes", "group": "head", "role": "eyelash_left"},
    "irides-l": {"category": "eyes", "group": "head", "role": "eye_right"},
    "eyelash-l": {"category": "eyes", "group": "head", "role": "eyelash_right"},
    "front hair": {"category": "hair", "group": "head", "role": "hair"},
}

EYE_SIDE_LAYERS = {
    "left": ["eyewhite-r", "irides-r", "eyelash-r"],
    "right": ["eyewhite-l", "irides-l", "eyelash-l"],
}

EYE_APERTURES = {
    "left": {
        "x": [354, 361, 367, 374, 381, 389, 396, 402, 406],
        "upper": [203, 198, 197, 191, 190, 190, 192, 197, 203],
        "lower": [209, 215, 222, 227, 230, 230, 225, 218, 209],
        "closed": [207, 211, 216, 219, 222, 221, 217, 212, 207],
    },
    "right": {
        "x": [444, 449, 455, 462, 470, 477, 484, 491, 497],
        "upper": [201, 195, 192, 189, 189, 191, 197, 200, 205],
        "lower": [208, 216, 225, 229, 230, 228, 223, 217, 210],
        "closed": [207, 211, 217, 221, 222, 220, 216, 212, 208],
    },
}


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    return slug or "layer"


def alpha_bbox(image: Image.Image, threshold: int = 8):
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


def canvas_layer(layer):
    image = layer.composite()
    if image is None:
        raise RuntimeError(f"empty layer: {layer.name}")
    image = image.convert("RGBA")
    full = Image.new("RGBA", (1280, 1280), (0, 0, 0, 0))
    full.alpha_composite(image, (layer.left, layer.top))
    return full


def resize_premultiplied(image: Image.Image, size):
    """Resize RGBA without letting transparent RGB bleed into the edges."""
    return image.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


def main() -> int:
    if not PSD_PATH.exists():
        print(f"PSD not found: {PSD_PATH}")
        return 1
    if not V1_MANIFEST.exists():
        print(f"v1 manifest not found: {V1_MANIFEST}")
        return 1

    v1 = json.loads(V1_MANIFEST.read_text(encoding="utf-8"))
    canvas = v1.get("canvas") or {"width": CANVAS_W, "height": CANVAS_H}
    if canvas.get("width") != CANVAS_W or canvas.get("height") != CANVAS_H:
        print(f"unexpected v1 canvas: {canvas}")
        return 1
    head_pivot = v1.get("headPivot") or [0.5, 0.5]
    look = dict(v1.get("look") or {})
    v1_face_layer = next((layer for layer in v1.get("layers", []) if layer.get("role") == "face"), None)
    if not v1_face_layer:
        print("v1 face layer not found")
        return 1
    v1_face = Image.open(V1_DIR / v1_face_layer["file"]).convert("RGBA")
    target_face = alpha_bbox(v1_face)
    if not target_face:
        print("v1 face has no alpha")
        return 1

    psd = PSDImage.open(PSD_PATH)
    if (psd.width, psd.height) != (1280, 1280):
        print(f"unexpected PSD size: {psd.width}x{psd.height}")
        return 1
    layers = list(psd)
    if len(layers) != 21:
        print(f"unexpected layer count: {len(layers)}")
        return 1

    face_layer = next((layer for layer in layers if layer.name == "face"), None)
    front_hair_layer = next((layer for layer in layers if layer.name == "front hair"), None)
    if not face_layer or not front_hair_layer:
        print("face/front hair layer missing")
        return 1
    new_face = alpha_bbox(canvas_layer(face_layer))
    new_front_hair = alpha_bbox(canvas_layer(front_hair_layer))
    if not new_face or not new_front_hair:
        print("new face/front hair has no alpha")
        return 1

    target_w = target_face[2] - target_face[0]
    new_w = new_face[2] - new_face[0]
    scale = target_w / new_w
    target_cx = (target_face[0] + target_face[2]) / 2
    target_cy = (target_face[1] + target_face[3]) / 2
    new_cx = (new_face[0] + new_face[2]) / 2
    new_cy = (new_face[1] + new_face[3]) / 2
    dx = target_cx - new_cx * scale
    dy = target_cy - new_cy * scale
    hair_top = new_front_hair[1] * scale + dy
    if hair_top < HAIR_TOP_MARGIN:
        dy += HAIR_TOP_MARGIN - hair_top

    print(json.dumps({
        "source": PSD_PATH.name,
        "psd": [psd.width, psd.height],
        "layers": len(layers),
        "targetFace": target_face,
        "newFace": new_face,
        "newFrontHair": new_front_hair,
        "scale": round(scale, 8),
        "dx": round(dx, 3),
        "dy": round(dy, 3),
    }, ensure_ascii=False, indent=2))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Only clear files generated by this script; never touch v1/fullbody.
    for old in OUT_DIR.glob("*.png"):
        if re.match(r"^\d{2}_", old.name) or old.name == "mouth_open.png":
            old.unlink()

    scaled_size = (round(1280 * scale), round(1280 * scale))
    manifest_layers = []
    groups = {name: [] for name in ("body", "head", "hair", "eyes", "mouth", "accessory")}
    layer_boxes = {}
    layer_files = {}
    exported = []

    for index, layer in enumerate(layers, start=1):
        spec = LAYER_SPECS.get(layer.name)
        if spec is None:
            print(f"unknown layer, extend LAYER_SPECS: {layer.name!r}")
            return 1
        if layer.kind != "pixel":
            print(f"non-pixel layer unsupported: {layer.name!r} ({layer.kind})")
            return 1

        full = canvas_layer(layer)
        scaled = resize_premultiplied(full, scaled_size)
        cropped = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
        dst_x = int(round(dx))
        dst_y = int(round(dy))
        left = max(0, dst_x)
        top = max(0, dst_y)
        right = min(CANVAS_W, dst_x + scaled.width)
        bottom = min(CANVAS_H, dst_y + scaled.height)
        if right > left and bottom > top:
            cropped.alpha_composite(
                scaled.crop((left - dst_x, top - dst_y, right - dst_x, bottom - dst_y)),
                (left, top),
            )

        file_name = f"{index:02d}_{slugify(layer.name)}.png"
        cropped.save(OUT_DIR / file_name, optimize=True)
        box = alpha_bbox(cropped)
        if not box:
            print(f"exported layer became empty: {layer.name}")
            return 1
        layer_boxes[layer.name] = box
        layer_files[layer.name] = file_name
        layer_id = slugify(layer.name).replace("_", "-")
        pivot = [0.5, 0.5]
        if spec["group"] == "head":
            pivot = list(head_pivot)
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
        exported.append({"index": index, "name": layer.name, "file": file_name, "box": box, "z": index * 10})

    # Eye regions: left = viewer-left (PSD -r), right = viewer-right (PSD -l).
    eyes = {}
    for side, names in EYE_SIDE_LAYERS.items():
        box = union_bbox([layer_boxes.get(name) for name in names])
        if not box:
            print(f"missing eye union: {side}")
            return 1
        eyes[side] = {
            "bbox": box,
            "pivot": [
                round(((box[0] + box[2]) / 2) / CANVAS_W, 4),
                round(((box[1] + box[3]) / 2) / CANVAS_H, 4),
            ],
            "lid": {
                "left": 0.4243 if side == "left" else 0.5307,
                "top": 0.359,
                "width": 0.052,
                "height": 0.023,
            },
            "aperture": EYE_APERTURES[side],
        }
        for name in names:
            layer_id = slugify(name).replace("_", "-")
            layer = next(item for item in manifest_layers if item["id"] == layer_id)
            layer["pivot"] = eyes[side]["pivot"]

    mouth_box = layer_boxes.get("mouth")
    if not mouth_box:
        print("mouth layer is empty")
        return 1
    mouth_cx = (mouth_box[0] + mouth_box[2]) / 2
    open_w, open_h = 30, 20
    mouth_open_src = V1_DIR / "06_MOUTH_OPEN.png"
    if not mouth_open_src.exists():
        print(f"v1 open-mouth asset missing: {mouth_open_src}")
        return 1
    Image.open(mouth_open_src).convert("RGBA").resize((open_w, open_h), Image.LANCZOS).save(
        OUT_DIR / "mouth_open.png", optimize=True
    )
    mouth = {
        "bbox": mouth_box,
        "pivot": [round(mouth_cx / CANVAS_W, 4), round(((mouth_box[1] + mouth_box[3]) / 2) / CANVAS_H, 4)],
        "open": {
            "left": round(mouth_cx / CANVAS_W, 4),
            "top": round(max(0, mouth_box[1] - 2) / CANVAS_H, 4),
            "width": round(open_w / CANVAS_W, 4),
            "height": round(open_h / CANVAS_H, 4),
        },
        "openImage": "mouth_open.png",
    }
    mouth_layer = next(item for item in manifest_layers if item["id"] == "mouth")
    mouth_layer["pivot"] = mouth["pivot"]

    # Rebuild composite from exported layers, in z order, for verification.
    composite = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
    for item in sorted(manifest_layers, key=lambda layer: layer["z"]):
        composite.alpha_composite(Image.open(OUT_DIR / item["file"]).convert("RGBA"))
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    preview = Image.new("RGBA", (CANVAS_W, CANVAS_H), (26, 13, 19, 255))
    preview.alpha_composite(composite)
    preview.save(PREVIEW_DIR / "eri_call_bust_v2_preview.png", optimize=True)

    # Back hair audit: report alpha and the final crop intersection. No keying was
    # done because the PSD content bottom (y=1052) is outside the 580px crop.
    bh = next((layer for layer in layers if layer.name == "back hair"), None)
    back_hair_audit = None
    if bh:
        bh_full = canvas_layer(bh)
        back_hair_audit = {
            "psdBox": [bh.left, bh.top, bh.right, bh.bottom],
            "psdAlphaBbox": alpha_bbox(bh_full),
            "psdContentBottom": bh.bottom,
            "finalCropYRangePsd": [round((0 - dy) / scale, 1), round((CANVAS_H - dy) / scale, 1)],
            "note": "PSD 矩形填充底边在 final crop 之外；最终 846x580 预览无矩形填充，未做破坏性 keying。",
        }

    manifest = {
        "type": "layered-rig",
        "version": 2,
        "model": "Erii_Call_Bust_V2",
        "canvas": {"width": CANVAS_W, "height": CANVAS_H},
        "source": PSD_PATH.name,
        "requiredRoles": ["face", "body", "back_hair", "hair", "headwear"],
        "headPivot": head_pivot,
        "look": look,
        "features": {
            "blink": True,
            "eyeFollow": True,
            "mouthOpen": True,
            "layeredEyes": True,
        },
        "eyes": eyes,
        "mouth": mouth,
        "groups": groups,
        "layers": manifest_layers,
        "notes": [
            "1280 PSD 统一缩放后裁到 846×580；face 宽度与 v1 参考一致。",
            "face 不含眼睛；eyewhite/irides/eyelash 保持独立层，features.layeredEyes=true。",
            "虹膜独立跟随视线。眨眼时眼白和虹膜随眼裂收拢，睫毛过渡到闭眼线。",
            "back hair 的 PSD 底边 y=1052 在最终裁切外；最终画布未见矩形填充，未做 color key。",
        ],
        "runtime": {
            "mode": "layered",
            "nativeModelUrl": None,
        },
    }
    (OUT_DIR / "eri-layer-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    report = {
        "source": str(PSD_PATH),
        "psd": {"width": psd.width, "height": psd.height, "layers": len(layers)},
        "transform": {"scale": scale, "dx": dx, "dy": dy, "targetFace": target_face, "newFace": new_face,
                      "newFrontHair": new_front_hair, "hairTopMargin": HAIR_TOP_MARGIN},
        "canvas": [CANVAS_W, CANVAS_H],
        "backHair": back_hair_audit,
        "eyes": eyes,
        "mouth": mouth,
        "groups": groups,
        "layers": exported,
        "warnings": [
            "仅 PNG + manifest；未生成 model3.json/.moc3/.cmo3。",
            "没有修改 v1 eri_call_bust 或 fullbody。",
            "back hair 未做 color key；若未来改变裁切并看到矩形填充，需要重新审查。",
        ],
    }
    (OUT_DIR / "layer-export-report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    readme = f"""# 绘梨衣半身通话候选 V2

## 来源与画布

- PSD：`{PSD_PATH.name}`（1280×1280，21 个像素层）
- 候选画布：846×580（与稳定半身 v1 一致）
- 缩放：`{scale:.6f}`，`dx={dx:.3f}`，`dy={dy:.3f}`
- 目标 face bbox：`{target_face}`（v1 参考）
- 变换后 face bbox：`{new_face}`

## 眼部

- `face` 层不含眼睛。
- `eyewhite-*`、`irides-*`、`eyelash-*` 保持独立。
- 虹膜独立跟随视线。眨眼时眼白和虹膜随眼裂收拢，睫毛过渡到闭眼线。
- 不预合成眼睛，不叠加额外白色贴片。

## 默认与切换

- 默认仍使用生产版 `eri_call_bust`。
- 候选入口：`bustV2`（顶栏“半身 V2”或 `?rig=bustV2`）。
- 候选加载失败会回退到当前半身。

## 重新生成

```powershell
$env:PYTHONPATH = "$PWD\\.live2d\\psd-tools"
python scripts\\prepare-bust-v2.py
```

脚本只写 `eri_call_bust_v2/`，不会改 `eri_call_bust/` 或 fullbody。

## 已知问题

- 仍是分层 PNG，不是 Cubism 模型。
- `back hair` 在 PSD 内容底边有暗色团块，但该底边在 846×580 裁切外；最终画布未见矩形填充，未做 keying。
- `mouth_open.png` 复用 v1 的 30×20 张嘴贴图。
- 眼睛白圈/边缘质量依赖这次 1280 PSD；如果仍有明显白边，需要 look at 高分辨率眼部重生成或人工清理。
"""
    (OUT_DIR / "README.md").write_text(readme, encoding="utf-8")

    print(json.dumps({
        "output": str(OUT_DIR),
        "layers": len(manifest_layers),
        "canvas": [CANVAS_W, CANVAS_H],
        "scale": scale,
        "eyes": eyes,
        "mouth": mouth,
        "backHair": back_hair_audit,
        "preview": str(PREVIEW_DIR / "eri_call_bust_v2_preview.png"),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
