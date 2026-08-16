import type { Tool } from '@coding-agent/contracts';
import { readFile, writeFile } from 'fs/promises';

export const editTool: Tool = {
  name: 'edit',
  description: 'Edit a file by replacing exact text. Use this to make targeted changes instead of rewriting the whole file.',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path to edit' },
      oldText: { type: 'string', description: 'The exact text to replace' },
      newText: { type: 'string', description: 'The replacement text' }
    },
    required: ['path', 'oldText', 'newText']
  },
  execute: async (params) => {
    try {
      const content = await readFile(params.path, 'utf-8');
      const index = content.indexOf(params.oldText);
      if (index === -1) {
        return `Error: oldText not found in file.\nMake sure the text matches exactly (including whitespace).`;
      }
      const newContent =
        content.slice(0, index) +
        params.newText +
        content.slice(index + params.oldText.length);
      await writeFile(params.path, newContent, 'utf-8');
      return `Successfully edited ${params.path}`;
    } catch (error: any) {
      return `Error: ${error.message}`;
    }
  }
};