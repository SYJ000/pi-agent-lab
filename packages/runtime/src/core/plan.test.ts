import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { AgentEvent } from '@coding-agent/contracts';
import { AGENT_EVENT_TYPES } from '@coding-agent/contracts';
import { Agent, type AgentConfig } from './agent';
import { SessionStorage } from '../session/storage';
import { createMockLLM, toolCall } from '../testing/mock-llm';
import { readTool } from '../tools/read';
import { finishTool } from '../tools/finish_task';
import { updatePlanTool } from '../tools/update_plan';

let dir: string;
let storage: SessionStorage;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'plan-test-'));
  storage = new SessionStorage(dir, 'test-session');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

type Script = Parameters<typeof createMockLLM>[0];

function makeAgent(
  script: Script,
  opts: { planMode?: AgentConfig['planMode']; beforePlanExecute?: AgentConfig['beforePlanExecute'] } = {},
  targetStorage: SessionStorage = storage
) {
  const config: AgentConfig = {
    model: 'test-model',
    apiKey: '',
    systemPrompt: 'test',
    tools: [readTool, finishTool, updatePlanTool],
    maxTurns: 20,
    toolStrategy: 'sequential',
    planMode: opts.planMode ?? 'auto',
    beforePlanExecute: opts.beforePlanExecute,
    callLLM: createMockLLM(script),
  };
  return new Agent(config, targetStorage);
}

function collectEvents(agent: Agent): AgentEvent[] {
  const events: AgentEvent[] = [];
  for (const t of AGENT_EVENT_TYPES) {
    agent.on(t, (e) => {
      events.push(e);
    });
  }
  return events;
}

const PLAN_V1 = {
  steps: [
    { id: '1', title: '读取文件', status: 'in_progress' },
    { id: '2', title: '总结内容', status: 'pending' },
  ],
};

const PLAN_V2 = {
  steps: [
    { id: '1', title: '读取文件', status: 'completed' },
    { id: '2', title: '总结内容', status: 'completed' },
  ],
};

describe('plan mode', () => {
  it('applies update_plan, emits plan_updated per update, and never runs it through the executor', async () => {
    const agent = makeAgent([
      { content: 'planning', toolCalls: [toolCall('update_plan', PLAN_V1)] },
      { content: 'reading', toolCalls: [toolCall('read', { path: '/nonexistent.txt' })] },
      { content: 'updating', toolCalls: [toolCall('update_plan', PLAN_V2, 'call_plan_2')] },
      { content: 'done', toolCalls: [] },
    ]);
    const events = collectEvents(agent);

    const result = await agent.prompt('do the task');
    expect(result).toBe('done');

    // plan 状态与事件
    const state = agent.getState();
    expect(state.plan?.steps.map((s) => s.status)).toEqual(['completed', 'completed']);
    const planUpdates = events.filter((e) => e.type === 'plan_updated');
    expect(planUpdates.length).toBe(2);

    // update_plan 不经过 ToolExecutor：无其 tool_execution_* 事件
    expect(
      events.some(
        (e) =>
          (e.type === 'tool_execution_start' || e.type === 'tool_execution_end') &&
          e.toolName === 'update_plan'
      )
    ).toBe(false);

    // 工具消息配对：update_plan 结果为完整 JSON（可恢复）
    const planMsgs = state.messages.filter((m) => m.role === 'tool' && m.toolName === 'update_plan');
    expect(planMsgs.length).toBe(2);
    expect(JSON.parse(planMsgs[0]!.content).plan.steps.length).toBe(2);
  });

  it('asks for approval on first plan; rejection reason is fed back and revision is re-submitted', async () => {
    let approvals = 0;
    const agent = makeAgent(
      [
        { content: 'planning', toolCalls: [toolCall('update_plan', PLAN_V1)] },
        { content: 'revising', toolCalls: [toolCall('update_plan', PLAN_V2, 'call_plan_2')] },
        { content: 'done', toolCalls: [] },
      ],
      {
        beforePlanExecute: async () => {
          approvals++;
          return approvals === 1 ? { approved: false, reason: 'too vague' } : { approved: true };
        },
      }
    );
    const events = collectEvents(agent);

    await agent.prompt('t');

    expect(approvals).toBe(2);
    const revisions = events.filter((e) => e.type === 'plan_confirmation_required');
    expect(revisions.length).toBe(2);

    // 仅批准后出现一次 plan_updated
    expect(events.filter((e) => e.type === 'plan_updated').length).toBe(1);

    const state = agent.getState();
    // 拒绝理由回传 LLM
    expect(state.messages.some((m) => m.role === 'tool' && m.content.includes('too vague'))).toBe(true);
    expect(state.plan?.steps.every((s) => s.status === 'completed')).toBe(true);
  });

  it('required mode: skips tool execution until a plan exists', async () => {
    const agent = makeAgent(
      [
        { content: 'oops', toolCalls: [toolCall('read', { path: '/nonexistent.txt' })] },
        { content: 'planning', toolCalls: [toolCall('update_plan', PLAN_V1)] },
        { content: 'done', toolCalls: [] },
      ],
      { planMode: 'required' }
    );
    const events = collectEvents(agent);

    await agent.prompt('t');

    const state = agent.getState();
    // 首个 read 调用被跳过并回传提示
    expect(state.messages.some((m) => m.role === 'tool' && m.content.startsWith('Skipped:'))).toBe(true);
    // read 未真正执行
    expect(events.some((e) => e.type === 'tool_execution_start' && e.toolName === 'read')).toBe(false);
    // 计划最终落地
    expect(state.plan?.steps.length).toBe(2);
  });

  it('rejects invalid update_plan arguments with an error tool message', async () => {
    const agent = makeAgent([
      { content: 'bad', toolCalls: [toolCall('update_plan', { steps: [] })] },
      { content: 'done', toolCalls: [] },
    ]);
    const events = collectEvents(agent);

    await agent.prompt('t');

    const state = agent.getState();
    expect(state.plan).toBeUndefined();
    expect(state.messages.some((m) => m.role === 'tool' && m.content.startsWith('Error:'))).toBe(true);
    expect(events.some((e) => e.type === 'plan_updated')).toBe(false);
  });

  it('restores the plan from session messages after a restart', async () => {
    const agent = makeAgent([
      { content: 'planning', toolCalls: [toolCall('update_plan', PLAN_V2)] },
      { content: 'done', toolCalls: [] },
    ]);
    await agent.prompt('t');
    expect(agent.getState().plan?.steps.every((s) => s.status === 'completed')).toBe(true);

    // 同一会话文件的新实例：普通工具结果会被截断，但 update_plan 的 JSON 保留完整
    const fresh = makeAgent([{ content: '', toolCalls: [] }], {}, new SessionStorage(dir, 'test-session'));
    await fresh.restore();
    expect(fresh.getState().plan?.steps.map((s) => s.title)).toEqual(['读取文件', '总结内容']);
  });
});