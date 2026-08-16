/**
 * EventBridge —— 事件日志 + 事件扇出（每 session 一个）。
 *
 * 订阅 Agent 的全部事件类型，按顺序：
 * 1. 落盘到 SessionStorage（seq/ts 由日志分配）
 * 2. 组装 StreamEvent 扇出给本 session 的 SSE 连接
 *
 * 事件是唯一事实来源：SSE 断线续传（Last-Event-ID）直接读日志回放。
 */
import { AGENT_EVENT_TYPES, type AgentEvent, type StreamEvent } from '@coding-agent/contracts';
import type { EventBus } from '@coding-agent/runtime';
import type { SessionStorage, EventEntry } from '@coding-agent/runtime';

export class EventBridge {
  private subscribers = new Set<(se: StreamEvent) => void>();

  constructor(bus: EventBus, private storage: SessionStorage, readonly sessionId: string) {
    for (const type of AGENT_EVENT_TYPES) {
      bus.on(type, async (event: AgentEvent) => {
        const entry = await this.storage.appendEvent(event);
        const se: StreamEvent = { sessionId: this.sessionId, seq: entry.seq, ts: entry.ts, event };
        for (const fn of this.subscribers) {
          fn(se);
        }
      });
    }
  }

  /** SSE 连接订阅实时事件，返回退订函数 */
  subscribe(fn: (se: StreamEvent) => void): () => void {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  /** 按 seq 回放已落盘事件（断线续传） */
  async replayAfter(seq: number): Promise<StreamEvent[]> {
    const entries: EventEntry[] = await this.storage.eventsAfter(seq);
    return entries.map((e) => ({ sessionId: this.sessionId, seq: e.seq, ts: e.ts, event: e.event }));
  }
}