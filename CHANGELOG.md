# 更新记录（CHANGELOG）

本文件整理自 GitHub Releases 与真实提交历史；较早版本没有逐条变更说明，只保留 Release 标题与日期。

## 未发布（2026-12-22）

### 新增

- `tests/`：Node 内置测试运行器的离线功能测试（API 请求/流式解析/错误映射、TTS 纯函数、
  识海维护的周清/月清/归档、子进程登记、识海搜索、契约一致性），共 43 个用例。
- CI：`.github/workflows/verify.yml`（push / PR 到 main 时自动运行 `npm test` 与两个 Live2D 静态验收）；
  新增 Issue 模板（任务 / 缺陷）与 PR 模板。
- 文档：`docs/DEFENSE_GUIDE.md`（答辩/口述准备稿）、`.evidence/2026-12-22-a2-git-restore.md`（`git restore` 受控恢复演示）。
- 契约测试顺手修复两处文档/Schema 漂移：`chat.schema.json` 错误码补上 `no_base_url`、`no_model`；
  `docs/CONTRACTS.md` 写明 `factsKeepDeep=550` 与 `loopsKeep` 上限。
- 识海搜索升级：忽略大小写与常见标点、空格分隔多关键词 AND，并统一「事实 / 未完成 / 时间线」三个标签页；
  经 `feat/plan-a-token-and` 与 `feat/plan-b-bigram-fuzzy` 两方案同基准对比后，由作者选择方案 A 合入
  （合并提交 `03b1a5a`；记录见 `docs/experiments/2026-12-22-memory-search.md`）。
- `package.json` 脚本：`npm test`、`npm run validate:live2d`、`npm run validate:fullbody`、`npm run verify`。
- `AGENTS.md`（main 分支现行版）、`PRD.md`、`docs/CONTRACTS.md`（契约 v2.0）、`schemas/`（4 个 JSON Schema）。
- `docs/SOURCES.md`、`LICENSE`（MIT，仅覆盖自有代码与文档）、`docs/RETROSPECTIVE.md`。
- `.evidence/`：五阶段 AI 协作工单模板与本次真实任务记录。
- `CHANGELOG.md`。

### 修复

- `shihai:delete` 删除单条记忆时把 `facts.json` / `open_loops.json` 截断到 300 / 100 条，
  与 `CONFIG.factsKeep=800` / `loopsKeep=160` 不一致；改为按维护上限截断，避免误删较早的记忆。

### 其它

- `.gitignore` 增加 `src/chat/vendor/live2d/*.js`，避免把按需下载的 Live2D 原生运行时
  （含受专有许可约束的 Cubism Core）误提交到公开仓库。

## v1.0.4 — 2026-11-16 · 小游戏加强

- 小本子加难度（好感/计时/语气），街头对决升级演出与 AI 难度。
- 资产：`eri-pet-portable-1.0.4.exe`、便携 zip、安装版、`EriPet-Install.cmd`。

## v1.0.3 — 2026-11-16 · 游戏规则

- 两个游戏加入规则说明（开局规则卡、场内 H 键），格斗支持暂停。

## v1.0.2 — 2026-11-16 · 小游戏

- 新增「街头对决」与「小本子」小游戏；发布安装版 + 免安装版。

## v1.0.1 — 2026-11-16 · 修复安装兼容性

- 增加免安装版与安装排错说明；网站加入本机网页视频通话入口。

## v1.0.0 — 2026-11-15 · 首个稳定版

- Electron 桌宠 + 对话窗口 + 识海记忆（星云图）+ 小游戏合并进一个进程。
- electron-builder NSIS 安装包；`eripet://` 协议；GitHub Pages 下载站。

## 备注

- `package.json` 当前版本为 **1.0.6**，而 GitHub 最新 Release 为 **v1.0.4**；
  v1.0.5 / v1.0.6 的发布说明需要作者补发 Release 或把版本号对齐。
- 标签 `v1.0.3` 与 `v1.0.4` 都指向提交 `f689b0c`（小游戏规则说明），发版时需确认标签是否应指向各自发布提交。
