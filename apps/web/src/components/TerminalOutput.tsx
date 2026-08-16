/**
 * Terminal Viewer —— bash 工具输出呈现。
 * 顶部显示执行的命令（模拟终端提示符），下方着色输出。
 */
import { useState } from 'react';
import { ChevronDown, ChevronRight, TerminalSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Props {
  command: string;
  output: string;
  isError?: boolean;
}

export function TerminalOutput({ command, output, isError }: Props) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="overflow-hidden rounded-md border border-border bg-black/50">
      <div className="flex items-center gap-2 border-b border-border/50 px-2 py-1.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-5 text-muted-foreground"
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </Button>
        <TerminalSquare className="size-3.5 text-muted-foreground" />
        <code className="console-font truncate text-[11px] text-zinc-300">{command}</code>
      </div>
      {!collapsed && (
        <pre
          className={cn(
            'console-font max-h-72 overflow-auto whitespace-pre-wrap break-all p-2 text-[11px] leading-relaxed',
            isError ? 'text-red-400' : 'text-green-300'
          )}
        >
          {output || '（无输出）'}
        </pre>
      )}
    </div>
  );
}