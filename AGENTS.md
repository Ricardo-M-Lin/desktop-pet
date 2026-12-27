# AGENTS.md

给所有接手这个仓库的 AI / 协作者：先读完这一页，再动代码。

> 本文件描述的是 **`main` 分支当前的 Electron 桌宠**（v1.0.x）。
> 旧的 `feat/m0-shell` 分支里还有一份早期 Python 原型的 AGENTS.md（无自动化测试、推荐 `启动桌宠.pyw`），
> 两份内容不同，接手前先确认自己在哪个分支。

## 这个项目是什么

「绘梨衣桌宠」是一个 Windows 桌面陪伴原型：透明置顶桌宠 + 对话窗 + 识海（长期记忆）+
视频通话（分层立绘预览 / 摄像头 / 全屏）+ 樱花宅邸小屋 + 小游戏 + GitHub Pages 下载站。
使用 Electron 实现，渲染层是原生 HTML / CSS / JS，没有前端框架。

- 产品范围与验收：见 [`PRD.md`](PRD.md)
- 接口契约：见 [`docs/CONTRACTS.md`](docs/CONTRACTS.md) 与 [`schemas/`](schemas/)
- 第三方来源与许可：见 [`docs/SOURCES.md`](docs/SOURCES.md)
- 大文件/受限素材清单：见 [`docs/ASSETS.md`](docs/ASSETS.md)
- 工程复盘：见 [`docs/RETROSPECTIVE.md`](docs/RETROSPECTIVE.md)
- AI 协作证据链：见 [`.evidence/`](.evidence/)

## 环境与快速开始

需要 Node.js 22 LTS 或更新版本（本机验证环境为 Node 24）。

```bash
npm install          # 首次安装依赖（Electron 45 + electron-builder）
npm start            # 启动桌宠 + 对话窗口（离线演示模式也能打开）
npm test             # 运行 tests/ 下的离线功能测试（node:test，不联网）
npm run verify       # 功能测试 + 两个 Live2D 静态验收脚本
npm run validate:live2d
npm run validate:fullbody
```

- 没有 API Key 时，对话窗口自动进入**离线演示模式**，不需要另一台电脑或外部服务。
- 完整视频通话语音依赖仓库外的 GPT-SoVITS 目录与模型权重，不在本仓库内，见
  [`docs/PACKAGING.md`](docs/PACKAGING.md)。
- 打包：`npm run dist`（electron-builder）或 `npm run pack:portable-folder`（便携目录）。
- 如果 Electron 二进制下载卡住，先设置国内镜像 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`。
- CI：`.github/workflows/verify.yml` 在 push / PR 到 `main` 时自动运行 `npm test` 与两个静态验收。

## 目录地图

| 路径 | 职责 |
|---|---|
| `electron/main.cjs` | 桌宠主进程：透明窗口、托盘、点击穿透形状、自动行走、`eri://` 协议、便携/演示模式检测 |
| `electron/chat-backend.cjs` | 对话窗口后端：窗口/托盘、设置读写与密钥加密、流式对话、识海、TTS、对弈与晴庭相关 IPC |
| `electron/house-window.cjs`、`unity-house.cjs` | 樱花宅邸 · 晴庭控制器：启动 Unity 独立进程并通过会话目录文件交换信号 |
| `electron/preload.cjs`、`chat-preload.cjs`、`call-preload.cjs` | 各窗口唯一的能力桥，渲染层拿不到 `ipcRenderer` |
| `electron/lib/api.cjs` | OpenAI 兼容聊天接口：流式/非流式解析、错误映射、模型列表过滤 |
| `electron/lib/tts.cjs` | 本机 GPT-SoVITS 与 Edge 在线语音；`prepare/normalizeVoice/normalizeRate` 为纯函数 |
| `electron/lib/shihai-maintenance.cjs` | 识海记忆维护：打分、去重、清理、归档、周清/月清调度（纯 Node，可用临时目录测试） |
| `electron/lib/children.cjs`、`call-service.cjs` | 后台子进程登记表、通话服务探活 |
| `src/` | 渲染层：`chat/`（对话 / 视频通话 / 对弈 / 晴庭入口）、桌宠页面与 `rig.js`；旧版 `src/house` 已移除 |
| `src/chat/assets/live2d/` | 半身 / 全身分层 PNG 与 manifest（当前默认预览方案） |
| `scripts/` | 素材处理、打包脚本、`validate-live2d-call.js`、`validate-fullbody-rig.js` |
| `tests/` | `node:test` 离线功能测试（API、TTS 纯函数、识海维护、子进程登记、识海搜索、契约一致性） |
| `.github/` | CI（`workflows/verify.yml`）、Issue 模板与 PR 模板 |
| `docs/` | 进度、打包、Live2D 导出、契约、复盘、来源许可 |
| `schemas/` | 设置、聊天消息、识海数据的 JSON Schema |
| `.evidence/` | 五阶段 AI 协作工单模板与真实任务记录 |
| `assets/`、`.live2d/`、`site/` | 运行素材、Live2D 重建源文件（大文件，约 45 MB）、下载站 |
| `launcher/`、`install/` | Windows 启动器与安装辅助脚本 |

## 关键执行路径（读代码先看这三条）

1. **桌宠**: `electron/main.cjs` 创建透明 `BrowserWindow` → 加载 `src/index.html` →
   按 `assets/*-layout.json` 的轮廓 `setShape()` 实现轮廓外点击穿透 → 渲染层通过
   `window.desktopPet.onStateChange` 接收待机/行走/转身状态。
2. **对话**: `src/chat/app.js` 通过 `window.eri.sendChat({requestId, messages})` 发到
   `electron/chat-backend.cjs` → `resolveApi()` 取配置（本地加密 Key → 环境变量 → DSH 凭证）→
   `electron/lib/api.cjs` 的 `streamChat()` → 通过 `chat:delta` / `chat:done` / `chat:error` 回传。
3. **识海**: `rememberShihai()` 写入 `识海/facts.json`（含敏感词拦截）；
   `shihai-maintenance.maybeRun()` 在启动/打开对话窗时检查周清/月清；`shihai:list|delete|maintain|clear`
   四个 IPC 供记忆面板使用。

## 接口与契约约定

- 渲染层只能通过四个 preload 暴露的对象访问主进程：`window.desktopPet`、`window.eri`、
  `window.eriCall`、`window.home`。**新增能力必须同步更新 `docs/CONTRACTS.md` 和对应 JSON Schema。**
- 时间戳统一用本地时间字符串 `YYYY-MM-DD HH:mm:ss`（识海记录）或 ISO 字符串（归档/报告）；
  长度、数值范围见 `docs/CONTRACTS.md`。
- 错误返回统一带 `code`（如 `no_key`、`timeout`、`aborted`、`empty`、`network`、`http_error`），
  不允许只返回一句无码报错。

## 编码约定

- 主进程 / preload 用 CommonJS（`.cjs`）；渲染层用原生 JS，不引入前端框架。
- 2 空格缩进、双引号、语句带分号（沿用现有文件）；UI 文案用中文。
- 不新增 npm 依赖，除非在 PR/证据工单里写明理由；新增依赖前先跑 `npm test`。
- 提交信息沿用 `feat: / fix: / docs: / test: / chore:` 前缀，一个提交只做一件事。

## 安全红线

- 不改小 `contextIsolation` / 沙箱相关设置来图省事；渲染层不得直接拿到 `ipcRenderer`。
  注：当前 `npm start` 带 `--no-sandbox` 是本机原型为避免 ACL 问题的既有取舍，不要扩大它的使用范围。
- 不把真实 API Key、QQ 号、Cookie、密码、聊天记录写入仓库或测试；测试里的 key 一律用假值（如 `sk-test-key`）。
- 设置文件、识海数据只写入 `userData`（或显式 `ERI_MEMORY_DIR` / 便携目录 `data/`），不读写工作目录以外的文件。
- 不执行外部命令（语音服务路径由用户显式配置），不引入「帮用户操作电脑」的能力。
- 角色立绘与 `.live2d/` 素材来自第三方作品（见 `docs/SOURCES.md`），**不得新增未获授权的外部素材**；
  公开分发前请阅读来源与许可说明。

## 已知限制（交付时主动说明）

- 仅验证过 Windows 10/11 x64；macOS / Linux 未测试。
- 完整语音识别/合成依赖外部 GPT-SoVITS 目录与模型权重，不随仓库或安装包分发。
- 樱花宅邸（晴庭）需要本地 `unity-house/` Unity 运行文件（被 `.gitignore` 排除、未入 Git）；
  新克隆的仓库没有这个目录，晴庭无法打开（只弹提示，不回退旧版），其余功能不受影响。
- 原生 Live2D 的 `model3.json` / `.moc3` 尚未导出；视频通话使用分层 PNG 近似，不伪造模型文件。
- 仓库内 `.live2d/` 约 45 MB（PSD/ORA/参考图），克隆体积偏大；课程要求的“大资产只记清单”尚未完全落实。
- 角色形象来自《龙族》同人，仅作个人学习与技术验证，不随代码许可授权商用。

## 提交前检查（改完必跑）

```bash
npm test                      # 必须全绿
npm run verify                # 测试 + 两个静态验收（半身 V2 21 层 / 全身 23 层）
git diff --stat               # 确认只改了预期文件
```

不要为了让测试变绿去改测试断言或删除测试；发现真实缺陷就先修代码并补测试。

## 手工验收清单（改完必跑）

1. `npm start` 能起来；桌宠透明悬浮在桌面上，轮廓外不挡鼠标。
2. 右键角色菜单：进入樱花宅邸 · 晴庭 / 打开绘梨衣对话 / 视频通话 / 退出（旧版小屋入口已移除）。
3. 没有 API Key 时发送消息得到离线演示回复；配置 Key 后可流式回复。
4. 对话窗头像菜单：视频通话 / 更换性格 / 记忆 / 声音 / 设置。
5. 记忆面板能列出事实与未完成事项，绿色「记忆星云」可拖动、缩放、点开删除。
6. 视频通话窗口显示分层角色、摄像头画面、全屏按钮，`Esc` 退出全屏。
7. 重复启动只出现一个实例；位置、设置、记忆重启后仍在。
8. 对弈「中国象棋」「围棋」能进入并按规则运行（旧版「街头对决」「小本子」已移除）。

## 给 AI 协作者的工作方式

- 开始任务前先在 `.evidence/` 建一份工单（模板：`.evidence/task-template.md`），写清 Intent 与可改范围。
- 完成后必须给出：改了哪些文件、运行了哪些命令、测试结果、未做/不确定项。
- **不得声称“已测试”而没有真实命令输出；不得伪造人工评审、签字或同伴反馈**。
  Human Review 与 Final Verdict 两栏留给学生本人确认签字。
