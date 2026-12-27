# 答辩 / 口述准备稿

> 用途：课程终期演示、现场提问、同伴复现时，能用**自己的话**讲清楚这个仓库做了什么、怎么验证、哪里还不够。
> 内容依据仓库真实文件与提交整理；标了「**自己补**」的地方必须换成你的真实经历，不要照念 AI 的措辞。

## 0. 30 秒介绍

「绘梨衣桌宠」是一个 Windows 桌面陪伴原型：透明桌宠、对话窗口（OpenAI 兼容接口，未配 Key 时可离线演示）、
识海（本机长期记忆，含自动周清/月清）、视频通话（分层立绘 + 摄像头 + 全屏）、樱花宅邸和小游戏。
我用 Electron + 原生 JS 实现，仓库里有 43 个离线测试、两个 Live2D 静态验收脚本和 GitHub Actions CI，
所有交付证据都归档在 `.evidence/`，并且如实标注了没做完的部分（原生 `.moc3` 未导出、外部语音服务不在仓库里）。

## 1. 高频问题与回答要点

### Q1 为什么选这个题目？解决什么问题？
- 想让桌面陪伴角色“在场”：能看、能说、能记住事情，同时本机可用、配置简单。
- 我把范围收得很小：单人、Windows 本机、不搞账号和云端；没 Key 也能离线演示。
- **自己补**：你最初为什么想做桌宠（一两句真实动机）。

### Q2 课程说从四类脚手架（学习记录 / 知识卡片 / 数据清洗 / 交互自测）里选，你的桌宠不在里面？
- 如实回答：桌宠是**自选方向**，确实不属于四类入门脚手架，规模和难度都超出课程最低要求；
  如果老师要求必须按四类选题，这是我需要确认/调整的地方。
- 可以补充：不管选题是否被认可，课程要求的工程方法（三不原则、测试、契约、版本控制、证据链）我都按同一标准补做了。

### Q3 「三不原则」是哪三件事？为什么是这三件？
1. 不做手机控制 / 手机端 PWA 与跨设备同步；
2. 不做实体机器人硬件与固件；
3. 不做原生 Cubism `.moc3` 建模与导出（没有模型文件就用分层预览并如实标注，不伪造）。
- 来源：`README.md` 原话“手机控制、实体机器人和原生 Cubism `.moc3` 导出属于后续阶段”，
  我把它固化成 `PRD.md` 的范围边界；这是为了对抗功能膨胀（课程里的“第二个系统效应”）。

### Q4 五阶段证据链在仓库哪里？每一阶段对应什么？
- 目录：`.evidence/`；模板 `.evidence/task-template.md`；规则 `.evidence/README.md`。
- 目前有两份真实工单：
  - `2026-12-22-course-gap-fill.md`（按课程标准补齐缺失材料）
  - `2026-12-22-a3-memory-search.md`（识海搜索双分支方案对比）
  - 另有 `2026-12-22-a2-git-restore.md`（AI 演示的 `git restore` 受控恢复，本人待复做）
- 对应关系：Intent＝你的原话与范围约束；AI Plan＝步骤/文件/测试设计；
  Human Review＝本人核对与签字（**待你补**）；Git Diff & Test＝真实提交哈希、`git show --stat`、`npm test` 输出；
  Final Verdict＝本人接受/拒绝与签字（**待你补**）。
- 可以主动说：签字我没让 AI 代写，这部分由我现在补/说明。

### Q5 A3 两套方案实验怎么做的？为什么选方案 A？
- 从共同基线 `861ca58` 建两条分支：`feat/plan-a-token-and`（`87f54d4`，规范化+多关键词 AND）、
  `feat/plan-b-bigram-fuzzy`（`cfdd7c2`，字符二元组重叠率 ≥ 0.6 的模糊匹配 + 相关度排序）。
- 统一基准：`scripts/bench-memory-search.cjs`，40 条语料、16 组查询、期望命中 22 条。
- 方案 A：21/22 命中，0 误报，约 0.41 ms/轮，38 行；方案 B：22/22 命中（多救回错别字“草莓蛋高”），
  但把“草莓……也会做蛋糕”误判成“草莓蛋糕”命中 1 条误报，约 0.96 ms/轮，78 行。
- 取舍标准事先定好：精确性（误报优先于漏报）> 可读/可维护 > 性能 > 错别字容错；所以我选 A 并合并（`03b1a5a`）。
- 方案 B 分支保留未合并，实验记录在 `docs/experiments/2026-12-22-memory-search.md`。

### Q6 `shihai:delete` 修了什么 bug？你怎么验证的？
- 现象（代码审查发现）：删除一条记忆时，`chat-backend.cjs` 把 `facts.json` 截断到 300 条、
  `open_loops.json` 截断到 100 条，而 `shihai-maintenance.cjs` 的维护上限是 800 / 160；
  当记忆超过 300 条时删一条会连带丢掉较早的记忆。
- 修复：改为 `slice(-shihaiMaintenance.CONFIG.factsKeep)` / `slice(-...loopsKeep)`。
- 验证：`node --check electron/chat-backend.cjs` 通过；但**没有做 Electron 内的自动化测试**
  （`chat-backend.cjs` 顶层依赖 `electron`，当前 Node 测试不能直接加载它），需要在 GUI 里实测确认。
  这是我测试覆盖的一个缺口，如实说明。

### Q7 从点击发送到收到回复，代码怎么走？
1. `src/chat/app.js` 组装消息，调用 `window.eri.sendChat({ requestId, messages })`；
2. `electron/chat-preload.cjs` → `ipcRenderer.send("chat:start", payload)`；
3. `electron/chat-backend.cjs` 的 `chat:start` 处理：`resolveApi()` 取 Key 与配置
   （本地加密 Key → 环境变量 `BAOMIAO_API_KEY` → DSH 凭证）；没有 Key 且是演示模式时返回固定演示回复；
4. 校验消息（role 白名单、content 非空、截到 20000 字），拼入识海摘要，必要时 `rememberShihai()`；
5. 调 `electron/lib/api.cjs` 的 `streamChat()`，向 `{baseUrl}/chat/completions` 发请求（默认流式 SSE，兼容一次性 JSON）；
   主进程每收到一段就发 `chat:delta`；完成发 `chat:done`；失败或超时（120 秒）发 `chat:error`（带 `code`）；
6. 渲染层通过 `window.eri.onDelta / onDone / onError` 更新界面。

### Q8 识海是什么？周清/月清怎么决定删哪条？
- 本机目录里的长期记忆：`facts.json`（事实）、`open_loops.json`（未完成）、`timeline.md`、`self.md`、`owner.md`、`canon.md`。
- 打分 `scoreFact`：置信度（默认 0.6）+ 置顶 +1 + 重要关键词 +0.3 + 新鲜度（<3 天 +0.08；30–90 天 −0.18；>90 天 −0.32），夹在 0～1.5。
- 周清（7 天一次）：先去重（忽略标点空白、相同留高分、包含关系留更长），再清“超过 14 天且分数 < 0.28”，总量 800；
  月清（30 天一次）阈值 0.38、总量 550，并裁剪时间线到 120 行。置顶/重要（`important`）不参与淘汰。
- 被删的不会直接丢：先写 `backups/pruned-*.json` 归档（最多留 12 份）；首次运行只记时间不清数据。
- 测试：`tests/shihai-maintenance.test.cjs` 用临时目录覆盖了去重、置顶保护、空文件/损坏 JSON、调度、归档。

### Q9 为什么没做原生 Live2D？现在通话窗口是什么方案？
- 11-15—11-21 试过手写 PSD/ORA、Photopea、Cubism 导入，Cubism 一直无法导入成可编辑模型/编辑器窗口不稳定，
  所以按 `docs/CALL_WINDOW_DAY_PLAN.md` 的降级方案：用分层 PNG（半身 V2 21 层、全身 23 层）做眨眼、口型、视线和小幅头部动作。
- 原生路径的代码门禁还在：`model3.json` / `.moc3` 不存在时不会启用，**不伪造模型文件**；
  `validate-live2d-call.js` 和 `validate-fullbody-rig.js` 会检查并如实报告。
- 这是「有依据的放弃/降级」，过程记录在 `docs/PROGRESS.md`、`docs/PACKAGING.md`。

### Q10 测试测了什么？没测什么？怎么跑？
- 运行：`npm test`（43 个）和 `npm run verify`（测试 + 两个静态验收）。
- 覆盖：`tests/api.test.cjs` 13 个（参数校验、SSE 分片中文解析、JSON 回退、401/500、网络错误、超时/中止、模型过滤）、
  `tests/tts.test.cjs` 5 个、`tests/children.test.cjs` 3 个、`tests/shihai-maintenance.test.cjs` 9 个、
  `tests/memory-search.test.cjs` 7 个、`tests/contracts.test.cjs` 6 个契约一致性测试。
- **没覆盖**：Electron 窗口/GUI 交互、真实 LLM/TTS 联网调用、识海搜索的界面级验证、`shihai:delete` 的真实 IPC 行为。
- CI：`.github/workflows/verify.yml` 在 push / PR 到 `main` 时自动跑测试与两个静态验收。

### Q11 怎么保证文档、Schema 和代码不脱节？
- `docs/CONTRACTS.md` 写清 IPC、设置、对话、识海、TTS 的约定，`schemas/` 有 4 个 JSON Schema。
- `tests/contracts.test.cjs` 自动校验：Schema 字段 == `DEFAULT_SETTINGS` 键；音色枚举 == `VOICES` + local；
  错误码枚举覆盖 `api.cjs` 与 `chat:start` 实际使用的 code；preload 暴露的所有 IPC 通道都在契约文档里；识海上限常量与文档一致。
- 实际抓到过两处漂移：Schema 错误码漏了 `no_base_url`/`no_model`；文档没写明 `factsKeepDeep=550`，都已修。

### Q12 识海搜索改造前后有什么区别？（如被问到）
- 旧：`String.includes` 直接匹配；区分大小写、不能忽略标点、不能空格多关键词、「未完成」页没有搜索框。
- 新：`src/chat/memory-search.js` 规范化后多关键词 AND，三个标签页统一调用；旧实现基准 6/22 命中，方案 A 21/22、0 误报。

### Q13 仓库还有哪些已知问题和没做好的？
照着 `docs/RETROSPECTIVE.md` 与 `README.md` 说，别回避：
- `.live2d/` 45 MB 大文件还在 Git 历史里（只有 `docs/ASSETS.md` + `docs/assets-manifest.json` 清单）；
- `unity-house/` 晴庭运行文件未入库，新克隆没有晴庭（会提示无法打开，不影响其余功能）；
- 外部 GPT-SoVITS 语音服务与模型权重不随仓库分发；
- 原生 `.moc3` 未导出；仅 Windows 验证；
- `package.json` 1.0.6 领先最新 Release v1.0.4，v1.0.3/v1.0.4 tag 同指一个提交；
- 旧 PR #1 仍 OPEN、0 评审；还没有真实的同伴 PR 评审；
- 角色立绘是《龙族》同人，不在 MIT 许可内。

### Q14 角色素材版权怎么办？
- `LICENSE` 的 MIT 只覆盖自有代码与文档；`docs/SOURCES.md` 写明角色立绘/PSD/分层 PNG 的权利不属于本项目，仅个人学习与演示；
- 公开再分发或商用前要换成原创角色或取得授权；Live2D Cubism Core 受专有许可约束，不提交到公开仓库（`.gitignore` 已排除）。

### Q15 AI 帮了什么？你自己做了什么？你怎么核验？
- 记录里的事实（`docs/PROGRESS.md` 11-18）：DeepSeek 负责 Electron、Cubism SDK 与模型加载代码；
  千问负责分层检查、动作参数与视觉审查；你负责任务协调、合并和验收。
- 11-20 双模型审查、11-21 通话窗分层预览和 62 项静态验收，是 AI 参与较多的部分；
- 课程补齐（测试、契约、文档、A3 实验）是在你明确要求下由 AI 执行、你选择方案 A 的。
- **自己补**：你自己独立写过或改过的具体代码/决定（例如某个动作参数、某个界面决定、某次拒绝 AI 结果），
  准备能现场指出来的一处 diff。
- 态度要诚实：不把 AI 做的说成自己独立完成的；重点讲你如何定目标、审查、验证、决策。

### Q16 如果重做，你会先改什么？
- 先写测试再写逻辑（尤其 API 解析、设置校验、识海维护）；每个稍大任务当天写 `.evidence/` 工单；
- 每天小步提交、按功能拆 PR，而不是 33 天攒一个“同步最新源码”的大提交；
- 先做 4 小时时间盒验证 Live2D 原生导出，不行就立刻切分层方案；
- 大资产一开始就清单化、不进 Git；角色素材从一开始就注意授权。

### Q17 现场可能让你演示什么？（提前在你自己电脑上练一遍）
```powershell
node --version                 # 24.x（或 ≥22）
npm test                       # 43 个测试全过
npm run verify                 # + 两个静态验收 result: OK
node scripts/bench-memory-search.cjs   # 看方案 A 的基准输出
git branch -a                  # 看到实验分支
git log --graph --oneline -8   # 看到 A3 的两条分支与合并提交
npm start                      # 桌宠 + 对话窗（离线演示模式）；打开「记忆」试搜 deepseek / 生日 妈妈
```
- 演示搜索时：点「记忆」→ 事实 / 未完成 / 时间线三个标签页分别搜一次。

### Q18 仓库里的分支和旧 PR 怎么解释？
- `main`：当前主线；`feat/plan-a-token-and`：A3 方案 A（已合并，保留记录）；
  `feat/plan-b-bigram-fuzzy`：方案 B 探索分支（未合并，保留证据，经确认后可删）；
  `feat/m0-shell`：早期 Python 原型分支（旧 AGENTS/README 说的是它，不要和 main 混）；
  `gh-pages`：下载站页面。
- 旧 PR #1 是 11-11 从 `feat/m0-shell` 提的 M0 桌宠壳，后来代码走了不同路线；应关闭并说明原因或补充评审。

## 2. 术语速查

| 词 | 一句话解释 |
|---|---|
| Intent / AI Plan / Human Review / Git Diff & Test / Final Verdict | 课程五阶段证据链：意图 → AI 方案 → 人工审查 → 差异与测试证据 → 人工裁决 |
| 三不原则 | 本项目当前绝不做、用来防范围膨胀的三件事（见 PRD.md） |
| Schema / 契约 | 事先约定的数据字段、类型、范围与错误码；`docs/CONTRACTS.md` + `schemas/` |
| 回归 | 修 bug/加功能后重跑原有检查，确保没把旧功能弄坏 |
| Issue / PR / Review | 任务单 / 合并请求 / 人工评审意见 |
| CI | 每次 push 或 PR 自动跑检查（本项目：GitHub Actions `verify`） |
| tag / Release | 给某个提交打的版本标记 / 附带的发布说明与安装包 |
| 降级方案 | 原生 `.moc3` 不可用时改用分层 PNG，并如实标注 |

## 3. 稳定数字备忘（以当前 main 为准，2026-12-22）

- 测试：**43 个 / 6 个文件**（api 13、tts 5、children 3、shihai-maintenance 9、memory-search 7、contracts 6）
- 静态验收：`validate-live2d-call.js`（半身 V2，21 层）、`validate-fullbody-rig.js`（全身，23 层）
- JSON Schema：4 个；证据工单：3 份（补齐材料、A3 搜索、A2 恢复演示）
- 实验分支：`feat/plan-a-token-and`（已合并）、`feat/plan-b-bigram-fuzzy`（未合并）
- A3 基准：40 条语料 / 16 组查询 / 期望 22 条；方案 A 21 命中 0 误报约 0.41ms；方案 B 22 命中 1 误报约 0.96ms

## 4. 你必须自己准备的（不要照念稿子）

1. 自己的话讲一遍 30 秒介绍，不看稿；
2. 指出一处**你自己写的/亲手改的**代码或配置（文件 + 行 + 为什么这样改）；
3. 说出一次你拒绝或修改 AI 方案的真实经历；
4. 把 `.evidence/` 三份工单里的 Human Review 与 Final Verdict 勾选、写理由并签字；
5. 准备一个失败的边界输入例子（例如：问“模型只返回思考过程会怎样？”——`streamChat` 会报 `empty`；
   或“搜 `草莓蛋糕` 时为什么不会命中‘喜欢草莓，也会做蛋糕’？”——不做模糊匹配）。
