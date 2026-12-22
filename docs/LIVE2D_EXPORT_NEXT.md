# 原生 Live2D 导出与接入

当前状态：分层 rig 已经可用，`model3.json` / `.moc3` **尚未导出**。
通话页会先探测模型文件，只有 `model3.json` 存在、`.moc3` 前 4 字节为 `MOC3`
时才会尝试加载原生模型；否则保持分层角色。

## 1. 运行时三件套（只需准备一次）

```powershell
node scripts\fetch-live2d-runtime.mjs
```

目标目录：`src/chat/vendor/live2d/`

| 文件 | 版本 |
| --- | --- |
| `pixi.min.js` | pixi.js 6.5.10 |
| `live2dcubismcore.min.js` | Cubism 4 Core（官方） |
| `cubism4.min.js` | pixi-live2d-display 0.4.0（Cubism 4 构建） |

没有网络时，脚本会把精确下载地址和保存路径打印出来；它不会生成占位文件。
这三个文件缺任何一个，`probe()` 会返回 `Live2D 运行时缺失`，通话页继续用分层 rig。

## 2. Cubism Editor 手动步骤

> 项目里没有可用的 GUI 自动化接口（AWT 窗口不被桌面控制识别），以下必须在
> Cubism 窗口里手动完成。不要用脚本伪造 `.moc3` / `model3.json`。

1. 运行 `powershell -ExecutionPolicy Bypass -File scripts\launch-cubism.ps1`。
   - 脚本把 `eri_call_bust_standard.psd` 复制到 ASCII 临时路径；
   - 使用 TEMP 下的独立 Java 配置目录启动，避免 AppData ACL 问题。
2. 在 Cubism 中 `文件 → 打开` 选择临时目录里的 `eri_call_standard.psd`，
   或把 PSD 拖进 Modeling 视图。
3. 确认 846×580 画布、10 个图层顺序（身体、后发、脸、前发、双 eye、嘴、双发饰、袖子）。
4. 建立 ArtMesh，至少绑定：
   - `ParamAngleX / Y / Z`
   - `ParamEyeLOpen / ParamEyeROpen`
   - `ParamEyeBallX / Y`
   - `ParamMouthOpenY`
   - `ParamBreath`
5. 先做 `文件 → 导出 → 导出模型`，导出到：
   `src\chat\assets\live2d\eri_call_bust\`
   勾选 `model3.json`、`.moc3`、贴图（会生成 `textures\` 子目录）。
6. 不要覆盖原始 `.live2d\eri_call_bust_skeleton.cmo3`，另存新的 `.cmo3`。

## 3. 导出后的验收

```powershell
node scripts\validate-live2d-call.js
```

必须看到：

- `native.model3Present: true`
- `moc3Header: "MOC3"`
- `moc3Bytes > 0`
- `runtimeReady: true`

然后启动：

```powershell
npm start -- --call
```

左下角的「原生模型未启用」提示应消失，徽标变为 `Live2D 原生模型`。

## 4. 版本兼容性注意

- 本项目在 Cubism Editor 5.3 中建模，但 `pixi-live2d-display 0.4.0` 内置的是
  Cubism 4 Framework。
- 导出后先用官方 Cubism Web 示例确认 `.moc3` 能被 Cubism 4 Core 读取。
- 如果不能，保持 `character.js` 的接口不变，只把 `live2d-native.js` 里的
  `PIXI.live2d.Live2DModel` 换成 Cubism 5 SDK 的 `LAppModel`。分层 rig、通话页、
  权限、全屏和打包逻辑都不需要改。
- `moc3` 的版本字节会由 `validate-live2d-call.js` 打在 `moc3VersionByte` 里，
  报问题时一并附上。

## 5. 常见失败原因

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `尚未导出 model3.json（HTTP 404）` | 没有导出 | 按第 2 节导出 |
| `model3.json 已存在，但 .moc3 缺失` | 导出不完整 | 重新导出并确认 `FileReferences.Moc` |
| `.moc3 文件头不是 MOC3` | 文件被截断/伪造 | 重新导出，不要手工改文件 |
| `缺少 Live2D 运行时` | vendor 三件套缺失 | 运行 `fetch-live2d-runtime.mjs` |
| 模型加载后空白 | 贴图路径/尺寸不对 | 检查 `textures` 与 `model3.json` 相对路径 |
