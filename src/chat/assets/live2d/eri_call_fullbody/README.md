# 绘梨衣全身通话模型候选（分层）

## 来源

- PSD：`.live2d/source/seethrough/candidate_20261121_seethrough_output.psd`
- 画布：768 × 768（8BPS，RGBA，23 个像素层）
- 导出脚本：`scripts/prepare-fullbody-rig.py`
- 本目录除 `mouth_open.png` 外均为 768×768 的**对齐透明图层**，按 PSD 的 bottom-to-top 顺序堆叠。
- 运行时 face 使用 `10_face_with_eyes.png`（由 `10_face.png` + 6 个眼部层在本地合成）。原始 `10_face.png` 和 6 个眼部 PNG 都保留。

## 图层与分组

| category | 图层 |
| --- | --- |
| body | legwear、footwear、bottomwear、neck、topwear |
| head | face、eyebrow-l/r、nose、ears-l/r |
| hair | back hair、front hair |
| eyes | eyewhite-l/r、eyelash-l/r、irides-l/r |
| mouth | mouth |
| accessory | handwear-l/r、headwear |

`group` 是变换归属，不是 category：

- `head`（跟随头部）：face、eyebrow、nose、ears、eyes、mouth、front hair、headwear
- `body`（静止）：back hair、legwear、footwear、bottomwear、neck、topwear、handwear-l/r

`back hair` 虽然 category 是 hair，但为了不把长发甩出身体轮廓，变换时归 body。
`handwear` 是 accessory，但作为手臂的一部分归 body。

## manifest 关键参数

- `headPivot`: `[0.5013, 0.1706]`（脸底部中心，约 y=131/768）
- `eyes.left`: bbox `[394,84,415,101]`，pivot `[0.5267,0.1204]`
- `eyes.right`: bbox `[353,84,376,100]`，pivot `[0.4746,0.1198]`
- `mouth`: bbox `[381,114,389,116]`，open box 为 16×14 源像素，`openImage: mouth_open.png`
- `look`: headX 0.55%、headY 0.4%、headRot 0.6°、eyeX/eyeY 0（眼部静态）
- `features`: `blink: false`、`eyeFollow: false`、`mouthOpen: true`

## 当前眼部修复

原始导出的 `10_face.png` 是**不带眼睛的脸底**；眼睛由 6 个眼部层组合：
eyewhite-l/r、eyelash-l/r、irides-l/r。

修复方式：

- 用现有 768 资源在本地合成 `10_face_with_eyes.png`（`10_face.png` + 6 个眼部层）。
- manifest 的 `face` 条目改指向 `10_face_with_eyes.png`。
- 6 个眼部层保留 manifest 条目，但加 `enabled: false`。
- `character.js` 只对 `fullbody` 跳过 `enabled: false` 的层；半身完全不受影响。
- `features.blink` / `features.eyeFollow` 仍为 `false`，没有额外 CSS 眨眼线或眼球跟随。

结果：脸部只渲染一套眼睛，消除 6 个眼部层独立叠加造成的白边/重影；
原始 `10_face.png`、6 个眼部 PNG 和 manifest 条目都保留，方便未来 Live2D 拆分。

## 为什么眼部仍是静态

当前没有独立的眼皮（eyelid）和眼球（eye ball）拆分；`face_with_eyes` 是一张
已经画好眼睛的静态图。保留 eye 区域/lid 元数据是为了未来清理成
`face_clean` + 独立眼睛层，或进入 Cubism 做 ArtMesh/参数绑定。

因此全身版：

- 关闭自动眨眼和眼部跟随；
- 保留头部 look 和 mouth open 叠加；
- 不在眼睛上额外叠加 CSS 眨眼线。

## 切换方式

1. 通话页顶栏「半身 / 全身」下拉框（默认半身）。
2. URL 参数：`call.html?rig=fullbody`（默认无参数 = 半身）。
3. 调试：`window.__eriCallDebug.setRig('fullbody')`。

切换失败（manifest 或必需图层缺失）会自动重建半身 rig，并把下拉框恢复为「半身」。
半身版 `eri_call_bust/` 完全保留，是默认回退。

## 布局

- 768:768 画布，`--rig-aspect` = `768 / 768`。
- 普通窗口：右侧给摄像头卡片留 padding，底部给字幕留空间，角色完整显示。
- 全屏 / 16:9：同一套 1:1 房间 + 全屏放大规则，鞋子、头发、袖子都不裁切。
- 摄像头卡片仍在右上角，全屏同步放大。

## 重新生成

```powershell
$env:PYTHONPATH = "$PWD\.live2d\psd-tools"
python scripts\prepare-fullbody-rig.py
```

脚本只写 `eri_call_fullbody/`，不会改 `eri_call_bust/`，也不会生成
`model3.json` / `.moc3` / `.cmo3`。

注意：脚本按 PSD 重新导出原始 23 层，会把 manifest 恢复成“face 指向
`10_face.png`、6 个眼部层启用”的原始状态。**重跑脚本后需要重新应用上面的眼部合成/禁用步骤**，
否则会回到脸部没有眼睛的原始导出。

## 已知问题

- 眼部修复是运行时前的本地合成，不是新的 See-through 生成；没有修改 PSD。
- 原始 `10_face.png` 不含眼睛，6 个眼部层不是重复层，而是眼睛本体；不要直接禁用它们而不做合成。
- 遮挡/重复像素：see-through 分解出的图层在原图重叠区域有重复像素；必须严格按 PSD
  顺序堆叠，不能按 category 重排。
- 头部动作幅度小（约 4px / 0.6°），大角度转头会露出颈部/后发切图边缘。
- 眼睛已合成，但仍没有独立眼皮/眼球拆分，不能真正眨眼/眼球跟随。
- `mouth_open.png` 是把半身版张嘴贴图缩放到全身嘴部尺寸的演示近似，不是 PSD 原图层。
- 本目录只有 PNG + manifest，没有原生 Cubism 模型；`runtime.nativeModelUrl` 为 null。
