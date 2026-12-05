# 待办清单实施计划

## 现状与目标

远端 `main` 的初始提交 `06b2a18` 仅跟踪 `README.md`、`.gitignore` 和 `tasks/.gitkeep`、`reviews/.gitkeep`、`src/.gitkeep`，业务代码、依赖清单和测试均待建立。README 已定义三 AI 的职责和 Issue 状态。

本轮提交只交付规划。实施完成后，用户可在浏览器中添加、查看、勾选或取消完成、删除待办。页面刷新和服务重启后保留成功写入的数据。通过三个任务 PR 验证派单、开发、两轮审查、返工和人工合并。首版范围为本机、单用户、单服务进程。登录、多人协作和部署留待后续决策。

## 技术栈与架构

- Node.js 24 LTS，服务端使用 ES 模块、`node:http`、`node:fs/promises` 和 `node:crypto`。浏览器使用原生 HTML、CSS、JavaScript 和 `fetch`。运行与测试均无需安装 npm 依赖。
- `node src/server.mjs` 启动服务，默认访问 `http://127.0.0.1:3000/`。`src/server.mjs` 导出 `createServer({ dataFile } = {})`，返回尚未监听的 `http.Server`，导入时无副作用。HTTP 测试用临时数据路径和随机可用端口。
- 同一进程提供 REST API 和静态页面。静态路径固定为 `/`、`/styles.css`、`/app.mjs`、`/todo-actions.mjs`，分别服务 `src/public/` 下的 `index.html`、`styles.css`、`app.mjs`、`todo-actions.mjs`。其余路径返回 404。后端先行时，页面文件尚未合入可返回 404。
- `src/todo-store.mjs` 为单进程文件存储；默认数据文件为仓库根目录下的 `data/todos.json`，整个 `/data/` 由后端任务加入忽略规则。首次读取文件不存在时视为空列表。只有文件不存在可走空列表逻辑，读取失败或内容损坏应报错，保留原文件。
- 将每次读改写串行化。先在目标目录写临时文件，再改名替换，成功后才回复；失败后清理临时文件并允许后续请求继续处理。读取与写入衔接要保证响应成功后的请求可以读到已提交结果。

## API 契约

单条待办为 `{ id, title, completed }`。服务端用 UUID 生成 `id`；`title` 为去除首尾空白后长度 1–200 的字符串，按 JavaScript `length` 计数；`completed` 为布尔值，新建时为 `false`。列表按创建顺序返回，更新保持原位置。允许同名待办。

| 请求 | 请求体 | 成功响应 |
| --- | --- | --- |
| `GET /api/todos` | 无 | 200，待办数组，初始为 `[]` |
| `POST /api/todos` | `{ "title": "买牛奶" }` | 201，新待办对象 |
| `PATCH /api/todos/:id` | `{ "completed": true }` 或 `false` | 200，更新后的待办对象 |
| `DELETE /api/todos/:id` | 无 | 204，空响应体 |

- POST 和 PATCH 要求 `Content-Type: application/json`，可带 charset 参数。请求体上限 16 KiB，按实际字节数判断。媒体类型不符返回 415，超过上限返回 413。
- 无效 JSON、非对象、缺字段、字段类型错误、额外字段或标题不合格返回 400。PATCH 和 DELETE 遇到未知 ID 返回 404；未知 API 路径返回 404；已知 API 路径不支持的方法返回 405 并带 `Allow`。
- API 的 JSON 响应包括 `Content-Type: application/json; charset=utf-8`。错误体为 `{ "error": "可读消息" }`；I/O 失败返回 500，消息不暴露本地路径或堆栈。
- 页面启动时读取列表，以成功响应更新列表。加载、空列表和错误有可见反馈。变更失败时保留原列表和输入，允许用户重试。

## 里程碑与依赖

| 里程碑 | 交付 | 启动与合并条件 |
| --- | --- | --- |
| M0 规划 | 本计划、协作规则、任务包、审查标准 | 仓库负责人审阅规划 PR，核实 GitHub `main` 保护后人工合并；Muse 建 Issue 并派单 |
| M1 实现 | [TASK-001 后端](tasks/TASK-001.md)、[TASK-002 前端](tasks/TASK-002.md) | 规划合入后可并行，前端按契约用模拟请求开发。先合后端；前端合并前在含后端的最新 `main` 上实跑浏览器流程 |
| M2 验收 | [TASK-003 测试](tasks/TASK-003.md) | M0 后可独立设计和编写用例，集成验证依赖 M1。两项实现合入后更新测试分支，跑全套测试再进入审查与人工合并 |

任务各自从 `main` 建分支，按各自白名单交付。联调可用本地临时检出，任务 PR 始终指向 `main`。实现任务先按各自任务包自测，未合入测试套件时以可复跑的自测记录为审查依据。整体验收要求 `node --test` 通过、真实浏览器冒烟通过、服务重启后数据与预期一致。运行和验收说明由 TASK-003 更新至 README。

## 风险与约束

| 风险 | 处理方式 |
| --- | --- |
| 并行任务接口漂移或文件冲突 | 以本文的路由、响应和模块接口为准；文件按任务独占；契约变更由 Codex 协调并经独立 PR 审核 |
| 并发或半写入损坏 JSON | 同进程串行写、同目录临时文件替换，测试并发创建、重启和损坏文件保护；首版只支持一个服务进程 |
| 前端没有真实浏览器覆盖 | `node:test` 自动验证事件触发的动作逻辑和失败回退；另用真实浏览器检查 DOM、键盘和完整操作 |
| 公开仓库误提交数据或凭据 | 绑定环回地址，忽略运行数据，测试用临时目录；审查时检查差异与输出 |
| README 的保护规则与 GitHub 设置可能不一致 | 负责人在派单前核实规则实际生效；未核实前保持书面禁令并暂停实施派单 |

技术参考见 [Node.js 版本支持](https://nodejs.org/en/about/previous-releases) 和 [Node.js 24 测试运行器](https://nodejs.org/docs/latest-v24.x/api/test.html)。
