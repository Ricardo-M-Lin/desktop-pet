# 视频通话窗口：一天内可演示的方案

## 结论

今天可交付的演示**不依赖原生 Cubism 导出**：

```
native (model3.json + 有效 moc3 + vendor runtime)
      ↓ 缺少任何一项
layered rig (10 张 PNG，当前默认，可眨眼/张嘴/视线/头部)
      ↓ 分层资源缺失
video fallback (eri-idle.webm)
```

原生路径的代码已经写好并加了严格门禁，但**没有 moc3 就不会启用**，也不会伪造。
Cubism 导出仍然是唯一的外部手工步骤。

## 已完成（本轮可验证）

- 分层 rig 重写：`character.js` 统一管理 native / layered / video 三种模式。
- 修复旧代码 blink 的两个 bug：
  - `transform-origin: 50% 50%` 是全画布中心，眼部切图会缩到脸上；
  - CSS `animation` 的优先级高于 inline `style.transform`，视线微动被动画覆盖。
- 眼部/脸部切图做边缘混色（`*_clean.png`），消除缩放后的亮边和头部平移露边。
- 张嘴改为柔边贴图 `06_MOUTH_OPEN.png`，不再拉伸嘴部切图。
- 视线：头部平移 + 旋转 + 眼部微位移，全部以眼睛高度为原点。
- 全屏：原生 IPC + `F` / `Esc`，按钮与布局同步；不再提前伪造状态。
- 摄像头：开启/关闭、超时、迟到流清理、权限错误文案；request + check 两个 handler。
- 窗口关闭：挂断 → `/stop` → `eriCall.close()` IPC，`beforeunload` 兜底。
- `eri://` 改为 fs 读取 + Range + MIME，兼容 `app.asar` 和视频拖动。
- 移除 `main.cjs` 里无 preload 的重复通话窗（原 204–282 行）。
- 打包不再附带 `portable.txt` / `demo-mode.txt`，避免安装版写 Program Files、强制演示模式。
- 新增静态验收：`scripts/validate-live2d-call.js`（62 项）。
- 真实 Electron 端到端验证：分层 10 层、摄像头 1280×720、全屏 1536×960、
  Esc 退出、挂断关闭窗口、`eri://` HEAD/Range/404 全部通过。

## 一天内的时间盒

| 时段 | 内容 | 负责人 |
| --- | --- | --- |
| 0–1h | 应用补丁、跑 validator、启动一次通话窗 | 工程 |
| 1–2h | 全屏/摄像头/视线/眨眼/张嘴现场演示走查 | 工程 |
| 2–4h | Cubism 导入 PSD、建 ArtMesh、绑 9 个参数 | 美术/建模 |
| 4–6h | 导出 model3.json + moc3 + 贴图，跑 validator | 建模 |
| 6–7h | 安装 vendor runtime，验证原生加载 | 工程 |
| 7–8h | 打包、换电脑试跑、演示脚本彩排 | 工程 |

如果 Cubism 在 4 小时内没有完成导出，**按原计划用分层 rig 演示**，不要为了
“看起来像原生”去伪造模型文件。分层版本已经满足：半身、全屏、摄像头、眼睛跟随、
眨眼、张嘴、基础头部动作。

## 已知限制（演示时要主动说明）

- 分层角色是 2D 假 rig：头部只能小幅平移/旋转（约 6px / 0.8°），不能做大角度转头。
- 眨眼时眼部切图整体隐藏，露出的是修复填充的皮肤 + 闭眼线；全屏近距离能看出
  眼窝比周围略亮，属于素材限制。
- 张嘴贴图是程序绘制的柔边形状，不是美术绘制的高质量口型；用于演示足够。
- 原生模型的 moc3 版本与 Cubism 4 Core 的兼容性要在导出后确认；不兼容时换
  Cubism 5 loader，不影响其他代码。
- 真实语音识别/合成依赖本机 GPT-SoVITS（`ERI_CALL_DIR`），换电脑不会自动可用；
  没有服务时通话页仍可演示角色、摄像头和全屏。

## 回滚

应用脚本会先把被覆盖文件备份到 `仓库\.apply-backup\<时间戳>\`。要回滚：

```powershell
Copy-Item .apply-backup\<时间戳>\* . -Recurse -Force
```

新增文件（`character.js`、`live2d-native.js`、`*_clean.png` 等）不会影响旧代码，
可以直接删除。

