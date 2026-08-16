import type { Tool } from '@coding-agent/contracts';
import { writeFile } from 'fs/promises';

export const writeTool: Tool = {
  name: 'write',
  description: 'Write content to a file. Creates the file if it does not exist, overwrites if it does.',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path to write to' },
      content: { type: 'string', description: 'Content to write to the file' }
    },
    required: ['path', 'content']
  },
  execute: async (params) => {
    try {
      await writeFile(params.path, params.content, 'utf-8');
      return `Successfully wrote ${params.path}`;
    } catch (error: any) {
      return `Error writing file: ${error.message}`;
    }
  }
};