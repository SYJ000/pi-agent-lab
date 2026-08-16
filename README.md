# coding-agent

AI Coding Agent 产品雏形 —— 从 PI agent 学习而来的独立项目（TypeScript monorepo）。

一个 Agent 在循环中自主思考、调用工具（bash / read / write / grep / edit / find / ls）、完成任务并汇报，全程以事件流对外呈现，可被 TUI、Web、API 任意一端消费。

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
| `APPROVAL_TIMEOUT_MS` | `60000` | 工具审批超时，超时默认拒绝 |
| `GATEWAY_PORT` / `AGENT_HOST_BASE_URL` | `8000` / `http://127.0.0.1:4100` | FastAPI 网关 |

## 包概览

| 路径 | 职责 |
|---|---|
| `apps/cli` | TUI 消费者（`tsx src/index.ts`），经典终端体验 |
| `apps/agent-host` | Agent Runtime Host：SessionRegistry（生命周期）、SessionRuntime、EventBridge（日志+扇出）、SSE Adapter、REST Command Adapter、ApprovalStore |
| `apps/backend` | FastAPI 网关：`/api/v1/*` 薄代理 + `/events` SSE 流式透传；**禁止任何 agent 业务逻辑** |
| `packages/runtime` | 核心资产：Agent ReAct 循环、EventBus、ToolExecutor/Manager、SessionStorage（事件日志）、8 个工具、LLM provider |
| `packages/contracts` | 三端共享类型契约：事件/消息/工具/WorkspaceContext/会话 DTO/StreamEvent 包络 |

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
| P3 能力增强（Planning / MCP / 权限模型 / FastAPI 网关用途扩展） | 待开始 |
| P4 工程优化（CI / docker-compose / 文档 / 打包） | 待开始 |
