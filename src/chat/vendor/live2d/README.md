# 原生 Live2D 运行时（本地文件，不放 CDN）

通话页的原生路径需要这三个文件，放在本目录：

| 文件 | 版本 | 来源 |
| --- | --- | --- |
| `pixi.min.js` | pixi.js 6.5.10（UMD） | npm `pixi.js@6.5.10` / jsDelivr |
| `live2dcubismcore.min.js` | Cubism 4 Core | Live2D 官方 SDK Web |
| `cubism4.min.js` | pixi-live2d-display 0.4.0（Cubism 4 构建） | npm `pixi-live2d-display@0.4.0` / jsDelivr |

准备命令：

```powershell
node scripts\fetch-live2d-runtime.mjs
# 只检查，不下载
node scripts\fetch-live2d-runtime.mjs --check
```

脚本会先找 `node_modules`，找不到再下载固定版本；都没有就打印精确 URL 并以 1 退出。
它不会生成任何 `model3.json`、`.moc3` 或占位文件。

## 为什么是 Cubism 4

`pixi-live2d-display@0.4.0` 内置的是 Cubism 4 Framework，配 Cubism 4 Core 最稳。
本项目在 Cubism Editor 5.3 中建模；导出后先用官方 Cubism Web 示例确认 `.moc3`
能被目标 runtime 读取。如果不能，保持 `character.js` 的适配层不变，把
`live2d-native.js` 里的 `PIXI.live2d.Live2DModel` 换成 Cubism 5 SDK 的 `LAppModel`
即可，分层 rig 与通话页逻辑不需要改。

## 许可

PIXI 与 pixi-live2d-display 为 MIT；Live2D Cubism Core 受 Live2D 专有许可约束，
只随已授权的应用分发。不要把这三个文件提交到公开仓库前先确认许可。
