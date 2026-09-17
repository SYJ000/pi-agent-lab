/**
 * Agent 事件模型。
 *
 * 所有可观测行为（消息流、工具执行、生命周期）均以事件表达。
 * 事件是唯一事实来源：TUI / SSE / 事件日志 都是事件的消费者。
 */

import type { AssistantMessage, ToolResult } from './message';
import type { ToolCall } from './tool';
import type { Plan } from './plan';

export type EventType =
  | 'agent_start'
  | 'agent_end'
  | 'turn_start'
  | 'turn_end'
  | 'message_start'
  | 'message_update'
  | 'message_end'
  | 'tool_execution_start'
  | 'tool_execution_update'
  | 'tool_execution_end'
  | 'tool_confirmation_required'
  | 'plan_updated'
  | 'plan_confirmation_required';

/** 全部事件类型（用于全量订阅） */
export const AGENT_EVENT_TYPES: readonly EventType[] = [
  'agent_start',
  'agent_end',
  'turn_start',
  'turn_end',
  'message_start',
  'message_update',
  'message_end',
  'tool_execution_start',
  'tool_execution_update',
  'tool_execution_end',
  'tool_confirmation_required',
  'plan_updated',
  'plan_confirmation_required',
];

// ===== 消息相关事件 =====
export interface MessageStartEvent {
  type: 'message_start';
  message: { role: string; content: string };
}

export interface MessageUpdateEvent {
  type: 'message_update';
  delta: string; // 流式文本块
  contentIndex: number;
  partialContent: string; // 累计文本
}

export interface MessageEndEvent {
  type: 'message_end';
  message: { role: string; content: string; toolCalls?: ToolCall[] };
}

// ===== 工具相关事件 =====
export interface ToolExecutionStartEvent {
  type: 'tool_execution_start';
  toolCallId: string;
  toolName: string;
  args: unknown;
}

export interface ToolExecutionUpdateEvent {
  type: 'tool_execution_update';
  toolCallId: string;
  toolName: string;
  partialResult: string;
}

export interface ToolExecutionEndEvent {
  type: 'tool_execution_end';
  toolCallId: string;
  toolName: string;
  result: string;
  isError: boolean;
}

// ===== Agent 生命周期事件 =====
export interface AgentStartEvent {
  type: 'agent_start';
  userInput: string;
}

export interface AgentEndEvent {
  type: 'agent_end';
  finalOutput: string;
  totalTurns: number;
}

// ===== Turn 生命周期事件 =====
export interface TurnStartEvent {
  type: 'turn_start';
  turn: number;
}

export interface TurnEndEvent {
  type: 'turn_end';
  turn: number;
  assistantMessage: AssistantMessage;
  toolResults: ToolResult[];
}

// ===== 工具确认事件 =====
export interface ToolConfirmationRequiredEvent {
  type: 'tool_confirmation_required';
  toolCallId: string;
  toolName: string;
  args: unknown;
}

// ===== 计划事件 =====
/** 计划产生/更新（全量快照：取事件流中最后一个即为当前计划） */
export interface PlanUpdatedEvent {
  type: 'plan_updated';
  plan: Plan;
}

/** 计划首次创建待审批（planId 用于外部 resolve，与工具审批共用 id 空间） */
export interface PlanConfirmationRequiredEvent {
  type: 'plan_confirmation_required';
  planId: string;
  plan: Plan;
}

// ===== 联合类型 =====
export type AgentEvent =
  | AgentStartEvent
  | AgentEndEvent
  | TurnStartEvent
  | TurnEndEvent
  | MessageStartEvent
  | MessageUpdateEvent
  | MessageEndEvent
  | ToolExecutionStartEvent
  | ToolExecutionUpdateEvent
  | ToolExecutionEndEvent
  | ToolConfirmationRequiredEvent
  | PlanUpdatedEvent
  | PlanConfirmationRequiredEvent;