# 任务工单：受控恢复练习（A2 · `git restore` 单文件恢复）

| 字段 | 内容 |
|---|---|
| 日期 | 2026-12-22 |
| 负责人（学生） | 林俊鑫（Ricardo-M-Lin） |
| 实际执行 | DeepSeek（AI 按本人“把你能做的给做了”的指示执行并记录原始输出） |
| 基准提交 | `main` @ `4be4a6a` |
| 练习分支 | `practice/a2-git-restore`（练习完成后已删除，未产生任何提交） |
| 影响文件 | 仅练习分支的工作区 `README.md`；`main` 与提交历史未被修改 |

> **性质说明**：这是 AI 在一次性练习分支上做的**真实操作演示**，用来补齐课程 W2 / A2 要求的
> `git restore --worktree` 单文件恢复证据格式。它**不代表学生本人已独立掌握**——本人需在自己的电脑上
> 用任意一个文件复做一次并签字确认（复做步骤见 §6）。

## 1. Intent（人类意图与边界约束）

- **原始需求（引用本人原话）**：
  > 上一轮 AI 列出可做的事项：「A2 受控恢复练习……在独立实验分支上故意做一个小改动，用 `git restore` /
  > `git restore --staged` 精确恢复并保留命令输出」。
  > 本人：「那先把你能做的给做了」
- **课程背景**：A2 要求掌握快照/暂存区/工作区关系，能用 `git restore --worktree` 对**单个被误改文件**
  做非破坏性安全恢复，并用命令结果证明已恢复。
- **本次目标**：
  1. 真实演示「工作区误改 → `git restore --worktree` 精确恢复」；
  2. 真实演示「误暂存 → `git restore --staged` 撤回暂存（工作区改动保留）→ `git restore --worktree` 丢弃」；
  3. 恢复后 `git status --short` 与 `git diff` 均为空，`main` 不受影响。
- **可改范围 / 禁止触碰**：只在 `practice/a2-git-restore` 分支改 `README.md`；不提交、不推送、不改 `main`、
  不改历史提交；练习结束后删除一次性分支。
- **停止条件**：若恢复后仍有残留改动，如实记录失败现象并排查，不隐藏。

## 2. AI Plan（结构化执行方案）

1. 在干净的 `main@4be4a6a` 上创建一次性分支 `practice/a2-git-restore`；
2. 向 `README.md` 末尾追加一行“误改”，看 `git status --short`（` M README.md`）与 `git diff --stat`；
3. `git restore --worktree README.md`，用 `git status --short` 与 `git diff --stat` 验证已恢复为空；
4. 再次追加一行并 `git add README.md`，看 `git status --short`（`M  README.md`，暂存区有改动）；
5. `git restore --staged README.md` 撤回暂存 → `git status --short` 变成 ` M README.md`（工作区改动还在）；
6. `git restore --worktree README.md` 丢弃工作区改动 → `git status --short` 为空；
7. 切回 `main`，`git branch -d practice/a2-git-restore` 安全删除练习分支，确认 `main` 状态干净。

## 3. Human Review（人类审查 —— 由本人填写）

- [ ] 我理解 ` M`（工作区改动）与 `M `（暂存区改动）两种状态的区别；
- [ ] 我理解 `git restore --worktree` 只恢复工作区、不动暂存区；`--staged` 只撤暂存、不丢工作区改动；
- [ ] 我能在自己的电脑上不看步骤复做一次（建议用自己的文件）；
- 审查意见：______________________________________________
- 审查人（本人签名）：__________　日期：____-__-__

## 4. Git Diff & Test（真实命令与输出）

执行环境：Windows / PowerShell / Git for Windows；工作目录为本地 `desktop-pet` 克隆。

```text
$ git switch -c practice/a2-git-restore
Switched to a new branch 'practice/a2-git-restore'

# 第一次：工作区误改一行
$ git status --short
 M README.md
$ git diff --stat
 README.md | 2 ++
 1 file changed, 2 insertions(+)

# 只恢复工作区（未暂存的内容），不碰其他文件
$ git restore --worktree README.md
$ git status --short
$ git diff --stat

# 第二次：误改后还执行了 git add（暂存）
$ git add README.md
$ git status --short
M  README.md

# 先撤回暂存区：工作区的修改仍在
$ git restore --staged README.md
$ git status --short
 M README.md

# 再丢弃工作区修改：完全回到 HEAD 的状态
$ git restore --worktree README.md
$ git status --short

# 清理一次性练习分支
$ git switch main
$ git branch -d practice/a2-git-restore
Deleted branch practice/a2-git-restore (was 4be4a6a).
```

- 结果：两步恢复后 `git status --short` 与 `git diff --stat` 均为空；`main` 未产生提交、未改动。
- 说明：`git diff --stat` 中的 `2 ++` 是因为追加的是带空行的文本行（原文件末尾换行 + 新增空行与注释），
  属于真实输出，未做修改。
- **未验证 / 未覆盖**：
  - 课堂还提到“按标签恢复指定文件”“比较历史快照（`git show`/`git log -p`）”与 `git revert` 提交级别撤销，
    本次只演示了 A2 核心的 `git restore` 单文件恢复；
  - 本次由 AI 执行，**本人尚未复做**（见 §6）。

## 5. Final Verdict（人类签字裁决 —— 由本人填写）

- 决定：☐ 认可这次演示并已本人复做　☐ 需要重做/补充　☐ 其他：__________
- 理由 / 遗留问题：______________________________________________
- 签字：__________　日期：____-__-__

## 6. 本人复做步骤（建议 2 分钟，在自己的仓库里做）

1. `git status --short` 确认工作区干净；`git switch -c practice/my-restore`
2. 用记事本在任意一个已跟踪文件（如 `README.md`）末尾加一行字，保存；
3. `git status --short`（应看到 ` M 文件名`）→ `git diff --stat`（应看到改动行数）；
4. `git restore --worktree 文件名` → 再运行 `git status --short` 和 `git diff --stat`（应为空）；
5. 再改一次 → `git add 文件名` → `git restore --staged 文件名` → `git restore --worktree 文件名` → 确认干净；
6. `git switch main` → `git branch -d practice/my-restore`。
7. 把你自己终端里的输出贴到本工单末尾（或新建一份 `YYYY-MM-DD-my-restore.md`），并填上 §3、§5 的签字。
