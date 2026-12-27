# 第三方来源与许可（SOURCES）

> 课程目标 C6 要求「能标明外部资料、代码、数据和模型来源，区分可公开成果与受限资料」。
> 本文件登记当前 `main` 分支仓库中实际存在的第三方内容。最后核对日期：2026-12-22。

## 1. 许可总览

| 范围 | 许可 | 说明 |
|---|---|---|
| 本项目自有代码与文档（`electron/`、`src/` 中自写部分、`scripts/`、`tests/`、`docs/` 等） | **MIT**（见根目录 [`LICENSE`](../LICENSE)） | 仅覆盖作者原创的代码与文档 |
| 角色立绘、动作视频、分层 PNG、`.live2d/` 素材 | **不随 MIT 授权**，见 §3 | 基于第三方作品《龙族》角色「上杉绘梨衣」的同人创作 |
| Electron、electron-builder | MIT | 开发依赖，见 `package-lock.json` |
| PIXI / pixi-live2d-display / Live2D Cubism Core | MIT / MIT / **Live2D 专有许可** | 见 §2 与 `src/chat/vendor/live2d/README.md`；公开仓库中不得提交 Cubism Core 文件 |
| `unity-house/`（樱花宅邸 · 晴庭 Unity 运行文件） | 未入库，来源待登记 | 被 `.gitignore` 排除；如需分发请自行确认模型与引擎许可 |
| 对弈（中国象棋 / 围棋）规则与 AI | 本项目自写 JavaScript，随代码 MIT 授权 | `src/chat/game-xiangqi.js`、`src/chat/game-go.js`、`src/chat/games.js` |

## 2. 代码与运行时

| 组件 | 版本 | 来源 | 许可 | 仓库中的位置 |
|---|---|---|---|---|
| Electron | 45.2.3 | https://github.com/electron/electron | MIT | `package.json` 开发依赖，不随源码再分发 |
| electron-builder | ^26.18.0 | https://github.com/electron-userland/electron-builder | MIT | `package.json` 开发依赖 |
| three.js | 随 `src/house/three-vendor.js` 打包 | https://threejs.org/ | MIT | `src/house/three-vendor.js` + `THREE-LICENSE.txt` |
| pixi.js | 6.5.10（UMD） | npm `pixi.js@6.5.10` | MIT | **未入库**；由 `scripts/fetch-live2d-runtime.mjs` 按需获取到 `src/chat/vendor/live2d/`（被 `.gitignore` 排除） |
| pixi-live2d-display | 0.4.0（Cubism 4 构建） | npm `pixi-live2d-display@0.4.0` | MIT | 同上 |
| Live2D Cubism Core | Cubism 4 Core | Live2D 官方 SDK Web | **Live2D 专有许可** | **未入库**；只在已获授权的使用场景下按需下载，不提交到公开仓库 |

> 说明：`src/chat/vendor/live2d/README.md` 记录的原生 Live2D 运行时文件并未随仓库提交；
> 当前通话页默认使用分层 PNG 近似方案，不依赖 Cubism Core。

## 3. 角色与美术素材（受限内容）

仓库中的以下内容基于第三方角色形象（《龙族》「上杉绘梨衣」）的同人立绘及其 AI 辅助重建分层：

- `assets/` 下的 `idle.webm`、`walk-*.webm`、`turn-*.webm`、`character-*.png`、`turnaround-source.png`、海报图、图标、`*-layout.json`
- `src/assets/eri-*.png`、`src/assets/eri-idle.webm`
- `src/chat/assets/live2d/`（半身 V1、半身 V2、全身分层 PNG 与 manifest）
- `.live2d/`（参考图、分层 PNG、重建的 PSD/ORA、Cubism 骨架 `.cmo3`）
- `site/assets/avatar.png`、`site/assets/idle.webm` 等下载站素材

**权利状态**：角色设定的著作权属于《龙族》原作者/出版方；立绘由本项目作者借助 AI 工具生成与加工，
本项目不主张对角色形象本身的著作权。这些素材**不包含在 MIT 许可内**，仅用于个人学习、
课程演示与非商业原型验证；公开再分发或商用前需要更换为自制原创角色或取得授权。

`.live2d/eri_call_bust_skeleton.cmo3` 由 Live2D Cubism Editor 5.3（专有软件，试用/授权版本）创建，
只作为建模过程源文件保存；输出模型的使用需遵守 Live2D 的软件与素材许可。

## 4. 外部服务（不随仓库分发）

| 服务/工具 | 用途 | 说明 |
|---|---|---|
| 任意 OpenAI 兼容聊天接口 | 流式对话 | 由用户自备 `baseUrl` / `apiKey` / `model`，密钥只存本机 |
| 本机 GPT-SoVITS（外部目录） | 绘梨衣声线 TTS | 路径与模型权重由用户自行准备，不随仓库或安装包分发 |
| Microsoft Edge 在线语音（`edge-tts`） | 备用 TTS | 走用户本机 Python 环境与微软在线服务，需遵守其服务条款 |
| `unity-house/`（`SakuraVilla.exe` 等） | 樱花宅邸 · 晴庭 Unity 运行文件 | **未入库**（`.gitignore` 排除 `/unity-house/`）；来源与许可尚未在仓库中登记，使用者需自行确认 |

## 5. 引用与参考

| 内容 | 用途 | 来源 |
|---|---|---|
| 《人月神话》相关章节 | 课程阅读与工程方法 | 书名/作者仅作课程引用，仓库不复制正文 |
| Live2D 官方示例 PSD、本机 PSD 工具（psd-tools 等） | 分层建模过程参考 | 未随仓库分发；过程记录见 `docs/PROGRESS.md` |

## 6. 待办

- [ ] 更换或取得角色立绘的授权后，再考虑公开发布与商用。
- [ ] 若启用原生 Live2D，先确认 Cubism Core 的再分发许可，不把其文件提交到公开仓库。
- [ ] 登记 `unity-house/` 晴庭运行文件的来源与许可，或从文档中移除该可选功能依赖。
- [ ] 若要缩减仓库体积，把 `.live2d/` 大文件移出 Git，改为「清单（路径、大小、sha256、来源、许可）+ 受控存储」。
