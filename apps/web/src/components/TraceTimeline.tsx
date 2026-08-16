/**
 * Agent Trace Timeline —— turn 级别的执行时间线。
 * 每个节点：turn 序号、调用的工具数、assistant 产出预览。
 */
import { Wrench } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { TurnNode } from '@/lib/derive';

interface Props {
  turns: TurnNode[];
}

export function TraceTimeline({ turns }: Props) {
  if (turns.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm text-muted-foreground">执行时间线</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">尚无 turn —— 发送一条消息即可看到 Agent 的轨迹。</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-muted-foreground">执行时间线（{turns.length} turns）</CardTitle>
      </CardHeader>
      <CardContent className="p-2">
        <ScrollArea className="max-h-[46vh]">
          <ol className="relative border-l border-border pl-4">
            {turns.map((t) => (
              <li key={t.turn} className="mb-3 last:mb-0">
                <span className="absolute -left-[5px] mt-1 size-2 rounded-full bg-primary" />
                <div className="text-xs font-medium">
                  Turn {t.turn}
                  {t.toolCallIds.length > 0 && (
                    <span className="ml-2 inline-flex items-center gap-1 text-muted-foreground">
                      <Wrench className="size-3" /> {t.toolCallIds.length} 个工具
                    </span>
                  )}
                </div>
                {t.assistantContent && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{t.assistantContent}</p>
                )}
              </li>
            ))}
          </ol>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}