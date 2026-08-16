# @coding-agent/backend (FastAPI Gateway)

**边界声明（硬约束）**：本服务是纯网关。不包含任何 Agent / Tool / LLM / Session 业务逻辑。

## 职责

| 能力 | 实现 |
|---|---|
| 网关健康检查 | `GET /health`（本服务自身） |
| 命令代理 | `/api/v1/*` 转发到上游 Agent Host，透传状态码与响应体 |
| SSE 透传 | `/api/v1/sessions/{id}/events` 以流式响应原样转发（心跳、分包、`Last-Event-ID` 断线续传头随请求透传） |
| 上游不可达 | `502 {"error": "agent host unreachable"}` |

## 运行

```bash
python -m venv .venv
# Windows
.venv\Scripts\pip install -e ".[dev]"
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

环境变量：`AGENT_HOST_BASE_URL`（默认 `http://127.0.0.1:4100`）、`GATEWAY_PORT`（默认 8000）。

## 测试

```bash
.venv\Scripts\python -m pytest
.venv\Scripts\ruff check app tests
```