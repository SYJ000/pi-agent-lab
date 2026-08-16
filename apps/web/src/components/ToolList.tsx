/**
 * ToolList —— 工具卡列表 + 按工具类型的增强视图：
 * bash → TerminalOutput；edit/write → DiffViewer（edit: oldText→newText；write: 新建文件）。
 */
import { ToolCard } from '@/components/ToolCard';
import { TerminalOutput } from '@/components/TerminalOutput';
import { DiffViewer } from '@/components/DiffViewer';
import type { ToolCardState } from '@/lib/derive';

interface Props {
  cards: ToolCardState[];
  onConfirm?: (toolCallId: string, approved: boolean) => void;
}

function SpecializedView({ card }: { card: ToolCardState }) {
  const args = (card.args ?? {}) as Record<string, unknown>;

  if (card.toolName === 'bash') {
    return (
      <TerminalOutput
        command={typeof args.command === 'string' ? args.command : ''}
        output={card.result ?? ''}
        isError={card.status === 'error' || card.status === 'blocked'}
      />
    );
  }
  if (card.toolName === 'edit') {
    return (
      <DiffViewer
        path={typeof args.path === 'string' ? args.path : '?'}
        before={typeof args.oldText === 'string' ? args.oldText : undefined}
        after={typeof args.newText === 'string' ? args.newText : undefined}
      />
    );
  }
  if (card.toolName === 'write') {
    return (
      <DiffViewer
        path={typeof args.path === 'string' ? args.path : '?'}
        before={undefined}
        after={typeof args.content === 'string' ? args.content : undefined}
      />
    );
  }
  return null;
}

export function ToolList({ cards, onConfirm }: Props) {
  if (cards.length === 0) {
    return <p className="text-center text-xs text-muted-foreground">工具调用会显示在这里</p>;
  }
  return (
    <div className="space-y-2">
      {cards.map((card) => (
        <div key={card.toolCallId} className="space-y-1">
          <ToolCard card={card} onConfirm={onConfirm ? (a) => onConfirm(card.toolCallId, a) : undefined} />
          <SpecializedView card={card} />
        </div>
      ))}
    </div>
  );
}