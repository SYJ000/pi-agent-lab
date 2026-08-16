import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Tool } from '@coding-agent/contracts';
import { AGENT_EVENT_TYPES } from '@coding-agent/contracts';
import { Agent } from './agent';
import { SessionStorage } from '../session/storage';
import { createMockLLM, toolCall } from '../testing/mock-llm';
import { readTool } from '../tools/read';
import { finishTool } from '../tools/finish_task';

let dir: string;
let storage: SessionStorage;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'agent-test-'));
  storage = new SessionStorage(dir, 'test-session');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function makeAgent(script: Parameters<typeof createMockLLM>[0], opts: { maxTurns?: number; tools?: Tool[] } = {}) {
  return new Agent(
    {
      model: 'test-model',
      apiKey: '',
      systemPrompt: 'test',
      tools: opts.tools ?? [readTool, finishTool],
      maxTurns: opts.maxTurns ?? 20,
      toolStrategy: 'sequential',
      callLLM: createMockLLM(script),
    },
    storage
  );
}

describe('Agent loop', () => {
  it('runs a tool call then ends with the final answer', async () => {
    const agent = makeAgent([
      { content: 'let me check', toolCalls: [toolCall('read', { path: '/nonexistent/xyz.txt' })] },
      { content: 'done reading xyz', toolCalls: [] },
    ]);

    const result = await agent.prompt('test task');

    expect(result).toBe('done reading xyz');
    const state = agent.getState();
    expect(state.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    const toolMsg = state.messages[2];
    expect(toolMsg.role).toBe('tool');
    expect(toolMsg.toolName).toBe('read');
    expect(toolMsg.content).toContain('Error');
    expect(state.isStreaming).toBe(false);
  });

  it('emits lifecycle events in order and persists both messages and events', async () => {
    const agent = makeAgent([
      { content: 'c', toolCalls: [toolCall('read', { path: '/nonexistent/xyz.txt' })] },
      { content: 'final', toolCalls: [] },
    ]);

    await agent.prompt('task');

    // 里程碑序列（message_update 按流式增量逐条产生，不在此精确断言）
    const MILESTONES = [
      'agent_start',
      'turn_start',
      'message_start',
      'message_end',
      'tool_execution_start',
      'tool_execution_end',
      'turn_end',
      'turn_start',
      'message_start',
      'message_end',
      'agent_end',
    ];
    const types = agent.getEvents().map((e) => e.type);
    const milestoneOnly = types.filter((t) => MILESTONES.includes(t));
    expect(milestoneOnly).toEqual(MILESTONES);
    const updateCount = types.filter((t) => t === 'message_update').length;
    expect(updateCount).toBeGreaterThan(0);

    // 事件日志化由 Agent Host 的 EventBridge 承担；此处模拟 bridge 订阅并落盘
    for (const t of AGENT_EVENT_TYPES) {
      agent.on(t, async (e) => {
        await storage.appendEvent(e);
      });
    }
    await agent.prompt('task');

    // 日志：消息与事件共享 seq 空间
    const entries = await storage.readAll();
    expect(entries.filter((e) => e.type === 'event').length).toBeGreaterThan(0);
    const seqs = entries.map((e) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
  });

  it('handles finish_task without executing it via executor', async () => {
    const agent = makeAgent([{ content: '', toolCalls: [toolCall('finish_task', { summary: 'all done' })] }]);

    const result = await agent.prompt('task');

    expect(result).toBe('all done');
    const events = agent.getEvents();
    expect(events.some((e) => e.type === 'tool_execution_start')).toBe(false);
    const end = events.find((e) => e.type === 'agent_end');
    expect(end && 'totalTurns' in end ? end.totalTurns : -1).toBe(1);
  });

  it('stops at maxTurns', async () => {
    // 脚本无限重复最后一个 step（始终发起工具调用）
    const agent = makeAgent([{ content: '', toolCalls: [toolCall('read', { path: '/nonexistent/xyz.txt' })] }], {
      maxTurns: 3,
    });

    const result = await agent.prompt('task');

    expect(result).toBe('Agent stopped: exceeded maximum turns (3)');
  });

  it('returns aborted message when aborted mid-run', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const hangingTool: Tool = {
      name: 'hang',
      description: 'hangs until released',
      parameters: {},
      execute: async () => {
        await gate;
        return 'released';
      },
    };

    const agent = makeAgent([{ content: '', toolCalls: [toolCall('hang', {})] }, { content: 'after', toolCalls: [] }], {
      tools: [hangingTool],
    });

    const pending = agent.prompt('task');
    // 等工具开始执行后中断，再释放工具
    await new Promise((r) => setTimeout(r, 10));
    agent.abort();
    release();
    const result = await pending;

    expect(result).toBe('Agent was aborted');
  });

  it('restores messages from storage (ignoring event entries)', async () => {
    const agent = makeAgent([{ content: 'hi', toolCalls: [] }]);
    await agent.prompt('first run');

    const agent2 = makeAgent([{ content: '', toolCalls: [] }]);
    await agent2.restore();
    const roles = agent2.getState().messages.map((m) => m.role);
    expect(roles).toEqual(['user', 'assistant']);
  });
});