# Live2D runtime assets

## 当前状态

- `eri_call_bust/` 里是 10 张 846×580 的对齐 PNG，用 `eri-layer-manifest.json`
  驱动通话页的「分层半身 rig」。
- `eri_call_fullbody/` 是新增的 23 张 768×768 全身候选，同样由 manifest 驱动；
  通话页顶栏「半身 / 全身」可切换，默认仍是半身。
- `model3.json` 和 `.moc3` **尚未导出**。在导出之前，通话页不会尝试渲染原生模型，
  只会显示分层角色，并在左下角说明原因。
- 原生入口固定为 `eri://asset/eri_call_bust/model3.json`。

## 分层文件

| 文件 | 用途 |
| --- | --- |
| `01_BODY_BASE.png` / `02_BACK_HAIR.png` / `08_SLEEVES_clean.png` | 身体组，不随头部移动 |
| `03_FACE_BASE.png` | 脸部原图（保留） |
| `03_FACE_BASE_clean.png` | 与背景层做 5px 边缘混色，头部移动时不露白边 |
| `04_FRONT_HAIR.png` / `07_BOW_*.png` | 头发与发饰，跟随头部 |
| `05_EYE_LEFT.png` / `05_EYE_RIGHT.png` | 眼部原图（保留） |
| `05_EYE_*_clean.png` | 与脸做 4px 边缘混色，消除缩放后的亮边 |
| `06_MOUTH.png` | 闭口原图（保留） |
| `06_MOUTH_clean.png` | 与脸做 3px 边缘混色 |
| `06_MOUTH_OPEN.png` | 30×20 的柔边张嘴贴图，由 `scripts/build-open-mouth.py` 生成 |

`*_clean.png` 只改最外几像素的颜色，alpha 与几何不变，所以 manifest 里的 pivot
仍然有效。原图保留，随时可以重跑：

```powershell
python scripts\prepare-call-rig-layers.py
python scripts\build-open-mouth.py
```

## 半身 V2 候选（`eri_call_bust_v2/`）

- 来源：`.live2d/source/seethrough/candidate_20261122_halfbody_1280.psd`（1280×1280，21 层）。
- 统一缩放后裁到 **846×580**，face 宽度对齐稳定半身 `eri_call_bust` 参考。
- 21 个对齐透明 PNG；`face` 不含眼睛，`eyewhite-*` / `irides-*` / `eyelash-*` 保持独立。
- manifest `features.layeredEyes = true`：
  - 只有 irides 跟随眼球；
  - eyewhite / eyelash 留在头部；
  - 眨眼时三层一起隐藏，由 `rig-lid` 显示闭眼线。
- 默认仍使用生产版 `eri_call_bust`；顶栏“半身 V2”或 `call.html?rig=bustV2` 切换，
  加载失败自动回退稳定半身。
- 重新生成：`python scripts\prepare-bust-v2.py`。
- back hair 的 PSD 暗色内容底边在最终裁切之外；846×580 预览未见矩形填充，未做 keying。

## 全身候选（`eri_call_fullbody/`）

- 来源：`.live2d/source/seethrough/candidate_20261121_seethrough_output.psd`（768×768）。
- 23 层对齐透明 PNG，按 PSD bottom-to-top 顺序堆叠；manifest 画布 768×768。
- category 分组：body 5、head 6、hair 2、eyes 6、mouth 1、accessory 3。
- 变换分组：head 15、body 8；`headPivot` 为 `[0.5013, 0.1706]`。
- 顶栏下拉切换，也支持 `call.html?rig=fullbody`；默认无参数时仍为半身。
- 全身加载失败会自动回退半身，并恢复下拉框。
- 眼部：原始 `10_face.png` 是不含眼睛的脸底；运行时 face 指向
  `10_face_with_eyes.png`（face + 6 个眼部层本地合成），6 个眼部叠加层在 manifest 中
  `enabled:false`；全身仍关闭眨眼/眼动。详细说明见
  [`eri_call_fullbody/README.md`](./eri_call_fullbody/README.md)。
- 重新生成：`python scripts\prepare-fullbody-rig.py`。注意该脚本会恢复原始 23 层
  （face 指向 `10_face.png`、6 个眼部层启用），重跑后需要重新应用眼部合成/禁用步骤。

## 原生模型要求

Cubism 导出后，`eri_call_bust/` 下应有：

```
model3.json
eri_call_bust.moc3
textures\texture_00.png ...
```

要求：

1. `model3.json` 的 `FileReferences.Moc` 指向真实 `.moc3`；
2. `.moc3` 前 4 字节是 `MOC3`（通话页会校验，失败就不加载）；
3. 贴图路径相对 `model3.json` 可解析；
4. `src/chat/vendor/live2d/` 的运行时三件套存在（见该目录 README）；
5. 用 `node scripts\validate-live2d-call.js` 确认 `native.model3Present === true`。

原生加载失败不会影响演示：`character.js` 会留在分层 rig，并在 `#native-reason`
里显示失败原因。
