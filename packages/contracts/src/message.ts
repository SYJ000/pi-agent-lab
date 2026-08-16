/**
 * 消息模型 —— Agent 与 LLM 之间的对话消息。
 */

import type { ToolCall } from './tool';

export interface Message {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: ToolCall[]; // 仅 assistant 消息携带，记录本轮发起的工具调用
}

export interface AssistantMessage {
  role: 'assistant';
  content: string;
  toolCalls?: ToolCall[];
}

/** 工具执行结果（作为 tool 角色消息回填对话） */
export interface ToolResult {
  role: 'tool';
  content: string;
  toolCallId: string;
  toolName: string;
}