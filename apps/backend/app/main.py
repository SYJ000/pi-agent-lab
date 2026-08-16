"""FastAPI Gateway 入口。

- /health：网关自身健康检查
- /api/v1/*：全部转发到上游 Agent Host（薄代理 + SSE 透传，零业务逻辑）
"""

from fastapi import FastAPI

from .gateway import router

app = FastAPI(title="coding-agent gateway", version="0.1.0")


@app.get("/health")
async def health():
    return {"status": "ok"}


app.include_router(router)