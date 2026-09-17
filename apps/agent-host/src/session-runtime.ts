/**
 * SessionRuntime —— 单个会话的运行单元。
 *
 * 组装：外部事件总线（Agent 共用）→ Agent → EventBridge（日志+扇出）→ ApprovalStore。
 * Host 对 runtime 的一切操作都通过 Agent 公共 API，不触碰其内部。
 */
import type { Tool, ToolCall, SessionState } from '@coding-agent/contracts';
import {
  createAgent,
  DEFAULT_TOOLS,
  EventBus,
  type Agent,
  type AgentRuntimeConfig,
  type PlanApprovalRequest,
  type SessionStorage,
} from '@coding-agent/runtime';
import { ApprovalStore } from './approvals';
import { EventBridge } from './event-bridge';
import type { HostConfig } from './config';

export interface SessionRuntimeOptions {
  id: string;
  storage: SessionStorage;
  config: HostConfig;
  /** 测试注入 LLM 客户端（默认用 providers 客户端） */
  llmClient?: AgentRuntimeConfig['callLLM'];
  /** MCP 工具（进程级共享，缺省时不注册） */
  mcpTools?: Tool[];
}

export class SessionRuntime {
  readonly id: string;
  readonly storage: SessionStorage;
  readonly config: HostConfig;
  readonly approvals = new ApprovalStore();
  readonly bridge: EventBridge;
  readonly agent: Agent;
  private lastActivity = Date.now();
  private bus: EventBus;

  constructor(options: SessionRuntimeOptions) {
    this.id = options.id;
    this.config = options.config;
    this.storage = options.storage;
    this.bus = new EventBus();
    const mcpTools = options.mcpTools ?? [];
    this.agent = createAgent(
      {
        model: options.config.llm.model,
        apiKey: options.config.llm.apiKey,
        baseUrl: options.config.llm.baseUrl,
        systemPrompt: options.config.systemPrompt,
        maxTurns: options.config.maxTurns,
        toolStrategy: 'sequential',
        tools: mcpTools.length > 0 ? [...DEFAULT_TOOLS, ...mcpTools] : undefined,
        planMode: options.config.planMode,
        beforeToolCall: this.beforeToolCall.bind(this),
        beforePlanExecute: this.beforePlanExecute.bind(this),
        callLLM: options.llmClient,
      },
      this.storage,
      this.bus
    );
    this.bridge = new EventBridge(this.bus, this.storage, this.id);
  }

  /** 工具审批 hook：策略命中 → 发确认事件 → 等待外部决定；超时/拒绝 → 拦截 */
  private async beforeToolCall(tc: ToolCall, tool: Tool): Promise<{ block: boolean; reason?: string } | undefined> {
    const policy = this.config.approvalPolicy;
    if (!policy || !policy(tc, tool)) return undefined;

    let args: unknown;
    try {
      args = JSON.parse(tc.arguments);
    } catch {
      args = tc.arguments;
    }
    await this.bus.emit({
      type: 'tool_confirmation_required',
      toolCallId: tc.id,
      toolName: tc.name,
      args,
    });

    const decision = await this.approvals.request(tc.id, this.config.approvalTimeoutMs);
    if (!decision.approved) {
      return { block: true, reason: decision.reason ?? 'rejected by user' };
    }
    return undefined;
  }

  /**
   * 计划审批 hook：计划首次创建时等待外部决定。
   * plan_confirmation_required 事件已由 Agent 发出（await 本 hook 之前）；
   * 审批结果经现有 confirm 端点 → approvals.resolve(planId) 提交。
   */
  private async beforePlanExecute(req: PlanApprovalRequest): Promise<{ approved: boolean; reason?: string }> {
    return this.approvals.request(req.planId, this.config.approvalTimeoutMs);
  }

  // 便捷分发：透传 Agent/EventBridge 公共接口

  subscribe = (fn: Parameters<EventBridge['subscribe']>[0]) => this.bridge.subscribe(fn);
  replayAfter = (seq: number) => this.bridge.replayAfter(seq);

  touch(): void {
    this.lastActivity = Date.now();
  }

  /** 等待下一枚指定类型事件（一次性）。用于 chat 202 前确认 run 已真正启动。 */
  waitForEvent(type: import('@coding-agent/contracts').EventType): Promise<void> {
    return new Promise((resolve) => {
      const off = this.bus.on(type, () => {
        off();
        resolve();
      });
    });
  }

  async state(): Promise<SessionState> {
    const s = this.agent.getState();
    return {
      id: this.id,
      status: s.isStreaming ? 'working' : s.errorMessage ? 'error' : 'idle',
      turn: s.turn,
      errorMessage: s.errorMessage,
      lastSeq: await this.storage.lastSeq(),
      lastActivityAt: this.lastActivity,
    };
  }

  /** 销毁：取消挂起审批，断开订阅 */
  destroy(): void {
    this.approvals.cancelAll();
  }
}