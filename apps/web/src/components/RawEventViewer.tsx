/**
 * RawEventViewer —— 原样呈现每一枚 StreamEvent（时间线模式）。
 * 展示 event-driven 架构：SSE 是唯一写入源，聊天/时间线/工具卡都是它的派生视图。
 */
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Radio } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AGENT_EVENT_TYPES, type StreamEvent } from '@coding-agent/contracts';
import { countEventTypes } from '@/lib/derive';

interface Props {
  events: StreamEvent[];
}

const TYPE_TONES: Record<string, string> = {
  agent_start: 'text-green-400',
  agent_end: 'text-green-400',
  turn_start: 'text-blue-300',
  turn_end: 'text-blue-300',
  message_start: 'text-zinc-300',
  message_update: 'text-zinc-500',
  message_end: 'text-zinc-300',
  tool_execution_start: 'text-yellow-300',
  tool_execution_end: 'text-yellow-300',
  tool_execution_update: 'text-yellow-300',
  tool_confirmation_required: 'text-amber-300',
};

export function RawEventViewer({ events }: Props) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<string>('');

  const counts = useMemo(() => countEventTypes(events), [events]);

  const visible = useMemo(() => {
    const f = filter.trim();
    if (!f) return events;
    return events.filter((se) => se.event.type === f);
  }, [events, filter]);

  return (
    <div className="overflow-hidden rounded-md border border-border bg-card/40">
      <div className="flex items-center gap-2 border-b border-border/50 px-2 py-1.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-5 text-muted-foreground"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </Button>
        <Radio className="size-3.5 text-muted-foreground" />
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          事件流（{events.length}）
        </span>
        <div className="ml-auto flex flex-wrap gap-1">
          {AGENT_EVENT_TYPES.map((t) => (
            <Badge
              key={t}
              variant="outline"
              className={`cursor-pointer bg-transparent text-[9px] ${t === filter ? 'ring-1 ring-ring' : ''}`}
              onClick={() => setFilter((cur) => (cur === t ? '' : t))}
            >
              {t}
              <span className="ml-0.5 opacity-60">{counts[t] ?? 0}</span>
            </Badge>
          ))}
        </div>
      </div>

      {open && (
        <ScrollArea className="h-64 border-t border-border/50">
          <div className="space-y-0.5 p-2">
            {visible.length === 0 && <p className="text-xs text-muted-foreground">无事件</p>}
            {visible.map((se) => (
              <div key={se.seq} className="rounded px-1.5 py-1 hover:bg-muted/40">
                <div className="flex items-baseline gap-2">
                  <span className="console-font text-[10px] text-muted-foreground">#{se.seq}</span>
                  <span className={`text-[11px] font-medium ${TYPE_TONES[se.event.type] ?? ''}`}>
                    {se.event.type}
                  </span>
                  <span className="ml-auto text-[9px] text-muted-foreground">
                    {new Date(se.ts).toLocaleTimeString()}
                  </span>
                </div>
                <pre className="console-font mt-0.5 whitespace-pre-wrap break-all rounded bg-black/30 p-1 text-[10px] leading-relaxed text-zinc-300">
                  {JSON.stringify(se.event, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}