/**
 * ChatPanel —— 消息流 + 输入区。
 * 消息完全由事件派生（user=agent_start、assistant=message_end/update）。
 */
import { useState } from 'react';
import { SendHorizonal, Square } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { ChatItem } from '@/lib/derive';

interface Props {
  items: ChatItem[];
  working: boolean;
  onSend: (text: string) => void;
  onAbort: () => void;
}

export function ChatPanel({ items, working, onSend, onAbort }: Props) {
  const [text, setText] = useState('');

  const submit = () => {
    const t = text.trim();
    if (!t || working) return;
    setText('');
    onSend(t);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4">
          {items.length === 0 && (
            <p className="mt-10 text-center text-sm text-muted-foreground">
              输入一条任务，观察 Agent 思考 → 调用工具 → 完成 的全过程。
            </p>
          )}
          {items.map((item) => (
            <div
              key={`${item.kind}-${item.seq}`}
              className={cn('flex', item.kind === 'user' ? 'justify-end' : 'justify-start')}
            >
              {item.kind === 'user' && (
                <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm text-primary-foreground">
                  {item.content}
                </div>
              )}
              {item.kind === 'assistant' && (
                <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-border bg-card px-3.5 py-2 text-sm">
                  <div className="prose prose-sm prose-invert max-w-none [&_pre]:console-font">
                    <ReactMarkdown>{item.content || (item.streaming ? '…' : '')}</ReactMarkdown>
                  </div>
                  {item.streaming && (
                    <span className="mt-1 inline-block size-2 animate-pulse rounded-full bg-green-500" />
                  )}
                </div>
              )}
              {item.kind === 'agent-end' && (
                <div className="w-full rounded-md border border-green-500/25 bg-green-500/10 px-3 py-2 text-xs text-green-300">
                  ✅ {item.output}
                  <span className="ml-2 text-muted-foreground">（{item.totalTurns} turns）</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </ScrollArea>

      <div className="border-t border-border/60 p-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={working ? 'Agent 运行中…（Ctrl+Enter 可中途改指令）' : '描述一个任务…'}
            className="max-h-32 min-h-10 flex-1 resize-none text-sm"
            rows={1}
          />
          {working ? (
            <Button variant="outline" className="gap-1 text-destructive" onClick={onAbort}>
              <Square className="size-3.5" /> 中断
            </Button>
          ) : (
            <Button className="gap-1" onClick={submit} disabled={!text.trim()}>
              <SendHorizonal className="size-3.5" /> 发送
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}