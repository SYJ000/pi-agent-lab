/**
 * ToolConfirmDialog —— 危险工具审批。
 * 由 tool_confirmation_required 事件驱动；处置后该工具进入 tool_execution_start，
 * 派生逻辑（findPendingConfirmation）自动关闭弹窗。
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { ToolConfirmationRequiredEvent } from '@coding-agent/contracts';

interface Props {
  pending: ToolConfirmationRequiredEvent | null;
  onResolve: (approved: boolean) => void;
}

export function ConfirmDialog({ pending, onResolve }: Props) {
  return (
    <AlertDialog open={pending !== null}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            允许执行工具？
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-yellow-300">
              {pending?.toolName}
            </code>
          </AlertDialogTitle>
          <AlertDialogDescription className="text-left">
            <pre className="console-font mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-2 text-[11px] text-zinc-300">
              {pending ? JSON.stringify(pending.args, null, 2) : ''}
            </pre>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onResolve(false)}>拒绝</AlertDialogCancel>
          <AlertDialogAction onClick={() => onResolve(true)}>允许执行</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}