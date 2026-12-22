# 绘梨衣半身通话候选 V2

## 来源与画布

- PSD：`candidate_20261122_halfbody_1280.psd`（1280×1280，21 个像素层）
- 候选画布：846×580（与稳定半身 v1 一致）
- 缩放：`0.852535`，`dx=-126.811`，`dy=-199.198`
- 目标 face bbox：`[331, 65, 516, 286]`（v1 参考）
- 新 PSD face bbox：`[537, 321, 754, 577]`
- 最终 face bbox：约 `[331, 75, 516, 293]`

## 眉毛与闭嘴（本次最小修补）

- `eyebrow-r` / `eyebrow-l` 的 z 调整为 `205` / `206`：
  - 位于 `face`（120）之上；
  - 位于 `front hair`（210）之下；
  - PNG 内容没有修改。
- 当前 PSD 的刘海对眉毛遮挡很重：228 个 eyebrow 像素中约 161 个被完全不透明刘海覆盖、15 个半透明覆盖、52 个低 alpha；846×580 合成和截图中眉毛仍几乎不可见。
  - 没有把眉毛抬到头发之上，也没有挖刘海；这符合“保持刘海自然遮挡”。
  - 如果必须明显看到眉毛，需要后续允许局部刘海开孔/调整发际线或眉毛位置，属于额外美术修改。
- 闭嘴线新增 `14_mouth_line.png`（21×3 px 有效 alpha，落在原 mouth bbox 内）：
  - 原 `14_mouth.png` 保留；
  - `mouth_open.png` 保留；
  - 张嘴时 `.rig-mouth`（z 300）覆盖闭嘴线，不残留；
  - 颜色为暗红，无白色边缘，两端不出 bbox。

## 眼部

- `face` 层不含眼睛。
- `eyewhite-*`、`irides-*`、`eyelash-*` 保持独立。
- manifest `features.layeredEyes = true`：
  - irides 跟随眼球；
  - eyewhite / eyelash 留在头部；
  - 眨眼时三层一起隐藏，显示 CSS 闭眼线。
- 不预合成眼睛，不叠加额外白色贴片。

## 默认与切换

- 默认仍使用生产版 `eri_call_bust`。
- 候选入口：`bustV2`（顶栏“半身 V2”或 `?rig=bustV2`）。
- 候选加载失败会回退到当前半身。

## 重新生成

```powershell
$env:PYTHONPATH = "$PWD\.live2d\psd-tools"
python scripts\prepare-bust-v2.py
```

脚本只写 `eri_call_bust_v2/`，不会改 `eri_call_bust/` 或 fullbody。

## 已知问题

- 仍是分层 PNG，不是 Cubism 模型。
- `back hair` 在 PSD 内容底边有暗色团块，但该底边在 846×580 裁切外；最终画布未见矩形填充，未做 keying。
- `mouth_open.png` 复用 v1 的 30×20 张嘴贴图。
- 闭嘴线是新增的独立 PNG，不是 PSD 原始嘴部；张嘴效果仍是近似。
- 眉毛层级已修正，但当前刘海几乎完全遮住眉毛；没有强行露出。
- 眼睛白圈/边缘质量依赖这次 1280 PSD；如果仍有明显白边，需要高分辨率眼部重生成或人工清理。
