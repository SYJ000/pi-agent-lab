import { describe, it, expect } from 'vitest';
import type { Tool, WorkspaceContext } from '@coding-agent/contracts';
import { EventBus } from './event-bus';
import { ToolManager } from './tool-manager';
import { ToolExecutor } from './tool-executor';
import { toolCall } from '../testing/mock-llm';

const readTool: Tool = {
  name: 'read',
  description: 'read a file',
  parameters: {},
  execute: async (params) => `content of ${params.path}`,
};

function makeExecutor(options: ConstructorParameters<typeof ToolExecutor>[2]) {
  const manager = new ToolManager();
  manager.register(readTool);
  const bus = new EventBus();
  return { executor: new ToolExecutor(manager, bus, options), bus };
}

describe('ToolExecutor', () => {
  it('executes tool calls and emits start/end events', async () => {
    const { executor, bus } = makeExecutor({ strategy: 'sequential' });
    const collected: string[] = [];
    bus.on('tool_execution_start', (e) => {
      collected.push(e.type);
    });
    bus.on('tool_execution_end', (e) => {
      collected.push(e.type);
    });

    const results = await executor.executeAll([toolCall('read', { path: 'a.txt' })]);

    expect(results).toHaveLength(1);
    expect(results[0]!.content).toBe('content of a.txt');
    expect(collected).toEqual(['tool_execution_start', 'tool_execution_end']);
  });

  it('blocks tool calls when beforeToolCall returns { block: true }', async () => {
    const { executor, bus } = makeExecutor({
      strategy: 'sequential',
      beforeToolCall: async () => ({ block: true, reason: 'rejected' }),
    });
    let endEvent: { result: string; isError: boolean } | undefined;
    bus.on('tool_execution_end', (e) => {
      if (e.type === 'tool_execution_end') endEvent = { result: e.result, isError: e.isError };
    });

    const results = await executor.executeAll([toolCall('read', { path: 'a.txt' })]);

    expect(results).toHaveLength(0);
    expect(endEvent?.isError).toBe(true);
    expect(endEvent?.result).toContain('Blocked: rejected');
  });

  it('caps concurrency in parallel mode', async () => {
    let active = 0;
    let peak = 0;
    const slowTool: Tool = {
      name: 'slow',
      description: 'slow',
      parameters: {},
      execute: async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 20));
        active--;
        return 'ok';
      },
    };
    const manager = new ToolManager();
    manager.register(slowTool);
    const executor = new ToolExecutor(manager, new EventBus(), { strategy: 'parallel', maxParallel: 2 });

    const calls = [0, 1, 2, 3, 4].map((i) => toolCall('slow', {}, `c${i}`));
    await executor.executeAll(calls);

    expect(peak).toBe(2);
  });

  it('turns thrown errors into isError results', async () => {
    const boomTool: Tool = {
      name: 'boom',
      description: 'throws',
      parameters: {},
      execute: async () => {
        throw new Error('kaboom');
      },
    };
    const manager = new ToolManager();
    manager.register(boomTool);
    const bus = new EventBus();
    const executor = new ToolExecutor(manager, bus, { strategy: 'sequential' });
    let isError = false;
    bus.on('tool_execution_end', (e) => {
      if (e.type === 'tool_execution_end') isError = e.isError;
    });

    const results = await executor.executeAll([toolCall('boom', {})]);

    expect(results[0]!.content).toBe('Error: kaboom');
    expect(isError).toBe(true);
  });

  it('passes workspace context through to tool execution', async () => {
    let seenCtx: WorkspaceContext | undefined;
    const ctxTool: Tool = {
      name: 'ctx',
      description: 'records ctx',
      parameters: {},
      execute: async (_params, _signal, ctx) => {
        seenCtx = ctx;
        return 'ok';
      },
    };
    const manager = new ToolManager();
    manager.register(ctxTool);
    const workspace: WorkspaceContext = {
      root: '/ws',
      resolve: (p) => `/ws/${p}`,
      assertInside: () => {},
    };
    const executor = new ToolExecutor(manager, new EventBus(), { strategy: 'sequential', workspace });

    await executor.executeAll([toolCall('ctx', {})]);

    expect(seenCtx?.root).toBe('/ws');
  });

  it('returns empty results on aborted signal', async () => {
    const { executor } = makeExecutor({ strategy: 'sequential' });
    const controller = new AbortController();
    controller.abort();
    const results = await executor.executeAll([toolCall('read', { path: 'a.txt' })], controller.signal);
    expect(results).toHaveLength(0);
  });
});