import type { Tool } from '@coding-agent/contracts';
import { readdir, stat } from 'fs/promises';
import { join, relative, basename } from 'path';

async function walk(dir: string, ignore: Set<string>): Promise<string[]> {
  const files: string[] = [];
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (ignore.has(entry.name)) continue;
      if (entry.isDirectory()) {
        files.push(...await walk(full, ignore));
      } else {
        files.push(full);
      }
    }
  } catch {}
  return files;
}

function match(pattern: string, name: string): boolean {
  // 把 glob 模式转成正则
  const regex = new RegExp(
    '^' + pattern
      .replace(/\./g, '\\.')
      .replace(/\*\*/g, '___DOUBLESTAR___')
      .replace(/\*/g, '[^/]*')
      .replace(/___DOUBLESTAR___/g, '.*')
    + '$'
  );
  return regex.test(name);
}

export const findTool: Tool = {
  name: 'find',
  description: 'Find files matching a glob pattern. Examples: "**/*.ts", "src/**/*.ts", "*.json", "*test*"',
  parameters: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Glob pattern' },
      path: { type: 'string', description: 'Directory to search in (default: current directory)' }
    },
    required: ['pattern']
  },
  execute: async (params) => {
    try {
      const root = params.path || '.';
      const allFiles = await walk(root, new Set(['node_modules', '.git']));
      const cwd = process.cwd();

      const matched = allFiles
        .map(f => relative(cwd, f))
        .filter(f => match(params.pattern, f));

      if (matched.length === 0) return 'No files found';
      return matched.join('\n');
    } catch (error: any) {
      return `Error: ${error.message}`;
    }
  }
};