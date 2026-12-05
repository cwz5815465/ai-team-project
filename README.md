# ai-team-project

AI 多智能体协同项目。

## 团队分工

| 角色 | 工具 | 职责 |
| --- | --- | --- |
| 项目经理 | Codex | 制定 PLAN.md、技术架构、任务拆分、最终审核 |
| 执行员工 | WorkBuddy | 编码、测试、修复、提交 PR |
| 董秘兼监工 | Muse (muse.ai) | 派单、进度跟踪、第一轮独立审查、催办返工 |
| 最终决策者 | 你 | 提需求、关键决策、批准合并与上线 |

## 仓库规则

- `main` 受保护：所有修改必须走 PR，禁止直接推送、强推、删除。
- 每个任务使用独立分支：`workbuddy/issue-<编号>`。
- 任务状态以 GitHub Issue 标签为准：
  `READY` → `IN_PROGRESS` → `MUSE_REVIEW` → `CODEX_REVIEW` → `DONE`；
  不通过则标记 `NEEDS_FIX` 返工，阻碍标记 `BLOCKED`。
- AI 不得自行合并 main、部署生产环境或发布版本。

## 目录结构

```
.
├── PLAN.md          # Codex 制定的总体计划（待生成）
├── AGENTS.md        # 三个 AI 共同遵守的规则（待生成）
├── tasks/           # 详细任务拆分
├── reviews/         # Muse / Codex 审查记录
└── src/             # 项目代码
```

> PLAN.md、AGENTS.md 与 tasks/ 的内容由 Codex 在分析项目后生成。
