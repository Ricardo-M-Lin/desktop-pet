# 任务工单：识海搜索两方案分支对比（A3）

| 字段 | 内容 |
|---|---|
| 日期 | 2026-12-22 |
| 负责人（学生） | 林俊鑫（Ricardo-M-Lin） |
| 协作 AI / 工具 | DeepSeek、Git、Node.js v24.22.0 |
| 基准提交 | `main` @ `861ca58` |
| 实验分支 | `feat/plan-a-token-and` @ `87f54d4`；`feat/plan-b-bigram-fuzzy` @ `cfdd7c2` |
| 合并提交 | `03b1a5a`（方案 A 合入 main） |
| 关联文档 | [`docs/experiments/2026-12-22-memory-search.md`](../docs/experiments/2026-12-22-memory-search.md) |

## 1. Intent（人类意图与边界约束）

- **原始需求（引用本人原话）**：
  > 上一轮 AI：「需要的话，我可以再陪你用一个小功能把 A3 的两分支对比实验真实做一遍。」
  > 本人：「可以」
  > 对比结果给出后，本人在选项中选择：「方案 A（推荐）」。
- **背景**：课程 A3 要求「从共同基线出发，用两条特性分支实现同一功能的两种方案，按预先设定的标准比较后
  合并优胜方案」。此前仓库只有一条 `feat/m0-shell` 旧分支，没有方案对比。
- **本次目标**：
  1. 用两条真实分支独立实现「识海多关键词搜索」的两种方案；
  2. 用统一语料/查询/脚本对比命中、漏报、误报、耗时、代码量与测试；
  3. 由作者选定优胜方案，合入 `main` 并保留探索分支。
- **可改范围**：`src/chat/memory-search.js`（新文件）、`src/chat/index.html`、`src/chat/app.js`
  的搜索接线、`tests/memory-search.test.cjs`、`scripts/bench-memory-search.cjs`、本工单与实验记录。
- **保持不变 / 禁止触碰**：不改变 `shihai:list` 等 IPC 契约；不改搜索框以外的识海界面；
  不引入 npm 依赖；不改历史提交；不伪造基准结果。
- **停止条件**：两条分支测试和基准都真实跑完；合并决定交给作者本人选择。

## 2. AI Plan（结构化执行方案）

1. 从 `main@861ca58` 建 `feat/plan-a-token-and`：实现「规范化+多关键词 AND」版 `memory-search.js`，
   写 `tests/memory-search.test.cjs` 与共用基准 `scripts/bench-memory-search.cjs`，接线到 `app.js`/`index.html`，跑测试与基准，提交 `87f54d4`。
2. 从 `main@861ca58` 另建 `feat/plan-b-bigram-fuzzy`：实现「二元组重叠率 ≥ 0.6 模糊匹配 + 相关度排序」版，
   使用同一份基准语料与脚本、同位置的测试，提交 `cfdd7c2`。
3. 预先确定评估标准：精确性（0 误报优先）> 可读/可维护 > 性能 > 错别字容错。
4. 向作者展示对比结果与代价，请作者选择；按选择合并优胜分支、跑回归。
5. 写实验记录与本工单；探索分支保留不合并。

**测试设计**：规范化（大小写/标点/书名号/空白）、空查询、多关键词 AND 与顺序、连续词判断、
模糊匹配（B 专有）、否定例、filter 对象/字符串/非法输入、页面接线静态检查。

## 3. Human Review（人类审查 —— 由本人填写）

- **已发生的人类决定**：作者在对比数据（A：21/22 命中、0 误报、0.41ms、38 行；B：22/22 命中、1 误报、0.96ms、78 行）后，选择了**方案 A**。
- 仍待本人确认的审查项：
  - [ ] 我已阅读 `src/chat/memory-search.js`（方案 A）与 `tests/memory-search.test.cjs`，能解释匹配规则；
  - [ ] 我认可以「精确性优先于错别字容错」为取舍标准；
  - [ ] 我确认方案 B 分支保留未合并，且知晓可在核验后删除；
  - [ ] 我已在本机 `npm start` 中实际搜索过「事实 / 未完成 / 时间线」三个标签页。
- 审查意见：______________________________________________
- 审查人（本人签名）：__________　日期：____-__-__

## 4. Git Diff & Test（自动化客观证据）

### 4.1 分支与提交

```text
*   03b1a5a merge: 合入识海搜索方案A（A3 双分支对比优胜方案）   ← main
|\
| * 87f54d4 feat: 识海搜索方案A（规范化 + 多关键词 AND）          ← feat/plan-a-token-and
|/
* 861ca58 docs: 新增课程补齐任务五阶段证据工单…                  ← 共同基线
（方案 B：cfdd7c2 feat: 识海搜索方案B（字符二元组模糊匹配）        ← feat/plan-b-bigram-fuzzy，未合并）
```

- 合并统计：`5 files changed, 284 insertions(+), 4 deletions(-)`；新增 `src/chat/memory-search.js`、
  `tests/memory-search.test.cjs`、`scripts/bench-memory-search.cjs`，修改 `src/chat/app.js`（15 行）与 `src/chat/index.html`（+1 行）。

### 4.2 基准结果（`node scripts/bench-memory-search.cjs`，同一语料 40 条 / 16 组查询 / 期望 22 条）

| 指标 | 旧实现 `includes` | 方案 A | 方案 B |
|---|---|---|---|
| 命中 | 6 / 22 | 21 / 22 | 22 / 22 |
| 误报 | 0 | 0 | 1（查询「草莓蛋糕」误中「我喜欢吃草莓，也会做蛋糕。」） |
| 平均耗时 / 轮（3 次） | 未测 | 0.408 / 0.406 / 0.408 ms | 0.950 / 0.955 / 0.964 ms |
| 模块非空行 | — | 38 | 78 |

### 4.3 真实命令输出

```text
# 方案 A 分支（合并前）
$ node --test --test-isolation=none
ℹ tests 37　ℹ pass 37　ℹ fail 0

# 方案 B 分支
$ node --test --test-isolation=none
ℹ tests 38　ℹ pass 38　ℹ fail 0

# 合并后的 main
$ node --test --test-isolation=none
ℹ tests 37　ℹ pass 37　ℹ fail 0
$ node scripts/validate-live2d-call.js   → 半身 V2: 21 layers, mouth asset ok / result: OK
$ node scripts/validate-fullbody-rig.js  → fullbody: 23 layers, canvas 768x768 / result: OK
$ node --check src/chat/app.js           → exit 0
$ node --check src/chat/memory-search.js → exit 0
```

- **未验证项**：Electron 窗口中的实际搜索交互未做界面级手工验收（仅 `node --check` + 接线静态测试 + Node 逻辑测试）；
  基准为 40 条语料的小样本，耗时受本机负载影响。

## 5. Final Verdict（人类签字裁决 —— 由本人填写）

- 作者的决定：**接受方案 A，合入 `main`（`03b1a5a`）**（本会话选择题中明确选择；方案 B 保留未合并）。
- 补充理由 / 遗留问题：______________________________________________
- 签字：__________　日期：____-__-__

## 6. 遗留事项

1. 本机 `npm start` 实际搜索验证三个标签页并截图/记录。
2. 教师核验后可删除方案 B 分支（`git branch -D feat/plan-b-bigram-fuzzy`、`git push origin --delete feat/plan-b-bigram-fuzzy`）。
3. 本节工单的 Human Review 勾选与签字由本人补齐。
