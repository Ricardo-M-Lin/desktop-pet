# 任务工单：按课程标准补齐 desktop-pet 缺失的工程材料

| 字段 | 内容 |
|---|---|
| 日期 | 2026-12-22 |
| 负责人（学生） | 林俊鑫（GitHub: Ricardo-M-Lin） |
| 协作 AI / 工具 | DeepSeek（DeepSeek Harness 会话）、Git、Node.js v24.22.0 |
| 分支 / 基准提交 | `main` @ `810550a`（`feat: 同步最新桌宠源码…`，2026-12-22 17:58 +08） |
| 关联提交 | `7d4ce5a`（测试）、`5a1c4a5`（修复）、`8490b1c`（文档/许可）及本工单所在提交 |
| 关联 Issue | 无（见文末「遗留事项」） |

## 1. Intent（人类意图与边界约束）

- **原始需求（引用本人原话）**：
  > 「你能把缺失的部分补充完整吗」
  （上一轮检查结论：对照《人机协同编程与工作流基础》公开课程标准，仓库缺少五阶段证据链、测试与回归套件、
  AGENTS.md / 接口契约、三不原则、LICENSE、复盘报告等；用户要求补齐缺失部分。）
- **背景与要解决的问题**：项目功能完成度高，但工程过程材料长期落后于代码；课程 60 分过程考核 + 40 分期末实操
  需要的多数归档物缺失，且 `AGENTS.md` / `CONTRACTS.md` 停留在旧分支，与 `main` 现状矛盾。
- **本次目标（可验收）**：
  1. 补齐可离线运行的测试与统一验证入口，并真实跑通；
  2. 在 `main` 根目录补齐 AGENTS.md、PRD.md、接口契约、JSON Schema、LICENSE、来源许可说明、资产清单、复盘报告；
  3. 建立 `.evidence/` 五阶段模板与本任务工单；
  4. 修复补齐过程中发现的一处真实小缺陷（`shihai:delete` 截断上限不一致）。
- **可改范围**：`tests/`、`package.json` 的 scripts、`electron/chat-backend.cjs`（仅 `shihai:delete` 的截断上限）、
  `AGENTS.md`、`PRD.md`、`CHANGELOG.md`、`LICENSE`、`README.md`、`docs/`、`schemas/`、`.evidence/`、`.gitignore`。
- **保持不变 / 禁止触碰**：
  - 不改历史提交、不改 `feat/m0-shell` 旧分支、不删除已有大文件；
  - 不引入新的 npm 依赖，不改聊天/识海/语音的对外行为（除明确记录的 bug 修复）；
  - 不伪造人工评审、签字、同伴反馈或现场考核记录；不写真实 API Key。
- **停止条件**：遇到需要人工裁决/签字、需要本机 GUI 手工验收或需要真实同伴参与的事项，停下并列入遗留事项。

## 2. AI Plan（结构化执行方案）

1. **读代码定测试面**：检查 `electron/lib/api.cjs`、`tts.cjs`、`shihai-maintenance.cjs`、`children.cjs` 的导出与纯逻辑；
   确认它们不依赖 Electron，可用 Node 内置 `node:test` + 注入 fetch / 临时目录测试。
2. **写测试**：
   - `tests/api.test.cjs`：参数校验、JSON 回退解析、被切碎的中文 SSE、仅思考内容、401/500、网络失败、超时/中止、
     模型过滤与非法响应；
   - `tests/shihai-maintenance.test.cjs`：打分、去重/包含合并、周清/月清、归档、损坏文件回退、调度、清空、统计；
   - `tests/tts.test.cjs`：音色/语速边界、Markdown 清理、路径；
   - `tests/children.test.cjs`：子进程登记与退出清理。
3. **接入脚本**：`npm test`、`npm run validate:live2d`、`npm run validate:fullbody`、`npm run verify`。
4. **写文档与契约**：AGENTS.md（main 现行版）、PRD.md + 三不原则、docs/CONTRACTS.md v2.0 + 4 个 JSON Schema、
   LICENSE（MIT，仅代码/文档）、docs/SOURCES.md、docs/ASSETS.md + docs/assets-manifest.json、docs/RETROSPECTIVE.md、
   CHANGELOG.md、README 增补测试/限制/许可/文档索引。
5. **真实小修复**：`shihai:delete` 原先把 `facts.json` / `open_loops.json` 截到 300 / 100 条，与
   `CONFIG.factsKeep=800` / `loopsKeep=160` 矛盾；改为按维护上限截断。
6. **验证并提交**：运行测试、静态验收、语法与 JSON 校验；按 `test` / `fix` / `docs` 拆成原子提交；写本工单。

**测试设计覆盖**：正常路径（合法请求/响应/清理流程）、边界（空值、长度/数值夹紧、损坏 JSON、极旧/置顶事实）、
失败路径（网络错误、HTTP 错误、超时/中止、非法响应、非法参数）。

## 3. Human Review（人类审查 —— 由本人填写）

> 以下核对项与结论由作者本人完成；AI 不代签。

- [ ] 我已实际打开并阅读 AGENTS.md、PRD.md、docs/CONTRACTS.md、docs/RETROSPECTIVE.md 的「本人补充」部分；
- [ ] 我确认 PRD 中的「三不原则」与项目真实边界一致；
- [ ] 我确认 docs/SOURCES.md 中的角色素材权利说明属实，并知道公开仓库的版权风险；
- [ ] 我已核对 .evidence 中的人类审查 / 最终裁决两栏留空待本人填写，没有把 AI 的记录当作我的签字；
- [ ] 我理解 `shihai:delete` 的修改内容，并能解释为什么按 CONFIG 上限截断；
- 审查意见 / 修改要求：______________________________________________
- 审查人（本人签名）：__________　日期：____-__-__

## 4. Git Diff & Test（自动化客观证据）

### 4.1 变更清单（`git show --stat` 真实输出摘要）

```text
7d4ce5a test: 新增离线功能测试并接入 npm scripts
 package.json                      |   4 +
 tests/api.test.cjs                | 308 ++++++++++++++++++++++++++++++++++++++
 tests/children.test.cjs           |  43 +++++
 tests/shihai-maintenance.test.cjs | 227 ++++++++++++++++++++++++++++
 tests/tts.test.cjs                |  56 +++++
 5 files changed, 638 insertions(+)

5a1c4a5 fix: 识海删除按维护上限截断，避免误删较早记忆
 electron/chat-backend.cjs | 14 ++++++++++++--
 1 file changed, 12 insertions(+), 2 deletions(-)

8490b1c docs: 补齐课程交付材料（AGENTS/PRD/契约/Schema/许可/复盘）
 17 files changed, 1354 insertions(+), 15 deletions(-)
 新增：AGENTS.md、PRD.md、CHANGELOG.md、LICENSE、README.md（增补）、
 docs/{CONTRACTS,SOURCES,RETROSPECTIVE,ASSETS}.md、docs/assets-manifest.json、
 schemas/{settings,chat,shihai-fact,shihai-loop}.schema.json、
 .evidence/{README.md,task-template.md}，.gitignore 增补 Live2D 运行时忽略项
```

### 4.2 关键差异说明

- `electron/chat-backend.cjs`：`shihai:delete` 中 `facts.json` 由 `slice(-300)` 改为
  `slice(-shihaiMaintenance.CONFIG.factsKeep)`（800）；`open_loops.json` 由 `slice(-100)` 改为
  `slice(-shihaiMaintenance.CONFIG.loopsKeep)`（160）。其余字段、通道与返回结构不变。
- `package.json`：仅新增 4 条 scripts（`test`、`validate:live2d`、`validate:fullbody`、`verify`），依赖与构建配置未动。
- `.gitignore`：新增 `/src/chat/vendor/live2d/*.js` 与 `*.js.map`，避免按需下载的 Live2D 运行时（含专有许可的 Cubism Core）被误提交。
- 其余为新增测试与文档，不改运行时逻辑。

### 4.3 执行的命令与真实输出

```text
$ node --test --test-isolation=none        # Node.js v24.22.0
ℹ tests 30
ℹ suites 0
ℹ pass 30
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 130.3833
exit=0

$ node scripts/validate-live2d-call.js
半身 V2: 21 layers, mouth asset ok
result: OK
exit=0

$ node scripts/validate-fullbody-rig.js
fullbody: 23 layers, canvas 768x768
result: OK
exit=0

$ node --check electron/chat-backend.cjs
exit=0

# 4 个 schema + assets-manifest.json 用 ConvertFrom-Json 逐个解析：JSON OK
```

- 说明：本机受限环境下 `node --test` 默认按文件 `spawn` 子进程会报 `EPERM`，因此 scripts 使用
  `--test-isolation=none` 在当前进程内跑测试；在普通本机/CI 上同样有效（Node 22+）。
- **未覆盖 / 未验证项（如实记录）**：
  - `shihai:delete` 的真实 Electron IPC 行为没有自动化测试（`chat-backend.cjs` 顶层依赖 `electron`，无法在 `node:test` 直接加载），
    本次只做了 `node --check` 与代码审查，**未在 GUI 中实测**；
  - 没有执行 `npm start` 的窗口级手工验收（沙箱环境不适合启动 Electron GUI），需作者本机按 AGENTS.md 手工清单确认；
  - 未联网调用真实 LLM API / 真实 TTS 服务（测试全部离线、使用假 Key 与注入的 fetch）。

## 5. Final Verdict（人类签字裁决 —— 由本人填写）

- 决定：☐ 接受（合并）　☐ 部分采纳（说明）　☐ 拒绝（退回）
- 理由 / 遗留问题 / 下一步：______________________________________________
- 签字：__________　日期：____-__-__

## 6. 遗留事项（本次未完成，需作者本人处理）

1. 在 GitHub 上确认本次提交；若需要评审流程，请同学/老师做一次真实的 PR Review（AI 不代评）。
2. 本机按 AGENTS.md 手工验收清单跑一次 `npm start`，确认修改未影响运行。
3. ~~A3：两条特性分支做一次真实方案对比~~（已于 2026-12-22 补做：`feat/plan-a-token-and` 与 `feat/plan-b-bigram-fuzzy` 对比，作者选择方案 A 合入 `03b1a5a`；见 `.evidence/2026-12-22-a3-memory-search.md`）。
4. ~~A2：补一次真实的 `git restore` 单文件受控恢复练习记录~~（AI 已于 2026-12-22 在一次性练习分支上完成真实演示，见 `.evidence/2026-12-22-a2-git-restore.md`；**本人仍需在自己的仓库复做一次**）。
5. A5：开 Issue、发起一次带人工评审的合并请求，并处理旧 PR #1。
6. A7：补写 `docs/RETROSPECTIVE.md` 第八节「本人补充」并用自己的话确认全文。
7. 历史任务补录：按 `.evidence/README.md` 的建议补 2–3 份真实历史工单。
8. 发版对齐（1.0.6 vs v1.0.4、tag 指向）与大文件迁出 Git（见 docs/ASSETS.md）。
