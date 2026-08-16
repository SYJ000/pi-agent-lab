/**
 * ApprovalStore —— 工具审批挂起点。
 *
 * beforeToolCall hook 等待 approvals.request() 的 Promise：
 * - Web 端通过 POST /tool-calls/:id/confirm 调用 resolve()
 * - 超时默认拒绝（P1 底线：绝不无限挂起）
 * - abort / 会话销毁时 cancelAll() 统一拒绝
 */
export interface ApprovalDecision {
  approved: boolean;
  reason?: string;
}

interface PendingApproval {
  resolve: (d: ApprovalDecision) => void;
  timer: NodeJS.Timeout;
  settled: boolean;
}

export class ApprovalStore {
  private pending = new Map<string, PendingApproval>();

  /** 挂起一个待审批项，返回最终决定（confirm 或超时） */
  request(toolCallId: string, timeoutMs: number): Promise<ApprovalDecision> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.finalize(toolCallId, { approved: false, reason: 'timeout' });
      }, timeoutMs);
      this.pending.set(toolCallId, { resolve, timer, settled: false });
    });
  }

  /** 外部提交审批结果；@returns 是否成功置决（未知/已决返回 false） */
  resolve(toolCallId: string, decision: ApprovalDecision): boolean {
    return this.finalize(toolCallId, decision);
  }

  /** 是否存在未决审批项 */
  has(toolCallId: string): boolean {
    return this.pending.has(toolCallId);
  }

  /** 取消全部挂起（abort/销毁时调用），统一按拒绝处理 */
  cancelAll(): void {
    for (const id of Array.from(this.pending.keys())) {
      this.finalize(id, { approved: false, reason: 'aborted' });
    }
  }

  private finalize(toolCallId: string, decision: ApprovalDecision): boolean {
    const p = this.pending.get(toolCallId);
    if (!p || p.settled) return false;
    p.settled = true;
    clearTimeout(p.timer);
    this.pending.delete(toolCallId);
    p.resolve(decision);
    return true;
  }
}