/**
 * workspace 目录树（只读）—— Web File Explorer 的数据源。
 * 不含任何写入能力；沙箱（ctx.assertInside）由 P3 的 WorkspaceContext 实现负责。
 */
import { readdir, stat } from 'fs/promises';
import type { Dirent } from 'fs';
import { join, relative, basename } from 'path';
import type { WorkspaceTreeNode } from '@coding-agent/contracts';

const DEFAULT_IGNORE = new Set(['node_modules', '.git', 'dist', 'build', '.venv', 'sessions', '__pycache__']);

export interface WorkspaceTreeOptions {
  maxDepth?: number;
  ignore?: string[];
}

export async function readWorkspaceTree(
  root: string,
  options: WorkspaceTreeOptions = {}
): Promise<WorkspaceTreeNode> {
  const maxDepth = options.maxDepth ?? 4;
  const ignore = new Set([...DEFAULT_IGNORE, ...(options.ignore ?? [])]);
  return walk(root, root, ignore, maxDepth);
}

async function walk(
  root: string,
  dir: string,
  ignore: Set<string>,
  remaining: number
): Promise<WorkspaceTreeNode> {
  let entries: Dirent[] = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    // 权限/缺失时降级为空目录
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const children: WorkspaceTreeNode[] = [];
  for (const e of entries) {
    if (ignore.has(e.name)) continue;
    const full = join(dir, e.name);
    const relPath = relative(root, full).split('\\').join('/'); // Web 显示统一正斜杠
    if (e.isDirectory()) {
      children.push(
        remaining > 0
          ? await walk(root, full, ignore, remaining - 1)
          : { path: `${relPath}/`, name: e.name, type: 'dir' }
      );
    } else {
      try {
        const st = await stat(full);
        children.push({ path: relPath, name: e.name, type: 'file', size: st.size });
      } catch {
        children.push({ path: relPath, name: e.name, type: 'file' });
      }
    }
  }

  const relSelf = relative(root, dir).split('\\').join('/');
  return {
    path: relSelf === '' ? '/' : `${relSelf}/`,
    name: relSelf === '' ? basename(root) : basename(dir),
    type: 'dir',
    children,
  };
}