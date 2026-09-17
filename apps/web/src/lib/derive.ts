/**
 * 事件 → 视图模型 的纯派生函数。
 * SSE 是唯一写入源（store.events），UI 全部由此派生 —— 与 TUI 同契约、两个消费者。
 */
import type {
  AgentEndEvent,
  MessageEndEvent,
  MessageUpdateEvent,
  Plan,
  PlanConfirmationRequiredEvent,
  StreamEvent,
  ToolConfirmationRequiredEvent,
  ToolExecutionEndEvent,
  ToolExecutionStartEvent,
} from '@coding-agent/contracts';

// ===== ChatPanel 消息流 =====
export type ChatItem =
  | { kind: 'user'; seq: number; content: string }
  | { kind: 'assistant'; seq: number; content: string; streaming: boolean }
  | { kind: 'agent-end'; seq: number; output: string; totalTurns: number };

export function buildChatItems(events: StreamEvent[]): ChatItem[] {
  const items: ChatItem[] = [];
  let openAssistant: { seq: number; content: string } | null = null;
  // 已渲染的最后一条 assistant 正文（用于 agent_end 去重）
  let lastAssistantContent: string | undefined;

  for (const { seq, event } of events) {
    if (event.type === 'agent_start') {
      items.push({ kind: 'user', seq, content: event.userInput });
    } else if (event.type === 'message_start') {
      openAssistant = { seq, content: '' };
    } else if (event.type === 'message_update' && openAssistant) {
      openAssistant.content = (event as MessageUpdateEvent).partialContent;
    } else if (event.type === 'message_end' && openAssistant) {
      const e = event as MessageEndEvent;
      const text = e.message.content ?? '';
      // 有工具调用时不当作普通文本消息展示（ToolCard 承载）
      if (!e.message.toolCalls?.length) {
        items.push({ kind: 'assistant', seq: openAssistant.seq, content: text, streaming: false });
        lastAssistantContent = text;
      }
      openAssistant = null;
    } else if (event.type === 'agent_end') {
      const e = event as AgentEndEvent;
      // finalOutput 与最后一条 assistant 消息重复（正常收尾：最终文本即答复）时不重复渲染
      if (e.finalOutput && e.finalOutput !== lastAssistantContent) {
        items.push({ kind: 'agent-end', seq, output: e.finalOutput, totalTurns: e.totalTurns });
      }
    }
  }

  // 仍在流式中的 assistant 消息以 partialContent 呈现（streaming 标记）
  if (openAssistant) {
    items.push({ kind: 'assistant', seq: openAssistant.seq, content: openAssistant.content, streaming: true });
  }
  return items;
}

// ===== TraceTimeline =====
export interface TurnNode {
  turn: number;
  seq: number;
  toolCallIds: string[];
  assistantContent: string;
}

export function deriveTurns(events: StreamEvent[]): TurnNode[] {
  const turns = new Map<number, TurnNode>();
  let current: number | null = null;
  const lastToolCallByTurn = new Map<number, string[]>();

  for (const { seq, event } of events) {
    if (event.type === 'turn_start') {
      current = event.turn;
      turns.set(current, { turn: current, seq, toolCallIds: [], assistantContent: '' });
      lastToolCallByTurn.set(current, []);
    } else if (event.type === 'tool_execution_start' && current !== null) {
      lastToolCallByTurn.get(current)!.push(event.toolCallId);
    } else if (event.type === 'message_end' && current !== null) {
      const node = turns.get(current);
      if (node && (event as MessageEndEvent).message.content) {
        node.assistantContent = (event as MessageEndEvent).message.content;
      }
    }
  }
  for (const [t, ids] of lastToolCallByTurn) {
    const node = turns.get(t);
    if (node) node.toolCallIds = ids;
  }
  return Array.from(turns.values());
}

// ===== ToolCard =====
export type ToolCardStatus = 'awaiting-approval' | 'running' | 'success' | 'error' | 'blocked';

export interface ToolCardState {
  toolCallId: string;
  toolName: string;
  args: unknown;
  status: ToolCardStatus;
  result?: string;
  startSeq?: number;
  endSeq?: number;
}

export function deriveToolCards(events: StreamEvent[]): ToolCardState[] {
  const cards = new Map<string, ToolCardState>();

  for (const { seq, event } of events) {
    if (event.type === 'tool_confirmation_required') {
      const e = event as ToolConfirmationRequiredEvent;
      cards.set(e.toolCallId, {
        toolCallId: e.toolCallId,
        toolName: e.toolName,
        args: e.args,
        status: 'awaiting-approval',
      });
    } else if (event.type === 'tool_execution_start') {
      const e = event as ToolExecutionStartEvent;
      const prev = cards.get(e.toolCallId);
      cards.set(e.toolCallId, {
        toolCallId: e.toolCallId,
        toolName: e.toolName,
        args: e.args,
        status: 'running',
        startSeq: seq,
        ...(prev ? { result: prev.result } : {}),
      });
    } else if (event.type === 'tool_execution_end') {
      const e = event as ToolExecutionEndEvent;
      const prev = cards.get(e.toolCallId) ?? {
        toolCallId: e.toolCallId,
        toolName: e.toolName,
        args: undefined,
      };
      const blocked = e.isError && e.result.startsWith('Blocked:');
      cards.set(e.toolCallId, {
        ...prev,
        status: blocked ? 'blocked' : e.isError ? 'error' : 'success',
        result: e.result,
        endSeq: seq,
      });
    }
  }

  return Array.from(cards.values()).sort((a, b) => (a.startSeq ?? 0) - (b.startSeq ?? 0));
}

// ===== Agent 状态徽章 =====
export type AgentStatus = 'idle' | 'working';

export function deriveAgentStatus(events: StreamEvent[]): { status: AgentStatus; lastOutput?: string } {
  let status: AgentStatus = 'idle';
  let lastOutput: string | undefined;
  for (const { event } of events) {
    if (event.type === 'agent_start') status = 'working';
    else if (event.type === 'agent_end') {
      status = 'idle';
      lastOutput = (event as AgentEndEvent).finalOutput;
    } else if (event.type === 'message_start' && status === 'idle') {
      // 异常兜底：有消息流但未见 agent_start
      status = 'working';
    }
  }
  return { status, lastOutput };
}

/**
 * 当前待审批的工具调用（ConfirmDialog 用）。
 * 已进入 tool_execution_start 的确认视为已处置，不再弹出。
 */
export function findPendingConfirmation(
  events: StreamEvent[]
): ToolConfirmationRequiredEvent | undefined {
  const started = new Set(
    events.filter(({ event }) => event.type === 'tool_execution_start').map(({ event }) => (event as ToolExecutionStartEvent).toolCallId)
  );
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!.event;
    if (ev.type === 'tool_confirmation_required') {
      const conf = ev as ToolConfirmationRequiredEvent;
      if (!started.has(conf.toolCallId)) return conf;
    }
  }
  return undefined;
}

/** 各事件类型统计（RawEventViewer 头部展示） */
export function countEventTypes(events: StreamEvent[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { event } of events) {
    counts[event.type] = (counts[event.type] ?? 0) + 1;
  }
  return counts;
}

// ===== 计划面板 =====

/** 当前计划：取事件流中最后一个 plan_updated（全量快照语义） */
export function derivePlan(events: StreamEvent[]): Plan | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!.event;
    if (ev.type === 'plan_updated') return ev.plan;
  }
  return undefined;
}

/**
 * 当前待审批的计划（PlanApprovalDialog 用）。
 * 续接判定：最后一个 plan_confirmation_required 之后若出现 plan_updated（已批准应用）
 * 或 agent_end（本轮已结束：超时/拒绝后放弃或直接答复），视为已处置；
 * 被拒后 LLM 修订重提会产生新的 confirmation，天然覆盖旧的。
 */
export function findPendingPlanConfirmation(events: StreamEvent[]): PlanConfirmationRequiredEvent | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!.event;
    if (ev.type === 'plan_confirmation_required') {
      const settled = events
        .slice(i + 1)
        .some(({ event }) => event.type === 'plan_updated' || event.type === 'agent_end');
      if (!settled) return ev;
    }
  }
  return undefined;
}