# coding-agent

AI Coding Agent 产品雏形 —— 从 PI agent 学习而来的独立项目（TypeScript monorepo）。

一个 Agent 在循环中自主思考、调用工具（bash / read / write / grep / edit / find / ls）、完成任务并汇报，全程以事件流对外呈现，可被 TUI、Web、API 任意一端捕获。工具集可通过 **MCP** 接入任意外部 server 扩展。

```
React Web UI  (Phase 2)
     │  SSE(events) + REST(commands)
     ▼
FastAPI Gateway (apps/backend)      ← 纯网关：转发 + SSE 透传，零业务逻辑
     ▼
Agent Host (apps/agent-host)        ← Runtime 生命周期 / SessionRuntime / SSE / REST Adapters
     ▼
TypeScript Runtime (@coding-agent/runtime)   ← Agent Loop / EventBus / Tools / Session Journal
```

## 快速开始

要求：Node ≥ 20、pnpm ≥ 9、Python 3.11+（仅 backend）。

```bash
pnpm install

# 方式一：CLI（TUI，最直接的体验）
pnpm dev:cli                       # 依赖本地 LLM 网关（默认 http://localhost:30001）

# 方式二：服务化（Agent Host）
pnpm dev:host                      # http://127.0.0.1:4100

# 方式三：Web UI（P2）
pnpm dev:host          # 先起 Agent Host
cd apps/web && pnpm dev  # 浏览器打开 http://localhost:5173

# 方式四：经 FastAPI 网关访问 Host（P1.5）
cd apps/backend
python -m venv .venv
.venv\Scripts\pip install -e ".[dev]"
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

### 环境变量（CLI 与 Host 共用同一套契约）

| 变量 | 默认值 | 说明 |
|---|---|---|
| `LLM_BASE_URL` | `http://localhost:30001` | OpenAI 兼容的 LLM 网关地址 |
| `LLM_MODEL` | `qwen3.6-35B` | 模型名 |
| `OPENAI_API_KEY` | 空 | API Key（本地网关通常可为空） |
| `PORT` / `HOST` | `4100` / `127.0.0.1` | Agent Host |
| `SESSIONS_DIR` | `./sessions` | 会话日志（JSONL，事件+消息全序） |
| `MCP_CONFIG` | `./mcp.json` | MCP server 配置路径（见下节） |
| `PLAN_MODE` | `auto` | plan 模式：`off` / `auto` / `required`（见下节） |
| `APPROVAL_TIMEOUT_MS` | `60000` | 工具审批超时，超时默认拒绝 |
| `GATEWAY_PORT` / `AGENT_HOST_BASE_URL` | `8000` / `http://127.0.0.1:4100` | FastAPI 网关 |

## 包概览

| 路径 | 职责 |
|---|---|
| `apps/cli` | TUI 消费者（`tsx src/index.ts`），经典终端体验 |
| `apps/agent-host` | Agent Runtime Host：SessionRegistry（生命周期）、SessionRuntime、EventBridge（日志+扇出）、SSE Adapter、REST Command Adapter、ApprovalStore |
| `apps/backend` | FastAPI 网关：`/api/v1/*` 薄代理 + `/events` SSE 流式透传；**禁止任何 agent 业务逻辑** |
| `packages/runtime` | 核心资产：Agent ReAct 循环、EventBus、ToolExecutor/Manager、SessionStorage（事件日志）、8 个内置工具、MCP adapter、LLM provider |
| `packages/contracts` | 三端共享类型契约：事件/消息/工具/WorkspaceContext/会话 DTO/StreamEvent 包络 |

## MCP 接入

Runtime 内置 MCP（Model Context Protocol）adapter：启动时自动连接配置的 MCP server，把其工具注册为**普通本地工具**（命名 `mcp__<server>__<tool>`），与内置工具走同一条执行通路 —— 事件流、审批（`beforeToolCall`）、abort 全部复用，CLI / Web / API 三端开箱即见。

在项目根目录创建 `mcp.json`（格式兼容 Claude Desktop / Cursor，可直接复用已有配置）：

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "E:\\workspace"]
    },
    "remote-example": {
      "url": "http://localhost:8080/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

| 字段 | 传输 | 说明 |
|---|---|---|
| `command` / `args` / `env` | stdio | spawn 子进程通信；npm 生态的 server 用 `npx` 即可 |
| `url` / `headers` | remote | 先尝试 StreamableHTTP，失败自动回退 SSE（兼容旧 server） |

- **容错**：单个 server 连接/发现失败只 warn 跳过，不影响其余 server 与程序启动
- **配置位置**：默认 `./mcp.json`，可用 `MCP_CONFIG` 指定；`mcp.json` 已进 `.gitignore`（可能含 token）
- **命名约束**：`mcp__<server>__<tool>`，超长截断至 64 字符（LLM 工具名限制）
- **错误约定**：MCP 返回 `isError` 转换为 `Error: ...` 文本，与内置工具一致
- 基于官方 SDK v2（`@modelcontextprotocol/client`）；Agent Host 收到 SIGINT/SIGTERM 时优雅关闭全部连接

## Plan + Execute（规划-执行模式）

Agent 对多步骤任务先产出**结构化计划**（`update_plan` 工具）→ **用户审批（HITL）** → 执行中实时维护步骤状态。与内置工具同构：计划经 `plan_updated` / `plan_confirmation_required` 事件流全端可见，复用现有审批基建（ApprovalStore + confirm 端点）。

- `PLAN_MODE=off|auto|required`（默认 `auto`）：`auto` 由提示词引导 agent 自主决定；`required` 强制多步骤任务先规划再执行；`off` 为纯 ReAct
- 计划**首次创建时必须审批**（Web 端弹出审批对话框，可填拒绝理由）；被拒理由回传 LLM，修订后重新提交；执行中的步骤状态更新不再重复审批
- 执行中每开始/完成一步，agent 提交**全量快照**更新；Web 端「执行计划」面板实时展示（pending / in_progress / completed）
- 会话恢复时从工具消息重建计划；CLI 端计划展示组件后续补充（事件已贯通）

## 测试

```bash
pnpm typecheck && pnpm test    # TS 全仓：strict 类型 + 34 个单测/集成测试
pnpm lint                      # eslint（flat config）
cd apps/backend && .venv\Scripts\python -m pytest   # 网关 6 个测试
cd apps/web && pnpm build      # Web 生产构建验证
```

Host 集成测试用 **mock LLM 驱动完整链路**（不依赖本地模型，CI 可跑）：
事件流顺序、Last-Event-ID 日志回放、审批流、abort、并发 409。

## 核心设计

- **事件是唯一事实来源**：Agent 的所有可观测行为（消息流、工具执行、生命周期）都是事件。
  会话日志 = 消息与事件按 `seq` 全序的 JSONL；SSE 的 `Last-Event-ID` 直接绑定 `seq`，断线零成本续传。
- **CLI 与 Web 是同一事件契约的两个消费者**。
- **工具审批挂起/恢复**：`beforeToolCall` hook 等待外部决定，超时默认拒绝。

详见 [docs/architecture.md](docs/architecture.md)。

## 路线图

| 阶段 | 状态 |
|---|---|
| P0 monorepo + runtime/cli 迁移 | ✅ 完成 |
| P1 event persistence + Agent Host + SSE | ✅ 完成 |
| P1.5 FastAPI gateway（SSE 透传） | ✅ 完成 |
| P2 Web UI（React + Vite + Tailwind + shadcn/ui + Zustand + SSE；含 RawEventViewer/审批弹窗/时间线/Diff/Terminal/文件树） | ✅ 完成 |
| P3a MCP server 接入（`mcp.json` → 工具自动注册，stdio + StreamableHTTP/SSE） | ✅ 完成 |
| P3b Plan + Execute（runtime 核心 + Web 计划面板/审批流；CLI 展示后续补充） | ✅ 完成 |
| P3c 能力增强（权限模型 / FastAPI 网关用途扩展） | 待开始 |
| P4 工程优化（CI / docker-compose / 文档 / 打包） | 待开始 |
