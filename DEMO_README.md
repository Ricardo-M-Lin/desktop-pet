# 绘梨衣桌宠演示版

双击桌面上的「绘梨衣桌宠」快捷方式，或运行 `启动桌宠.cmd`，会同时打开桌宠窗口和
「绘梨衣 · 桌宠对话」窗口。启动器会把过程写入仓库根目录的 `startup.log`。

- `启动桌宠.cmd`：普通启动，不需要管理员。
- `启动桌宠-管理员.cmd`：需要修复 Electron 沙箱目录权限时使用，会自动触发 UAC。
- 启动失败会弹窗并保留 `startup.log`，不会静默退出。
- 启动器会先结束旧的绘梨衣桌宠实例（包括旧 USB 便携版），再启动当前版本。

演示版把设置和记忆写入程序目录下的 `data` 文件夹，复制整个便携目录到另一台 Windows
电脑即可继续使用。正式安装包不再附带 `portable.txt` / `demo-mode.txt`，因此不会把
数据写进 Program Files，也不会强制进入演示模式。

## 视频通话

- 右键桌宠 →「视频通话」，或在对话窗口点视频按钮。
- 默认显示 10 层 PNG 的分层半身角色；`model3.json` / `.moc3` 导出后才自动切换到原生
  Live2D，加载失败会留在分层角色，不会白屏。
- 点「开始通话」后自动请求摄像头；也可以点右上角「摄像头」或按 `C` 开关。
- 「全屏」按钮或 `F` 进入全屏，`Esc` 退出全屏；全屏后角色和摄像头卡片同步放大。
- 鼠标移动会带动头部和视线；`口型预览` 按钮（仅演示模式）可以看张嘴效果。
- 挂断会先停语音服务，再关闭通话窗口；摄像头流会一并释放。

没有本机 GPT-SoVITS 服务时，通话页仍显示角色、摄像头和全屏，底部会提示语音服务未连接。
真实语音识别和合成需要在目标电脑另行准备服务。

如果 Windows 拦截 Electron 的沙箱目录访问，请右键使用管理员权限运行
`启动桌宠-管理员.cmd`。桌面快捷方式对应的启动脚本也会在启动前补齐只读访问权限。

## Live2D

- 分层 rig 清单：`src/chat/assets/live2d/eri_call_bust/eri-layer-manifest.json`
- 图层清理：`python scripts\prepare-call-rig-layers.py`
- 张嘴贴图：`python scripts\build-open-mouth.py`
- 原生运行时：`node scripts\fetch-live2d-runtime.mjs`
- 导出步骤：`docs/LIVE2D_EXPORT_NEXT.md`
- 验收：`node scripts\validate-live2d-call.js`

当前 `model3.json` / `.moc3` 尚未导出，这是预期状态；验证脚本会明确报告
`native.model3Present: false`，不会把缺失当成成功。

