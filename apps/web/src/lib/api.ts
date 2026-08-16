/**
 * Agent Host REST 客户端。
 * 同一份契约：docs/architecture.md §3（/api 经 vite 代理到 127.0.0.1:4100）。
 */
import type {
  ChatResponse,
  CreateSessionResponse,
  ErrorResponse,
  MessageHistoryResponse,
  SessionState,
  SessionSummary,
  StreamEvent,
  ToolInfo,
  WorkspaceTreeNode,
} from '@coding-agent/contracts';

const BASE = '/api/v1';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // 仅在有请求体时才声明 JSON Content-Type：
  // Fastify 对 "application/json + 空 body" 直接回 400（FST_ERR_CTP_EMPTY_JSON_BODY）
  const headers = new Headers(init?.headers);
  const hasBody = init?.body !== undefined && init?.body !== null;
  if (hasBody && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = ((await res.json()) as ErrorResponse).error ?? detail;
    } catch {
      // 响应体非 JSON 时用状态文本
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  listSessions: () => request<SessionSummary[]>('/sessions'),
  createSession: () =>
    request<CreateSessionResponse>('/sessions', { method: 'POST' }),
  deleteSession: (id: string) => request<void>(`/sessions/${id}`, { method: 'DELETE' }),
  getSessionState: (id: string) => request<SessionState>(`/sessions/${id}`),
  chat: (id: string, content: string) =>
    request<ChatResponse>(`/sessions/${id}/chat`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  steer: (id: string, input: string) =>
    request<ChatResponse>(`/sessions/${id}/steer`, {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),
  abort: (id: string) => request<ChatResponse>(`/sessions/${id}/abort`, { method: 'POST' }),
  confirmToolCall: (id: string, toolCallId: string, approved: boolean, reason?: string) =>
    request<ChatResponse>(`/sessions/${id}/tool-calls/${toolCallId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ approved, reason }),
    }),
  getMessages: (id: string) => request<MessageHistoryResponse>(`/sessions/${id}/messages`),
  getTools: (id: string) => request<ToolInfo[]>(`/sessions/${id}/tools`),
  toggleTool: (id: string, name: string) =>
    request<{ name: string; enabled: boolean }>(`/sessions/${id}/tools/${name}/toggle`, { method: 'POST' }),
  getWorkspaceTree: (id: string) => request<WorkspaceTreeNode>(`/sessions/${id}/workspace/tree`),
};

// 类型辅助：SSE 包络中的 event 体（RawEventViewer/测试用）
export type AnyStreamEvent = StreamEvent<any>;