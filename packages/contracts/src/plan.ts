/**
 * 计划（plan）契约 —— plan+execute 模式的领域类型。
 *
 * 计划由 agent 通过 update_plan 工具产出，经用户审批后进入执行；
 * 事件流（plan_updated / plan_confirmation_required）是其唯一事实来源。
 */

export type PlanStepStatus = 'pending' | 'in_progress' | 'completed';

export interface PlanStep {
  id: string;
  title: string;
  status: PlanStepStatus;
}

export interface Plan {
  steps: PlanStep[];
}