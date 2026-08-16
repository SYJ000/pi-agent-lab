/**
 * 会话与 API DTO —— Agent Host 对外契约。
 */
import type { Message } from './message';

// ===== 会话元数据 =====
export interface SessionInfo {
  id: string;
  createdAt: number;
  messageCount: number;
}

export type SessionStatus = 'idle' | 'working' | 'error';

export interface SessionState {
  id: string;
  status: SessionStatus;
  turn: number;
  errorMessage?: string;
  /** 事件日志中已落盘的最大序号（SSE 断线续传起点） */
  lastSeq: number;
  lastActivityAt: number;
}

export type SessionSummary = SessionInfo & { status: SessionStatus };

// ===== 请求/响应 DTO =====
export interface CreateSessionResponse {
  id: string;
  createdAt: number;
}

export interface ChatRequest {
  content: string;
}

export interface ChatResponse {
  accepted: boolean;
  reason?: string;
}

export interface SteerRequest {
  input: string;
}

export interface ConfirmToolCallRequest {
  approved: boolean;
  reason?: string;
}

export interface MessageHistoryResponse {
  messages: Message[];
  lastSeq: number;
}

export interface ErrorResponse {
  error: string;
}