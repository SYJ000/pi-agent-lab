/**
 * 流式事件包络 —— SSE 线上传输格式。
 *
 * `seq` 为 session 内单调递增的事件日志序号：
 * - Web 端按 seq 幂等去重
 * - SSE 的 Last-Event-ID 直接绑定 seq，实现断线续传
 */
import type { AgentEvent } from './events';

export interface StreamEvent<T extends AgentEvent = AgentEvent> {
  sessionId: string;
  seq: number;
  ts: number;
  event: T;
}