# 架构文档

## 1. 拓扑

```
┌────────────┐  SSE(events) + REST(commands)   ┌──────────────────────────┐
│ React Web   │ ──────────────────────────────► │      Agent Host           │
│ (apps/web)  │ ◄────────────────────────────── │  (apps/agent-host, TS)    │
└────────────┘                                 │                           │
        ▲  P2 起：可改经网关                     │  SessionRegistry          │
        │                                       │  ├─ SessionRuntime(id)    │
┌───────┴────────┐       /api/v1/*             │  │   Agent + Storage       │
│ FastAPI Gateway │ ────── 薄代理 ───────────► │  │   EventBridge           │
│ (apps/backend)  │ ◄────── SSE 透传 ───────── │  │   ApprovalStore         │
└────────────────┘                             │  ├─ SSE Adapter           │
        ▲                                      │  └─ REST Command Adapter  │
        │                                      └────────────┬──────────────┘
     CLI TUI (apps/cli) ◄── 直连 runtime（保留现状） ─────────┘
                                                            (packages/runtime)
```

边界规则：

- **唯一事实来源** = `packages/runtime`。Agent Host 只组装和暴露，不改 Agent 循环。
- **FastAPI 是无状态网关**：不出现 agent/tool/llm/session 业务逻辑。上游不可达 → 502。
- **CLI 直连 runtime**；Host 面向 Web/API。两者同一事件契约，互为镜像消费者。

## 2. 事件流与日志

```
Agent ──► EventBus ──► EventBridge（每 session 一个）
                        ├─► SessionStorage.appendEvent   （JSONL，seq/ts 由日志分配）
                        └─► SSE 连接集（StreamEvent 包络扇出）

StreamEvent = { sessionId, seq, ts, event }

GET /api/v1/sessions/:id/events
  Last-Event-ID: N  →  replayAfter(N) 从日志回放 N 之后的事件 → 实时订阅 → 15s 心跳
```

- 日志 = 消息与事件按 `seq` **全序**（先入缓存、后写盘；storage 内写串行化保证单写入者）。
- 断线重连零额外代码：EventSource 自动带 `Last-Event-ID` 重连，服务端从日志续传。
- 旧格式 JSONL（无seq）载入时按行序补齐序号，向后兼容。

## 3. API 契约（Agent Host /api/v1/*，网关透传同一份）

| 方法/路径 | 语义 |
|---|---|
| `POST /api/v1/sessions` | 创建 → 201 `{id, createdAt}` |
| `GET /api/v1/sessions` | 列表 `[{id, createdAt, messageCount, status}]` |
| `GET /api/v1/sessions/{id}` | 元数据 + 状态（idle/working/error、turn、lastSeq、lastActivityAt） |
| `DELETE /api/v1/sessions/{id}` | 删除（含磁盘日志）→ 204 |
| `POST /api/v1/sessions/{id}/chat` | 发 prompt `{content}` → 202（run 已启动）；streaming 中 → 409 |
| `POST /api/v1/sessions/{id}/steer` | 中途改指令 `{input}`；非 streaming → 409 |
| `POST /api/v1/sessions/{id}/abort` | 中断 run + 取消挂起审批 → 202 |
| `POST /api/v1/sessions/{id}/tool-calls/{tid}/confirm` | 审批响应 `{approved, reason?}` → 202；无挂起项 → 404 |
| `GET /api/v1/sessions/{id}/events` | **SSE**：`id: seq` + 命名事件 + `retry: 3000` 心跳注释帧 |
| `GET /api/v1/sessions/{id}/messages` | 历史消息 `{messages, lastSeq}` |
| `GET /api/v1/sessions/{id}/tools` | 工具只读视图 `[{name, description, enabled}]` |
| `POST /api/v1/sessions/{id}/tools/{name}/toggle` | 启用/禁用工具 |
| `GET /api/v1/health` | Host 存活 |

网关自身：`GET /health`（本地）；`/api/v1/*` 全部转发。

## 4. 工具审批流

```
LLM 产出 bash → Executor.beforeToolCall
  → SessionRuntime.hook：policy 命中？
    ├─ 否 → 直接执行
    └─ 是 → emit tool_confirmation_required → 挂起 pendingApprovals
            ├─ confirm(approved) → 放行执行
            ├─ confirm(denied)   → Blocked + tool_execution_end(isError)
            ├─ abort/cancel      → Blocked(aborted)
            └─ 超时              → Blocked(timeout)  ← 永不无限挂起
```

## 5. Phase 计划

| 阶段 | 内容 | 状态 |
|---|---|---|
| P0 | monorepo（pnpm workspace）+ contracts + runtime 迁移与 4 项重构 + cli 迁移 | ✅ |
| P1 | 事件日志化（seq/journal）+ Agent Host（registry/bridge/SSE/REST/approval）+ 7 个集成测试 | ✅ |
| P1.5 | FastAPI 网关：薄代理 + SSE StreamingResponse 透传 + 6 个测试 | ✅ |
| P2 | Web UI：React 18 + Vite + Tailwind + shadcn/ui + Zustand + SSE client（设计见 §6） | 待开始 |
| P3 | Planning loop、MCP、workspace 沙箱（WorkspaceContext 已有接口）、上下文管理 | 待开始 |
| P4 | CI、docker-compose、文档、打包、成本统计 | 待开始 |

## 6. Phase 2 Web UI 设计（已定稿）

**栈**：React 18 + TS + Vite · Tailwind v4 + shadcn/ui（源码入库可改）· Zustand · 原生 EventSource 封装 · react-router · `diff`（diff viewer）· react-markdown。不引入 xterm.js（bash 输出以折叠卡片展示）。

**页面**：`/` 会话列表（Sidebar）→ `/sessions/:id` 工作台（左 ChatPanel + 右 Inspector）。

**组件**（shadcn 提供样式基座，本项目自研逻辑）：

| 组件 | 事件驱动 |
|---|---|
| `AgentStatusBadge` | `agent_start` / `agent_end` |
| `TraceTimeline` | `turn_start` / `turn_end` / `agent_*` |
| `ToolExecutionCard` | `tool_execution_start/update/end`（状态机：等待→执行中→成功/失败/被拦截） |
| `ToolConfirmDialog` | `tool_confirmation_required` → confirm 端点 |
| `DiffViewer` | edit/write 工具结果（`diff` 两栏） |
| `TerminalOutput` | bash 结果（mono 着色，可折叠） |
| `WorkspaceTree` | P2 新增只读 `/api/v1/workspace/tree` |
| **`RawEventViewer`** | 每枚 `StreamEvent` 原样呈现（时间线模式），直观展示 event-driven 架构 —— 展示"SSE 是唯一写入源"的教育组件 |

**数据流**：挂载 → `GET /messages`（初始历史 + lastSeq）→ `EventSource` + `Last-Event-ID` → 每帧 `{sessionId, seq, ts, event}` 按 seq 幂等入 store → selector 派生 messages/toolCards/agentStatus；用户动作一律 REST（chat/steer/abort/confirm）。

## 7. 决策记录

| 决策 | 结论 |
|---|---|
| FastAPI 定位 | P1 建骨架；**薄网关**，禁止业务逻辑；SSE StreamingResponse 透传 |
| Monorepo | pnpm workspace；apps/* + packages/*；`contracts`（类型+DTO）与 `runtime` 两个包 |
| 传输协议 | SSE + REST（EventSource；`Last-Event-ID` 绑定事件日志 seq） |
| Event persistence | P1 核心：session 文件 = 消息+事件全序事件日志（向后兼容旧格式） |
| TUI | 保留为 runtime 的 consumer（apps/cli），体验不回归 |
| UI 栈 | shadcn/ui + Tailwind + Zustand（含 RawEventViewer） |
| WorkspaceContext | 仅接口（contracts），工具执行预留 ctx 透传，P3 实现沙箱 |

## 8. 工程约定

- Node ≥ 20、pnpm ≥ 9；TS ESM + tsx 开发运行；`tsc --noEmit`（`allowImportingTsExtensions`）做类型检查；生产构建（esbuild/tsup 打包）P4 定。
- 代码注释保留中文，与历史代码风格一致。
- 端口：Host 4100、Gateway 8000、Vite 5173（P2）。