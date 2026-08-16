"""Gateway 路由 —— 薄代理 + SSE 透传。

边界（硬约束）：
- 本文件不允许出现 agent / tool / llm / prompt / session 状态逻辑
- 只做：请求转发、状态码透传、SSE 流式透传、上游不可达时的 502 兜底
- 下游契约与 Agent Host 的 /api/v1/* 一致（见 docs/architecture.md）
"""

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import StreamingResponse
from httpx import AsyncClient, HTTPError

from .config import settings

router = APIRouter(prefix="/api/v1")

# 逐跳转发时剔除的头部（hop-by-hop），避免污染上游/下游
_HOP_BY_HOP_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "host",
    "content-length",
}


def get_client() -> AsyncClient:
    """默认上游客户端；测试用 dependency_overrides 替换为 MockTransport。"""
    return AsyncClient(base_url=settings.agent_host_base_url, timeout=None)


def _filtered_headers(request: Request) -> dict[str, str]:
    return {k: v for k, v in request.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS}


@router.api_route("/{path:path}", methods=["GET", "POST", "DELETE"])
async def proxy(path: str, request: Request, client: AsyncClient = Depends(get_client)):
    # SSE 事件流：以流式响应透传，保留分包/心跳，断线续传头（Last-Event-ID）随请求转发
    if request.method == "GET" and path.endswith("/events"):
        return await _proxy_events(path, request, client)

    # 普通命令：缓冲转发，透传状态码与响应体
    return await _proxy_buffered(path, request, client)


async def _proxy_events(path: str, request: Request, client: AsyncClient) -> Response:
    async def stream():
        try:
            headers = _filtered_headers(request)
            async with client.stream(request.method, path, headers=headers) as resp:
                async for chunk in resp.aiter_bytes():
                    yield chunk
        except HTTPError:
            yield b'event: gateway_error\ndata: {"error": "agent host unreachable"}\n\n'

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


async def _proxy_buffered(path: str, request: Request, client: AsyncClient) -> Response:
    body = await request.body()
    req = client.build_request(
        request.method,
        path,
        headers=_filtered_headers(request),
        content=body or None,
    )
    try:
        resp = await client.send(req)
    except HTTPError:
        return Response(
            status_code=502,
            content='{"error": "agent host unreachable"}',
            media_type="application/json",
        )

    # 剔除下游透传时可能出现的 hop-by-hop 头
    passthrough_headers = {
        k: v for k, v in resp.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS
    }
    return Response(
        status_code=resp.status_code,
        content=resp.content,
        headers=passthrough_headers,
        media_type=resp.headers.get("content-type"),
    )