import type { Message, AssistantMessage, ToolCall, Tool, WorkspaceContext, ToolInfo } from '@coding-agent/contracts';
import type { AgentEvent, EventType } from '@coding-agent/contracts';
import { EventBus } from './event-bus';
import { ToolExecutor, type ToolExecutionStrategy } from './tool-executor';
import { ToolManager } from './tool-manager';
import type { SessionStorage } from '../session/storage';

export interface AgentConfig {
  model: string;
  apiKey: string;
  systemPrompt?: string;
  tools: Tool[];
  maxTurns?: number;
  toolStrategy?: ToolExecutionStrategy;
  /** 工作区边界（P1 仅接口，不做 sandbox），透传给工具执行 */
  workspace?: WorkspaceContext;
  /**
   * 可选外部事件总线：由调用方（如 Agent Host）提供，
   * 使其既能订阅 Agent 的全部事件，也能向总线广播外部事件（如工具确认请求）。
   */
  eventBus?: EventBus;
  /**
   * 可选外部 hook：每个工具执行前调用。
   * 返回 `{ block: true, reason }` 拦截；返回 `undefined` 放行。
   * 与内置 finish_task 拦截组合，外部 hook 在其之后执行。
   */
  beforeToolCall?: (tc: ToolCall, tool: Tool) => Promise<{ block: boolean; reason?: string } | undefined>;
  callLLM: (
    messages: Message[],
    tools: Tool[],
    onDelta: (text: string) => void,
    signal?: AbortSignal
  ) => Promise<AssistantMessage>;
}

export interface AgentState {
  systemPrompt: string;
  model: string;
  messages: Message[];
  isStreaming: boolean;
  turn: number;
  errorMessage?: string;
}

export class Agent {
  private bus: EventBus;
  private executor: ToolExecutor;
  private state: AgentState;
  private abortController: AbortController | null = null;
  private steeringQueue: string[] = [];
  private followUpQueue: string[] = [];
  private toolManager: ToolManager;

  constructor(private config: AgentConfig, private sessionStorage?: SessionStorage, eventBus?: EventBus) {
    this.bus = eventBus ?? new EventBus();
    this.state = {
      systemPrompt: config.systemPrompt || '',
      model: config.model,
      messages: [],
      isStreaming: false,
      turn: 0,
    };

    this.toolManager = new ToolManager();
    config.tools.forEach((t) => this.toolManager.register(t));

    this.executor = new ToolExecutor(
      this.toolManager,
      this.bus,
      {
        strategy: config.toolStrategy || 'parallel',
        maxParallel: 4,
        workspace: config.workspace,
        beforeToolCall: async (tc, tool) => {
          // 1. 内置拦截：finish_task 由 Agent 自己处理，不走 executor
          if (tc.name === 'finish_task') {
            return { block: true, reason: 'finish_task is handled by agent, not executor' };
          }
          // 2. 外部 hook：由调用方注入（如 Web 端的危险工具确认）
          if (config.beforeToolCall) {
            return await config.beforeToolCall(tc, tool);
          }
        },
      }
    );
  }

  // 订阅事件
  on(type: EventType, listener: (event: AgentEvent) => void | Promise<void>): () => void {
    return this.bus.on(type, listener);
  }

  getState(): AgentState {
    return {
      ...this.state,
      messages: [...this.state.messages], // 拷贝，防止外部修改
    };
  }

  // 获取事件历史（本次运行，调试用）
  getEvents() {
    return this.bus.getHistory();
  }

  abort(): void {
    this.abortController?.abort();
  }

  async restore(): Promise<void> {
    if (!this.sessionStorage) return;
    const entries = await this.sessionStorage.readAll();
    this.state.messages = entries
      .filter((e) => e.type === 'message')
      .map((e) => ({
        role: e.role,
        content: e.content,
        toolCallId: e.toolCallId,
        toolName: e.toolName,
        toolCalls: e.toolCalls,
      }));
  }

  /** 工具结果存入 session 时的最大长度（与 TUI 显示截断一致） */
  private static readonly TOOL_RESULT_MAX_LEN = 100;

  /**
   * 消息同时写入 state.messages（运行时历史）和 sessionStorage（事件日志），
   * 保证两者始终同步，避免各分支散落导致漏存。
   * 工具结果写入 session 时截断到 TOOL_RESULT_MAX_LEN 字符，
   * state.messages 保留完整内容供 LLM 上下文使用。
   * 落盘必须 await：运行循环本身串行，保证消息写入不滞后于页面读取。
   */
  private async pushMessage(msg: Message): Promise<void> {
    this.state.messages.push(msg);
    await this.sessionStorage?.append({
      role: msg.role,
      content:
        msg.role === 'tool' && msg.content.length > Agent.TOOL_RESULT_MAX_LEN
          ? msg.content.slice(0, Agent.TOOL_RESULT_MAX_LEN) + '…'
          : msg.content,
      toolCallId: msg.toolCallId,
      toolName: msg.toolName,
      toolCalls: msg.toolCalls,
    });
  }

  steer(input: string): void {
    this.steeringQueue.push(input);
  }

  /**
   * 清空对话历史：清空 state.messages 并删除对应的 session 文件。
   * 调用后 agent 相当于全新的会话。
   */
  async clearHistory(): Promise<void> {
    this.state.messages = [];
    this.state.turn = 0;
    this.state.errorMessage = undefined;
    await this.sessionStorage?.delete();
  }

  /** 获取当前活跃的工具列表（名称） */
  getActiveTools(): string[] {
    return this.toolManager.getActive().map((t) => t.name);
  }

  /** 获取所有已注册的工具列表（名称） */
  getAllTools(): string[] {
    return this.toolManager.getAllNames();
  }

  /** 获取工具只读视图（名称 + 描述 + 是否启用），供外部消费者展示 */
  getToolsInfo(): ToolInfo[] {
    const active = new Set(this.getActiveTools());
    return this.toolManager.getAll().map((t) => ({
      name: t.name,
      description: t.description,
      enabled: active.has(t.name),
    }));
  }

  /** 启用/禁用指定工具。@returns 是否成功切换（工具不存在时返回 false） */
  setToolEnabled(name: string, enabled: boolean): boolean {
    const currentActive = this.toolManager.getActive().map((t) => t.name);
    const isCurrentlyActive = currentActive.includes(name);

    if (enabled && !isCurrentlyActive) {
      try {
        this.toolManager.setActive([...currentActive, name]);
        return true;
      } catch {
        return false; // 工具不存在
      }
    } else if (!enabled && isCurrentlyActive) {
      this.toolManager.setActive(currentActive.filter((n) => n !== name));
      return true;
    }
    return false; // 状态未变
  }

  followUp(input: string): void {
    this.followUpQueue.push(input);
  }

  async prompt(userInput: string): Promise<string> {
    if (this.state.isStreaming) {
      // 防并发检查
      throw new Error('Agent is already processing');
    }
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    await this.pushMessage({ role: 'user', content: userInput });

    this.state.turn = 0;
    this.bus.clearHistory();

    await this.bus.emit({ type: 'agent_start', userInput });
    this.state.isStreaming = true;

    try {
      const maxTurns = this.config.maxTurns || 20;

      for (let t = 0; t < maxTurns; t++) {
        if (signal.aborted) {
          // 每轮开始检查是否被取消；中止也必须发出 agent_end，让消费者（TUI/Host）收尾
          const msg = 'Agent was aborted';
          await this.bus.emit({ type: 'agent_end', finalOutput: msg, totalTurns: this.state.turn });
          return msg;
        }

        this.state.turn = t + 1;
        await this.bus.emit({ type: 'turn_start', turn: this.state.turn });

        // 1. 调用 LLM
        const response = await this.callLLMWithEvents(signal);

        // 1.5 消息一产生就同时进入 session + state.messages，后续分支只管业务逻辑
        await this.pushMessage(response);

        // 2. 没有工具调用 → 结束（或消费追加任务）
        if (!response.toolCalls?.length) {
          if (this.followUpQueue.length > 0) {
            await this.pushMessage({ role: 'user', content: this.followUpQueue.shift()! });
            continue;
          }
          await this.bus.emit({
            type: 'agent_end',
            finalOutput: response.content,
            totalTurns: this.state.turn,
          });
          return response.content;
        }

        // 3. finish_task 由 Agent 统一处理（tools 与 executor 均不执行它）
        const finishCall = response.toolCalls.find((tc) => tc.name === 'finish_task');
        if (finishCall) {
          return await this.handleFinishTask(finishCall, response);
        }

        // 4. 执行工具
        const toolResults = await this.executor.executeAll(response.toolCalls, signal);

        for (const r of toolResults) {
          if (r) await this.pushMessage(r);
        }

        await this.bus.emit({ type: 'turn_end', turn: this.state.turn, assistantMessage: response, toolResults });

        if (this.steeringQueue.length > 0) {
          await this.pushMessage({ role: 'user', content: this.steeringQueue.shift()! });
        }
      }

      const msg = `Agent stopped: exceeded maximum turns (${maxTurns})`;
      await this.bus.emit({ type: 'agent_end', finalOutput: msg, totalTurns: this.state.turn });
      return msg;
    } catch (error: any) {
      this.state.errorMessage = error.message;
      await this.bus.emit({ type: 'agent_end', finalOutput: `Error: ${error.message}`, totalTurns: this.state.turn });
      return `Error: ${error.message}`;
    } finally {
      this.state.isStreaming = false;
      this.abortController = null;
    }
  }

  /** finish_task 的唯一处理点：解析 summary → 记录工具消息 → 终结本轮 */
  private async handleFinishTask(finishCall: ToolCall, response: AssistantMessage): Promise<string> {
    let summary = finishCall.arguments;
    try {
      const parsed = JSON.parse(finishCall.arguments) as { summary?: string };
      if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
        summary = parsed.summary;
      }
    } catch {
      // arguments 不是合法 JSON 时，原样作为 summary
    }

    await this.pushMessage({
      role: 'tool',
      content: `[TASK_COMPLETE] ${summary}`,
      toolCallId: finishCall.id,
      toolName: 'finish_task',
    });
    await this.bus.emit({ type: 'turn_end', turn: this.state.turn, assistantMessage: response, toolResults: [] });
    await this.bus.emit({ type: 'agent_end', finalOutput: summary, totalTurns: this.state.turn });
    return summary;
  }

  private async callLLMWithEvents(signal?: AbortSignal): Promise<AssistantMessage> {
    // 先发一个空的 message_start
    await this.bus.emit({ type: 'message_start', message: { role: 'assistant', content: '' } });

    let accumulated = '';

    const response = await this.config.callLLM(
      this.state.messages,
      this.toolManager.getActive(), // 从 ToolManager 获取活跃工具
      (delta) => {
        accumulated += delta;
        this.bus.emit({
          type: 'message_update',
          delta,
          contentIndex: 0,
          partialContent: accumulated,
        });
      },
      signal
    );

    await this.bus.emit({
      type: 'message_end',
      message: {
        role: 'assistant',
        content: response.content,
        toolCalls: response.toolCalls,
      },
    });

    return response;
  }
}