import type { Tool } from '@coding-agent/contracts';
import { readFile } from 'fs/promises';

export const grepTool: Tool = {
  name: 'grep',
  description: 'Search for lines matching a pattern in a file',
  parameters: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'The search pattern (plain text, not regex)' },
      path: { type: 'string', description: 'File path to search in' }
    },
    required: ['pattern', 'path']
  },
  execute: async (params) => {
    try {
      const content = await readFile(params.path, 'utf-8');
      const lines = content.split('\n');
      const matched = lines
        .map((line, i) => ({ line, num: i + 1 }))
        .filter(({ line }) => line.includes(params.pattern));
      if (matched.length === 0) return 'No matches found';
      return matched.map(({ line, num }) => `${num}: ${line}`).join('\n');
    } catch (error: any) {
      return `Error: ${error.message}`;
    }
  }
};