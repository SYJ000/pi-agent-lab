/**
 * @coding-agent/runtime
 * TypeScript Agent Runtime：ReAct 循环、事件总线、工具系统、会话持久化。
 * CLI（apps/cli）与 Agent Host（apps/agent-host）均以此为唯一核心。
 */
export * from '@coding-agent/contracts';

export { Agent, type AgentConfig, type AgentState, type PlanMode, type PlanApprovalRequest } from './core/agent';
export { EventBus } from './core/event-bus';
export { ToolExecutor, type ToolExecutorOptions, type ToolExecutionStrategy } from './core/tool-executor';
export { ToolManager } from './core/tool-manager';
export { SessionManager } from './session/manager';
export {
  SessionStorage,
  type SessionEntry,
  type MessageEntry,
  type EventEntry,
  type MessageEntryDraft,
} from './session/storage';
export { createLLMClient, callLLM, type LLMConfig } from './providers/openai';
export {
  createAgent,
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_TOOLS,
  PLAN_GUIDANCE,
  type AgentRuntimeConfig,
} from './agent-factory';
export { bashTool } from './tools/bash';
export { readTool } from './tools/read';
export { writeTool } from './tools/write';
export { grepTool } from './tools/grep';
export { editTool } from './tools/edit';
export { findTool } from './tools/find';
export { lsTool } from './tools/ls';
export { finishTool } from './tools/finish_task';
export { updatePlanTool } from './tools/update_plan';
export { readWorkspaceTree, type WorkspaceTreeOptions } from './workspace-tree';
export {
  loadMcpTools,
  loadMcpConfig,
  McpConnection,
  type McpToolsResult,
  type McpServerConfig,
  type McpToolDef,
} from './mcp';