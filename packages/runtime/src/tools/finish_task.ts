import type { Tool } from '@coding-agent/contracts';

export const finishTool: Tool = {
  name: 'finish_task',
  description: 'Call this tool when you have completed all the user\'s requests and want to provide the final answer.',
  parameters: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'Summary of what was accomplished' }
    },
    required: ['summary']
  },
  execute: async (params) => {
    return `[TASK_COMPLETE] ${params.summary}`;
  }
};