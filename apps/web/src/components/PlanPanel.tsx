/**
 * PlanPanel —— plan+execute 的计划面板。
 * 由 plan_updated 事件驱动（全量快照语义，derivePlan 取最后一个）。
 */
import { CheckCircle2, Circle, Play } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Plan, PlanStep, PlanStepStatus } from '@coding-agent/contracts';

interface Props {
  plan: Plan | undefined;
}

const STATUS_META: Record<PlanStepStatus, { icon: typeof Circle; className: string }> = {
  pending: { icon: Circle, className: 'text-muted-foreground' },
  in_progress: { icon: Play, className: 'text-yellow-400' },
  completed: { icon: CheckCircle2, className: 'text-green-500' },
};

function StepRow({ step }: { step: PlanStep }) {
  const meta = STATUS_META[step.status];
  const Icon = meta.icon;
  return (
    <li className="flex items-start gap-2 text-xs">
      <Icon className={`mt-0.5 size-3.5 shrink-0 ${meta.className}`} />
      <span className={step.status === 'completed' ? 'text-muted-foreground line-through' : ''}>
        {step.title}
      </span>
    </li>
  );
}

export function PlanPanel({ plan }: Props) {
  const doneCount = plan ? plan.steps.filter((s) => s.status === 'completed').length : 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-muted-foreground">
          执行计划{plan ? `（${doneCount}/${plan.steps.length}）` : ''}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-2">
        {!plan ? (
          <p className="text-xs text-muted-foreground">Agent 规划多步骤任务时会显示在这里。</p>
        ) : (
          <ol className="space-y-1.5">
            {plan.steps.map((s) => (
              <StepRow key={s.id} step={s} />
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}