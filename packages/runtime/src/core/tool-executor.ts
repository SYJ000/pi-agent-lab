import type { ToolCall, ToolResult, Tool, WorkspaceContext } from '@coding-agent/contracts';
import { EventBus } from './event-bus';
import { ToolManager } from './tool-manager';

export type ToolExecutionStrategy = 'parallel' | 'sequential';

export interface ToolExecutorOptions {
  strategy: ToolExecutionStrategy;
  /** 并行策略下的最大并发数（默认 4） */
  maxParallel?: number;
  /** 工作区边界，透传给工具 execute（P1 仅接口） */
  workspace?: WorkspaceContext;
  beforeToolCall?: (toolCall: ToolCall, tool: Tool) => Promise<{ block: boolean; reason?: string } | undefined>;
  afterToolCall?: (toolCall: ToolCall, result: string, isError: boolean) => Promise<void>;
}

export class ToolExecutor {
  constructor(
    private toolManager: ToolManager,
    private bus: EventBus,
    private options: ToolExecutorOptions
  ) {}

  async executeAll(toolCalls: ToolCall[], signal?: AbortSignal): Promise<ToolResult[]> {
    const results: ToolResult[] = [];

    if (this.options.strategy === 'sequential') {
      for (const tc of toolCalls) {
        const result = await this.executeOne(tc, signal);
        if (result) results.push(result);
      }
    } else {
      // 并行 + 并发上限：分批执行，每批内并行，批间串行，保证 signal 在每批前检查
      const maxParallel = this.options.maxParallel ?? 4;
      for (let i = 0; i < toolCalls.length; i += maxParallel) {
        if (signal?.aborted) return results;
        const chunk = toolCalls.slice(i, i + maxParallel);
        const batch = await Promise.all(chunk.map((tc) => this.executeOne(tc, signal)));
        for (const r of batch) {
          if (r) results.push(r);
        }
      }
    }

    return results;
  }

  private async executeOne(toolCall: ToolCall, signal?: AbortSignal): Promise<ToolResult | null> {
    if (signal?.aborted) return null; // 执行前检查

    const tool = this.toolManager.get(toolCall.name);
    if (!tool) return null;

    const args = JSON.parse(toolCall.arguments);

    // beforeToolCall hook
    if (this.options.beforeToolCall) {
      const hookResult = await this.options.beforeToolCall(toolCall, tool);
      if (hookResult?.block) {
        await this.bus.emit({
          type: 'tool_execution_end',
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          result: `Blocked: ${hookResult.reason || 'no reason'}`,
          isError: true,
        });
        return null;
      }
    }

    await this.bus.emit({
      type: 'tool_execution_start',
      toolCallId: toolCall.id,
      toolName: toolCall.name,
      args,
    });

    let result: string;
    let isError = false;

    try {
      result = await tool.execute(args, signal, this.options.workspace);
    } catch (error: any) {
      result = `Error: ${error.message}`;
      isError = true;
    }

    // afterToolCall hook
    if (this.options.afterToolCall) {
      await this.options.afterToolCall(toolCall, result, isError);
    }

    await this.bus.emit({
      type: 'tool_execution_end',
      toolCallId: toolCall.id,
      toolName: toolCall.name,
      result,
      isError,
    });

    return {
      role: 'tool',
      content: result,
      toolCallId: toolCall.id,
      toolName: toolCall.name,
    };
  }
}