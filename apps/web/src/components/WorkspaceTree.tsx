/**
 * WorkspaceTree —— 工作区文件树（只读）。
 * 数据源：GET /workspace/tree（P3 沙箱化后仍是同一只读视图）。
 */
import { useState } from 'react';
import { ChevronDown, ChevronRight, File, Folder, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { WorkspaceTreeNode } from '@coding-agent/contracts';

function formatSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes}B`;
  return `${(bytes / 1024).toFixed(1)}KB`;
}

function TreeNode({ node, depth }: { node: WorkspaceTreeNode; depth: number }) {
  const [open, setOpen] = useState(depth < 1);
  const isDir = node.type === 'dir';

  return (
    <div>
      <div
        className="flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-xs hover:bg-muted/60"
        style={{ paddingLeft: depth * 14 + 4 }}
        onClick={() => isDir && setOpen((v) => !v)}
      >
        {isDir ? (
          <>
            {open ? <ChevronDown className="size-3 text-muted-foreground" /> : <ChevronRight className="size-3 text-muted-foreground" />}
            {open ? (
              <FolderOpen className="size-3.5 text-amber-400" />
            ) : (
              <Folder className="size-3.5 text-amber-400" />
            )}
          </>
        ) : (
          <>
            <span className="w-3" />
            <File className="size-3.5 text-zinc-500" />
          </>
        )}
        <span className="truncate">{node.name}</span>
        {node.size !== undefined && (
          <span className="ml-auto text-[10px] text-muted-foreground">{formatSize(node.size)}</span>
        )}
      </div>
      {isDir && open && node.children && (
        <div>
          {node.children.map((c) => (
            <TreeNode key={c.path} node={c} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function WorkspaceTree({ tree, onRefresh }: { tree: WorkspaceTreeNode | null; onRefresh: () => void }) {
  return (
    <div className="rounded-md border border-border bg-card/40">
      <div className="flex items-center justify-between border-b border-border/50 px-2 py-1.5">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">工作区</span>
        <Button variant="ghost" size="sm" className="h-5 text-[10px] text-muted-foreground" onClick={onRefresh}>
          刷新
        </Button>
      </div>
      <div className="max-h-[34vh] overflow-auto p-1">
        {tree ? (
          <TreeNode node={tree} depth={0} />
        ) : (
          <p className="px-2 py-2 text-xs text-muted-foreground">加载中…</p>
        )}
      </div>
    </div>
  );
}