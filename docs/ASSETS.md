# 资产清单（大文件与受限素材）

> 对应课程「大音频、模型权重和敏感数据用受控存储加清单记录版本、散列、来源及许可，
> 避免把整个资产库提交到 Git」。当前仓库尚未把下列大文件迁出 Git（历史清理需单独决策），
> 这里先补上**可核查的清单**，作为后续迁移的依据。

## 1. `.live2d/` 过程资产（已入库，约 45 MB / 38 个文件）

逐文件的大小与 SHA-256 见 [`assets-manifest.json`](assets-manifest.json)（2026-12-22 生成）。

| 目录 | 文件数 | 体积 | 内容 | 来源 / 许可 |
|---|---|---|---|---|
| `.live2d/source/` | 7 | 约 10.0 MB | 参考图、半身/脸部指引图、原始 PSD | 基于《龙族》角色同人立绘的派生素材，**不随 MIT 授权** |
| `.live2d/layers/` | 15 | 约 3.2 MB | 第一版透明裁片 PNG、层清单、对齐指引图 | 同上 |
| `.live2d/reconstructed/` | 14 | 约 31.2 MB | 重建的 PSD / ORA 与分层 PNG（手工/脚本生成） | 同上；PSD/ORA 由项目脚本与 Photopea 重新保存 |
| `.live2d/eri_call_bust_skeleton.cmo3` | 1 | 约 0.7 MB | Cubism Editor 5.3 保存的骨架（仅参考图与默认参数） | 由 Live2D Cubism（专有软件）保存；不含可用的 ArtMesh |
| `.live2d/live2d-layer-manifest.json` | 1 | < 0.01 MB | 分层元数据 | 项目自写 |

- 这些文件是 11-15—11-21 的分层重建过程留档，**不是**运行时必需（运行用的是
  `src/chat/assets/live2d/**` 与 `assets/*.webm`）。
- 后续迁移建议：移到受控存储/Release 附件，仓库只保留本清单；如要清理 Git 历史，
  需要重写历史并通知所有协作者，属于破坏性操作，当前未执行。

## 2. 未入库的必需/可选资产

| 路径 | 用途 | 状态 | 来源 / 许可 |
|---|---|---|---|
| `assets/sakura-basic/Sakura.glb`、`assets/sakura-basic/icon.jpg` | 樱花宅邸小屋 3D 场景 | **未入库**（`.gitignore` 排除） | 待登记；使用者需自行确认许可 |
| 仓库外 GPT-SoVITS 目录与模型权重 | 本机语音合成 / 识别 | **未入库**，不随安装包分发 | 由使用者独立部署，遵循其各自许可 |
| `src/chat/vendor/live2d/*.js` | 原生 Cubism 运行时（当前未启用） | **未入库**（`.gitignore` 已排除），由 `scripts/fetch-live2d-runtime.mjs` 按需获取 | PIXI / pixi-live2d-display 为 MIT；Cubism Core 为 Live2D 专有许可 |
| `node_modules/`、`dist/`、`data/`、`*.log` | 依赖、构建产物、运行数据、日志 | 未入库（`.gitignore`） | — |

## 3. 运行时会用到的角色素材（已入库）

`assets/*.webm`、`assets/*-layout.json`、`assets/character-*.png`、`src/assets/eri-*`、
`src/chat/assets/live2d/**`、`site/assets/**` 属于运行/发布素材，见 `docs/SOURCES.md` §3；
其中视频与分层 PNG 体积较大，后续若继续精简仓库同样适用「清单 + 受控存储」方案。

## 4. 生成方式

`docs/assets-manifest.json` 由本机对 `.live2d/` 下全部文件计算字节数与 SHA-256 得到；
新增或替换 `.live2d/` 文件后应重新生成该清单。
