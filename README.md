# 桌宠项目

## 下载

- 安装版：[GitHub Releases](https://github.com/Ricardo-M-Lin/desktop-pet/releases/latest)（Windows x64，约 132 MB）
- 免安装版：同页面的 `eri-pet-portable-*.exe`（约 121 MB，双击直接运行，不需要管理员）
- 系统要求：Windows 10 / 11 64 位；未签名，SmartScreen 需点「仍要运行」
- 网页：[https://ricardo-m-lin.github.io/desktop-pet/](https://ricardo-m-lin.github.io/desktop-pet/)

> 演示版内置离线演示回复，不需要另一台电脑预装 API 或 GPT-SoVITS 也能展示桌宠、动作、对话、记忆和视频通话界面。真实语音识别和绘梨衣声线需要另行配置服务。

这是同一角色陪伴系统的 Windows 桌面原型，使用 Electron 实现。

## 当前交互

- 待机 / 左右行走 / 转身三组动作轮播
- 按住角色拖动可移动桌宠，松开后留在新位置
- 角色高 225 像素，透明背景直接显示在桌面上
- 右键点击角色选「进入樱花宅邸 · 晴庭」，或点聊天窗顶部的房子图标进入 3D 小屋。重复进入会激活已有窗口
- 小屋左上的「对话」打开桌宠聊天窗。「回桌面」保存进度并关闭小屋。最小化小屋也可以暂时回到桌宠，再从任务栏还原
- 桌宠版第一次进入会读取本机晴庭的 Home.json，之后单独保存到 `%USERPROFILE%\AppData\LocalLow\HavenStudio\樱花宅邸 · 晴庭\PetHome.json`。小屋和聊天窗只交换控制信号，聊天服务沿用桌宠原有设置
- 本机 Unity 运行文件位于 `unity-house`，打包后位于 `resources/unity-house`。更新时先退出桌宠和小屋，复制 MochiHaven 工程 Build/Pet 下的整个 Windows 构建，跳过 BackUpThisFolder 和 provenance.json
- 本机运行文件目录 `unity-house` 未加入 Git，迁移到新机器时需一并复制。缺少运行文件时无法进入晴庭，桌面角色与对话仍可正常使用
- 视频通话窗口使用半身 V2，支持摄像头、视线跟随、全屏和动作菜单
- 她在说话时，桌宠会停下走动、站定
- 窗口贴近动画尺寸，人物轮廓外的空白区域可点击穿透

## 角色素材

- `assets/idle.webm` 待机动画，`idle-poster.png` 首帧预览
- `assets/walk-left.webm`、`walk-right.webm` 左右行走
- `assets/turn-left-right.webm`、`turn-right-left.webm` 左右转身
- `*.layout.json` 保存每组动画的显示尺寸与轮廓，供点击穿透使用
- `assets/turnaround-source.png` 原始三视图，`character-*.png` 为透明切图

## 本地运行

本机可双击桌面上的“绘梨衣桌宠”快捷方式启动。重复启动会显示已有窗口。

需要安装 Node.js 当前 LTS 版本。

    npm install
    npm start

当前演示版包含桌宠动作、对话窗口、识海记忆窗口和视频通话窗口。手机控制、实体机器人和原生 Cubism `.moc3` 导出属于后续阶段。

## 跨电脑演示

便携版会把设置和记忆写入程序目录下的 `data` 文件夹。复制完整便携目录后，双击程序即可启动。没有 API Key 时，对话窗口会进入离线演示模式，视频通话窗口会显示分层角色预览。

## 对弈

对话窗右上角棋盘图标：

- **中国象棋**：你执红先行、她执黑。完整走子规则与将军 / 将死 / 困毙判定，三档难度，支持悔棋、认输与规则说明
- **围棋**：你执黑先行、她执白（贴 7.5 目）。支持 9 / 13 / 19 路、提子、禁入点、打劫、停一手、数子与悔棋，三档难度

## 对话窗口（已并入本应用）

对话窗与视频通话都跑在桌宠进程里，不再单独启动第二个 Electron：

- 右键桌宠 →「打开绘梨衣对话」/「视频通话」
- 对话窗 `src/chat/`，通话窗 `src/chat/call.html`，后端 `electron/chat-backend.cjs`
- 配置沿用旧版对话窗的数据（首次启动自动迁移）
- 点头像打开快捷菜单：视频通话 / 更换性格 / 记忆 / 声音 / 设置
- 「记忆」打开识海面板：默认是**星云图**（每条记忆一颗星，拖动平移、滚轮缩放、悬停看内容、点开可删），另含事实 / 未完成 / 时间线 / 自我 / 语气分类视图

## 替换待机动画

准备纯绿幕视频后，使用已安装的 Python 和 FFmpeg 转换素材：

    python scripts/prepare-idle.py "待机动画.mp4" --height 225

然后重新启动桌宠。转换过程会自动去绿幕、去音轨、裁掉留白，并重新计算窗口的可点击轮廓。

