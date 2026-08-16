"""Gateway 测试 —— MockTransport 代替真实上游，验证透传语义与 SSE 流。"""

import httpx
import pytest
from fastapi.testclient import TestClient
from httpx import AsyncClient

from app.gateway import get_client
from app.main import app


def make_mock_client(handler) -> AsyncClient:
    # base_url 必须与真实上游一致，否则相对路径无法解析成绝对 URL
    return httpx.AsyncClient(
        base_url="http://agent-host",
        transport=httpx.MockTransport(handler),
        timeout=None,
    )


@pytest.fixture
def test_client():
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_health(test_client):
    resp = test_client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_proxy_list_sessions(test_client):
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=[{"id": "s1", "messageCount": 0}])

    app.dependency_overrides[get_client] = lambda: make_mock_client(handler)

    resp = test_client.get("/api/v1/sessions")
    assert resp.status_code == 200
    assert resp.json() == [{"id": "s1", "messageCount": 0}]


def test_proxy_create_session_passthrough_status(test_client):
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        return httpx.Response(201, json={"id": "s2", "createdAt": 1})

    app.dependency_overrides[get_client] = lambda: make_mock_client(handler)

    resp = test_client.post("/api/v1/sessions")
    assert resp.status_code == 201
    assert resp.json() == {"id": "s2", "createdAt": 1}


def test_proxy_forwards_body_and_headers(test_client):
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.content == b'{"content":"hi"}'
        assert request.headers.get("content-type") == "application/json"
        return httpx.Response(202, json={"accepted": True})

    app.dependency_overrides[get_client] = lambda: make_mock_client(handler)

    resp = test_client.post(
        "/api/v1/sessions/s1/chat",
        json={"content": "hi"},
    )
    assert resp.status_code == 202
    assert resp.json() == {"accepted": True}


def test_proxy_sse_passthrough(test_client):
    """SSE 透传：内容原样流式输出，Last-Event-ID 头随请求转发。"""
    sse_body = (
        b"retry: 3000\n\nid: 1\nevent: agent_start\ndata: {}\n\n"
        b"id: 2\nevent: agent_end\ndata: {}\n\n"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("last-event-id") == "5", "Last-Event-ID 断线续传头必须透传"
        return httpx.Response(200, content=sse_body, headers={"content-type": "text/event-stream"})

    app.dependency_overrides[get_client] = lambda: make_mock_client(handler)

    with TestClient(app) as client:
        resp = client.get("/api/v1/sessions/s1/events", headers={"Last-Event-ID": "5"})
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("text/event-stream")
        assert resp.text == sse_body.decode()


def test_proxy_upstream_down_returns_502(test_client):
    def handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused")

    app.dependency_overrides[get_client] = lambda: make_mock_client(handler)

    resp = test_client.get("/api/v1/sessions")
    assert resp.status_code == 502
    assert resp.json() == {"error": "agent host unreachable"}