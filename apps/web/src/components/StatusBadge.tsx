import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { AgentStatus } from '@/lib/derive';
import type { ConnStatus } from '@/store/useAgentStore';

interface Props {
  status: AgentStatus;
  conn: ConnStatus;
  lastOutput?: string;
}

export function StatusBadge({ status, conn, lastOutput }: Props) {
  let node: ReactNode;
  if (conn === 'disconnected') {
    node = (
      <Badge variant="destructive" className="gap-1">
        已断开（自动重连中…）
      </Badge>
    );
  } else if (status === 'working') {
    node = (
      <Badge variant="secondary" className="gap-1 text-amber-300">
        <Loader2 className="size-3 animate-spin" /> Agent 运行中
      </Badge>
    );
  } else {
    node = (
      <Badge variant="outline" className="gap-1 text-green-500">
        <span className="size-1.5 rounded-full bg-green-500" /> 空闲
      </Badge>
    );
  }

  return (
    <span title={lastOutput} className="inline-flex items-center gap-2">
      {node}
    </span>
  );
}