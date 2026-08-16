import type { Tool } from '@coding-agent/contracts';
import { readFile } from 'fs/promises';

export const readTool: Tool = {
  name: 'read',
  description: 'Read the contents of a file',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path to read' }
    },
    required: ['path']
  },
  execute: async (params) => {
    try {
      const content = await readFile(params.path, 'utf-8');
      return content;
    } catch (error: any) {
      return `Error reading file: ${error.message}`;
    }
  }
};