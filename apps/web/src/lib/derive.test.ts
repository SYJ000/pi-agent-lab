import { describe, it, expect } from 'vitest';
import type { AgentEvent, StreamEvent } from '@coding-agent/contracts';
import {
  buildChatItems,
  derivePlan,
  deriveTurns,
  deriveToolCards,
  deriveAgentStatus,
  findPendingPlanConfirmation,
} from './derive';
import { useAgentStore } from '../store/useAgentStore';

function se(seq: number, event: AgentEvent): StreamEvent {
  return { sessionId: 's', seq, ts: seq, event };
}

function eventsOf(events: AgentEvent[]): StreamEvent[] {
  return events.map((e, i) => se(i, e));
}

describe('derive', () => {
  it('buildChatItems：正常收尾时 finalOutput 与最后 assistant 重复 → 不重复渲染', () => {
    const items = buildChatItems(
      eventsOf([
        { type: 'agent_start', userInput: '你好' },
        { type: 'turn_start', turn: 1 },
        { type: 'message_start', message: { role: 'assistant', content: '' } },
        { type: 'message_update', delta: '我是', contentIndex: 0, partialContent: '我是' },
        { type: 'message_update', delta: '小迪', contentIndex: 0, partialContent: '我是小迪' },
        { type: 'message_end', message: { role: 'assistant', content: '我是小迪' } },
        { type: 'agent_end', finalOutput: '我是小迪', totalTurns: 1 },
      ])
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ kind: 'user', seq: 0, content: '你好' });
    expect(items[1]).toEqual({ kind: 'assistant', seq: 2, content: '我是小迪', streaming: false });
    expect(items.some((i) => i.kind === 'agent-end')).toBe(false);
  });

  it('buildChatItems：finish_task 摘要与正文不同 → agent_end 横幅独立展示', () => {
    const items = buildChatItems(
      eventsOf([
        { type: 'message_start', message: { role: 'assistant', content: '' } },
        {
          type: 'message_end',
          message: {
            role: 'assistant',
            content: '正在整理结果',
            toolCalls: [{ id: 'f1', name: 'finish_task', arguments: '{"summary":"全部完成"}' }],
          },
        },
        { type: 'agent_end', finalOutput: '全部完成', totalTurns: 1 },
      ])
    );
    expect(items.some((i) => i.kind === 'assistant')).toBe(false); // 带工具调用的正文不展示
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'agent-end', output: '全部完成', totalTurns: 1 });
  });

  it('buildChatItems：未结束的流式消息标记 streaming 并展示累计内容', () => {
    const items = buildChatItems(
      eventsOf([
        { type: 'message_start', message: { role: 'assistant', content: '' } },
        { type: 'message_update', delta: 'a', contentIndex: 0, partialContent: 'a' },
        { type: 'message_update', delta: 'b', contentIndex: 0, partialContent: 'ab' },
      ])
    );
    expect(items[0]).toEqual({ kind: 'assistant', seq: 0, content: 'ab', streaming: true });
  });

  it('buildChatItems：带工具调用的 assistant 不显示为纯文本', () => {
    const items = buildChatItems(
      eventsOf([
        { type: 'message_start', message: { role: 'assistant', content: '' } },
        {
          type: 'message_end',
          message: { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'read', arguments: '{}' }] },
        },
      ])
    );
    expect(items.filter((i) => i.kind === 'assistant')).toHaveLength(0);
  });

  it('deriveToolCards：确认→执行→结果 的完整生命周期', () => {
    const cards = deriveToolCards(
      eventsOf([
        { type: 'tool_confirmation_required', toolCallId: 'c1', toolName: 'bash', args: { command: 'x' } },
        { type: 'tool_execution_start', toolCallId: 'c1', toolName: 'bash', args: { command: 'x' } },
        { type: 'tool_execution_end', toolCallId: 'c1', toolName: 'bash', result: 'ok', isError: false },
      ])
    );
    expect(cards[0]).toMatchObject({
      toolName: 'bash',
      status: 'success',
      result: 'ok',
    });
  });

  it('deriveToolCards：被拦截（Blocked:）→ blocked；未决确认 → awaiting-approval', () => {
    const blocked = deriveToolCards(
      eventsOf([
        { type: 'tool_execution_start', toolCallId: 'c1', toolName: 'bash', args: {} },
        { type: 'tool_execution_end', toolCallId: 'c1', toolName: 'bash', result: 'Blocked: rejected', isError: true },
      ])
    );
    expect(blocked[0]!.status).toBe('blocked');

    const waiting = deriveToolCards(
      eventsOf([{ type: 'tool_confirmation_required', toolCallId: 'c9', toolName: 'bash', args: {} }])
    );
    expect(waiting[0]!.status).toBe('awaiting-approval');
  });

  it('deriveTurns：按 turn 分组工具调用', () => {
    const turns = deriveTurns(
      eventsOf([
        { type: 'turn_start', turn: 1 },
        { type: 'tool_execution_start', toolCallId: 'c1', toolName: 'read', args: {} },
        { type: 'turn_start', turn: 2 },
        { type: 'tool_execution_start', toolCallId: 'c2', toolName: 'write', args: {} },
        { type: 'tool_execution_start', toolCallId: 'c3', toolName: 'grep', args: {} },
      ])
    );
    expect(turns).toHaveLength(2);
    expect(turns[0]!.toolCallIds).toEqual(['c1']);
    expect(turns[1]!.toolCallIds).toEqual(['c2', 'c3']);
  });

  it('deriveAgentStatus：working → idle（agent_end 兜底输出）', () => {
    expect(deriveAgentStatus(eventsOf([{ type: 'agent_start', userInput: 'x' }])).status).toBe('working');
    const done = deriveAgentStatus(
      eventsOf([
        { type: 'agent_start', userInput: 'x' },
        { type: 'agent_end', finalOutput: 'over', totalTurns: 2 },
      ])
    );
    expect(done.status).toBe('idle');
    expect(done.lastOutput).toBe('over');
  });

  it('derivePlan：取最后一个 plan_updated 快照', () => {
    expect(derivePlan(eventsOf([]))).toBeUndefined();
    const plan = derivePlan(
      eventsOf([
        { type: 'plan_updated', plan: { steps: [{ id: '1', title: 'a', status: 'in_progress' }] } },
        { type: 'plan_updated', plan: { steps: [{ id: '1', title: 'a', status: 'completed' }] } },
      ])
    );
    expect(plan?.steps[0]!.status).toBe('completed');
  });

  it('findPendingPlanConfirmation：审批未决 → pending；批准/agent_end 后 → 收敛', () => {
    const PLAN = { steps: [{ id: '1', title: 'a', status: 'pending' as const }] };

    // 未决：confirmation 之后什么都没有
    const waiting = findPendingPlanConfirmation(
      eventsOf([{ type: 'plan_confirmation_required', planId: 'plan-1', plan: PLAN }])
    );
    expect(waiting?.planId).toBe('plan-1');

    // 已批准：confirmation 后有 plan_updated
    const approved = findPendingPlanConfirmation(
      eventsOf([
        { type: 'plan_confirmation_required', planId: 'plan-1', plan: PLAN },
        { type: 'plan_updated', plan: PLAN },
      ])
    );
    expect(approved).toBeUndefined();

    // 拒绝后放弃（agent_end 收尾）：不再弹窗
    const abandoned = findPendingPlanConfirmation(
      eventsOf([
        { type: 'plan_confirmation_required', planId: 'plan-1', plan: PLAN },
        { type: 'agent_end', finalOutput: 'no plan needed', totalTurns: 2 },
      ])
    );
    expect(abandoned).toBeUndefined();

    // 拒绝后修订重提：取最新的 confirmation
    const resubmitted = findPendingPlanConfirmation(
      eventsOf([
        { type: 'plan_confirmation_required', planId: 'plan-1', plan: PLAN },
        { type: 'plan_confirmation_required', planId: 'plan-2', plan: PLAN },
      ])
    );
    expect(resubmitted?.planId).toBe('plan-2');
  });
});

describe('store ingest', () => {
  it('seq 幂等去重 + 保序合并', () => {
    useAgentStore.getState().reset('s1');
    useAgentStore.getState().ingest([se(0, { type: 'agent_start', userInput: 'a' }), se(1, { type: 'agent_end', finalOutput: 'x', totalTurns: 1 })]);
    // 回放与实时流重叠：seq 1 重复 + 新增 seq 2
    useAgentStore.getState().ingest([se(1, { type: 'agent_end', finalOutput: 'x', totalTurns: 1 }), se(2, { type: 'agent_start', userInput: 'b' })]);
    const state = useAgentStore.getState();
    expect(state.events.map((e) => e.seq)).toEqual([0, 1, 2]);
    expect(state.lastSeq()).toBe(2);
    useAgentStore.getState().reset('');
  });
});