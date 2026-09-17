import type { Tool } from '@coding-agent/contracts';

/**
 * update_plan —— 计划声明工具。
 *
 * 与 finish_task 同属"特例工具"：由 Agent 在 turn 循环中拦截自处理（更新计划状态、
 * 触发审批、发 plan_updated 事件），execute 永不真正执行，仅作为 LLM 侧的工具声明。
 */
export const updatePlanTool: Tool = {
  name: 'update_plan',
  description:
    'Create or update the execution plan for the current task. ' +
    'Call it once before starting a multi-step task, then call it again to update step statuses as you progress. ' +
    'Provide the full list of steps every time (complete snapshot, not a diff). ' +
    'Step status values: "pending" | "in_progress" | "completed".',
  parameters: {
    type: 'object',
    properties: {
      steps: {
        type: 'array',
        description: 'The complete list of plan steps (full snapshot on every call)',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Stable step identifier (e.g. "1", "2")' },
            title: { type: 'string', description: 'Short description of the step' },
            status: {
              type: 'string',
              enum: ['pending', 'in_progress', 'completed'],
              description: 'Current step status',
            },
          },
          required: ['title', 'status'],
        },
      },
    },
    required: ['steps'],
  },
  execute: async () => '[PLAN] handled by agent, not executor',
};