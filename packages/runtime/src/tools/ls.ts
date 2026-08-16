import type { Tool } from '@coding-agent/contracts';
import { readdir, stat } from 'fs/promises';
import { join, relative } from 'path';

async function listDir(dirPath: string, recursive: boolean, depth: number): Promise<string> {
  const entries = await readdir(dirPath, { withFileTypes: true });
  const lines: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    const relPath = relative(process.cwd(), fullPath);
    if (entry.isDirectory()) {
      lines.push(`${relPath}/`);
      if (recursive && depth > 0) {
        const sub = await listDir(fullPath, true, depth - 1);
        lines.push(sub);
      }
    } else {
      const stats = await stat(fullPath);
      const size = stats.size < 1024 ? `${stats.size}B` : `${(stats.size / 1024).toFixed(1)}KB`;
      lines.push(`${relPath} (${size})`);
    }
  }

  return lines.join('\n');
}

export const lsTool: Tool = {
  name: 'ls',
  description: 'List files and directories. Shows file sizes and directory structure.',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Directory path to list (default: current directory)' },
      recursive: { type: 'boolean', description: 'List subdirectories recursively (max depth: 3)' }
    }
  },
  execute: async (params) => {
    try {
      const target = params.path || '.';
      const recursive = params.recursive || false;
      const result = await listDir(target, recursive, 3);
      return result || 'Empty directory';
    } catch (error: any) {
      return `Error: ${error.message}`;
    }
  }
};