/**
 * Agent 装配工厂 —— 替代 demo.ts 的手工装配：
 * 统一的工具列表、系统提示词与 LLM 客户端注入，供 CLI 与 Agent Host 复用。
 */
import type { Tool, WorkspaceContext, ToolCall } from '@coding-agent/contracts';
import type { AgentConfig } from './core/agent';
import { Agent } from './core/agent';
import type { EventBus } from './core/event-bus';
import type { ToolExecutionStrategy } from './core/tool-executor';
import { createLLMClient } from './providers/openai';
import { bashTool } from './tools/bash';
import { readTool } from './tools/read';
import { writeTool } from './tools/write';
import { grepTool } from './tools/grep';
import { editTool } from './tools/edit';
import { findTool } from './tools/find';
import { lsTool } from './tools/ls';
import { finishTool } from './tools/finish_task';
import type { SessionStorage } from './session/storage';
import type { Message, AssistantMessage } from '@coding-agent/contracts';

export const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful assistant and your name is "小迪". Use tools to complete tasks. 合理使用tool，现有tool无法完成任务时再考虑bash。';

export const DEFAULT_TOOLS: Tool[] = [bashTool, readTool, writeTool, grepTool, editTool, findTool, lsTool, finishTool];

export interface AgentRuntimeConfig {
  model: string;
  apiKey: string;
  baseUrl: string;
  systemPrompt?: string;
  tools?: Tool[];
  maxTurns?: number;
  toolStrategy?: ToolExecutionStrategy;
  workspace?: WorkspaceContext;
  beforeToolCall?: (tc: ToolCall, tool: Tool) => Promise<{ block: boolean; reason?: string } | undefined>;
  /** 外部事件总线：调用方（Agent Host）提供，用于订阅全部事件与广播外部事件 */
  eventBus?: EventBus;
  /** 测试/特殊场景下注入自定义 LLM 调用（默认使用 providers 客户端） */
  callLLM?: (messages: Message[], tools: Tool[], onDelta: (text: string) => void, signal?: AbortSignal) => Promise<AssistantMessage>;
}

export function createAgent(config: AgentRuntimeConfig, storage: SessionStorage, eventBus?: EventBus): Agent {
  const agentConfig: AgentConfig = {
    model: config.model,
    apiKey: config.apiKey,
    systemPrompt: config.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
    tools: config.tools ?? DEFAULT_TOOLS,
    maxTurns: config.maxTurns,
    toolStrategy: config.toolStrategy,
    workspace: config.workspace,
    beforeToolCall: config.beforeToolCall,
    eventBus: config.eventBus,
    callLLM:
      config.callLLM ??
      createLLMClient({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model }),
  };
  return new Agent(agentConfig, storage, config.eventBus ?? eventBus);
}