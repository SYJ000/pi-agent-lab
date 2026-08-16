/**
 * Diff Viewer —— 文件变更呈现（edit 工具：oldText vs newText；write 工具：新建文件）。
 * 基于 `diff` 包的两栏增量视图。
 */
import { useMemo, useState } from 'react';
import { diffLines } from 'diff';
import { ChevronDown, ChevronRight, FileDiff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface DiffInput {
  path: string;
  before?: string;
  after?: string;
}

export function DiffViewer({ path, before, after }: DiffInput) {
  const [collapsed, setCollapsed] = useState(false);

  const parts = useMemo(() => {
    const beforeText = before ?? '';
    const afterText = after ?? '';
    if (beforeText === afterText) return [{ value: '（无变化）', added: false, removed: false }];
    return diffLines(beforeText, afterText);
  }, [before, after]);

  const isNewFile = before === undefined;

  return (
    <div className="overflow-hidden rounded-md border border-border bg-card/60">
      <div className="flex items-center gap-2 border-b border-border/50 px-2 py-1.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-5 text-muted-foreground"
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </Button>
        <FileDiff className="size-3.5 text-muted-foreground" />
        <code className="console-font truncate text-[11px] text-zinc-300">{path}</code>
        {isNewFile && <span className="ml-auto text-[10px] text-green-500">新增文件</span>}
      </div>

      {!collapsed && (
        <div className="console-font max-h-72 overflow-auto text-[11px] leading-relaxed">
          {parts.map((part, i) => (
            <div
              key={i}
              className={
                part.added
                  ? 'bg-green-500/15 text-green-300'
                  : part.removed
                    ? 'bg-red-500/15 text-red-400'
                    : 'text-zinc-400'
              }
            >
              {part.value.split('\n').map((line, j) =>
                line === '' ? null : (
                  <div key={j} className="flex whitespace-pre px-2">
                    <span className="w-4 shrink-0 select-none opacity-60">{part.added ? '+' : part.removed ? '-' : ' '}</span>
                    {line}
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}