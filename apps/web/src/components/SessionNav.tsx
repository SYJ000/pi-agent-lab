/**
 * SessionNav —— 会话列表（创建/切换/删除）。
 */
import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Bot } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import type { SessionSummary } from '@coding-agent/contracts';

interface Props {
  activeId?: string;
}

export function SessionNav({ activeId }: Props) {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSessions(await api.listSessions());
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const create = async () => {
    try {
      const { id } = await api.createSession();
      await refresh();
      navigate(`/sessions/${id}`);
    } catch {
      // host 未启动等场景保持现状
    }
  };

  const remove = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeleting(true);
    try {
      await api.deleteSession(id);
      if (activeId === id) navigate('/');
      await refresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <aside className="flex h-full w-60 flex-col border-r border-border/60 bg-card/40">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-3">
        <Bot className="size-4 text-green-500" />
        <span className="text-sm font-semibold">coding-agent</span>
      </div>
      <div className="p-2">
        <Button className="w-full gap-1" size="sm" onClick={create}>
          <Plus className="size-3.5" /> 新会话
        </Button>
      </div>
      <ScrollArea className="flex-1">
        <div className="space-y-1 p-2 pt-0">
          {(sessions ?? []).map((s) => (
            <div
              key={s.id}
              onClick={() => navigate(`/sessions/${s.id}`)}
              className={cn(
                'group flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs',
                s.id === activeId
                  ? 'border-primary/40 bg-muted'
                  : 'border-transparent hover:bg-muted/60'
              )}
            >
              <span
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  s.status === 'working' ? 'animate-pulse bg-amber-400' : 'bg-green-500'
                )}
              />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{s.id}</span>
              <span className="text-[10px] text-muted-foreground">{s.messageCount} 条</span>
              <Button
                variant="ghost"
                size="icon"
                className="size-5 opacity-0 group-hover:opacity-100"
                disabled={deleting}
                onClick={(e) => void remove(e, s.id)}
              >
                <Trash2 className="size-3 text-muted-foreground" />
              </Button>
            </div>
          ))}
          {sessions && sessions.length === 0 && (
            <p className="px-2 py-4 text-center text-[11px] text-muted-foreground">还没有会话，点上方创建</p>
          )}
          {sessions === null && (
            <p className="px-2 py-4 text-center text-[11px] text-muted-foreground">
              未连接到 Agent Host（127.0.0.1:4100）
            </p>
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}