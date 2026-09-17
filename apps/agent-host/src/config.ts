/**
 * Host 配置 —— 全部来自环境变量，不硬编码。
 * CLI 与 Host 共用同一套 env 契约（LLM_BASE_URL / LLM_MODEL / OPENAI_API_KEY）。
 */
import type { Tool, ToolCall } from '@coding-agent/contracts';
import type { PlanMode } from '@coding-agent/runtime';

export interface HostConfig {
  host: string;
  port: number;
  sessionsDir: string;
  /** Agent 可操作的文件根（P2 仅用于只读浏览器），P3 作为沙箱根 */
  workspaceRoot: string;
  llm: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  systemPrompt?: string;
  maxTurns: number;
  /** 工具确认超时（毫秒），超时默认拒绝 */
  approvalTimeoutMs: number;
  /** 哪些工具需要审批（默认：bash） */
  approvalPolicy?: (toolCall: ToolCall, tool: Tool) => boolean;
  maxSessions: number;
  /** plan 模式（off/auto/required；默认 auto，非法值回退 auto） */
  planMode: PlanMode;
}

function parsePlanMode(v: string | undefined): PlanMode {
  return v === 'off' || v === 'required' ? v : 'auto';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): HostConfig {
  return {
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT || 4100),
    sessionsDir: env.SESSIONS_DIR || './sessions',
    workspaceRoot: env.WORKSPACE_ROOT || process.cwd(),
    llm: {
      baseUrl: env.LLM_BASE_URL || 'http://localhost:30001',
      apiKey: env.OPENAI_API_KEY || '',
      model: env.LLM_MODEL || 'qwen3.6-35B',
    },
    systemPrompt: env.SYSTEM_PROMPT || undefined,
    maxTurns: Number(env.MAX_TURNS || 20),
    approvalTimeoutMs: Number(env.APPROVAL_TIMEOUT_MS || 60_000),
    maxSessions: Number(env.MAX_SESSIONS || 50),
    planMode: parsePlanMode(env.PLAN_MODE),
  };
}