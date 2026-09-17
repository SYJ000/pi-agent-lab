/**
 * Agent 装配工厂 —— 替代 demo.ts 的手工装配：
 * 统一的工具列表、系统提示词与 LLM 客户端注入，供 CLI 与 Agent Host 复用。
 */
import type { Tool, WorkspaceContext, ToolCall } from '@coding-agent/contracts';
import type { AgentConfig, PlanApprovalRequest, PlanMode } from './core/agent';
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
import { updatePlanTool } from './tools/update_plan';
import type { SessionStorage } from './session/storage';
import type { Message, AssistantMessage } from '@coding-agent/contracts';

export const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful assistant and your name is "小迪". Use tools to complete tasks. 合理使用tool，现有tool无法完成任务时再考虑bash。';

export const DEFAULT_TOOLS: Tool[] = [
  bashTool,
  readTool,
  writeTool,
  grepTool,
  editTool,
  findTool,
  lsTool,
  finishTool,
  updatePlanTool,
];

/** plan 模式开启时追加到系统提示词的规划指引 */
export const PLAN_GUIDANCE = `规划模式已启用：
- 对需要多个步骤才能完成的任务，先调用 update_plan 制定完整步骤计划（列出全部步骤及其状态），等用户批准后再开始执行；
- 执行过程中，每开始或完成一步，调用 update_plan 提交全部步骤的最新状态（完整快照，不是增量）；
- 如果计划被拒绝，按拒绝理由修订后重新提交，或改为直接答复；
- 简单任务（一步即可完成）可直接执行，无需制定计划。`;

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
  /** plan 模式（默认 'off'）；非 off 时系统提示词自动追加规划指引 */
  planMode?: PlanMode;
  /** 计划审批 hook：计划首次创建时等待外部决定（如 Host 的 ApprovalStore） */
  beforePlanExecute?: (req: PlanApprovalRequest) => Promise<{ approved: boolean; reason?: string }>;
  /** 外部事件总线：调用方（Agent Host）提供，用于订阅全部事件与广播外部事件 */
  eventBus?: EventBus;
  /** 测试/特殊场景下注入自定义 LLM 调用（默认使用 providers 客户端） */
  callLLM?: (messages: Message[], tools: Tool[], onDelta: (text: string) => void, signal?: AbortSignal) => Promise<AssistantMessage>;
}

export function createAgent(config: AgentRuntimeConfig, storage: SessionStorage, eventBus?: EventBus): Agent {
  const planMode = config.planMode ?? 'off';
  const basePrompt = config.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;

  const agentConfig: AgentConfig = {
    model: config.model,
    apiKey: config.apiKey,
    systemPrompt: planMode === 'off' ? basePrompt : `${basePrompt}\n\n${PLAN_GUIDANCE}`,
    tools: config.tools ?? DEFAULT_TOOLS,
    maxTurns: config.maxTurns,
    toolStrategy: config.toolStrategy,
    workspace: config.workspace,
    beforeToolCall: config.beforeToolCall,
    planMode,
    beforePlanExecute: config.beforePlanExecute,
    eventBus: config.eventBus,
    callLLM:
      config.callLLM ??
      createLLMClient({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model }),
  };
  return new Agent(agentConfig, storage, config.eventBus ?? eventBus);
}