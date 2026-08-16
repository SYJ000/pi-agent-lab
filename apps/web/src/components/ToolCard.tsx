/**
 * Tool Execution Card —— 每个工具一次执行一张卡。
 * 状态机：awaiting-approval（需确认）→ running → success / error / blocked。
 * 可展开显示原始参数与完整结果。
 */
import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  ShieldQuestion,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { ToolCardState } from '@/lib/derive';

interface Props {
  card: ToolCardState;
  /** 审批动作（从页面层注入，避免组件直接依赖 api） */
  onConfirm?: (approved: boolean) => void;
}

function statusMeta(card: ToolCardState): { label: string; icon: React.ReactNode; tone: string } {
  switch (card.status) {
    case 'awaiting-approval':
      return { label: '等待确认', icon: <ShieldQuestion className="size-3" />, tone: 'text-amber-300' };
    case 'running':
      return { label: '执行中', icon: <Loader2 className="size-3 animate-spin" />, tone: 'text-blue-300' };
    case 'success':
      return { label: '成功', icon: <CheckCircle2 className="size-3" />, tone: 'text-green-500' };
    case 'blocked':
      return { label: '已拦截', icon: <ShieldAlert className="size-3" />, tone: 'text-red-400' };
    case 'error':
      return { label: '失败', icon: <XCircle className="size-3" />, tone: 'text-red-500' };
  }
}

function formatArgs(args: unknown): string {
  if (args == null) return '';
  if (typeof args === 'string') return args;
  try {
    const s = JSON.stringify(args);
    return s.length > 120 ? s.slice(0, 120) + '…' : s;
  } catch {
    return String(args);
  }
}

export function ToolCard({ card, onConfirm }: Props) {
  const [expanded, setExpanded] = useState(false);
  const meta = statusMeta(card);

  return (
    <Card className="border-l-2 border-l-transparent bg-card/60">
      <CardHeader className="flex-row items-center gap-2 space-y-0 p-3">
        <Button
          variant="ghost"
          size="icon"
          className="size-6 text-muted-foreground"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </Button>
        <code className="max-w-[240px] truncate text-xs font-bold text-yellow-300">{card.toolName}</code>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{formatArgs(card.args)}</span>
        <Badge variant="outline" className={`gap-1 text-xs ${meta.tone}`}>
          {meta.icon}
          {meta.label}
        </Badge>
        {card.status === 'awaiting-approval' && onConfirm && (
          <div className="flex gap-1">
            <Button size="sm" variant="default" onClick={() => onConfirm(true)}>
              允许
            </Button>
            <Button size="sm" variant="outline" onClick={() => onConfirm(false)}>
              拒绝
            </Button>
          </div>
        )}
      </CardHeader>

      {expanded && (
        <CardContent className="grid gap-2 p-3 pt-0 text-xs">
          {card.args !== undefined && (
            <pre className="rounded bg-muted/50 p-2 font-mono text-[11px] leading-relaxed overflow-x-auto">
              {JSON.stringify(card.args, null, 2)}
            </pre>
          )}
          {card.result !== undefined && (
            <pre
              className={`console-font whitespace-pre-wrap break-all rounded bg-black/40 p-2 text-[11px] leading-relaxed ${
                card.status === 'error' || card.status === 'blocked' ? 'text-red-400' : 'text-green-300'
              }`}
            >
              {card.result}
            </pre>
          )}
        </CardContent>
      )}
    </Card>
  );
}