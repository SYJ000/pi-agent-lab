/**
 * 会话数据 store（zustand）。
 *
 * 不变量：events 是唯一事实来源 —— 按 seq 升序存储、seq 幂等去重；
 * 所有 UI 视图由 derive.ts 纯函数派生，store 自身不做任何视图组装。
 */
import { create } from 'zustand';
import type { SessionState, StreamEvent } from '@coding-agent/contracts';

export type ConnStatus = 'connecting' | 'connected' | 'disconnected';

interface AgentStore {
  sessionId: string | null;
  events: StreamEvent[];
  seenSeqs: Set<number>;
  connStatus: ConnStatus;
  sessionState: SessionState | null;

  reset: (sessionId: string) => void;
  /** 按 seq 幂等合并（回放与实时流共用入口） */
  ingest: (events: StreamEvent[]) => void;
  setConnStatus: (s: ConnStatus) => void;
  setSessionState: (s: SessionState | null) => void;
  lastSeq: () => number;
}

export const useAgentStore = create<AgentStore>((set, get) => ({
  sessionId: null,
  events: [],
  seenSeqs: new Set(),
  connStatus: 'connecting',
  sessionState: null,

  reset: (sessionId) =>
    set({ sessionId, events: [], seenSeqs: new Set(), connStatus: 'connecting', sessionState: null }),

  ingest: (incoming) => {
    const { seenSeqs, events } = get();
    const fresh = incoming
      .filter((se) => se && typeof se.seq === 'number' && !seenSeqs.has(se.seq))
      .sort((a, b) => a.seq - b.seq);
    if (fresh.length === 0) return;

    const updated = new Set(seenSeqs);
    for (const se of fresh) updated.add(se.seq);
    set({ seenSeqs: updated, events: [...events, ...fresh] });
  },

  setConnStatus: (connStatus) => set({ connStatus }),
  setSessionState: (sessionState) => set({ sessionState }),
  lastSeq: () => get().events.length > 0 ? get().events[get().events.length - 1]!.seq : -1,
}));

export function useEvents(): StreamEvent[] {
  return useAgentStore((s) => s.events);
}

export function useSessionId(): string | null {
  return useAgentStore((s) => s.sessionId);
}