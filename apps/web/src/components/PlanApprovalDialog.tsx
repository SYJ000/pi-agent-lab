/**
 * PlanApprovalDialog —— 计划审批（HITL）。
 * 由 plan_confirmation_required 事件驱动；批准后计划经 plan_updated 落地、
 * 被拒后 Agent 修订重提（产生新的 confirmation），派生逻辑自动收敛弹窗显隐。
 */
import { useState } from 'react';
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
import type { PlanConfirmationRequiredEvent } from '@coding-agent/contracts';

interface Props {
  pending: PlanConfirmationRequiredEvent | null;
  onResolve: (approved: boolean, reason?: string) => void;
}

export function PlanApprovalDialog({ pending, onResolve }: Props) {
  const [reason, setReason] = useState('');

  const resolve = (approved: boolean) => {
    const trimmed = reason.trim();
    setReason('');
    onResolve(approved, approved ? undefined : trimmed || undefined);
  };

  return (
    <AlertDialog open={pending !== null}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>批准执行计划？</AlertDialogTitle>
          <AlertDialogDescription className="text-left">
            <ol className="console-font mt-2 max-h-56 space-y-1 overflow-auto whitespace-pre-wrap rounded bg-black/40 p-2 text-[11px] text-zinc-300">
              {pending?.plan.steps.map((s, i) => (
                <li key={s.id} className="flex gap-2">
                  <span className="shrink-0 text-muted-foreground">{i + 1}.</span>
                  <span>{s.title}</span>
                </li>
              ))}
            </ol>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="拒绝理由（可选，将回传给 Agent 用于修订计划）"
              className="mt-2 w-full rounded border border-border bg-black/40 p-2 text-[11px] text-zinc-300 placeholder:text-muted-foreground focus:outline-none"
            />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => resolve(false)}>拒绝</AlertDialogCancel>
          <AlertDialogAction onClick={() => resolve(true)}>批准执行</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}