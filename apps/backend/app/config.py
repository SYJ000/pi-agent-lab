"""Gateway 配置 —— 只声明上游地址，不含任何业务逻辑。"""

import os


class Settings:
    """Gateway 配置 —— 只声明上游地址，不含任何业务逻辑。"""

    # 上游 Agent Host（Agent Runtime Host）
    agent_host_base_url: str = os.getenv("AGENT_HOST_BASE_URL", "http://127.0.0.1:4100")
    # 网关自身端口
    port: int = int(os.getenv("GATEWAY_PORT", "8000"))


settings = Settings()