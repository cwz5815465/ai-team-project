# TASK-002 原生前端

- **目标**。交付便于键盘操作的待办页面，支持添加、查看、完成或取消完成及删除。
- **开工条件**。规划已合入；可用临时本地静态服务与模拟请求独立开发。合并前依赖 TASK-001 已合入。
- **允许修改**。`src/public/index.html`、`src/public/styles.css`、`src/public/app.mjs`、`src/public/todo-actions.mjs`。
- **禁止修改**。`src/server.mjs`、`src/todo-store.mjs`、`.gitignore`、`test/`、`README.md`、规划和协作文件、占位文件及其他白名单之外的路径。
- **Git 分支**。`workbuddy/issue-<编号>`，编号使用 Muse 为 TASK-002 创建的 GitHub Issue 编号。

## 技术步骤

1. 用语义化表单、带标签的输入框、复选框和按钮实现列表。加载、空列表和错误提供可见反馈。用文本节点或 `textContent` 显示标题。
2. 在 `todo-actions.mjs` 导出 `createTodoActions({ fetchImpl })`，返回异步方法 `load()`、`add(title)`、`setCompleted(id, completed)`、`remove(id)`。模块可在 Node.js 中直接导入且无 DOM 副作用。方法依次返回列表、新建对象、更新对象和 `undefined`，失败时拒绝并提供可读错误。新增前裁剪标题、拒绝空白和超限输入；204 响应不读 JSON。
3. `app.mjs` 绑定加载、提交、勾选和删除事件，使用同源相对 API 路径。写请求在途时防止重复操作，成功后更新视图。失败时恢复复选框或保留原列表，保留输入并显示错误。

## 测试要求

用模拟请求检查四种动作、取消完成、空白输入和失败回退。TASK-001 合入后，更新分支并用真实浏览器核对加载、空状态、键盘提交、勾选与取消、删除、错误反馈以及刷新保留结果。记录浏览器版本、步骤和观察结果。

## 验收标准

- 在约定 URL 打开页面，四种主要操作和刷新行为与实际 API 一致。
- 键盘可完成主要操作。失败后可重试，列表保留最后一次确认成功的状态。
- 动作模块接口允许 TASK-003 在无浏览器进程的环境中注入模拟请求。

## PR 要求

目标为 `main`。引用对应 Issue 与 TASK-002，附模拟验证和真实浏览器结果、未验证项。完成真实接口验证后交 Muse 首审，再交 Codex 终审。
