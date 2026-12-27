# 桌宠项目

[![verify](https://github.com/Ricardo-M-Lin/desktop-pet/actions/workflows/verify.yml/badge.svg)](https://github.com/Ricardo-M-Lin/desktop-pet/actions/workflows/verify.yml)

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
- 本机运行文件目录 `unity-house` 未加入 Git，迁移到新机器时需一并复制。缺少运行文件时无法进入晴庭，桌面角色与对话仍可正常使用；旧版 Three.js 小屋已移除
- 视频通话窗口使用半身 V2 分层预览，支持摄像头、视线跟随、全屏和动作菜单
- 她在说话时，桌宠会停下走动、站定
- 窗口贴近动画尺寸，人物轮廓外的空白区域可点击穿透

## 本地运行

本机可双击桌面上的“绘梨衣桌宠”快捷方式启动。重复启动会显示已有窗口。

需要 **Node.js 22 LTS 或更新版本**（验证环境为 Node 24）。

```bash
npm install
npm start
```

- 没有 API Key 时，对话窗口自动进入离线演示模式；配置 Key 后走 OpenAI 兼容接口流式对话。
- 完整语音识别 / 合成依赖仓库外的 GPT-SoVITS 目录与模型权重（见 [`docs/PACKAGING.md`](docs/PACKAGING.md)），不随仓库或安装包分发。
- 打包：`npm run dist`（安装包 / 单文件便携版）或 `npm run pack:portable-folder`（便携目录）。

当前实现包含桌宠动作、对话窗口、识海记忆窗口、视频通话窗口、樱花宅邸（晴庭）和对弈（中国象棋 / 围棋）。

## 测试与验证

```bash
npm test                 # 43 个离线功能测试（node:test，不联网、不需要 API Key）
npm run verify           # 功能测试 + 两个 Live2D 静态验收脚本
npm run validate:live2d  # 半身 V2：21 层 PNG、manifest 与通话页接线
npm run validate:fullbody # 全身：23 个 768×768 图层与 manifest
```

- `tests/api.test.cjs`：聊天接口的参数校验、流式/非流式解析（含中文跨 chunk）、错误码映射、模型列表过滤。
- `tests/shihai-maintenance.test.cjs`：识海重要性打分、去重、周清/月清、归档、手动清空与损坏文件回退。
- `tests/tts.test.cjs`：音色/语速边界、Markdown 朗读文本清洗、本机语音路径。
- `tests/children.test.cjs`：后台子进程登记表的登记、退出清理与非法输入。
- `tests/memory-search.test.cjs`：识海搜索（忽略大小写/标点、空格多关键词 AND、空查询、过滤与页面接线）。
- `tests/contracts.test.cjs`：契约一致性（Schema 字段 vs `DEFAULT_SETTINGS`、音色枚举、错误码、preload IPC 通道、识海维护常量）。
- 手工验收清单见 [`AGENTS.md`](AGENTS.md)。
- CI：[`.github/workflows/verify.yml`](.github/workflows/verify.yml) 在 push / PR 到 `main` 时自动跑 `npm test` 与两个静态验收。

## 范围与「三不原则」

本期范围与验收标准见 [`PRD.md`](PRD.md)。本项目当前**绝不做**的三件事：

1. 不做手机控制 / 手机端 PWA 与跨设备同步；
2. 不做实体机器人硬件与固件；
3. 不做原生 Cubism `.moc3` 建模与导出——没有可用模型文件时一律使用分层预览并如实标注，不伪造模型文件。

## 已知限制

- 仅验证过 Windows 10 / 11 x64；macOS / Linux 未测试。
- 完整语音依赖外部 GPT-SoVITS 目录与模型权重，换电脑需要另行准备（`docs/PACKAGING.md`）。
- 樱花宅邸（晴庭）依赖未入库的 `unity-house/` Unity 运行文件，新克隆仓库需要另行复制该目录才能打开小屋；缺少时只提示无法打开，不影响其余功能。
- 原生 Live2D 的 `model3.json` / `.moc3` 尚未导出，通话页使用分层 PNG 近似（不做大角度转头，口型为程序绘制的柔边贴图）。
- 仓库包含约 45 MB 的 `.live2d/` 大文件（PSD / ORA / 参考图），克隆体积偏大，尚未改为「清单 + 受控存储」。
- `package.json` 版本（1.0.6）领先于最新 GitHub Release（v1.0.4），发版记录待对齐。
- 角色立绘基于第三方作品同人创作，仅用于个人学习与演示，不随代码 MIT 许可授权；详见 [`docs/SOURCES.md`](docs/SOURCES.md)。

## 第三方来源与许可

- 本项目**自有代码与文档**使用 [MIT License](LICENSE)。
- 角色立绘、动作视频、分层 PNG、`.live2d/` 素材基于《龙族》角色同人创作，**不在 MIT 许可范围内**；公开发布或商用前需更换为原创角色或取得授权。
- 第三方代码与运行时（three.js、Electron、PIXI、pixi-live2d-display、Live2D Cubism Core 等）的来源与许可见 [`docs/SOURCES.md`](docs/SOURCES.md)。Live2D Cubism Core 受专有许可约束，不提交到公开仓库。

## 工程文档与 AI 协作

- 产品需求与边界：[`PRD.md`](PRD.md)
- 协作者 / AI 约定与验收清单：[`AGENTS.md`](AGENTS.md)
- 接口契约（IPC、设置、对话、识海、TTS）：[`docs/CONTRACTS.md`](docs/CONTRACTS.md) 与 [`schemas/`](schemas/)
- 工程复盘：[`docs/RETROSPECTIVE.md`](docs/RETROSPECTIVE.md)
- 答辩 / 口述准备稿：[`docs/DEFENSE_GUIDE.md`](docs/DEFENSE_GUIDE.md)
- 方案对比实验记录：[`docs/experiments/2026-12-22-memory-search.md`](docs/experiments/2026-12-22-memory-search.md)
- 五阶段 AI 协作证据链：[`.evidence/`](.evidence/)（模板 + 真实任务记录）
- 更新记录：[`CHANGELOG.md`](CHANGELOG.md)

本项目由作者与 AI 工具协作完成：作者负责目标、范围取舍、运行验证与最终交付决定；AI 辅助编写代码、测试与文档。
真实任务中的 AI 方案、差异与测试记录归档在 `.evidence/`，人工审查与最终裁决两栏由作者本人确认签字。

## 角色素材

- `assets/idle.webm` 待机动画，`idle-poster.png` 首帧预览
- `assets/walk-left.webm`、`walk-right.webm` 左右行走
- `assets/turn-left-right.webm`、`turn-right-left.webm` 左右转身
- `*.layout.json` 保存每组动画的显示尺寸与轮廓，供点击穿透使用
- `assets/turnaround-source.png` 原始三视图，`character-*.png` 为透明切图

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
- 识海搜索：忽略大小写与常见标点，空格分隔多个关键词（全部命中才算），「事实 / 未完成 / 时间线」三个标签页统一支持；实现与两方案取舍见 `docs/experiments/2026-12-22-memory-search.md`

## 替换待机动画

准备纯绿幕视频后，使用已安装的 Python 和 FFmpeg 转换素材：

    python scripts/prepare-idle.py "待机动画.mp4" --height 225

然后重新启动桌宠。转换过程会自动去绿幕、去音轨、裁掉留白，并重新计算窗口的可点击轮廓。
